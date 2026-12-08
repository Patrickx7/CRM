import { useAuth } from "@/_core/hooks/useAuth";
import QueryErrorBanner from "@/components/QueryErrorBanner";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { trpc } from "@/lib/trpc";
import { useIsMobile } from "@/hooks/useMobile";
import {
  LayoutDashboard,
  LogOut,
  PanelLeft,
  Users,
  Target,
  FolderKanban,
  KanbanSquare,
  CheckSquare,
  Sun,
  Moon,
  UserCog,
  Bell,
  Settings,
  LifeBuoy,
  Package,
  FileSpreadsheet,
  ListChecks,
  Tags,
} from "lucide-react";
import { CSSProperties, useEffect, useRef, useState } from "react";
import { useLocation } from "wouter";
import { DashboardLayoutSkeleton } from "./DashboardLayoutSkeleton";
import { LegacyLogo } from "./LegacyLogo";
import { authStore } from "@/lib/authStore";
import { RealtimeApp } from "@/lib/useRealtimeApp";
import { useTheme } from "@/contexts/ThemeContext";

type MenuItem = {
  icon: React.ElementType;
  label: string;
  path: string;
  roles?: ("master" | "admin" | "user")[];
  /** Quando true, mostra o badge de notificações não lidas ao lado do label. */
  showUnread?: boolean;
  /** Também visível para usuário comum com permissão de gerenciar produtos. */
  manageProducts?: boolean;
};

type MenuSection = {
  label: string;
  items: MenuItem[];
};

const menuSections: MenuSection[] = [
  {
    label: "Operação",
    items: [
      { icon: LayoutDashboard, label: "Dashboard", path: "/" },
      { icon: Target, label: "Leads", path: "/leads" },
      { icon: KanbanSquare, label: "Pipeline", path: "/pipeline" },
      { icon: FolderKanban, label: "Projetos", path: "/projetos" },
      { icon: CheckSquare, label: "Tarefas", path: "/tarefas" },
    ],
  },
  {
    label: "Cadastros",
    items: [
      { icon: Package, label: "Produtos", path: "/produtos", roles: ["master", "admin"], manageProducts: true },
      { icon: ListChecks, label: "Etapas", path: "/etapas", roles: ["master", "admin"] },
      { icon: Tags, label: "Siglas", path: "/siglas", roles: ["master", "admin"] },
    ],
  },
  {
    label: "Inteligência",
    items: [
      { icon: FileSpreadsheet, label: "Relatórios", path: "/relatorios" },
    ],
  },
  {
    label: "Equipe",
    items: [
      { icon: Users, label: "Equipe", path: "/equipe" },
      { icon: UserCog, label: "Usuários", path: "/usuarios", roles: ["master", "admin"] },
    ],
  },
  {
    label: "Sistema",
    items: [
      { icon: Bell, label: "Notificações", path: "/notificacoes", showUnread: true },
      { icon: Settings, label: "Configurações", path: "/configuracoes" },
      { icon: LifeBuoy, label: "Suporte", path: "/suporte" },
    ],
  },
];

const SIDEBAR_WIDTH_KEY = "crm-sidebar-width";
const DEFAULT_WIDTH = 240;
const MIN_WIDTH = 200;
const MAX_WIDTH = 320;

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_WIDTH_KEY);
    return saved ? parseInt(saved, 10) : DEFAULT_WIDTH;
  });
  const { loading } = useAuth();

  useEffect(() => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, sidebarWidth.toString());
  }, [sidebarWidth]);

  if (loading) return <DashboardLayoutSkeleton />;

  return (
    <SidebarProvider style={{ "--sidebar-width": `${sidebarWidth}px` } as CSSProperties}>
      <RealtimeApp />
      <DashboardLayoutContent setSidebarWidth={setSidebarWidth}>
        {children}
      </DashboardLayoutContent>
    </SidebarProvider>
  );
}

function DashboardLayoutContent({
  children,
  setSidebarWidth,
}: {
  children: React.ReactNode;
  setSidebarWidth: (w: number) => void;
}) {
  const { user, canManageProducts } = useAuth();
  const [location, setLocation] = useLocation();
  const { state, toggleSidebar, setOpenMobile } = useSidebar();
  const isCollapsed = state === "collapsed";
  const [isResizing, setIsResizing] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const { theme, toggleTheme } = useTheme();
  const role = (user?.role ?? "user") as "master" | "admin" | "user";

  const visibleSections = menuSections
    .map((section) => ({
      ...section,
      items: section.items.filter(
        (item) =>
          !item.roles ||
          item.roles.includes(role) ||
          (item.manageProducts && canManageProducts),
      ),
    }))
    .filter((section) => section.items.length > 0);

  const unreadCountQuery = trpc.notifications.unreadCount.useQuery(undefined, {
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
  const unreadCount = unreadCountQuery.data ?? 0;

  // Marca o item ativo por igualdade exata ou por sub-rota (ex.: /leads/123
  // ativa "Leads"), evitando falsos positivos de startsWith entre rotas irmãs
  // (ex.: um futuro /leads-arquivados não ativaria "Leads" indevidamente).
  const isPathActive = (path: string) =>
    path === "/" ? location === "/" : location === path || location.startsWith(path + "/");

  // Navega via SPA e fecha o menu mobile (off-canvas) após a navegação — sem
  // isso o overlay continua cobrindo a página recém-aberta. Preserva o
  // comportamento nativo de abrir em nova aba (Ctrl/Cmd/Shift/Alt ou botão do meio).
  const handleNav = (e: React.MouseEvent, path: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
    e.preventDefault();
    setLocation(path);
    if (isMobile) setOpenMobile(false);
  };

  const activeMenuItem = visibleSections
    .flatMap((s) => s.items)
    .find((item) => isPathActive(item.path));

  useEffect(() => {
    if (isCollapsed) setIsResizing(false);
  }, [isCollapsed]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      const left = sidebarRef.current?.getBoundingClientRect().left ?? 0;
      const newWidth = e.clientX - left;
      if (newWidth >= MIN_WIDTH && newWidth <= MAX_WIDTH) setSidebarWidth(newWidth);
    };
    const handleMouseUp = () => setIsResizing(false);
    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
    }
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [isResizing, setSidebarWidth]);

  const initials = user?.name
    ? user.name.split(" ").map((n) => n[0]).slice(0, 2).join("").toUpperCase()
    : "?";

  return (
    <>
      <div className="relative" ref={sidebarRef}>
        <Sidebar collapsible="icon" className="border-r-0" disableTransition={isResizing}>
          {/* Cabeçalho da sidebar */}
          <SidebarHeader className="h-16 justify-center border-b border-sidebar-border overflow-hidden">
            <div className="flex items-center w-full">
              <div
                aria-hidden={isCollapsed}
                className={`ml-2 transition-opacity duration-150 ${
                  isCollapsed ? "opacity-0 w-0 ml-0 pointer-events-none" : "opacity-100"
                }`}
              >
                <LegacyLogo size="sm" />
              </div>
              <button
                onClick={toggleSidebar}
                className="h-8 w-8 ml-auto mr-2 flex items-center justify-center hover:bg-sidebar-accent rounded-md transition-colors focus:outline-none shrink-0"
                aria-label="Alternar navegação"
              >
                <PanelLeft className="h-4 w-4 text-sidebar-foreground/60" />
              </button>
            </div>
          </SidebarHeader>

          {/* Navegação com seções */}
          <SidebarContent className="gap-1 pt-2">
            {visibleSections.map((section) => (
              <SidebarGroup key={section.label} className="py-1">
                {!isCollapsed && (
                  <SidebarGroupLabel className="px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-sidebar-foreground/45">
                    {section.label}
                  </SidebarGroupLabel>
                )}
                <SidebarMenu className="px-2">
                  {section.items.map((item) => {
                    const isActive = isPathActive(item.path);
                    const showBadge = item.showUnread && unreadCount > 0;
                    return (
                      <SidebarMenuItem key={item.path}>
                        <SidebarMenuButton
                          asChild
                          isActive={isActive}
                          tooltip={item.label}
                          className="h-9 transition-all font-normal text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-foreground"
                        >
                          <a
                            href={item.path}
                            aria-current={isActive ? "page" : undefined}
                            onClick={(e) => handleNav(e, item.path)}
                            className="group/nav"
                          >
                            {/* A animação é CSS puro (transform no hover do
                                link), não componente animado: num ícone de
                                16px o efeito é o mesmo e não custa nada de
                                JavaScript. `motion-safe` respeita quem pediu
                                menos animação no sistema operacional. */}
                            <item.icon
                              className={`h-4 w-4 shrink-0 transition-transform duration-200 ease-out motion-safe:group-hover/nav:-translate-y-px motion-safe:group-hover/nav:scale-115 ${
                                isActive ? "text-sidebar-primary" : ""
                              }`}
                            />
                            <span className="text-sm flex-1">{item.label}</span>
                            {showBadge && !isCollapsed && (
                              <span className="ml-auto inline-flex min-w-5 h-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[10px] font-semibold text-white">
                                {unreadCount > 99 ? "99+" : unreadCount}
                              </span>
                            )}
                          </a>
                        </SidebarMenuButton>
                        {showBadge && isCollapsed && (
                          <span className="absolute top-1 right-1 inline-block h-1.5 w-1.5 rounded-full bg-red-500" />
                        )}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroup>
            ))}
          </SidebarContent>

          {/* Rodapé com perfil */}
          <SidebarFooter className="p-2 border-t border-sidebar-border gap-1">
            {/* Toggle de tema claro/escuro */}
            {toggleTheme && (
              <button
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Ativar tema claro" : "Ativar tema escuro"}
                className={`flex items-center gap-3 rounded-md hover:bg-sidebar-accent transition-colors text-left focus:outline-none text-sidebar-foreground/80 hover:text-sidebar-foreground ${
                  isCollapsed ? "h-8 w-8 mx-auto justify-center p-0" : "w-full p-2"
                }`}
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4 shrink-0" />
                ) : (
                  <Moon className="h-4 w-4 shrink-0" />
                )}
                {!isCollapsed && (
                  <span className="text-sm">
                    {theme === "dark" ? "Tema claro" : "Tema escuro"}
                  </span>
                )}
              </button>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  className={`flex items-center gap-3 rounded-md hover:bg-sidebar-accent transition-colors text-left focus:outline-none ${
                    isCollapsed ? "h-8 w-8 mx-auto justify-center p-0" : "w-full p-2"
                  }`}
                >
                  <Avatar className="h-8 w-8 shrink-0">
                    <AvatarFallback className="text-xs font-semibold bg-sidebar-primary text-sidebar-primary-foreground">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  {!isCollapsed && (
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-xs font-medium text-sidebar-foreground truncate leading-none">
                          {user?.name ?? "Usuário"}
                        </p>
                        {user?.role && (
                          <span
                            className={`shrink-0 rounded px-1 py-px text-[9px] font-semibold uppercase tracking-wider ${
                              user.role === "master"
                                ? "bg-amber-500/15 text-amber-500"
                                : user.role === "admin"
                                  ? "bg-blue-500/15 text-blue-500"
                                  : "bg-zinc-500/15 text-zinc-400"
                            }`}
                          >
                            {user.role}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-sidebar-foreground/50 truncate mt-1">
                        {user?.email ?? ""}
                      </p>
                    </div>
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56" side="top">
                <div className="px-2 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <p className="text-xs font-medium text-foreground truncate">{user?.name ?? "Local"}</p>
                    {user?.role && (
                      <span
                        className={`shrink-0 rounded px-1 py-px text-[9px] font-semibold uppercase tracking-wider ${
                          user.role === "master"
                            ? "bg-amber-500/15 text-amber-500"
                            : user.role === "admin"
                              ? "bg-blue-500/15 text-blue-500"
                              : "bg-zinc-500/15 text-zinc-400"
                        }`}
                      >
                        {user.role}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{user?.email ?? "—"}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => {
                    authStore.signOut();
                    setLocation("/login");
                  }}
                  className="text-destructive focus:text-destructive cursor-pointer"
                >
                  <LogOut className="mr-2 h-4 w-4" />
                  Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarFooter>
        </Sidebar>

        {/* Handle de redimensionamento — só no desktop (no mobile o menu é um
            Sheet off-canvas, e o handle virava uma faixa fantasma na borda). */}
        {!isCollapsed && !isMobile && (
          <div
            className="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-primary/20 transition-colors"
            onMouseDown={() => setIsResizing(true)}
            style={{ zIndex: 50 }}
          />
        )}
      </div>

      <SidebarInset>
        {/* Barra superior mobile */}
        {isMobile && (
          <div className="flex border-b h-14 items-center justify-between bg-background/95 px-4 backdrop-blur supports-[backdrop-filter]:backdrop-blur sticky top-0 z-40">
            <div className="flex items-center gap-3">
              <SidebarTrigger className="h-9 w-9 rounded-lg" />
              <span className="text-sm font-medium text-foreground">
                {activeMenuItem?.label ?? "Menu"}
              </span>
            </div>
          </div>
        )}

        {/* Conteúdo principal */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] mx-auto w-full">
          <QueryErrorBanner />
          {children}
        </main>
      </SidebarInset>
    </>
  );
}
