// ─────────────────────────────────────────────────────────────────────────────
// Tela de definição de senha — destino do link de convite enviado por email.
//
// O link do Supabase (token único, uso único, com expiração) redireciona para
// cá com os tokens de sessão no fragment (#access_token=...). A página:
//   1. consome o fragment e estabelece a sessão temporária;
//   2. exibe o formulário Nova senha / Confirmar com checklist em tempo real;
//   3. grava a senha via tRPC (validação forte também no servidor);
//   4. encerra a sessão e redireciona para /login.
// Se o link for inválido/expirado, mostra orientação para pedir novo convite.
// ─────────────────────────────────────────────────────────────────────────────

import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  ShieldAlert,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { LegacyLogo } from "@/components/LegacyLogo";
import { supabase } from "@/lib/supabase";
import { trpc } from "@/lib/trpc";
import { isStrongPassword, PASSWORD_RULES } from "@shared/passwordPolicy";

type LinkStatus = "checking" | "ready" | "invalid" | "done";

// Marca em sessionStorage que há uma definição de senha em andamento. Sem
// isso, um F5 na tela derrubaria o fluxo de REDEFINIÇÃO (recovery): o token
// do link é de uso único e a sessão recovery não tem a flag
// must_set_password do convite.
const PENDING_KEY = "legacy-pwreset-pending";

/**
 * Lê os parâmetros que o Supabase devolve no fragment da URL após validar o
 * token do email. Sucesso: access_token + refresh_token. Falha (expirado ou
 * já usado): error_code/error_description.
 */
function parseHashParams(): URLSearchParams {
  return new URLSearchParams(window.location.hash.replace(/^#/, ""));
}

export default function DefinirSenha() {
  const [, setLocation] = useLocation();
  const [status, setStatus] = useState<LinkStatus>("checking");
  const [linkError, setLinkError] = useState<string>("");

  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [visible, setVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);

  const setPasswordMut = trpc.auth.setPassword.useMutation();

  useEffect(() => {
    let active = true;
    const params = parseHashParams();
    const accessToken = params.get("access_token");
    const refreshToken = params.get("refresh_token");
    const errorCode = params.get("error_code");
    const errorDescription = params.get("error_description");

    // Limpa o fragment da barra de endereço — os tokens não devem ficar
    // visíveis nem entrar no histórico do navegador.
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname);
    }

    (async () => {
      if (errorCode || errorDescription) {
        if (!active) return;
        setLinkError(
          errorCode === "otp_expired"
            ? "Este link expirou ou já foi utilizado."
            : (errorDescription ?? "Link inválido."),
        );
        setStatus("invalid");
        return;
      }

      if (accessToken && refreshToken) {
        const { error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (!active) return;
        if (error) {
          setLinkError("Não foi possível validar o link. Solicite um novo.");
          setStatus("invalid");
        } else {
          sessionStorage.setItem(PENDING_KEY, "1");
          setStatus("ready");
        }
        return;
      }

      // Sem tokens no fragment: só é válido se já houver sessão pendente de
      // definição de senha (ex.: usuário deu F5 nesta tela). Vale tanto para
      // convite (flag must_set_password) quanto para redefinição (marca em
      // sessionStorage feita quando o link foi aberto).
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      if (
        data.session &&
        (data.session.user.app_metadata?.must_set_password === true ||
          sessionStorage.getItem(PENDING_KEY) === "1")
      ) {
        setStatus("ready");
      } else {
        setLinkError(
          "Acesso direto não permitido. Use o link enviado para o seu email.",
        );
        setStatus("invalid");
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  const ruleResults = useMemo(
    () => PASSWORD_RULES.map((rule) => ({ ...rule, ok: rule.test(password) })),
    [password],
  );
  const allRulesOk = isStrongPassword(password);
  const matches = confirm.length > 0 && password === confirm;
  const canSubmit = allRulesOk && matches && !setPasswordMut.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    try {
      await setPasswordMut.mutateAsync({ password });
      // Token/convite já consumido; encerra a sessão temporária para que o
      // usuário entre pela primeira vez com a senha que acabou de criar.
      sessionStorage.removeItem(PENDING_KEY);
      await supabase.auth.signOut();
      setStatus("done");
      setTimeout(() => setLocation("/login"), 3000);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erro ao salvar a senha.",
      );
    }
  };

  return (
    <div className="dark relative min-h-screen w-full overflow-hidden bg-zinc-950 text-zinc-50">
      {/* Camadas de fundo: mesmas da tela de login */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(1100px 600px at 50% -10%, rgba(255,255,255,0.06), transparent 60%), radial-gradient(800px 500px at 50% 110%, rgba(255,255,255,0.04), transparent 60%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,1) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,1) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
          maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
          WebkitMaskImage:
            "radial-gradient(ellipse at center, black 30%, transparent 75%)",
        }}
      />

      <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-10">
        <Card className="w-full max-w-sm border-zinc-800/80 bg-zinc-900/60 backdrop-blur-md shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-500">
          <CardHeader className="flex flex-col items-center gap-2 pt-8">
            <LegacyLogo size="lg" />
            <p className="text-[10px] uppercase tracking-[0.4em] text-zinc-500">
              Definição de senha
            </p>
          </CardHeader>

          <CardContent>
            {status === "checking" && (
              <div className="flex flex-col items-center gap-3 py-10 text-zinc-400">
                <Loader2 className="h-6 w-6 animate-spin" />
                <p className="text-sm">Validando o link...</p>
              </div>
            )}

            {status === "invalid" && (
              <div className="flex flex-col items-center gap-4 py-8 text-center">
                <ShieldAlert className="h-10 w-10 text-amber-500" />
                <div>
                  <p className="text-sm font-medium text-zinc-200">{linkError}</p>
                  <p className="mt-2 text-xs text-zinc-500">
                    Por segurança, cada link só pode ser usado uma vez e tem
                    prazo de validade. Peça ao administrador para enviar um
                    novo link.
                  </p>
                </div>
                <Button
                  variant="outline"
                  className="mt-2 border-zinc-700 bg-transparent text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100"
                  onClick={() => setLocation("/login")}
                >
                  Ir para o login
                </Button>
              </div>
            )}

            {status === "done" && (
              <div className="flex flex-col items-center gap-4 py-8 text-center">
                <CheckCircle2 className="h-12 w-12 text-emerald-500" />
                <div>
                  <p className="text-sm font-medium text-zinc-200">
                    Senha cadastrada com sucesso!
                  </p>
                  <p className="mt-2 text-xs text-zinc-500">
                    Redirecionando para a tela de login...
                  </p>
                </div>
                <Button
                  className="mt-2 bg-zinc-50 text-zinc-950 hover:bg-white"
                  onClick={() => setLocation("/login")}
                >
                  Ir para o login agora
                </Button>
              </div>
            )}

            {status === "ready" && (
              <form onSubmit={handleSubmit} className="space-y-5">
                <p className="text-xs text-zinc-400">
                  Crie a senha que você usará para acessar o sistema.
                </p>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="new-password"
                    className="text-xs uppercase tracking-wider text-zinc-400"
                  >
                    Nova senha
                  </Label>
                  <div className="relative">
                    <Input
                      id="new-password"
                      type={visible ? "text" : "password"}
                      autoComplete="new-password"
                      autoFocus
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="h-11 pr-10 border-zinc-800 bg-zinc-950/60 text-zinc-50 placeholder:text-zinc-600 focus-visible:border-zinc-600 focus-visible:ring-zinc-700/40 transition-colors"
                    />
                    <button
                      type="button"
                      aria-label={visible ? "Ocultar senha" : "Mostrar senha"}
                      onClick={() => setVisible((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 transition-colors focus:outline-none"
                    >
                      {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Checklist em tempo real da política de senha */}
                <ul className="space-y-1.5 rounded-md border border-zinc-800 bg-zinc-950/40 p-3">
                  {ruleResults.map((rule) => (
                    <li
                      key={rule.id}
                      className={`flex items-center gap-2 text-xs transition-colors ${
                        rule.ok ? "text-emerald-400" : "text-zinc-500"
                      }`}
                    >
                      {rule.ok ? (
                        <Check className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <X className="h-3.5 w-3.5 shrink-0" />
                      )}
                      {rule.label}
                    </li>
                  ))}
                </ul>

                <div className="space-y-1.5">
                  <Label
                    htmlFor="confirm-password"
                    className="text-xs uppercase tracking-wider text-zinc-400"
                  >
                    Confirmar nova senha
                  </Label>
                  <div className="relative">
                    <Input
                      id="confirm-password"
                      type={confirmVisible ? "text" : "password"}
                      autoComplete="new-password"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      placeholder="••••••••"
                      className="h-11 pr-10 border-zinc-800 bg-zinc-950/60 text-zinc-50 placeholder:text-zinc-600 focus-visible:border-zinc-600 focus-visible:ring-zinc-700/40 transition-colors"
                    />
                    <button
                      type="button"
                      aria-label={
                        confirmVisible ? "Ocultar senha" : "Mostrar senha"
                      }
                      onClick={() => setConfirmVisible((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-200 transition-colors focus:outline-none"
                    >
                      {confirmVisible ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {confirm.length > 0 && (
                    <p
                      className={`flex items-center gap-1.5 text-xs ${
                        matches ? "text-emerald-400" : "text-red-400"
                      }`}
                    >
                      {matches ? (
                        <>
                          <Check className="h-3.5 w-3.5" /> As senhas coincidem
                        </>
                      ) : (
                        <>
                          <X className="h-3.5 w-3.5" /> As senhas não coincidem
                        </>
                      )}
                    </p>
                  )}
                </div>

                <Button
                  type="submit"
                  disabled={!canSubmit}
                  className="w-full h-11 bg-zinc-50 text-zinc-950 hover:bg-white hover:shadow-[0_0_24px_rgba(255,255,255,0.08)] active:bg-zinc-100 transition-all font-medium tracking-wide disabled:bg-zinc-700 disabled:text-zinc-400"
                >
                  {setPasswordMut.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Salvando...
                    </>
                  ) : (
                    "Cadastrar senha"
                  )}
                </Button>
              </form>
            )}

            <p className="mt-8 text-center text-[10px] uppercase tracking-[0.3em] text-zinc-600">
              © Legacy · CRM Corporativo
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
