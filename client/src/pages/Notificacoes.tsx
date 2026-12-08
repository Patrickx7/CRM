import { useLocation } from "wouter";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Bell, Check, CheckCheck, Trash2, UserPlus, Info, Clock } from "lucide-react";
import { toast } from "sonner";
import { format, isToday, isYesterday } from "date-fns";
import { ptBR } from "date-fns/locale";

const TYPE_ICON: Record<string, React.ElementType> = {
  task_assigned: UserPlus,
  task_due_soon: Clock,
  info: Info,
};

const TYPE_COLOR: Record<string, string> = {
  task_assigned: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  task_due_soon: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  info: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
};

function formatWhen(date: Date | string): string {
  const d = new Date(date);
  if (isToday(d)) return `Hoje ${format(d, "HH:mm")}`;
  if (isYesterday(d)) return `Ontem ${format(d, "HH:mm")}`;
  return format(d, "d MMM yyyy 'às' HH:mm", { locale: ptBR });
}

export default function Notificacoes() {
  const [, setLocation] = useLocation();
  const utils = trpc.useUtils();
  const listQuery = trpc.notifications.list.useQuery();
  const markRead = trpc.notifications.markRead.useMutation({
    onSuccess: () => {
      utils.notifications.list.invalidate();
      utils.notifications.unreadCount.invalidate();
    },
  });
  const markAll = trpc.notifications.markAllRead.useMutation({
    onSuccess: () => {
      utils.notifications.list.invalidate();
      utils.notifications.unreadCount.invalidate();
    },
  });
  const remove = trpc.notifications.delete.useMutation({
    onSuccess: () => {
      utils.notifications.list.invalidate();
      utils.notifications.unreadCount.invalidate();
    },
  });

  const items = listQuery.data ?? [];
  const unreadCount = items.filter((n) => !n.readAt).length;

  const handleOpen = async (n: (typeof items)[number]) => {
    if (!n.readAt) {
      try {
        await markRead.mutateAsync({ id: n.id });
      } catch {
        // ignora
      }
    }
    if (n.link) setLocation(n.link);
  };

  return (
    <div className="space-y-6 animate-in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Notificações</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {unreadCount > 0
              ? `${unreadCount} não ${unreadCount === 1 ? "lida" : "lidas"}`
              : "Tudo em dia"}
          </p>
        </div>
        {unreadCount > 0 && (
          <Button
            variant="outline"
            onClick={() => {
              markAll.mutate();
              toast.success("Notificações marcadas como lidas.");
            }}
            disabled={markAll.isPending}
          >
            <CheckCheck className="mr-2 h-4 w-4" /> Marcar todas como lidas
          </Button>
        )}
      </div>

      <div className="surface-card-flat overflow-hidden">
        {listQuery.isLoading ? (
          <div className="divide-y divide-border">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-start gap-3 px-6 py-4">
                <div className="h-10 w-10 rounded-lg bg-muted animate-pulse shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-muted animate-pulse rounded w-1/2" />
                  <div className="h-3 bg-muted animate-pulse rounded w-3/4" />
                </div>
              </div>
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-16 px-6 text-center">
            <div className="h-12 w-12 rounded-xl bg-muted flex items-center justify-center">
              <Bell className="h-6 w-6 text-muted-foreground" />
            </div>
            <p className="text-sm text-muted-foreground">
              Nenhuma notificação por enquanto.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {items.map((n) => {
              const Icon = TYPE_ICON[n.type] ?? Info;
              const colorClass = TYPE_COLOR[n.type] ?? TYPE_COLOR.info;
              return (
                <div
                  key={n.id}
                  className={`group flex items-start gap-3 px-6 py-4 row-interactive ${
                    !n.readAt ? "bg-primary/5" : ""
                  }`}
                >
                  <div
                    className={`h-10 w-10 rounded-lg flex items-center justify-center shrink-0 ${colorClass}`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>
                  <button
                    onClick={() => handleOpen(n)}
                    className="flex-1 min-w-0 text-left focus:outline-none"
                  >
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-foreground">{n.title}</p>
                      {!n.readAt && (
                        <span className="h-1.5 w-1.5 rounded-full bg-primary shrink-0" />
                      )}
                    </div>
                    {n.body && (
                      <p className="text-sm text-muted-foreground truncate mt-0.5">{n.body}</p>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">{formatWhen(n.createdAt)}</p>
                  </button>
                  <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    {!n.readAt && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        title="Marcar como lida"
                        onClick={() => markRead.mutate({ id: n.id })}
                      >
                        <Check className="h-4 w-4" />
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      title="Excluir"
                      onClick={() => remove.mutate({ id: n.id })}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
