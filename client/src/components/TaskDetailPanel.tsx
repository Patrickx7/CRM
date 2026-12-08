import { useEffect, useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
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
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  uploadFile,
  useSignedUrl,
  isAllowedUpload,
  attachmentType,
  UPLOAD_ACCEPT,
} from "@/lib/uploads";
import { canEditTask, canDeleteTask } from "@/lib/taskPermissions";
import { TASK_TRASH_DAYS } from "@shared/const";
import { toast } from "sonner";
import { format, isToday, isYesterday } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Calendar,
  Check,
  ChevronsUpDown,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Loader2,
  Paperclip,
  Send,
  Trash2,
  User as UserIcon,
  X,
} from "lucide-react";
import {
  TaskStatusBadge,
  TASK_STATUS_OPTIONS,
  type TaskStatus,
  taskStatusLabel,
} from "./TaskStatusBadge";
import {
  TaskPriorityBadge,
  TASK_PRIORITY_OPTIONS,
  type TaskPriority,
  taskPriorityLabel,
} from "./TaskPriorityBadge";

// ─── Tipos auxiliares ────────────────────────────────────────────────────────

type Attachment = { url: string; name: string; type: "image" | "pdf" | "file" };

function formatWhen(date: Date | string): string {
  const d = new Date(date);
  if (isToday(d)) return `Hoje · ${format(d, "HH:mm")}`;
  if (isYesterday(d)) return `Ontem · ${format(d, "HH:mm")}`;
  return format(d, "d 'de' MMM yyyy 'às' HH:mm", { locale: ptBR });
}

// ─── Anexo (renderização e chip) ─────────────────────────────────────────────

function AttachmentChip({
  attachment,
  onRemove,
}: {
  attachment: Attachment;
  onRemove?: () => void;
}) {
  const Icon = attachment.type === "image" ? ImageIcon : FileText;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-xs text-foreground max-w-[180px]">
      <Icon className="h-3 w-3 shrink-0" />
      <span className="truncate">{attachment.name}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="text-muted-foreground hover:text-destructive"
          aria-label="Remover anexo"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </span>
  );
}

function AttachmentView({ attachment }: { attachment: Attachment }) {
  const { url, isLoading } = useSignedUrl(attachment.url);
  if (attachment.type === "image") {
    return (
      <a
        href={url ?? "#"}
        target="_blank"
        rel="noreferrer"
        onClick={(e) => {
          if (!url) e.preventDefault();
        }}
        className="block rounded-lg overflow-hidden border border-border bg-muted hover:opacity-90 transition-opacity"
        aria-busy={isLoading}
      >
        {url ? (
          <img
            src={url}
            alt={attachment.name}
            className="w-full h-auto max-h-72 object-contain bg-white"
            loading="lazy"
          />
        ) : (
          <div className="w-full h-40 bg-muted animate-pulse" />
        )}
      </a>
    );
  }
  return (
    <a
      href={url ?? "#"}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => {
        if (!url) e.preventDefault();
      }}
      className="inline-flex items-center gap-2 rounded-lg border border-border bg-card hover:bg-muted/50 px-3 py-2 text-sm transition-colors"
      aria-busy={isLoading}
    >
      <FileText className="h-4 w-4 text-red-500" />
      <span className="font-medium text-foreground truncate max-w-[220px]">{attachment.name}</span>
      <ExternalLink className="h-3 w-3 text-muted-foreground" />
    </a>
  );
}

async function uploadAttachment(file: File): Promise<Attachment> {
  const { filename } = await uploadFile(file);
  return {
    url: filename,
    name: file.name,
    type: attachmentType(file),
  };
}

// ─── Combobox de membros da equipe ───────────────────────────────────────────

function AssigneeCombobox({
  value,
  members,
  onChange,
  disabled = false,
}: {
  value: string[];
  members: { id: string; name: string | null; email: string }[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const display = (m: { name: string | null; email: string }) =>
    (m.name?.trim() || m.email.split("@")[0]) ?? m.email;
  const selected = members.filter((m) => value.includes(m.id));
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  // modal: dentro do Sheet, o scroll-lock do Radix bloqueia a rodinha do
  // mouse no popover sem isso (portal fica fora do conteúdo do painel).
  return (
    <Popover open={open} onOpenChange={(o) => !disabled && setOpen(o)} modal>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={disabled}
          className="w-full justify-between font-normal h-auto min-h-9 py-1.5"
        >
          <span className="flex flex-wrap gap-1 text-left">
            {selected.length === 0 ? (
              <span className="text-muted-foreground">Sem responsável</span>
            ) : (
              selected.map((m) => (
                <Badge key={m.id} variant="secondary" className="font-normal">
                  {display(m)}
                </Badge>
              ))
            )}
          </span>
          <ChevronsUpDown className="h-3.5 w-3.5 opacity-50 shrink-0 ml-2 self-start mt-0.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-0 w-[--radix-popover-trigger-width]" align="start">
        <Command>
          <CommandInput placeholder="Buscar pessoa..." />
          <CommandList className="max-h-72">
            <CommandEmpty>Nenhuma pessoa encontrada.</CommandEmpty>
            {members.map((m) => {
              const isSelected = value.includes(m.id);
              return (
                <CommandItem
                  key={m.id}
                  value={`${m.name ?? ""} ${m.email}`}
                  onSelect={() => toggle(m.id)}
                  className="flex items-center gap-2"
                >
                  <Checkbox checked={isSelected} className="pointer-events-none" />
                  <div className="min-w-0">
                    <div className="text-sm truncate">{display(m)}</div>
                    {m.name && (
                      <div className="text-xs text-muted-foreground truncate">{m.email}</div>
                    )}
                  </div>
                </CommandItem>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// ─── Aba "Atividade" (history + comments unificados) ─────────────────────────

type ActivityItem =
  | { kind: "history"; id: number; createdAt: Date; actorId: string | null; event: string; payload: Record<string, unknown> }
  | { kind: "comment"; id: number; createdAt: Date; createdBy: string; body: string; attachments: Attachment[] };

function describeHistory(event: string, payload: Record<string, unknown>): string {
  const from = payload.from as string | null | undefined;
  const to = payload.to as string | null | undefined;
  switch (event) {
    case "created":
      return "criou esta tarefa";
    case "status_changed":
      return `mudou status de "${labelStatus(from)}" para "${labelStatus(to)}"`;
    case "priority_changed":
      return `mudou prioridade de "${labelPriority(from)}" para "${labelPriority(to)}"`;
    case "assigned":
      return to ? "atribuiu a tarefa" : "removeu o responsável";
    case "due_date_changed":
      return to ? "definiu prazo" : "removeu o prazo";
    case "attachment_added":
      return "adicionou anexo";
    case "comment_added":
      return "comentou";
    case "deleted":
      return "moveu para a lixeira";
    case "restored":
      return "restaurou da lixeira";
    case "due_reminder_sent": {
      // `reminderCount`/`firstReminderAt` são montados no ActivityTab, que
      // junta todos os lembretes diários numa linha só.
      const count = (payload.reminderCount as number | undefined) ?? 1;
      const first = payload.firstReminderAt as Date | undefined;
      if (count <= 1 || !first) return "enviou lembrete de prazo";
      return `enviou lembrete de prazo (${count} lembretes desde ${format(first, "dd/MM", { locale: ptBR })})`;
    }
    default:
      return event;
  }
}

function labelStatus(v: string | null | undefined): string {
  if (!v) return "—";
  return taskStatusLabel(v as TaskStatus);
}
function labelPriority(v: string | null | undefined): string {
  if (!v) return "—";
  return taskPriorityLabel(v as TaskPriority);
}

function TaskActivity({
  taskId,
  profilesById,
  currentUserId,
}: {
  taskId: number;
  profilesById: Map<string, string>;
  currentUserId: string | null;
}) {
  const utils = trpc.useUtils();
  const historyQuery = trpc.taskHistory.listByTask.useQuery({ taskId });
  const commentsQuery = trpc.taskComments.listByTask.useQuery({ taskId });
  const createComment = trpc.taskComments.create.useMutation({
    onSuccess: () => {
      utils.taskComments.listByTask.invalidate({ taskId });
      utils.taskHistory.listByTask.invalidate({ taskId });
    },
  });
  const removeComment = trpc.taskComments.delete.useMutation({
    onSuccess: () => utils.taskComments.listByTask.invalidate({ taskId }),
  });

  const [body, setBody] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const items: ActivityItem[] = useMemo(() => {
    const out: ActivityItem[] = [];
    const history = historyQuery.data ?? [];
    // Lembrete de prazo: o cron grava um por dia enquanto a tarefa estiver
    // atrasada. Mostra só o mais recente, com a contagem e a data do primeiro.
    const reminders = history
      .filter((h) => h.event === "due_reminder_sent")
      .map((h) => ({ id: h.id, at: new Date(h.createdAt) }))
      .sort((a, b) => a.at.getTime() - b.at.getTime());
    const lastReminderId = reminders[reminders.length - 1]?.id;
    for (const h of history) {
      // Pula "comment_added" — vamos renderizar o comentário em si, não o evento duplicado.
      if (h.event === "comment_added") continue;
      if (h.event === "due_reminder_sent") {
        if (h.id !== lastReminderId) continue;
        out.push({
          kind: "history",
          id: h.id,
          createdAt: new Date(h.createdAt),
          actorId: h.actorId,
          event: h.event,
          payload: { reminderCount: reminders.length, firstReminderAt: reminders[0].at },
        });
        continue;
      }
      out.push({
        kind: "history",
        id: h.id,
        createdAt: new Date(h.createdAt),
        actorId: h.actorId,
        event: h.event,
        payload: h.payload as Record<string, unknown>,
      });
    }
    for (const c of commentsQuery.data ?? []) {
      out.push({
        kind: "comment",
        id: c.id,
        createdAt: new Date(c.createdAt),
        createdBy: c.createdBy,
        body: c.body,
        attachments: (c.attachments ?? []) as Attachment[],
      });
    }
    out.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    return out;
  }, [historyQuery.data, commentsQuery.data]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      setUploading(true);
      const uploaded: Attachment[] = [];
      for (const file of Array.from(files)) {
        if (!isAllowedUpload(file)) {
          toast.error(`${file.name} não é imagem, PDF ou Word — ignorado.`);
          continue;
        }
        uploaded.push(await uploadAttachment(file));
      }
      setAttachments((prev) => [...prev, ...uploaded]);
      if (uploaded.length > 0) {
        toast.success(`${uploaded.length} arquivo(s) anexado(s).`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha no upload");
    } finally {
      setUploading(false);
    }
  };

  const handlePublish = async () => {
    if (!body.trim() && attachments.length === 0) {
      toast.error("Escreva um comentário ou anexe um arquivo.");
      return;
    }
    try {
      await createComment.mutateAsync({
        taskId,
        body: body.trim() || "(anexo)",
        attachments,
      });
      setBody("");
      setAttachments([]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao comentar");
    }
  };

  return (
    <section className="space-y-3">
      {/* Form de comentário */}
      <div className="rounded-xl border border-border bg-card p-3 space-y-2">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Adicione um comentário, atualização ou nota interna..."
          rows={2}
          className="resize-none"
        />
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {attachments.map((a, i) => (
              <AttachmentChip
                key={`${a.url}-${i}`}
                attachment={a}
                onRemove={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))}
              />
            ))}
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <Paperclip className="h-3.5 w-3.5 mr-1.5" />
            )}
            Anexar
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept={UPLOAD_ACCEPT}
            multiple
            className="hidden"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <Button
            type="button"
            size="sm"
            disabled={
              createComment.isPending ||
              uploading ||
              (!body.trim() && attachments.length === 0)
            }
            onClick={handlePublish}
          >
            <Send className="h-3.5 w-3.5 mr-1.5" />
            Comentar
          </Button>
        </div>
      </div>

      {/* Feed */}
      {historyQuery.isLoading || commentsQuery.isLoading ? (
        <p className="text-xs text-muted-foreground py-3 text-center">Carregando atividade…</p>
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground py-4 text-center">
          Nenhuma atividade ainda.
        </p>
      ) : (
        <ol className="relative border-l border-border ml-2 space-y-4 pl-4">
          {items.map((it) => {
            const author =
              it.kind === "history"
                ? it.actorId
                  ? profilesById.get(it.actorId) ?? "Usuário"
                  : "Sistema"
                : profilesById.get(it.createdBy) ?? "Usuário";
            return (
              <li key={`${it.kind}-${it.id}`} className="relative">
                <span
                  className={`absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-background ${
                    it.kind === "comment" ? "bg-primary" : "bg-muted-foreground/50"
                  }`}
                />
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="text-muted-foreground">
                    <span className="font-medium text-foreground">{author}</span>
                    {it.kind === "history" && (
                      <span> {describeHistory(it.event, it.payload)}</span>
                    )}
                    <span> · {formatWhen(it.createdAt)}</span>
                  </div>
                  {it.kind === "comment" &&
                    currentUserId !== null &&
                    it.createdBy === currentUserId && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground hover:text-destructive"
                        onClick={() => removeComment.mutate({ id: it.id })}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                </div>
                {it.kind === "comment" && it.body && it.body !== "(anexo)" && (
                  <p className="mt-1 text-sm text-foreground whitespace-pre-wrap">{it.body}</p>
                )}
                {it.kind === "comment" && it.attachments.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {it.attachments.map((a, i) => (
                      <AttachmentView key={`${a.url}-${i}`} attachment={a} />
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

// ─── Painel principal ────────────────────────────────────────────────────────

export type TaskLite = {
  id: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: Date | null;
  assignedTo: string | null;
  createdBy: string;
  dealId: number | null;
  attachments: Attachment[];
  createdAt: Date;
};

export function TaskDetailPanel({
  task,
  open,
  onClose,
  profilesById,
  currentUserId,
  currentUserRole,
  deals,
}: {
  task: TaskLite | null;
  open: boolean;
  onClose: () => void;
  profilesById: Map<string, string>;
  currentUserId: string | null;
  currentUserRole: string | null;
  deals: { id: number; title: string }[];
}) {
  const utils = trpc.useUtils();
  const updateMut = trpc.tasks.update.useMutation({
    onSuccess: () => {
      utils.tasks.list.invalidate();
      utils.tasks.countByDeal.invalidate();
      utils.tasks.assigneesByTasks.invalidate();
      if (task) utils.taskHistory.listByTask.invalidate({ taskId: task.id });
    },
  });
  const restoreMut = trpc.tasks.restore.useMutation({
    onSuccess: () => {
      utils.tasks.list.invalidate();
      utils.tasks.countByDeal.invalidate();
      utils.tasks.trash.invalidate();
      toast.success("Tarefa restaurada.");
    },
    onError: (e) => toast.error(e.message || "Não foi possível restaurar a tarefa."),
  });
  const deleteMut = trpc.tasks.delete.useMutation({
    onSuccess: (_r, { id }) => {
      utils.tasks.list.invalidate();
      utils.tasks.countByDeal.invalidate();
      utils.tasks.trash.invalidate();
      onClose();
      toast.success(`Tarefa movida para a lixeira. Fica lá por ${TASK_TRASH_DAYS} dias.`, {
        action: { label: "Desfazer", onClick: () => restoreMut.mutate({ id }) },
      });
    },
    onError: (e) => toast.error(e.message || "Não foi possível excluir a tarefa."),
  });
  const { data: members } = trpc.team.members.useQuery();
  const { data: assigneeRows } = trpc.tasks.assigneesByTasks.useQuery(
    { taskIds: task ? [task.id] : [] },
    { enabled: !!task },
  );
  const assigneeIds = useMemo(() => {
    const ids = (assigneeRows ?? [])
      .filter((r) => task && r.taskId === task.id)
      .map((r) => r.userId);
    if (ids.length > 0) return ids;
    return task?.assignedTo ? [task.assignedTo] : [];
  }, [assigneeRows, task?.id, task?.assignedTo]);

  // Estados locais (edição inline) — só persiste no blur/change.
  const [title, setTitle] = useState(task?.title ?? "");
  const [description, setDescription] = useState(task?.description ?? "");
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTitle(task?.title ?? "");
    setDescription(task?.description ?? "");
  }, [task?.id, task?.title, task?.description]);

  if (!task) return null;

  const creatorName = profilesById.get(task.createdBy) ?? "—";
  const dealTitle = task.dealId ? deals.find((d) => d.id === task.dealId)?.title : null;
  const canEdit = canEditTask(task, currentUserId, currentUserRole);
  const canDelete = canDeleteTask(task, currentUserId, currentUserRole);

  const commit = (data: Parameters<typeof updateMut.mutate>[0]) => {
    if (!canEdit) {
      toast.error("Você não tem permissão para editar esta tarefa.");
      return;
    }
    updateMut.mutate(data);
  };

  const handleAddAttachment = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      setUploading(true);
      const uploaded: Attachment[] = [];
      for (const file of Array.from(files)) {
        if (!isAllowedUpload(file)) {
          toast.error(`${file.name} não é imagem, PDF ou Word — ignorado.`);
          continue;
        }
        uploaded.push(await uploadAttachment(file));
      }
      if (uploaded.length > 0) {
        const next = [...task.attachments, ...uploaded];
        commit({ id: task.id, attachments: next });
        toast.success(`${uploaded.length} arquivo(s) anexado(s).`);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha no upload");
    } finally {
      setUploading(false);
    }
  };

  const removeAttachment = (idx: number) => {
    const next = task.attachments.filter((_, i) => i !== idx);
    commit({ id: task.id, attachments: next });
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-2xl p-0 flex flex-col gap-0 h-full overflow-hidden"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{task.title}</SheetTitle>
          <SheetDescription>Detalhes da tarefa</SheetDescription>
        </SheetHeader>

        {/* Cabeçalho */}
        <div className="shrink-0 bg-background border-b border-border px-6 pt-6 pb-4 space-y-3 relative z-10">
          <div className="flex items-start gap-3">
            <div className="flex-1 min-w-0">
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                onBlur={() => {
                  if (title.trim() && title !== task.title) {
                    commit({ id: task.id, title: title.trim() });
                  } else if (!title.trim()) {
                    setTitle(task.title);
                  }
                }}
                readOnly={!canEdit}
                className={`text-xl font-bold border-0 px-0 h-auto py-1 shadow-none focus-visible:ring-0 ${
                  !canEdit ? "cursor-default" : ""
                }`}
                placeholder="Título da tarefa"
              />
            </div>
            {canDelete && (
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground hover:text-destructive"
                title="Mover para a lixeira"
                aria-label="Mover para a lixeira"
                onClick={() => {
                  if (
                    confirm(
                      `Mover esta tarefa para a lixeira? Dá para restaurar em até ${TASK_TRASH_DAYS} dias.`,
                    )
                  ) {
                    deleteMut.mutate({ id: task.id });
                  }
                }}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
            {/* Fechar fica no canto, longe da lixeira (o X padrão do Sheet
                fica escondido atrás deste cabeçalho). */}
            <div className="flex items-center gap-1">
              {canDelete && <span className="mx-1 h-5 w-px bg-border" aria-hidden />}
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground hover:text-foreground"
                title="Fechar"
                aria-label="Fechar"
                onClick={onClose}
              >
                <X className="h-5 w-5" />
              </Button>
            </div>
          </div>
          {!canEdit && (
            <div className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              Você está vendo essa tarefa em modo leitura. Apenas o criador ou o responsável podem editar.
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <TaskStatusBadge status={task.status} />
            <TaskPriorityBadge priority={task.priority} />
            {dealTitle && (
              <span className="inline-flex items-center rounded-md bg-violet-500/15 text-violet-600 dark:text-violet-300 ring-1 ring-violet-500/20 px-2 py-0.5 text-xs font-medium">
                {dealTitle}
              </span>
            )}
          </div>
        </div>

        {/* Conteúdo rolável */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="px-6 py-5 space-y-6">
            {/* Linha de propriedades editáveis */}
            <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Status</Label>
                <Select
                  value={task.status}
                  onValueChange={(v) => commit({ id: task.id, status: v as TaskStatus })}
                  disabled={!canEdit}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_STATUS_OPTIONS.map((s) => (
                      <SelectItem key={s} value={s}>{taskStatusLabel(s)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Prioridade</Label>
                <Select
                  value={task.priority}
                  onValueChange={(v) => commit({ id: task.id, priority: v as TaskPriority })}
                  disabled={!canEdit}
                >
                  <SelectTrigger className="h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TASK_PRIORITY_OPTIONS.map((p) => (
                      <SelectItem key={p} value={p}>{taskPriorityLabel(p)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Responsáveis</Label>
                <AssigneeCombobox
                  value={assigneeIds}
                  members={members ?? []}
                  onChange={(ids) => commit({ id: task.id, assignedTo: ids })}
                  disabled={!canEdit}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">Prazo</Label>
                <Input
                  type="date"
                  value={task.dueDate ? format(new Date(task.dueDate), "yyyy-MM-dd") : ""}
                  onChange={(e) => {
                    const v = e.target.value;
                    commit({
                      id: task.id,
                      dueDate: v ? new Date(v + "T12:00:00") : null,
                    });
                  }}
                  disabled={!canEdit}
                  className="h-9"
                />
              </div>
            </section>

            {/* Descrição */}
            <section className="space-y-1.5">
              <Label className="text-xs uppercase tracking-wider text-muted-foreground">Descrição</Label>
              <Textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                onBlur={() => {
                  if (description !== (task.description ?? "")) {
                    commit({ id: task.id, description: description || null });
                  }
                }}
                readOnly={!canEdit}
                placeholder="Detalhe o que precisa ser feito, contexto, critérios de aceitação..."
                rows={4}
                className="resize-none"
              />
            </section>

            {/* Anexos */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs uppercase tracking-wider text-muted-foreground">
                  Anexos {task.attachments.length > 0 && `(${task.attachments.length})`}
                </Label>
                {canEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploading}
                    onClick={() => fileRef.current?.click()}
                  >
                    {uploading ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Paperclip className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Adicionar
                  </Button>
                )}
                <input
                  ref={fileRef}
                  type="file"
                  accept={UPLOAD_ACCEPT}
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    handleAddAttachment(e.target.files);
                    e.target.value = "";
                  }}
                />
              </div>
              {task.attachments.length === 0 ? (
                <p className="text-xs text-muted-foreground">Sem anexos.</p>
              ) : (
                <div className="space-y-2">
                  {task.attachments.map((a, i) => (
                    <div key={`${a.url}-${i}`} className="flex items-start gap-2">
                      <div className="flex-1 min-w-0">
                        <AttachmentView attachment={a} />
                      </div>
                      {canEdit && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 shrink-0 text-muted-foreground hover:text-destructive"
                          onClick={() => removeAttachment(i)}
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Info */}
            <section className="rounded-xl border border-border bg-card divide-y divide-border">
              <div className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <UserIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span className="text-xs text-muted-foreground">Criado por</span>
                <span className="ml-auto font-medium text-foreground truncate">{creatorName}</span>
              </div>
              <div className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <Calendar className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span className="text-xs text-muted-foreground">Criado em</span>
                <span className="ml-auto font-medium text-foreground">
                  {format(new Date(task.createdAt), "d 'de' MMM yyyy", { locale: ptBR })}
                </span>
              </div>
            </section>

            {/* Atividade */}
            <section className="space-y-2">
              <h3 className="text-sm font-semibold text-foreground">Atividade</h3>
              <TaskActivity
                taskId={task.id}
                profilesById={profilesById}
                currentUserId={currentUserId}
              />
            </section>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
