import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import {
  Plus,
  Pencil,
  Trash2,
  MoreHorizontal,
  Crown,
  Shield,
  User,
  KeyRound,
  Search,
  Lock,
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

type Role = "master" | "admin" | "user";

const ROLE_ICON: Record<Role, React.ElementType> = {
  master: Crown,
  admin: Shield,
  user: User,
};

const ROLE_COLOR: Record<Role, string> = {
  master: "bg-amber-500/10 text-amber-600 dark:text-amber-400 ring-amber-500/20",
  admin: "bg-violet-500/10 text-violet-600 dark:text-violet-400 ring-violet-500/20",
  user: "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 ring-zinc-500/20",
};

/** Fundo/texto do avatar de iniciais, por papel. */
const ROLE_AVATAR: Record<Role, string> = {
  master: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  admin: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  user: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300",
};

const ROLE_LABEL: Record<Role, string> = {
  master: "Master",
  admin: "Admins",
  user: "Usuários",
};

const ROLE_DESCRIPTION: Record<Role, string> = {
  master: "Conta raiz — controle total do sistema",
  admin: "Administram usuários, cadastros e projetos",
  user: "Acesso operacional ao dia a dia",
};

const ROLE_ORDER: Role[] = ["master", "admin", "user"];

type EditableRole = "admin" | "user";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function initialsOf(name: string | null, email: string): string {
  const source = (name ?? "").trim() || email;
  const parts = source.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** "Agora", "há 12 minutos", "há 3 horas"… ou "—" para quem nunca entrou. */
function lastAccessLabel(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  if (Date.now() - d.getTime() < 60_000) return "Agora";
  return formatDistanceToNow(d, { addSuffix: true, locale: ptBR });
}

// ─── Modal ───────────────────────────────────────────────────────────────────

function UserModal({
  open,
  onClose,
  initial,
  userId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  initial?: {
    name: string;
    email: string;
    role: EditableRole;
    active: boolean;
    canManageProducts: boolean;
  };
  userId?: string;
  onSaved: () => void;
}) {
  const isEdit = !!userId;
  const [name, setName] = useState(initial?.name ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [role, setRole] = useState<EditableRole>(initial?.role ?? "user");
  const [active, setActive] = useState<boolean>(initial?.active ?? true);
  const [canManageProducts, setCanManageProducts] = useState<boolean>(
    initial?.canManageProducts ?? false,
  );

  const createMut = trpc.users.create.useMutation();
  const updateMut = trpc.users.update.useMutation();

  const submitting = createMut.isPending || updateMut.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (isEdit) {
        await updateMut.mutateAsync({
          id: userId!,
          name,
          role,
          active,
          // Admin/master já gerenciam produtos; a permissão só faz sentido
          // (e só é enviada) para papel "user".
          canManageProducts: role === "user" ? canManageProducts : false,
        });
        toast.success("Usuário atualizado.");
      } else {
        await createMut.mutateAsync({ email, name, role });
        toast.success(
          `Convite enviado para ${email}. O usuário criará a própria senha pelo link recebido.`,
        );
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar Usuário" : "Novo Usuário"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label>Nome *</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Nome completo"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>
              Email{" "}
              {isEdit && <span className="text-muted-foreground">(não editável)</span>}
            </Label>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="email@exemplo.com"
              required
              disabled={isEdit}
            />
          </div>
          {!isEdit && (
            <p className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
              O usuário receberá um email com um link seguro (uso único, com
              prazo de expiração) para criar a própria senha. Ele só consegue
              acessar o sistema depois de concluir essa etapa.
            </p>
          )}
          <div className="space-y-1.5">
            <Label>Papel</Label>
            <Select value={role} onValueChange={(v) => setRole(v as EditableRole)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="user">Usuário (acesso comum)</SelectItem>
                <SelectItem value="admin">Admin (gerencia usuários e dados)</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {isEdit && (
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select
                value={active ? "active" : "inactive"}
                onValueChange={(v) => setActive(v === "active")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Ativo</SelectItem>
                  <SelectItem value="inactive">Desativado (não pode entrar)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          {isEdit && role === "user" && (
            <div className="space-y-1.5">
              <Label>Acesso ao catálogo de Produtos</Label>
              <Select
                value={canManageProducts ? "yes" : "no"}
                onValueChange={(v) => setCanManageProducts(v === "yes")}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="no">Sem acesso</SelectItem>
                  <SelectItem value="yes">
                    Pode gerenciar produtos (criar/editar/desativar)
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                Libera a aba "Produtos" para este usuário. Excluir continua só
                para admin/master.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting}>
              {isEdit ? "Salvar" : "Criar e enviar convite"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────

type StatusFilter = "all" | "active" | "inactive";
type RoleFilter = "all" | Role;

export default function Users() {
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<{
    id: string;
    initial: {
      name: string;
      email: string;
      role: EditableRole;
      active: boolean;
      canManageProducts: boolean;
    };
  } | null>(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");

  const usersQuery = trpc.users.list.useQuery();
  const deleteMut = trpc.users.delete.useMutation();
  const resetMut = trpc.users.sendPasswordReset.useMutation();

  const users = usersQuery.data ?? [];

  const handleSendReset = async (id: string, email: string) => {
    if (
      !confirm(
        `Enviar um link de redefinição de senha para ${email}? O link é de uso único e expira em 24 horas.`,
      )
    )
      return;
    try {
      await resetMut.mutateAsync({ id });
      toast.success(`Link de redefinição enviado para ${email}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao enviar o link");
    }
  };

  const handleDelete = async (id: string, email: string) => {
    if (!confirm(`Excluir o usuário ${email}? Esta ação não pode ser desfeita.`))
      return;
    try {
      await deleteMut.mutateAsync({ id });
      toast.success("Usuário excluído.");
      usersQuery.refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir");
    }
  };

  const refresh = () => {
    usersQuery.refetch();
  };

  // ── Contagem por papel (sempre sobre o total, para os atalhos da sidebar) ──
  const roleCounts = useMemo(() => {
    const counts: Record<Role, number> = { master: 0, admin: 0, user: 0 };
    for (const u of users) counts[u.role as Role]++;
    return counts;
  }, [users]);

  // ── Filtros ──
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (q && !`${u.name ?? ""} ${u.email}`.toLowerCase().includes(q)) return false;
      if (statusFilter === "active" && !u.active) return false;
      if (statusFilter === "inactive" && u.active) return false;
      if (roleFilter !== "all" && u.role !== roleFilter) return false;
      return true;
    });
  }, [users, search, statusFilter, roleFilter]);

  const groups = ROLE_ORDER.map((role) => ({
    role,
    users: filtered.filter((u) => (u.role as Role) === role),
  })).filter((g) => g.users.length > 0);

  const hasFilter = search.trim() !== "" || statusFilter !== "all" || roleFilter !== "all";

  const renderRow = (u: (typeof users)[number]) => {
    const role = u.role as Role;
    const isMaster = role === "master";
    return (
      <tr key={u.id} className="row-interactive group">
        {/* Nome: avatar + nome + sub-linha (email no mobile; “desde” no resto) */}
        <td className="px-4 sm:px-6 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`h-9 w-9 shrink-0 rounded-full flex items-center justify-center text-[11px] font-semibold ${ROLE_AVATAR[role]}`}
            >
              {initialsOf(u.name, u.email)}
            </div>
            <div className="min-w-0">
              <div className="font-medium text-foreground truncate">
                {u.name ?? "—"}
              </div>
              <div className="sm:hidden text-[11px] text-muted-foreground truncate mt-0.5">
                {u.email}
              </div>
              <div className="hidden sm:block text-[11px] text-muted-foreground mt-0.5">
                Desde {format(new Date(u.createdAt), "MMM yyyy", { locale: ptBR })}
              </div>
            </div>
          </div>
        </td>

        <td className="hidden sm:table-cell px-6 py-3.5">
          <span className="font-mono text-xs text-muted-foreground truncate block">
            {u.email}
          </span>
        </td>

        <td className="hidden md:table-cell px-6 py-3.5 text-sm text-muted-foreground whitespace-nowrap">
          {lastAccessLabel(u.lastSignInAt)}
        </td>

        <td className="hidden md:table-cell px-6 py-3.5">
          {u.active ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500/20">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Ativo
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-500/10 px-2.5 py-1 text-[11px] font-medium text-muted-foreground ring-1 ring-zinc-500/20">
              <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
              Desativado
            </span>
          )}
        </td>

        <td className="px-4 sm:px-6 py-3.5 text-right">
          {isMaster ? (
            <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Lock className="h-3 w-3" />
              Protegido
            </span>
          ) : (
            <div className="flex items-center justify-end gap-0.5">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                title="Editar"
                onClick={() =>
                  setEditing({
                    id: u.id,
                    initial: {
                      name: u.name ?? "",
                      email: u.email,
                      role: role as EditableRole,
                      active: u.active,
                      canManageProducts: u.canManageProducts ?? false,
                    },
                  })
                }
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground hover:text-destructive"
                title="Excluir"
                onClick={() => handleDelete(u.id, u.email)}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                    title="Mais ações"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => handleSendReset(u.id, u.email)}>
                    <KeyRound className="h-4 w-4 mr-2" /> Enviar redefinição de senha
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </td>
      </tr>
    );
  };

  return (
    <div className="space-y-6 animate-in">
      {/* Cabeçalho: título + resumo + ação principal */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Usuários
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gerencie quem tem acesso ao sistema e o papel de cada um.
          </p>
        </div>
        <Button onClick={() => setAddOpen(true)} className="shrink-0">
          <Plus className="mr-2 h-4 w-4" /> Novo Usuário
        </Button>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[230px_minmax(0,1fr)]">
        {/* ── Sidebar de filtros ── */}
        <aside className="space-y-5 lg:sticky lg:top-6">
          <div>
            <p className="label-xs mb-3">Filtros rápidos</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-1">
              <div className="space-y-1.5">
                <Label htmlFor="user-search">Busca</Label>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="user-search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Nome ou e-mail..."
                    className="pl-9"
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select
                  value={statusFilter}
                  onValueChange={(v) => setStatusFilter(v as StatusFilter)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os status</SelectItem>
                    <SelectItem value="active">Ativos</SelectItem>
                    <SelectItem value="inactive">Desativados</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Papel</Label>
                <Select
                  value={roleFilter}
                  onValueChange={(v) => setRoleFilter(v as RoleFilter)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    <SelectItem value="master">Master</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                    <SelectItem value="user">Usuário</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Atalho por papel (duplica o select acima de forma visual) */}
          <div className="hidden lg:block">
            <p className="label-xs mb-2">Papéis</p>
            <div className="space-y-1">
              <button
                type="button"
                onClick={() => setRoleFilter("all")}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                  roleFilter === "all"
                    ? "bg-muted font-medium text-foreground"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                }`}
              >
                <User className="h-3.5 w-3.5" />
                <span className="flex-1 text-left">Todos</span>
                <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                  {String(users.length).padStart(2, "0")}
                </span>
              </button>
              {ROLE_ORDER.map((r) => {
                const Icon = ROLE_ICON[r];
                const selected = roleFilter === r;
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRoleFilter(selected ? "all" : r)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                      selected
                        ? "bg-muted font-medium text-foreground"
                        : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span className="flex-1 text-left">{ROLE_LABEL[r]}</span>
                    <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                      {String(roleCounts[r]).padStart(2, "0")}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        {/* ── Conteúdo: grupos por papel ── */}
        <div className="min-w-0 space-y-5">
          {usersQuery.isLoading ? (
            <div className="surface-card-flat p-6 space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-12 bg-muted animate-pulse rounded-lg" />
              ))}
            </div>
          ) : groups.length === 0 ? (
            <div className="surface-card-flat px-6 py-14 text-center">
              <p className="text-sm font-medium text-foreground">
                {hasFilter
                  ? "Nenhum usuário encontrado com os filtros atuais."
                  : "Sem usuários cadastrados."}
              </p>
              {hasFilter && (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("all");
                    setRoleFilter("all");
                  }}
                >
                  Limpar filtros
                </Button>
              )}
            </div>
          ) : (
            groups.map((g) => {
              const Icon = ROLE_ICON[g.role];
              return (
                <div key={g.role} className="surface-card-flat overflow-hidden">
                  {/* Cabeçalho do grupo: papel + contagem + descrição + nível */}
                  <div className="flex items-center gap-2.5 border-b border-border bg-muted/30 px-4 py-3.5 sm:px-6">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ${ROLE_COLOR[g.role]}`}
                    >
                      <Icon className="h-3 w-3" />
                      {ROLE_LABEL[g.role]}
                    </span>
                    <span className="text-[11px] font-semibold tabular-nums text-muted-foreground">
                      {String(g.users.length).padStart(2, "0")}
                    </span>
                    <span className="hidden md:block truncate text-xs text-muted-foreground">
                      {ROLE_DESCRIPTION[g.role]}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    {/* table-fixed: nomes/e-mails longos truncam em vez de
                        alargar a tabela e empurrar as Ações para fora da tela. */}
                    <table className="w-full text-sm table-fixed">
                      <thead>
                        <tr className="border-b border-border">
                          <th className="px-4 sm:px-6 py-2.5 text-left label-xs">
                            Nome
                          </th>
                          <th className="hidden sm:table-cell px-6 py-2.5 text-left label-xs">
                            E-mail
                          </th>
                          <th className="hidden md:table-cell w-36 px-6 py-2.5 text-left label-xs whitespace-nowrap">
                            Último acesso
                          </th>
                          <th className="hidden md:table-cell w-32 px-6 py-2.5 text-left label-xs">
                            Status
                          </th>
                          <th className="w-24 sm:w-32 px-4 sm:px-6 py-2.5 text-right label-xs">
                            Ações
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {g.users.map(renderRow)}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {addOpen && (
        <UserModal open onClose={() => setAddOpen(false)} onSaved={refresh} />
      )}
      {editing && (
        <UserModal
          open
          onClose={() => setEditing(null)}
          userId={editing.id}
          initial={editing.initial}
          onSaved={refresh}
        />
      )}
    </div>
  );
}
