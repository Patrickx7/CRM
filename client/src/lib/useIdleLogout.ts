// ─────────────────────────────────────────────────────────────────────────────
// Expiração de sessão (segurança). Duas regras, conforme a conta:
//
// 1) Contas com profiles.force_weekly_relogin = true: a sessão vale no MÁXIMO
//    7 dias corridos a partir do login, independentemente de uso. Passou de 7
//    dias desde o login → signOut + /login. (Reload/F5 não reinicia a contagem:
//    o timestamp do login fica em localStorage, gravado só num login de verdade.)
//    A lista de contas vive no banco — nenhum e-mail é embutido no frontend.
//
// 2) Demais contas: expira por INATIVIDADE — 2 horas sem interação → logout.
//
// Como funciona (inatividade):
// - Interações (clique, tecla, scroll, toque) gravam um timestamp em
//   localStorage — compartilhado entre abas, então atividade em qualquer aba
//   conta para todas.
// - Um verificador roda a cada minuto (e sempre que a aba volta a ficar
//   visível): passou do limite → signOut + /login.
// - Na montagem (login/reload) o timestamp é verificado antes de ser
//   renovado — quem volta no dia seguinte é deslogado na hora, mesmo que o
//   refresh token do Supabase ainda fosse válido.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useRef } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { authStore, SESSION_START_KEY } from "./authStore";

const IDLE_LIMIT_MS = 2 * 60 * 60 * 1000; // 2 horas (inatividade)
const ABSOLUTE_LIMIT_MS = 7 * 24 * 60 * 60 * 1000; // 7 dias (desde o login)
const CHECK_INTERVAL_MS = 60 * 1000; // verifica a cada minuto
const WRITE_THROTTLE_MS = 30 * 1000; // grava atividade no máx. 1x/30s
const STORAGE_KEY = "legacy:last-activity";

function readTimestamp(key: string): number | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function useIdleLogout(forceWeeklyRelogin: boolean): void {
  const [, setLocation] = useLocation();
  const signingOut = useRef(false);
  const isAbsolute = forceWeeklyRelogin;

  useEffect(() => {
    const expire = (message: string, keyToClear: string) => {
      if (signingOut.current) return;
      signingOut.current = true;
      localStorage.removeItem(keyToClear);
      toast.info(message);
      authStore.signOut().finally(() => setLocation("/login"));
    };

    // ── Regra 1: expiração absoluta de 7 dias (contas específicas) ───────────
    if (isAbsolute) {
      const check = () => {
        let start = readTimestamp(SESSION_START_KEY);
        // Sem marca de login (sessão anterior ao deploy ou aberta em outro
        // dispositivo): ancora a contagem agora, sem deslogar de imediato.
        if (start === null) {
          start = Date.now();
          localStorage.setItem(SESSION_START_KEY, String(start));
          return;
        }
        if (Date.now() - start > ABSOLUTE_LIMIT_MS) {
          expire("Sessão expirada após 7 dias. Entre novamente.", SESSION_START_KEY);
        }
      };

      check();
      const onVisible = () => {
        if (document.visibilityState === "visible") check();
      };
      document.addEventListener("visibilitychange", onVisible);
      const interval = setInterval(check, CHECK_INTERVAL_MS);
      return () => {
        document.removeEventListener("visibilitychange", onVisible);
        clearInterval(interval);
      };
    }

    // ── Regra 2: expiração por inatividade de 2h (demais contas) ─────────────
    let lastWrite = 0;

    const check = () => {
      const last = readTimestamp(STORAGE_KEY);
      if (last !== null && Date.now() - last > IDLE_LIMIT_MS) {
        expire("Sessão encerrada após 2 horas sem atividade. Entre novamente.", STORAGE_KEY);
      }
    };

    const recordActivity = () => {
      const now = Date.now();
      if (now - lastWrite < WRITE_THROTTLE_MS) return;
      lastWrite = now;
      localStorage.setItem(STORAGE_KEY, String(now));
    };

    // Montagem = login ou reload: primeiro verifica se a ausência estourou o
    // limite; se não, a própria volta conta como atividade.
    check();
    if (!signingOut.current) {
      lastWrite = Date.now();
      localStorage.setItem(STORAGE_KEY, String(lastWrite));
    }

    const activityEvents = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
    for (const ev of activityEvents) {
      window.addEventListener(ev, recordActivity, { passive: true });
    }

    // Aba voltou ao primeiro plano: verifica na hora (o setInterval pode ter
    // sido suspenso pelo navegador enquanto a aba estava em segundo plano).
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);

    const interval = setInterval(check, CHECK_INTERVAL_MS);

    return () => {
      for (const ev of activityEvents) {
        window.removeEventListener(ev, recordActivity);
      }
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(interval);
    };
  }, [setLocation, isAbsolute]);
}
