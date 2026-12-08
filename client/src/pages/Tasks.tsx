import { useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import {
  TaskStatusBadge,
  TASK_STATUS_OPTIONS,
  type TaskStatus,
  taskStatusLabel,
} from "@/components/TaskStatusBadge";
import {
  TaskPriorityBadge,
  TASK_PRIORITY_OPTIONS,
  type TaskPriority,
  taskPriorityBorderClass,
  taskPriorityLabel,
} from "@/components/TaskPriorityBadge";
import { TaskDetailPanel, type TaskLite } from "@/components/TaskDetailPanel";
import { TaskTrashDialog } from "@/components/TaskTrashDialog";
import { SignedImg } from "@/components/SignedImg";
import { uploadFile } from "@/lib/uploads";
import { canEditTask } from "@/lib/taskPermissions";
import { toast } from "sonner";
import {
  Calendar,
  Paperclip,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
  Search,
  Inbox,
  PanelRightOpen,
  ImagePlus,
  MessageCircle,
  MoreHorizontal,
  Repeat2,
  Send,
  SlidersHorizontal,
  Tag,
  Trash2,
  TrendingUp,
  Loader2,
  X,
  ChevronsUpDown,
  Check,
} from "lucide-react";
import {
  differenceInCalendarDays,
  format,
  formatDistanceToNow,
  isBefore,
  isToday,
  isTomorrow,
  startOfDay,
} from "date-fns";
import { ptBR } from "date-fns/locale";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function initialsOf(name: string | null | undefined, email: string | null | undefined): string {
  const src = name?.trim() || email?.split("@")[0] || "??";
  const parts = src.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const AVATAR_GRADIENTS = [
  "from-violet-500 to-purple-600",
  "from-orange-500 to-amber-600",
  "from-emerald-500 to-green-600",
  "from-sky-500 to-blue-600",
  "from-pink-500 to-rose-600",
  "from-indigo-500 to-blue-700",
  "from-teal-500 to-cyan-600",
  "from-fuchsia-500 to-purple-700",
];

function gradientFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return AVATAR_GRADIENTS[h % AVATAR_GRADIENTS.length];
}

type Member = { id: string; name: string | null; email: string; role?: string | null };

/** Rótulo do papel exibido ao lado do nome no cabeçalho do post. */
function roleLabel(role: string | null | undefined): string {
  if (role === "master") return "Master";
  if (role === "admin") return "Administração";
  return "Equipe";
}

function firstNameOf(m: Member): string {
  return (m.name?.trim() || m.email.split("@")[0]).split(/\s+/)[0];
}

// ─── Multiselect de responsáveis ─────────────────────────────────────────────

function MemberMultiSelect({
  value,
  onChange,
  members,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  members: { id: string; name: string | null; email: string }[];
}) {
  const [open, setOpen] = useState(false);
  const label = (m: { name: string | null; email: string }) =>
    m.name?.trim() || m.email.split("@")[0];
  const selected = members.filter((m) => value.includes(m.id));
  const toggle = (id: string) =>
    onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  // modal: sem isso, dentro de um Dialog o scroll-lock do Radix engole a
  // rodinha do mouse no popover (portal fica fora do conteúdo do modal).
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal h-auto min-h-10 py-2"
        >
          <span className="flex flex-wrap gap-1 text-left">
            {selected.length === 0 ? (
              <span className="text-muted-foreground">Sem responsável</span>
            ) : (
              selected.map((m) => (
                <Badge key={m.id} variant="secondary" className="font-normal">
                  {label(m)}
                </Badge>
              ))
            )}
          </span>
          <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0 ml-2 self-start mt-0.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-0 w-[--radix-popover-trigger-width]" align="start">
        <Command>
          <CommandInput placeholder="Buscar pessoa..." />
          <CommandList className="max-h-60">
            <CommandEmpty>Ninguém encontrado.</CommandEmpty>
            {members.map((m) => {
              const isSel = value.includes(m.id);
              return (
                <CommandItem
                  key={m.id}
                  value={`${m.name ?? ""} ${m.email}`}
                  onSelect={() => toggle(m.id)}
                  className="flex items-center gap-2"
                >
                  <Checkbox checked={isSel} className="pointer-events-none" />
                  <span className="truncate">{label(m)}</span>
                </CommandItem>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// ─── Seletor de projeto com busca ────────────────────────────────────────────
// Combobox (Popover + Command) para o campo "Projeto vinculado": com muitos
// projetos, rolar a lista era lento — agora dá pra buscar pela instituição.

function DealCombobox({
  value,
  onChange,
  deals,
}: {
  value: string;
  onChange: (next: string) => void;
  deals: { id: number; title: string }[];
}) {
  const [open, setOpen] = useState(false);
  const selected = deals.find((d) => String(d.id) === value);

  // modal: idem MemberMultiSelect — garante scroll com a rodinha no Dialog.
  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal h-10"
        >
          <span className={`truncate text-left ${selected ? "" : "text-muted-foreground"}`}>
            {selected ? selected.title : "Nenhum"}
          </span>
          <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0 ml-2" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-0 w-[--radix-popover-trigger-width]" align="start">
        <Command>
          <CommandInput placeholder="Buscar projeto..." />
          <CommandList className="max-h-60">
            <CommandEmpty>Nenhum projeto encontrado.</CommandEmpty>
            <CommandItem
              value="__none__ Nenhum"
              onSelect={() => {
                onChange("");
                setOpen(false);
              }}
              className="flex items-center gap-2"
            >
              <Check className={`h-4 w-4 shrink-0 ${value ? "opacity-0" : "opacity-100"}`} />
              <span className="text-muted-foreground italic">Nenhum</span>
            </CommandItem>
            {deals.map((d) => {
              const isSel = String(d.id) === value;
              return (
                <CommandItem
                  key={d.id}
                  value={`${d.title} ${d.id}`}
                  onSelect={() => {
                    onChange(String(d.id));
                    setOpen(false);
                  }}
                  className="flex items-center gap-2"
                >
                  <Check className={`h-4 w-4 shrink-0 ${isSel ? "opacity-100" : "opacity-0"}`} />
                  <span className="truncate">{d.title}</span>
                </CommandItem>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// ─── Modal de criação rápida ─────────────────────────────────────────────────

type TaskForm = {
  title: string;
  description: string;
  dueDate: string;
  dealId: string;
  assignedTo: string[];
  priority: TaskPriority;
};

const EMPTY_FORM: TaskForm = {
  title: "",
  description: "",
  dueDate: "",
  dealId: "",
  assignedTo: [],
  priority: "media",
};

function NewTaskModal({
  open,
  onClose,
  defaultDealId,
  deals,
  members,
}: {
  open: boolean;
  onClose: () => void;
  defaultDealId?: number;
  deals: { id: number; title: string }[];
  members: { id: string; name: string | null; email: string }[];
}) {
  const [form, setForm] = useState<TaskForm>({
    ...EMPTY_FORM,
    dealId: defaultDealId ? String(defaultDealId) : "",
  });
  // Imagem da publicação (opcional): sobe pro bucket privado no submit e
  // entra como primeiro anexo — o feed exibe como foto do "post".
  const [image, setImage] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const imagePreview = useMemo(
    () => (image ? URL.createObjectURL(image) : null),
    [image],
  );
  const utils = trpc.useUtils();

  const create = trpc.tasks.create.useMutation({
    onSuccess: () => {
      utils.tasks.list.invalidate();
      utils.tasks.countByDeal.invalidate();
      toast.success("Tarefa criada.");
      setForm({ ...EMPTY_FORM, dealId: defaultDealId ? String(defaultDealId) : "" });
      setImage(null);
      onClose();
    },
    onError: (e) => toast.error(e.message || "Erro ao criar tarefa."),
  });

  const set = <K extends keyof TaskForm>(key: K) => (v: TaskForm[K]) =>
    setForm((f) => ({ ...f, [key]: v }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) {
      toast.error("Informe o título.");
      return;
    }
    let attachments: { url: string; name: string; type: "image" }[] = [];
    if (image) {
      try {
        setUploading(true);
        const { filename } = await uploadFile(image);
        attachments = [{ url: filename, name: image.name, type: "image" }];
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Falha ao enviar a imagem.");
        return;
      } finally {
        setUploading(false);
      }
    }
    create.mutate({
      title: form.title.trim(),
      description: form.description.trim() || undefined,
      dueDate: form.dueDate ? new Date(form.dueDate + "T12:00:00") : undefined,
      dealId: form.dealId ? parseInt(form.dealId) : undefined,
      assignedTo: form.assignedTo,
      priority: form.priority,
      attachments,
    });
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nova tarefa</DialogTitle>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label>Título *</Label>
            <Input
              placeholder="Ex.: Preparar apresentação"
              value={form.title}
              onChange={(e) => set("title")(e.target.value)}
              autoFocus
            />
          </div>
          <div className="space-y-1.5">
            <Label>Descrição</Label>
            <Textarea
              placeholder="Contexto, critérios de aceitação..."
              rows={3}
              value={form.description}
              onChange={(e) => set("description")(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Imagem da publicação (opcional)</Label>
            {image && imagePreview ? (
              <div className="relative overflow-hidden rounded-lg border border-border">
                <img src={imagePreview} alt="" className="w-full max-h-40 object-cover" />
                <button
                  type="button"
                  onClick={() => setImage(null)}
                  className="absolute top-2 right-2 rounded-full bg-black/60 p-1 text-white hover:bg-black/80"
                  aria-label="Remover imagem"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => imageInputRef.current?.click()}
              >
                <ImagePlus className="h-4 w-4 mr-2" />
                Escolher imagem
              </Button>
            )}
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                if (!f.type.startsWith("image/")) {
                  toast.error("Escolha um arquivo de imagem.");
                  return;
                }
                setImage(f);
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Prioridade</Label>
              <Select value={form.priority} onValueChange={(v) => set("priority")(v as TaskPriority)}>
                <SelectTrigger>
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
              <Label>Prazo</Label>
              <Input type="date" value={form.dueDate} onChange={(e) => set("dueDate")(e.target.value)} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Responsáveis</Label>
            <MemberMultiSelect
              value={form.assignedTo}
              onChange={set("assignedTo")}
              members={members}
            />
            <p className="text-[11px] text-muted-foreground">
              Você pode atribuir a mais de uma pessoa.
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>Projeto vinculado (opcional)</Label>
            <DealCombobox value={form.dealId} onChange={set("dealId")} deals={deals} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={create.isPending || uploading}>
              {uploading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {uploading ? "Enviando imagem..." : "Criar tarefa"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Tipos ───────────────────────────────────────────────────────────────────

type RawTask = {
  id: number;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: Date | null;
  assignedTo: string | null;
  createdBy: string;
  dealId: number | null;
  attachments: { url: string; name: string; type: "image" | "pdf" | "file" }[];
  createdAt: Date;
};

type FeedGroup = "atrasadas" | "hoje" | "semana" | "proximas" | "sem_prazo" | "concluidas";

const GROUP_ORDER: FeedGroup[] = [
  "atrasadas",
  "hoje",
  "semana",
  "proximas",
  "sem_prazo",
  "concluidas",
];

const GROUP_META: Record<FeedGroup, { label: string; cls: string }> = {
  atrasadas: { label: "Atrasadas", cls: "text-red-500" },
  hoje: { label: "Vencem hoje", cls: "text-warning" },
  semana: { label: "Próximos 7 dias", cls: "text-foreground" },
  proximas: { label: "Mais adiante", cls: "text-foreground" },
  sem_prazo: { label: "Sem prazo", cls: "text-muted-foreground" },
  concluidas: { label: "Concluídas", cls: "text-emerald-500" },
};

function groupOf(t: RawTask): FeedGroup {
  if (t.status === "concluida") return "concluidas";
  if (!t.dueDate) return "sem_prazo";
  const today = startOfDay(new Date());
  const due = startOfDay(t.dueDate);
  if (isBefore(due, today)) return "atrasadas";
  const diff = differenceInCalendarDays(due, today);
  if (diff === 0) return "hoje";
  if (diff <= 7) return "semana";
  return "proximas";
}

const PRIORITY_WEIGHT: Record<TaskPriority, number> = {
  urgente: 0,
  alta: 1,
  media: 2,
  baixa: 3,
};

/** Texto humano do prazo: "Atrasada há 3 dias", "Vence hoje", "Vence 12 ago". */
function dueLabel(t: RawTask): { text: string; overdue: boolean } | null {
  if (!t.dueDate) return null;
  const due = new Date(t.dueDate);
  if (t.status !== "concluida") {
    const today = startOfDay(new Date());
    const dueDay = startOfDay(due);
    if (isBefore(dueDay, today)) {
      const dias = differenceInCalendarDays(today, dueDay);
      return { text: `Atrasada há ${dias} dia${dias > 1 ? "s" : ""}`, overdue: true };
    }
    if (isToday(due)) return { text: "Vence hoje", overdue: false };
    if (isTomorrow(due)) return { text: "Vence amanhã", overdue: false };
  }
  return { text: `Vence ${format(due, "d MMM", { locale: ptBR })}`, overdue: false };
}

// ─── Comentários inline do cartão ────────────────────────────────────────────
// Carregados só quando a seção é aberta (lazy) — o feed não paga o custo.

function CardComments({
  taskId,
  profilesById,
}: {
  taskId: number;
  profilesById: Map<string, string>;
}) {
  const [body, setBody] = useState("");
  const utils = trpc.useUtils();
  const commentsQuery = trpc.taskComments.listByTask.useQuery({ taskId });
  const createMut = trpc.taskComments.create.useMutation({
    onSuccess: () => {
      setBody("");
      utils.taskComments.listByTask.invalidate({ taskId });
      utils.taskComments.countByTasks.invalidate();
      // Comentar conta como visualizada (servidor marca) — atualiza o "visto".
      utils.tasks.viewsByTasks.invalidate();
    },
    onError: (e) => toast.error(e.message || "Erro ao comentar."),
  });

  // listByTask devolve do mais novo pro mais velho; no feed lemos cronológico.
  const comments = [...(commentsQuery.data ?? [])].reverse();

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    createMut.mutate({ taskId, body: body.trim() });
  };

  return (
    <div className="border-t border-border/60 px-5 py-3 space-y-3">
      {commentsQuery.isLoading ? (
        <div className="h-10 rounded-lg bg-muted/50 animate-pulse" />
      ) : comments.length === 0 ? (
        <p className="text-xs text-muted-foreground">Seja o primeiro a comentar.</p>
      ) : (
        comments.map((c) => {
          const nome = profilesById.get(c.createdBy) ?? "Usuário";
          return (
            <div key={c.id} className="flex items-start gap-2.5">
              <span
                className={`h-7 w-7 shrink-0 rounded-full flex items-center justify-center text-[10px] font-semibold text-white bg-gradient-to-br ${gradientFor(c.createdBy)}`}
              >
                {initialsOf(nome, null)}
              </span>
              <div className="min-w-0 flex-1 rounded-lg bg-muted/50 px-3 py-2">
                <p className="text-xs font-semibold text-foreground">
                  {nome}
                  <span className="ml-1.5 font-normal text-muted-foreground">
                    {formatDistanceToNow(new Date(c.createdAt), {
                      locale: ptBR,
                      addSuffix: true,
                    })}
                  </span>
                </p>
                <p className="mt-0.5 text-sm text-foreground whitespace-pre-wrap break-words">
                  {c.body}
                </p>
              </div>
            </div>
          );
        })
      )}
      <form onSubmit={send} className="flex items-center gap-2">
        <Input
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Escreva um comentário..."
          className="h-9"
        />
        <Button
          type="submit"
          size="sm"
          className="h-9 shrink-0"
          disabled={!body.trim() || createMut.isPending}
        >
          {createMut.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
        </Button>
      </form>
    </div>
  );
}

// ─── Cartão do feed ──────────────────────────────────────────────────────────

type Viewer = { userId: string; nome: string };

function FeedCard({
  task,
  members,
  assigneeIds,
  dealTitle,
  canEdit,
  onOpen,
  onSetStatus,
  onDelegate,
  delegating,
  mutating,
  commentCount,
  viewers,
  onMarkViewed,
  profilesById,
}: {
  task: RawTask;
  members: Member[];
  assigneeIds: string[];
  dealTitle: string | null;
  canEdit: boolean;
  onOpen: () => void;
  onSetStatus: (status: TaskStatus) => void;
  onDelegate: (ids: string[]) => void;
  delegating: boolean;
  mutating: boolean;
  commentCount: number;
  viewers: Viewer[];
  onMarkViewed: () => void;
  profilesById: Map<string, string>;
}) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [delegateOpen, setDelegateOpen] = useState(false);
  // Responsáveis: task_assignees (multi) com fallback ao espelho legado.
  const effectiveAssigneeIds =
    assigneeIds.length > 0 ? assigneeIds : task.assignedTo ? [task.assignedTo] : [];
  const assignees = effectiveAssigneeIds
    .map((id) => members.find((m) => m.id === id))
    .filter((m): m is Member => !!m);
  const assigneesLabel =
    assignees.length === 0
      ? "Sem responsável"
      : assignees
          .map((m) => m.name?.trim() || m.email.split("@")[0])
          .join(", ");
  const paraLabel = assignees.map((m) => firstNameOf(m)).join(", ");
  const creator = members.find((m) => m.id === task.createdBy);
  const creatorName = creator?.name?.trim() || creator?.email.split("@")[0] || "Alguém";
  const due = dueLabel(task);
  const done = task.status === "concluida";
  const criadaHa = formatDistanceToNow(task.createdAt, { locale: ptBR, addSuffix: true });
  const postImage = task.attachments.find((a) => a.type === "image");

  const guard = (fn: () => void) => () => {
    if (!canEdit) {
      toast.error("Você não pode alterar esta tarefa. Apenas o criador ou o responsável podem.");
      return;
    }
    fn();
  };

  const toggleAssignee = (id: string) => {
    const next = effectiveAssigneeIds.includes(id)
      ? effectiveAssigneeIds.filter((v) => v !== id)
      : [...effectiveAssigneeIds, id];
    onDelegate(next);
  };

  // "Enviar": copia um resumo pronto da tarefa pra colar no WhatsApp/e-mail.
  const share = async () => {
    const lines = [task.title];
    if (task.description) lines.push("", task.description);
    lines.push(
      "",
      `Status: ${taskStatusLabel(task.status)}`,
      `Prioridade: ${taskPriorityLabel(task.priority)}`,
    );
    if (due) lines.push(due.text);
    if (assignees.length > 0) lines.push(`Responsáveis: ${assigneesLabel}`);
    if (dealTitle) lines.push(`Projeto: ${dealTitle}`);
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("Resumo copiado — cole no WhatsApp ou e-mail.");
    } catch {
      toast.error("Não foi possível copiar o resumo.");
    }
  };

  return (
    <article
      className={`surface-card-flat rounded-xl border-l-4 ${taskPriorityBorderClass(task.priority)} ${
        done ? "opacity-70" : ""
      }`}
    >
      {/* Cabeçalho estilo post: quem criou, quando e para quem */}
      <div className="flex items-start gap-3 px-5 pt-4">
        <span
          className={`h-10 w-10 shrink-0 rounded-full flex items-center justify-center text-xs font-semibold text-white bg-gradient-to-br ${gradientFor(task.createdBy)}`}
          title={creatorName}
        >
          {initialsOf(creator?.name ?? null, creator?.email ?? null)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-foreground truncate">
            <span className="font-semibold">{creatorName}</span>
            <span className="text-muted-foreground"> · {roleLabel(creator?.role)}</span>
          </p>
          <p className="text-xs text-muted-foreground truncate" title={assigneesLabel}>
            criou a tarefa · {criadaHa}
            {assignees.length > 0 && (
              <>
                {" "}· para <span className="font-medium text-foreground">{paraLabel}</span>
              </>
            )}
          </p>
        </div>
        {/* Badge de status clicável: é o único lugar pra trocar o status */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="cursor-pointer rounded-full transition-opacity hover:opacity-75"
              aria-label="Alterar status"
              title="Alterar status"
            >
              <TaskStatusBadge status={task.status} size="sm" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {TASK_STATUS_OPTIONS.map((s) => (
              <DropdownMenuItem
                key={s}
                disabled={s === task.status || mutating}
                onClick={guard(() => onSetStatus(s))}
              >
                {taskStatusLabel(s)}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 -mr-1.5 -mt-0.5 text-muted-foreground"
              aria-label="Mais opções"
            >
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={onOpen}>
              <PanelRightOpen className="h-4 w-4 mr-2" />
              Detalhes
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Corpo: título + descrição (clica pra abrir o detalhe) */}
      <button
        type="button"
        onClick={onOpen}
        className="block w-full text-left px-5 pt-3 pb-1 cursor-pointer group"
      >
        <h3
          className={`text-base font-semibold leading-snug group-hover:text-primary transition-colors ${
            done ? "line-through text-muted-foreground" : "text-foreground"
          }`}
        >
          {task.title}
        </h3>
        {task.description && (
          <p className="mt-1 text-sm text-muted-foreground line-clamp-3">{task.description}</p>
        )}
      </button>

      {/* Foto da publicação (primeiro anexo de imagem) */}
      {postImage && (
        <button type="button" onClick={onOpen} className="block w-full mt-2 cursor-pointer">
          <SignedImg
            filename={postImage.url}
            alt={postImage.name}
            className="w-full max-h-96 object-cover"
          />
        </button>
      )}

      {/* Meta: prioridade, projeto, prazo, anexos */}
      <div className="flex flex-wrap items-center gap-1.5 px-5 pt-2 pb-3">
        <TaskPriorityBadge priority={task.priority} size="sm" />
        {dealTitle && (
          <span className="inline-flex items-center gap-1 rounded-md bg-card text-muted-foreground ring-1 ring-border px-1.5 py-0.5 text-[10px] font-medium max-w-[200px]">
            <Tag className="h-2.5 w-2.5 shrink-0" />
            <span className="truncate">{dealTitle}</span>
          </span>
        )}
        {due && (
          <span
            className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ring-1 ${
              due.overdue
                ? "bg-red-500/15 text-red-600 dark:text-red-300 ring-red-500/20"
                : "bg-muted/70 text-muted-foreground ring-border"
            }`}
          >
            {due.overdue ? <AlertCircle className="h-2.5 w-2.5" /> : <Calendar className="h-2.5 w-2.5" />}
            {due.text}
          </span>
        )}
        {task.attachments.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-md bg-muted/70 text-muted-foreground ring-1 ring-border px-1.5 py-0.5 text-[10px] font-medium">
            <Paperclip className="h-2.5 w-2.5" />
            {task.attachments.length}
          </span>
        )}
      </div>

      {/* Social: quem já viu + contadores, como num feed de rede social */}
      <div className="flex items-center gap-2 px-5 pb-2.5">
        {viewers.length > 0 && (
          <div className="flex -space-x-1.5">
            {viewers.slice(0, 3).map((v) => (
              <span
                key={v.userId}
                title={v.nome}
                className={`h-5 w-5 rounded-full flex items-center justify-center text-[8px] font-semibold text-white bg-gradient-to-br ${gradientFor(v.userId)} ring-2 ring-background`}
              >
                {initialsOf(v.nome, null)}
              </span>
            ))}
            {viewers.length > 3 && (
              <span className="h-5 w-5 rounded-full flex items-center justify-center text-[8px] font-semibold bg-muted text-muted-foreground ring-2 ring-background">
                +{viewers.length - 3}
              </span>
            )}
          </div>
        )}
        <p className="ml-auto text-[11px] text-muted-foreground">
          {commentCount} {commentCount === 1 ? "comentário" : "comentários"} ·{" "}
          {viewers.length} {viewers.length === 1 ? "visualização" : "visualizações"}
        </p>
      </div>

      {/* Barra de ações: Concluir · Comentar · Delegar · Enviar */}
      <div className="grid grid-cols-4 gap-1 border-t border-border/60 px-2 py-1.5">
        {done ? (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            disabled={mutating}
            onClick={guard(() => onSetStatus("pendente"))}
          >
            <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
            Reabrir
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="text-emerald-600 dark:text-emerald-400 hover:text-emerald-600"
            disabled={mutating}
            onClick={guard(() => onSetStatus("concluida"))}
          >
            <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
            Concluir
          </Button>
        )}

        <Button
          variant="ghost"
          size="sm"
          className={commentsOpen ? "text-primary" : "text-muted-foreground"}
          onClick={() => {
            // Abrir os comentários já conta como visualizada.
            if (!commentsOpen) onMarkViewed();
            setCommentsOpen((v) => !v);
          }}
        >
          <MessageCircle className="h-3.5 w-3.5 mr-1.5" />
          Comentar
        </Button>

        <Popover
          open={delegateOpen}
          onOpenChange={(o) => {
            if (o && !canEdit) {
              toast.error(
                "Você não pode alterar esta tarefa. Apenas o criador ou o responsável podem.",
              );
              return;
            }
            setDelegateOpen(o);
          }}
        >
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className={delegateOpen ? "text-primary" : "text-muted-foreground"}
              disabled={delegating}
            >
              <Repeat2 className="h-3.5 w-3.5 mr-1.5" />
              Delegar
            </Button>
          </PopoverTrigger>
          <PopoverContent className="p-0 w-64" align="center">
            <Command>
              <CommandInput placeholder="Delegar para..." />
              <CommandList className="max-h-56">
                <CommandEmpty>Ninguém encontrado.</CommandEmpty>
                {members.map((m) => (
                  <CommandItem
                    key={m.id}
                    value={`${m.name ?? ""} ${m.email}`}
                    onSelect={() => toggleAssignee(m.id)}
                    className="flex items-center gap-2"
                  >
                    <Checkbox
                      checked={effectiveAssigneeIds.includes(m.id)}
                      className="pointer-events-none"
                    />
                    <span className="truncate">{m.name?.trim() || m.email.split("@")[0]}</span>
                  </CommandItem>
                ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={share}>
          <Send className="h-3.5 w-3.5 mr-1.5" />
          Enviar
        </Button>
      </div>

      {/* Comentários inline (carregados só quando abertos) */}
      {commentsOpen && <CardComments taskId={task.id} profilesById={profilesById} />}
    </article>
  );
}

// ─── Composer e sidebar ──────────────────────────────────────────────────────

function ComposerChip({
  icon: Icon,
  label,
  iconCls,
  onClick,
}: {
  icon: React.ElementType;
  label: string;
  iconCls: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
    >
      <Icon className={`h-3.5 w-3.5 ${iconCls}`} />
      {label}
    </button>
  );
}

function RitmoRow({
  label,
  value,
  max,
  barCls,
}: {
  label: string;
  value: number;
  max: number;
  barCls: string;
}) {
  // Barra proporcional ao maior grupo; um mínimo visível quando há itens.
  const pct = value > 0 ? Math.max(6, Math.round((value / max) * 100)) : 0;
  return (
    <div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold text-foreground tabular-nums">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${barCls}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────

type Scope = "all" | "assigned-to-me" | "created-by-me";

export default function Tasks() {
  const { user } = useAuth();
  const [scope, setScope] = useState<Scope>("all");
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | "all">("all");
  const [showDone, setShowDone] = useState(false);
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [openTaskId, setOpenTaskId] = useState<number | null>(null);
  const [trashOpen, setTrashOpen] = useState(false);

  const listInput = {
    scope,
    priority: priorityFilter === "all" ? undefined : priorityFilter,
  } as const;
  const tasksQuery = trpc.tasks.list.useQuery(listInput);
  const { data: members } = trpc.team.members.useQuery();
  const { data: deals } = trpc.deals.list.useQuery({});
  const { data: trashed } = trpc.tasks.trash.useQuery();
  const utils = trpc.useUtils();

  const setStatusMut = trpc.tasks.update.useMutation({
    onMutate: async ({ id, status }) => {
      await utils.tasks.list.cancel();
      const prev = tasksQuery.data;
      // Optimistic update local — o realtime + invalidate confirma depois.
      utils.tasks.list.setData(listInput, (old) =>
        (old ?? []).map((t) => (t.id === id ? { ...t, status: status ?? t.status } : t)),
      );
      return { prev };
    },
    onError: (_e, _v, ctx) => {
      if (ctx?.prev) utils.tasks.list.setData(listInput, ctx.prev);
      toast.error("Não foi possível atualizar a tarefa.");
    },
    onSettled: () => {
      utils.tasks.list.invalidate();
      utils.tasks.countByDeal.invalidate();
      // Interagir conta como visualizada (servidor marca) — atualiza o "visto".
      utils.tasks.viewsByTasks.invalidate();
    },
  });

  // "Delegar" direto do cartão: mesma mutation de update, só os responsáveis.
  const delegateMut = trpc.tasks.update.useMutation({
    onSuccess: () => {
      utils.tasks.list.invalidate();
      utils.tasks.assigneesByTasks.invalidate();
      utils.tasks.viewsByTasks.invalidate();
      toast.success("Responsáveis atualizados.");
    },
    onError: (e) => toast.error(e.message || "Não foi possível delegar."),
  });

  const dealsById = useMemo(() => {
    const m = new Map<number, string>();
    (deals ?? []).forEach((d) => m.set(d.id, d.title));
    return m;
  }, [deals]);

  const profilesById = useMemo(() => {
    const m = new Map<string, string>();
    (members ?? []).forEach((mem) => {
      m.set(mem.id, mem.name?.trim() || mem.email.split("@")[0]);
    });
    return m;
  }, [members]);

  const allTasks: RawTask[] = useMemo(
    () =>
      (tasksQuery.data ?? []).map((t) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        status: t.status as TaskStatus,
        priority: t.priority as TaskPriority,
        dueDate: t.dueDate ? new Date(t.dueDate) : null,
        assignedTo: t.assignedTo,
        createdBy: t.createdBy,
        dealId: t.dealId,
        attachments: (t.attachments ?? []) as RawTask["attachments"],
        createdAt: new Date(t.createdAt),
      })),
    [tasksQuery.data],
  );

  // Feed agrupado por urgência; dentro do grupo, prazo mais próximo primeiro
  // e prioridade como desempate. Concluídas ficam ocultas por padrão.
  const feed = useMemo(() => {
    const term = search.trim().toLowerCase();
    const visible = allTasks.filter((t) => {
      if (!showDone && t.status === "concluida") return false;
      if (
        term &&
        !t.title.toLowerCase().includes(term) &&
        !(t.description ?? "").toLowerCase().includes(term)
      )
        return false;
      return true;
    });
    const groups = new Map<FeedGroup, RawTask[]>();
    for (const t of visible) {
      const g = groupOf(t);
      const arr = groups.get(g) ?? [];
      arr.push(t);
      groups.set(g, arr);
    }
    for (const arr of Array.from(groups.values())) {
      arr.sort((a, b) => {
        const da = a.dueDate?.getTime() ?? Infinity;
        const db = b.dueDate?.getTime() ?? Infinity;
        if (da !== db) return da - db;
        if (PRIORITY_WEIGHT[a.priority] !== PRIORITY_WEIGHT[b.priority]) {
          return PRIORITY_WEIGHT[a.priority] - PRIORITY_WEIGHT[b.priority];
        }
        return b.createdAt.getTime() - a.createdAt.getTime();
      });
    }
    return GROUP_ORDER.filter((g) => (groups.get(g)?.length ?? 0) > 0).map((g) => ({
      group: g,
      tasks: groups.get(g)!,
    }));
  }, [allTasks, search, showDone]);

  const doneCount = useMemo(
    () => allTasks.filter((t) => t.status === "concluida").length,
    [allTasks],
  );

  // Social: contagem de comentários e "visto por" — 2 queries em lote pro
  // feed inteiro (nada por cartão; comentários completos só ao expandir).
  const taskIds = useMemo(() => allTasks.map((t) => t.id), [allTasks]);
  const { data: commentCounts } = trpc.taskComments.countByTasks.useQuery(
    { taskIds },
    { enabled: taskIds.length > 0 },
  );
  const { data: viewRows } = trpc.tasks.viewsByTasks.useQuery(
    { taskIds },
    { enabled: taskIds.length > 0 },
  );
  const { data: assigneeRows } = trpc.tasks.assigneesByTasks.useQuery(
    { taskIds },
    { enabled: taskIds.length > 0 },
  );

  const commentCountByTask = useMemo(() => {
    const m = new Map<number, number>();
    (commentCounts ?? []).forEach((r) => m.set(r.taskId, r.count));
    return m;
  }, [commentCounts]);

  const viewersByTask = useMemo(() => {
    const m = new Map<number, { userId: string; nome: string }[]>();
    (viewRows ?? []).forEach((v) => {
      const arr = m.get(v.taskId) ?? [];
      arr.push({ userId: v.userId, nome: profilesById.get(v.userId) ?? "Usuário" });
      m.set(v.taskId, arr);
    });
    return m;
  }, [viewRows, profilesById]);

  const assigneesByTask = useMemo(() => {
    const m = new Map<number, string[]>();
    (assigneeRows ?? []).forEach((r) => {
      const arr = m.get(r.taskId) ?? [];
      arr.push(r.userId);
      m.set(r.taskId, arr);
    });
    return m;
  }, [assigneeRows]);

  // Sidebar "Ritmo da semana": panorama rápido do que anda no feed.
  const ritmo = useMemo(
    () => ({
      concluidas: allTasks.filter((t) => t.status === "concluida").length,
      emAndamento: allTasks.filter((t) => t.status === "em_andamento").length,
      atrasadas: allTasks.filter((t) => groupOf(t) === "atrasadas").length,
    }),
    [allTasks],
  );
  const ritmoMax = Math.max(ritmo.concluidas, ritmo.emAndamento, ritmo.atrasadas, 1);

  // Sidebar "Pessoas ativas": quem tem mais tarefas abertas agora.
  const pessoasAtivas = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of allTasks) {
      if (t.status === "concluida") continue;
      const ids = assigneesByTask.get(t.id) ?? (t.assignedTo ? [t.assignedTo] : []);
      for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([id, ativas]) => ({ id, nome: profilesById.get(id) ?? "Usuário", ativas }))
      .sort((a, b) => b.ativas - a.ativas)
      .slice(0, 4);
  }, [allTasks, assigneesByTask, profilesById]);

  // Marca visto ao abrir os comentários (idempotente; erro é silencioso —
  // é um registro passivo, não vale interromper o usuário).
  const markViewedMut = trpc.tasks.markViewed.useMutation({
    onSuccess: () => utils.tasks.viewsByTasks.invalidate(),
  });

  const openTask: TaskLite | null = useMemo(() => {
    if (openTaskId === null) return null;
    const found = allTasks.find((t) => t.id === openTaskId);
    return found ?? null;
  }, [openTaskId, allTasks]);

  return (
    <div className="space-y-6 animate-in">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500/20">
            Operacional
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Tarefas</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Atribua, priorize e acompanhe o que a equipe precisa entregar.
          </p>
        </div>
      </div>

      {/* Duas colunas: feed central + sidebar de resumo, como no feed social */}
      <div className="flex items-start justify-center gap-6">
        <div className="w-full max-w-2xl space-y-4">
          {/* Composer: atalho de criação estilo "publicar" */}
          <div className="surface-card-flat rounded-xl px-4 pt-4 pb-2">
            <div className="flex items-center gap-3">
              <span
                className={`h-10 w-10 shrink-0 rounded-full flex items-center justify-center text-xs font-semibold text-white bg-gradient-to-br ${gradientFor(user?.id ?? "eu")}`}
              >
                {initialsOf(user?.name ?? null, user?.email ?? null)}
              </span>
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="h-11 flex-1 rounded-full border border-border bg-muted/40 px-4 text-left text-sm text-muted-foreground transition-colors hover:bg-muted/70"
              >
                Criar tarefa, delegar ou registrar acompanhamento...
              </button>
            </div>
            <div className="mt-2.5 flex items-center gap-1 overflow-x-auto border-t border-border/60 pt-2">
              <ComposerChip
                icon={CheckCircle2}
                iconCls="text-emerald-500"
                label="Tarefa"
                onClick={() => setModalOpen(true)}
              />
              <ComposerChip
                icon={Calendar}
                iconCls="text-sky-500"
                label="Prazo"
                onClick={() => setModalOpen(true)}
              />
              <ComposerChip
                icon={Tag}
                iconCls="text-violet-500"
                label="Projeto"
                onClick={() => setModalOpen(true)}
              />
            </div>
          </div>

          {/* Filtros rápidos */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-full border border-border bg-card p-1">
                {(
                  [
                    ["all", "Todas"],
                    ["assigned-to-me", "Atribuídas a mim"],
                    ["created-by-me", "Criadas por mim"],
                  ] as [Scope, string][]
                ).map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => setScope(k)}
                    className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                      scope === k
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-full border border-border bg-card p-1">
                {(["all", ...TASK_PRIORITY_OPTIONS] as const).map((p) => (
                  <button
                    key={p}
                    onClick={() => setPriorityFilter(p as TaskPriority | "all")}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      priorityFilter === p
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {p === "all" ? "Todas prioridades" : taskPriorityLabel(p)}
                  </button>
                ))}
              </div>
              <div className="flex-1" />
              <button
                onClick={() => setShowDone((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition-all ${
                  showDone
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                    : "border-border bg-card text-muted-foreground hover:border-primary/40"
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                {showDone ? "Ocultar concluídas" : `Mostrar concluídas (${doneCount})`}
              </button>
              <button
                onClick={() => setTrashOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-[11px] font-medium text-muted-foreground transition-all hover:border-primary/40"
              >
                <Trash2 className="h-3 w-3" />
                Lixeira{trashed && trashed.length > 0 ? ` (${trashed.length})` : ""}
              </button>
            </div>
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar tarefa..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="rounded-full bg-card pl-10"
              />
            </div>
          </div>

          {/* Feed vertical */}
          {tasksQuery.isLoading ? (
            <div className="space-y-4">
              {[0, 1, 2].map((i) => (
                <div key={i} className="surface-card-flat rounded-xl h-40 animate-pulse" />
              ))}
            </div>
          ) : feed.length === 0 ? (
            <div className="surface-card-flat rounded-xl px-6 py-14 flex flex-col items-center text-center gap-2">
              <span className="h-11 w-11 rounded-full bg-muted/60 flex items-center justify-center text-muted-foreground/60">
                <Inbox className="h-5 w-5" />
              </span>
              <p className="text-sm font-medium text-foreground mt-1">
                {search.trim() ? "Nada encontrado" : "Nenhuma tarefa por aqui"}
              </p>
              <p className="text-xs text-muted-foreground max-w-xs">
                {search.trim()
                  ? "Tente outro termo de busca ou limpe os filtros."
                  : "Use o campo acima para criar a primeira tarefa e organizar o trabalho da equipe."}
              </p>
            </div>
          ) : (
            feed.map(({ group, tasks }) => (
              <section key={group} className="space-y-3 pt-2">
                <div className="flex items-center gap-2 px-1">
                  <h2 className={`text-xs font-semibold uppercase tracking-wider ${GROUP_META[group].cls}`}>
                    {GROUP_META[group].label}
                  </h2>
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground tabular-nums">
                    {tasks.length}
                  </span>
                </div>
                <div className="space-y-3 stagger-in">
                  {tasks.map((t) => {
                    const viewers = viewersByTask.get(t.id) ?? [];
                    return (
                      <FeedCard
                        key={t.id}
                        task={t}
                        members={members ?? []}
                        assigneeIds={assigneesByTask.get(t.id) ?? []}
                        dealTitle={t.dealId ? dealsById.get(t.dealId) ?? null : null}
                        canEdit={canEditTask(t, user?.id ?? null, user?.role ?? null)}
                        onOpen={() => setOpenTaskId(t.id)}
                        onSetStatus={(status) => setStatusMut.mutate({ id: t.id, status })}
                        onDelegate={(ids) => delegateMut.mutate({ id: t.id, assignedTo: ids })}
                        delegating={delegateMut.isPending}
                        mutating={setStatusMut.isPending}
                        commentCount={commentCountByTask.get(t.id) ?? 0}
                        viewers={viewers}
                        onMarkViewed={() => {
                          if (user && !viewers.some((v) => v.userId === user.id)) {
                            markViewedMut.mutate({ taskId: t.id });
                          }
                        }}
                        profilesById={profilesById}
                      />
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        {/* Sidebar de resumo (telas largas) */}
        <aside className="sticky top-6 hidden w-[300px] shrink-0 space-y-4 xl:block">
          <div className="surface-card-flat rounded-xl p-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <TrendingUp className="h-4 w-4 text-primary" />
              Ritmo da semana
            </div>
            <div className="mt-3 space-y-3">
              <RitmoRow
                label="Concluídas"
                value={ritmo.concluidas}
                max={ritmoMax}
                barCls="bg-emerald-500"
              />
              <RitmoRow
                label="Em andamento"
                value={ritmo.emAndamento}
                max={ritmoMax}
                barCls="bg-sky-500"
              />
              <RitmoRow
                label="Atrasadas"
                value={ritmo.atrasadas}
                max={ritmoMax}
                barCls="bg-red-500"
              />
            </div>
          </div>

          <div className="surface-card-flat rounded-xl p-4">
            <p className="text-sm font-semibold text-foreground">Pessoas ativas</p>
            <div className="mt-3 space-y-3">
              {pessoasAtivas.length === 0 ? (
                <p className="text-xs text-muted-foreground">Ninguém com tarefas abertas.</p>
              ) : (
                pessoasAtivas.map((p) => (
                  <div key={p.id} className="flex items-center gap-2.5">
                    <span
                      className={`h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-[10px] font-semibold text-white bg-gradient-to-br ${gradientFor(p.id)}`}
                    >
                      {initialsOf(p.nome, null)}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{p.nome}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {p.ativas} {p.ativas === 1 ? "tarefa ativa" : "tarefas ativas"}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          <p className="px-1 text-[11px] leading-relaxed text-muted-foreground">
            Legacy · Feed interno de tarefas · sistema operacional da equipe.
          </p>
        </aside>
      </div>

      {/* Modal de criação */}
      {members && deals && (
        <NewTaskModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          deals={(deals ?? []).map((d) => ({ id: d.id, title: d.title }))}
          members={members}
        />
      )}

      {/* Painel lateral de detalhes */}
      <TaskDetailPanel
        task={openTask}
        open={openTask !== null}
        onClose={() => setOpenTaskId(null)}
        profilesById={profilesById}
        currentUserId={user?.id ?? null}
        currentUserRole={user?.role ?? null}
        deals={(deals ?? []).map((d) => ({ id: d.id, title: d.title }))}
      />

      <TaskTrashDialog open={trashOpen} onOpenChange={setTrashOpen} profilesById={profilesById} />
    </div>
  );
}
