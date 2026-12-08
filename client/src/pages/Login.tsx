import { useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { ArrowLeft, Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { LegacyLogo } from "@/components/LegacyLogo";
import { authStore } from "@/lib/authStore";
import { trpc } from "@/lib/trpc";

type Mode = "login" | "forgot" | "forgot-sent";

export default function Login() {
  const [, setLocation] = useLocation();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const forgotMut = trpc.auth.requestPasswordReset.useMutation();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    const result = await authStore.signIn(email, password);
    setSubmitting(false);
    if (result.ok) {
      setLocation("/");
    } else {
      toast.error(result.error);
      setPassword("");
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await forgotMut.mutateAsync({ email: email.trim() });
      setMode("forgot-sent");
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Erro ao enviar a solicitação.",
      );
    }
  };

  return (
    <div className="dark relative min-h-screen w-full overflow-hidden bg-zinc-950 text-zinc-50">
      {/* Camadas de fundo: gradiente radial sutil + ruído por linhas */}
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

      {/* Conteúdo */}
      <div className="relative z-10 flex min-h-screen items-center justify-center px-4 py-10">
        <Card className="w-full max-w-sm border-zinc-800/80 bg-zinc-900/60 backdrop-blur-md shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-500">
          <CardHeader className="flex flex-col items-center gap-2 pt-8">
            <LegacyLogo size="lg" />
            <p className="text-[10px] uppercase tracking-[0.4em] text-zinc-500">
              CRM Corporativo
            </p>
          </CardHeader>

          <CardContent>
            {mode === "forgot" && (
              <form onSubmit={handleForgot} className="space-y-5">
                <p className="text-xs text-zinc-400">
                  Informe seu email. O administrador será notificado e enviará
                  um link para você criar uma nova senha.
                </p>
                <div className="space-y-1.5">
                  <Label
                    htmlFor="forgot-email"
                    className="text-xs uppercase tracking-wider text-zinc-400"
                  >
                    Email
                  </Label>
                  <Input
                    id="forgot-email"
                    type="email"
                    autoComplete="username"
                    autoFocus
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu@email.com"
                    className="h-11 border-zinc-800 bg-zinc-950/60 text-zinc-50 placeholder:text-zinc-600 focus-visible:border-zinc-600 focus-visible:ring-zinc-700/40 transition-colors"
                  />
                </div>
                <Button
                  type="submit"
                  disabled={forgotMut.isPending || !email}
                  className="w-full h-11 bg-zinc-50 text-zinc-950 hover:bg-white active:bg-zinc-100 transition-all font-medium tracking-wide disabled:bg-zinc-700 disabled:text-zinc-400"
                >
                  {forgotMut.isPending ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Enviando...
                    </>
                  ) : (
                    "Solicitar redefinição"
                  )}
                </Button>
                <button
                  type="button"
                  onClick={() => setMode("login")}
                  className="mx-auto flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Voltar ao login
                </button>
              </form>
            )}

            {mode === "forgot-sent" && (
              <div className="flex flex-col items-center gap-4 py-6 text-center">
                <MailCheck className="h-10 w-10 text-emerald-500" />
                <div>
                  <p className="text-sm font-medium text-zinc-200">
                    Solicitação registrada!
                  </p>
                  <p className="mt-2 text-xs text-zinc-500">
                    O administrador foi notificado e em breve você receberá no
                    seu email um link para criar uma nova senha.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMode("login")}
                  className="flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Voltar ao login
                </button>
              </div>
            )}

            {mode === "login" && (
            <form onSubmit={handleSubmit} className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="email" className="text-xs uppercase tracking-wider text-zinc-400">
                  Email
                </Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="username"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="h-11 border-zinc-800 bg-zinc-950/60 text-zinc-50 placeholder:text-zinc-600 focus-visible:border-zinc-600 focus-visible:ring-zinc-700/40 transition-colors"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password" className="text-xs uppercase tracking-wider text-zinc-400">
                  Senha
                </Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={visible ? "text" : "password"}
                    autoComplete="current-password"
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

              <Button
                type="submit"
                disabled={submitting || !email || !password}
                className="w-full h-11 bg-zinc-50 text-zinc-950 hover:bg-white hover:shadow-[0_0_24px_rgba(255,255,255,0.08)] active:bg-zinc-100 transition-all font-medium tracking-wide disabled:bg-zinc-700 disabled:text-zinc-400"
              >
                {submitting ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Autenticando...
                  </>
                ) : (
                  "Entrar"
                )}
              </Button>

              <button
                type="button"
                onClick={() => setMode("forgot")}
                className="mx-auto block text-xs text-zinc-500 hover:text-zinc-300 transition-colors"
              >
                Esqueci minha senha
              </button>
            </form>
            )}

            <p className="mt-8 text-center text-[10px] tracking-[0.3em] text-zinc-600">
              © LEGACY · seu legado começa aqui
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
