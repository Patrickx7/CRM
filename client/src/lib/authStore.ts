// ─────────────────────────────────────────────────────────────────────────────
// Auth client-side usando Supabase Auth. As senhas e a sessão são tratadas
// pelo Supabase (criptografia forte, refresh automático). Aqui só expomos
// uma API simples para o resto do app.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useState } from "react";
import { supabase } from "./supabase";
import { queryClient } from "./queryClient";

const CHANGE_EVENT = "legacy-auth-changed";

// Timestamp do login (absoluto), usado pela expiração de 7 dias de contas
// específicas (ver useIdleLogout). Gravado só num login de verdade — reload/F5
// NÃO reinicia a contagem — e removido no logout.
export const SESSION_START_KEY = "legacy:session-start";

function emitChange() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  }
}

// ─── Plano B: sessão lida direto do localStorage ─────────────────────────────
// O supabase-js serializa a sessão em `sb-<ref>-auth-token` e usa um lock do
// navegador (navigator.locks) para acessá-la. Rajadas de F5 podem deixar esse
// lock preso — aí getSession() nunca resolve, TODA chamada à API fica
// aguardando o token para sempre e a tela congela em esqueletos vazios.
// Estes helpers permitem impor um timeout ao SDK e cair para o token
// persistido: se ele estiver vencido, o servidor responde UNAUTHORIZED e o
// fluxo de retry/refetch (main.tsx/useAuth) recupera quando o SDK destravar.

const SESSION_STORAGE_KEY = (() => {
  try {
    const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
    if (!url) return null;
    return `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  } catch {
    return null;
  }
})();

type StoredSession = {
  access_token?: string;
  /** Epoch em SEGUNDOS, como o supabase-js grava. */
  expires_at?: number;
  user?: { app_metadata?: Record<string, unknown> };
};

/** Margem antes do vencimento: abaixo disso o token não serve mais. */
const TOKEN_SKEW_MS = 60_000;

/**
 * O token persistido ainda vale (com folga) para ser usado direto?
 *
 * Boolean puro em vez de type predicate de proposito: como type predicate o TS
 * estreitaria o ramo negativo para `null` e perderia o acesso ao token vencido,
 * que ainda serve de ultimo recurso quando o SDK nao responde.
 */
function storedTokenIsFresh(s: StoredSession | null): boolean {
  if (!s?.access_token || !s.expires_at) return false;
  return s.expires_at * 1000 - Date.now() > TOKEN_SKEW_MS;
}

function readStoredSession(): StoredSession | null {
  if (!SESSION_STORAGE_KEY || typeof localStorage === "undefined") return null;
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as StoredSession) : null;
  } catch {
    return null;
  }
}

const TIMEOUT = Symbol("timeout");

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMEOUT> {
  return Promise.race([
    p,
    new Promise<typeof TIMEOUT>((resolve) => setTimeout(() => resolve(TIMEOUT), ms)),
  ]);
}

export const authStore = {
  async signIn(
    email: string,
    password: string,
  ): Promise<{ ok: true } | { ok: false; error: string }> {
    // Defensivo: limpa qualquer resíduo de sessão e cache de queries antes
    // de tentar o login. Sem isso, se outro usuário acabou de sair, dados
    // velhos podem aparecer por alguns segundos depois do novo login.
    try {
      await supabase.auth.signOut();
    } catch {
      // ignore — signOut só falha se já não houver sessão
    }
    queryClient.clear();

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) {
      return { ok: false, error: traduzirErro(error.message) };
    }
    // Marca o início da sessão para a regra de expiração absoluta (7 dias).
    try {
      localStorage.setItem(SESSION_START_KEY, String(Date.now()));
    } catch {
      // ignore — localStorage indisponível (modo privado etc.)
    }
    emitChange();
    return { ok: true };
  },

  async signOut(): Promise<void> {
    await supabase.auth.signOut();
    // Garante que dados do usuário anterior somem da UI imediatamente.
    queryClient.clear();
    try {
      localStorage.removeItem(SESSION_START_KEY);
    } catch {
      // ignore
    }
    emitChange();
  },
};

/**
 * Pega o token JWT atual (ou null). Usado para injetar no header das chamadas
 * tRPC, uma vez por lote de requisições.
 *
 * Caminho rápido: se o token guardado no localStorage ainda está válido, ele é
 * devolvido na hora, SEM chamar o SDK. Isso é o que mantém a tela rápida —
 * `getSession()` disputa o lock do navegador e, quando o lock trava (rajada de
 * F5, várias abas), cada lote esperava o timeout inteiro antes de seguir. Com
 * vários lotes por tela, isso somava dezenas de segundos de espera.
 *
 * O supabase-js continua renovando o token sozinho em segundo plano e
 * regravando o localStorage, então o caminho rápido não serve token velho.
 * Só quando ele está perto de vencer (ou não existe) é que consultamos o SDK —
 * e ainda assim com timeout, caindo para o token persistido.
 */
export async function getAccessToken(): Promise<string | null> {
  const stored = readStoredSession();
  if (storedTokenIsFresh(stored)) return stored?.access_token ?? null;

  try {
    const res = await withTimeout(supabase.auth.getSession(), 3_000);
    if (res !== TIMEOUT) return res.data.session?.access_token ?? null;
  } catch {
    // getSession lançou — cai para o plano B abaixo.
  }
  console.warn("[auth] getSession não respondeu — usando o token persistido");
  return stored?.access_token ?? null;
}

/**
 * Hook que retorna o estado da sessão Supabase com flag de carregamento.
 * Reativo às mudanças de sessão (login/logout, refresh de token, expiração).
 *
 * `loading` começa em true e só vira false quando a primeira leitura da
 * sessão (assíncrona, do localStorage) termina. O App.tsx deve aguardar
 * `loading=false` antes de decidir redirecionar para /login — caso
 * contrário, qualquer F5/reload manda o usuário pra tela de login antes
 * mesmo de o Supabase conseguir restaurar a sessão.
 *
 * `mustSetPassword`: usuários convidados entram com a flag
 * `must_set_password` no app_metadata (só alterável pelo servidor).
 * Enquanto ela for true, o App bloqueia o acesso e força /definir-senha.
 */
export function useAuthState(): {
  authed: boolean;
  loading: boolean;
  mustSetPassword: boolean;
} {
  const [state, setState] = useState<{
    authed: boolean;
    loading: boolean;
    mustSetPassword: boolean;
  }>({
    authed: false,
    loading: true,
    mustSetPassword: false,
  });
  useEffect(() => {
    let active = true;
    const toState = (session: { user?: { app_metadata?: Record<string, unknown> } } | null) => ({
      authed: !!session,
      loading: false,
      mustSetPassword: session?.user?.app_metadata?.must_set_password === true,
    });
    // Caminho rápido: com token válido no localStorage o app já sobe logado,
    // sem esperar o SDK. `onAuthStateChange` corrige depois se for o caso.
    const stored = readStoredSession();
    if (storedTokenIsFresh(stored)) {
      setState({
        authed: true,
        loading: false,
        mustSetPassword: stored?.user?.app_metadata?.must_set_password === true,
      });
    }
    // Timeout: se o SDK travar no boot (lock preso), decide pela sessão
    // persistida no localStorage em vez de deixar o app no spinner infinito.
    withTimeout(supabase.auth.getSession(), 3_000)
      .then((res) => {
        if (!active) return;
        if (res === TIMEOUT) {
          const stored = readStoredSession();
          console.warn("[auth] boot sem resposta do getSession — usando sessão persistida");
          setState({
            authed: !!stored?.access_token,
            loading: false,
            mustSetPassword: stored?.user?.app_metadata?.must_set_password === true,
          });
        } else {
          setState(toState(res.data.session));
        }
      })
      .catch(() => {
        if (!active) return;
        const stored = readStoredSession();
        setState({
          authed: !!stored?.access_token,
          loading: false,
          mustSetPassword: stored?.user?.app_metadata?.must_set_password === true,
        });
      });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setState(toState(session));
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return state;
}

// ─── helper ─────────────────────────────────────────────────────────────────

function traduzirErro(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes("invalid login credentials")) return "Email ou senha inválidos.";
  if (m.includes("email not confirmed")) return "Email ainda não confirmado.";
  if (m.includes("user not found")) return "Usuário não encontrado.";
  return msg;
}
