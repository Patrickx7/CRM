import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch, useLocation } from "wouter";
import { useEffect } from "react";
import ErrorBoundary from "./components/ErrorBoundary";
import { ThemeProvider } from "./contexts/ThemeContext";
import Dashboard from "./pages/Dashboard";
import Leads from "./pages/Leads";
import LeadDetail from "./pages/LeadDetail";
import Pipeline from "./pages/Pipeline";
import Projects from "./pages/Projects";
import Tasks from "./pages/Tasks";
import Team from "./pages/Team";
import Users from "./pages/Users";
import Produtos from "./pages/Produtos";
import Etapas from "./pages/Etapas";
import Siglas from "./pages/Siglas";
import Notificacoes from "./pages/Notificacoes";
import Relatorios from "./pages/Relatorios";
import Configuracoes from "./pages/Configuracoes";
import Suporte from "./pages/Suporte";
import Login from "./pages/Login";
import DefinirSenha from "./pages/DefinirSenha";
import DashboardLayout from "./components/DashboardLayout";
import { useAuthState, authStore } from "./lib/authStore";
import { useAuth } from "./_core/hooks/useAuth";
import { useIdleLogout } from "./lib/useIdleLogout";
import { toast } from "sonner";

function AdminOnly({ children }: { children: React.ReactNode }) {
  const { role, loading } = useAuth();
  const [, setLocation] = useLocation();
  useEffect(() => {
    if (!loading && role && role !== "master" && role !== "admin") {
      setLocation("/");
    }
  }, [role, loading, setLocation]);
  if (loading) return null;
  if (role !== "master" && role !== "admin") return null;
  return <>{children}</>;
}

/** Acesso à aba Produtos: admin/master OU usuário com permissão de gerenciar produtos. */
function ProductAccess({ children }: { children: React.ReactNode }) {
  const { canManageProducts, loading } = useAuth();
  const [, setLocation] = useLocation();
  useEffect(() => {
    if (!loading && !canManageProducts) setLocation("/");
  }, [canManageProducts, loading, setLocation]);
  if (loading) return null;
  if (!canManageProducts) return null;
  return <>{children}</>;
}

/**
 * Coerência entre a sessão Supabase (localStorage) e o perfil resolvido pelo
 * servidor. Pode existir sessão Supabase válida no client mas o servidor
 * devolver `auth.me = null` — token expirado/sem refresh, ou conta desativada.
 * Antes isso deixava o app num estado quebrado (footer "Usuário / ?"); agora
 * detectamos e forçamos um re-login limpo.
 */
function RequireProfile({ children }: { children: React.ReactNode }) {
  const { user, loading, error } = useAuth();
  const [, setLocation] = useLocation();
  // `auth.me` é publicProcedure que retorna ctx.user: uma resposta de sucesso
  // com null = sessão inválida no servidor. `error` (rede/transporte) NÃO
  // derruba a sessão — pode ser apenas um blip de conexão.
  const invalidSession = !loading && !error && user === null;
  useEffect(() => {
    if (!invalidSession) return;
    toast.error("Sua sessão expirou. Entre novamente.");
    authStore.signOut().finally(() => setLocation("/login"));
  }, [invalidSession, setLocation]);
  if (invalidSession) return null;
  return <>{children}</>;
}

/** Ativa a expiração de sessão só quando há usuário autenticado. A flag do
 * perfil (force_weekly_relogin, vinda do banco) escolhe a regra: 7 dias
 * absolutos desde o login, ou 2h de inatividade para as demais contas. */
function IdleLogout() {
  const { user } = useAuth();
  useIdleLogout(user?.forceWeeklyRelogin ?? false);
  return null;
}

function AppRoutes() {
  const [location, setLocation] = useLocation();
  const {
    authed: isAuthed,
    loading: authLoading,
    mustSetPassword,
  } = useAuthState();

  // Rota de login fica fora do DashboardLayout
  if (location === "/login") {
    return <Login />;
  }

  // Destino do link de convite por email — também fora do layout e acessível
  // sem sessão (a própria página valida o token vindo no fragment da URL).
  if (location === "/definir-senha") {
    return <DefinirSenha />;
  }

  // Espera o Supabase ler a sessão persistida do localStorage antes de
  // decidir redirecionar. Sem isso, todo F5 manda pra /login antes do
  // restore async terminar. Spinner em vez de tela em branco: em conexões
  // lentas o usuário via uma página vazia e achava que o sistema quebrou.
  if (authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted-foreground/30 border-t-foreground" />
      </div>
    );
  }

  // Gate: usuário não autenticado é redirecionado para /login
  if (!isAuthed) {
    return <RedirectToLogin setLocation={setLocation} />;
  }

  // Gate: usuário convidado que ainda não criou a própria senha não pode
  // navegar no app — é forçado de volta para a tela de definição de senha.
  if (mustSetPassword) {
    return <RedirectTo path="/definir-senha" setLocation={setLocation} />;
  }

  return (
    <RequireProfile>
    <IdleLogout />
    <DashboardLayout>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/leads" component={Leads} />
        <Route path="/leads/:id" component={LeadDetail} />
        <Route path="/pipeline" component={Pipeline} />
        <Route path="/projetos" component={Projects} />
        <Route path="/tarefas" component={Tasks} />
        <Route path="/equipe" component={Team} />
        <Route path="/relatorios" component={Relatorios} />
        <Route path="/notificacoes" component={Notificacoes} />
        <Route path="/configuracoes" component={Configuracoes} />
        <Route path="/suporte" component={Suporte} />
        <Route path="/usuarios">
          <AdminOnly>
            <Users />
          </AdminOnly>
        </Route>
        <Route path="/produtos">
          <ProductAccess>
            <Produtos />
          </ProductAccess>
        </Route>
        <Route path="/etapas">
          <AdminOnly>
            <Etapas />
          </AdminOnly>
        </Route>
        <Route path="/siglas">
          <AdminOnly>
            <Siglas />
          </AdminOnly>
        </Route>
        <Route path="/404" component={NotFound} />
        <Route component={NotFound} />
      </Switch>
    </DashboardLayout>
    </RequireProfile>
  );
}

function RedirectToLogin({ setLocation }: { setLocation: (path: string) => void }) {
  useEffect(() => {
    setLocation("/login");
  }, [setLocation]);
  return null;
}

function RedirectTo({
  path,
  setLocation,
}: {
  path: string;
  setLocation: (path: string) => void;
}) {
  useEffect(() => {
    setLocation(path);
  }, [path, setLocation]);
  return null;
}

function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider defaultTheme="dark" switchable>
        <TooltipProvider>
          <Toaster richColors position="top-right" />
          <AppRoutes />
        </TooltipProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
