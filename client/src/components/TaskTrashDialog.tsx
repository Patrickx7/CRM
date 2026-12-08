import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TaskStatusBadge, type TaskStatus } from "@/components/TaskStatusBadge";
import { TASK_TRASH_DAYS } from "@shared/const";
import { toast } from "sonner";
import { Loader2, RotateCcw, Trash2 } from "lucide-react";
import { differenceInCalendarDays, formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

/**
 * Lixeira de tarefas: lista as excluídas (admin/master veem todas; os demais,
 * só as que criaram) com Restaurar e Excluir de vez. O cron diário apaga as
 * que passaram de TASK_TRASH_DAYS dias.
 */
export function TaskTrashDialog({
  open,
  onOpenChange,
  profilesById,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  profilesById: Map<string, string>;
}) {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.tasks.trash.useQuery(undefined, { enabled: open });

  const refresh = () => {
    utils.tasks.trash.invalidate();
    utils.tasks.list.invalidate();
    utils.tasks.countByDeal.invalidate();
  };
  const restoreMut = trpc.tasks.restore.useMutation({
    onSuccess: () => {
      refresh();
      toast.success("Tarefa restaurada.");
    },
    onError: (e) => toast.error(e.message || "Não foi possível restaurar a tarefa."),
  });
  const purgeMut = trpc.tasks.purge.useMutation({
    onSuccess: () => {
      refresh();
      toast.success("Tarefa excluída definitivamente.");
    },
    onError: (e) => toast.error(e.message || "Não foi possível excluir a tarefa."),
  });
  const busyId = restoreMut.isPending
    ? restoreMut.variables?.id
    : purgeMut.isPending
      ? purgeMut.variables?.id
      : undefined;

  const items = data ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Lixeira</DialogTitle>
          <DialogDescription>
            Tarefas excluídas ficam aqui por {TASK_TRASH_DAYS} dias e depois são apagadas de vez.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : items.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            <Trash2 className="mx-auto mb-2 h-6 w-6 opacity-40" />
            A lixeira está vazia.
          </div>
        ) : (
          <ul className="max-h-[60vh] divide-y divide-border overflow-y-auto -mx-6 px-6">
            {items.map((t) => {
              const deletedAt = new Date(t.deletedAt!);
              const daysLeft = Math.max(
                0,
                differenceInCalendarDays(new Date(t.purgeAt), new Date()),
              );
              const who = t.deletedBy ? (profilesById.get(t.deletedBy) ?? "Alguém") : "Alguém";
              const busy = busyId === t.id;
              return (
                <li key={t.id} className="flex items-start gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground" title={t.title}>
                      {t.title}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      Excluída por {who}{" "}
                      {formatDistanceToNow(deletedAt, { locale: ptBR, addSuffix: true })}
                      {" · "}
                      <span className={daysLeft <= 2 ? "text-red-600 dark:text-red-400" : ""}>
                        {daysLeft === 0
                          ? "apagada hoje"
                          : `apagada em ${daysLeft} ${daysLeft === 1 ? "dia" : "dias"}`}
                      </span>
                    </p>
                    <div className="mt-1.5">
                      <TaskStatusBadge status={t.status as TaskStatus} size="sm" />
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy}
                      onClick={() => restoreMut.mutate({ id: t.id })}
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                      Restaurar
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      title="Excluir de vez"
                      aria-label="Excluir de vez"
                      disabled={busy}
                      onClick={() => {
                        if (confirm(`Excluir "${t.title}" de vez? Não dá para desfazer.`)) {
                          purgeMut.mutate({ id: t.id });
                        }
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
