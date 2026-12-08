import { useMemo, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SignedImg } from "@/components/SignedImg";
import {
  uploadFile as uploadFileToBucket,
  useSignedUrl,
  isAllowedUpload,
  attachmentType,
  UPLOAD_ACCEPT,
} from "@/lib/uploads";
import { ProgressRing } from "@/components/ProgressRing";
import { toast } from "sonner";
import {
  Calendar,
  Check,
  ExternalLink,
  FileDown,
  FileText,
  Hash,
  History,
  Tags,
  Image as ImageIcon,
  ListChecks,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Send,
  Trash2,
  User as UserIcon,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { format, isToday, isYesterday } from "date-fns";
import { ptBR } from "date-fns/locale";
import type { Deal, DealNoteAttachment } from "@shared/types";

// ─── Helpers ─────────────────────────────────────────────────────────────────

const fmtBRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  maximumFractionDigits: 2,
});

const STATUS_LABEL: Record<Deal["status"], string> = {
  open: "Em aberto",
  won: "Finalizado",
  lost: "Perdido",
  reallocated: "Realocado",
};

const STATUS_COLOR: Record<Deal["status"], string> = {
  open: "bg-blue-500/15 text-blue-600 dark:text-blue-300 ring-blue-500/20",
  won: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 ring-emerald-500/20",
  lost: "bg-red-500/15 text-red-600 dark:text-red-300 ring-red-500/20",
  reallocated:
    "bg-violet-500/15 text-violet-600 dark:text-violet-300 ring-violet-500/20",
};

function getInitials(...sources: (string | null | undefined)[]): string {
  const first = sources.find((s) => s && s.trim().length > 0);
  if (!first) return "??";
  const parts = first.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatWhen(date: Date | string): string {
  const d = new Date(date);
  if (isToday(d)) return `Hoje · ${format(d, "HH:mm")}`;
  if (isYesterday(d)) return `Ontem · ${format(d, "HH:mm")}`;
  return format(d, "d 'de' MMM yyyy 'às' HH:mm", { locale: ptBR });
}

function formatBRL(v: string | null): string {
  if (!v) return "R$ —";
  const n = parseFloat(v);
  if (!Number.isFinite(n)) return "R$ —";
  return fmtBRL.format(n);
}

async function uploadAttachment(file: File): Promise<DealNoteAttachment> {
  const { filename } = await uploadFileToBucket(file);
  // `url` no jsonb passou a guardar o filename do bucket privado;
  // a URL real é resolvida na hora do render via useSignedUrl.
  return {
    url: filename,
    name: file.name,
    type: attachmentType(file),
  };
}

// ─── Linha de info ───────────────────────────────────────────────────────────

function InfoRow({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ElementType;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 py-2 text-sm">
      <Icon className="h-4 w-4 text-muted-foreground shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-foreground font-medium truncate">{children}</p>
      </div>
    </div>
  );
}

// ─── Anexos ──────────────────────────────────────────────────────────────────

function AttachmentChip({
  attachment,
  onRemove,
}: {
  attachment: DealNoteAttachment;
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

function AttachmentView({ attachment }: { attachment: DealNoteAttachment }) {
  // attachment.url guarda o filename no bucket privado.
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

// ─── Timeline ────────────────────────────────────────────────────────────────

type RouterOutput = inferRouterOutputs<AppRouter>;
type DealNoteItem = RouterOutput["dealNotes"]["listByDeal"][number];
type DealEventItem = RouterOutput["deals"]["history"][number];

type TimelineItem =
  | { kind: "note"; at: Date; note: DealNoteItem }
  | { kind: "event"; at: Date; event: DealEventItem };


function DealTimeline({
  dealId,
  profilesById,
  currentUserId,
}: {
  dealId: number;
  profilesById: Map<string, string>;
  currentUserId: string | null;
}) {
  const utils = trpc.useUtils();
  const notesQuery = trpc.dealNotes.listByDeal.useQuery({ dealId });
  const createMut = trpc.dealNotes.create.useMutation({
    onSuccess: () => utils.dealNotes.listByDeal.invalidate({ dealId }),
  });
  const removeMut = trpc.dealNotes.delete.useMutation({
    onSuccess: () => utils.dealNotes.listByDeal.invalidate({ dealId }),
  });
  // Eventos de sistema (situação, valor, responsável) entram na mesma linha
  // do tempo das atualizações escritas à mão.
  const historyQuery = trpc.deals.history.useQuery({ dealId });

  const [body, setBody] = useState("");
  const [attachments, setAttachments] = useState<DealNoteAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const notes = notesQuery.data ?? [];

  /**
   * Linha do tempo única: atualizações da equipe e eventos do sistema,
   * ordenados do mais recente para o mais antigo. Separar em duas listas
   * obrigaria a pessoa a cruzar datas na cabeça para entender a sequência.
   */
  const timeline = useMemo(() => {
    const itens: TimelineItem[] = [
      ...notes.map((n) => ({ kind: "note" as const, at: new Date(n.createdAt), note: n })),
      ...(historyQuery.data ?? []).map((e) => ({
        kind: "event" as const,
        at: new Date(e.createdAt),
        event: e,
      })),
    ];
    return itens.sort((a, b) => b.at.getTime() - a.at.getTime());
  }, [notes, historyQuery.data]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      setUploading(true);
      const uploaded: DealNoteAttachment[] = [];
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
      toast.error("Escreva algo ou anexe um arquivo antes de publicar.");
      return;
    }
    try {
      await createMut.mutateAsync({
        dealId,
        body: body.trim() || "(sem comentário)",
        attachments,
      });
      setBody("");
      setAttachments([]);
      toast.success("Atualização publicada.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao publicar");
    }
  };

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold text-foreground">Histórico</h3>

      {/* Form de nova atualização */}
      <div className="rounded-xl border border-border bg-card p-3 space-y-2">
        <Textarea
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Conte como está o andamento, decisões, próximos passos..."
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
            Anexar arquivo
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
            disabled={createMut.isPending || uploading || (!body.trim() && attachments.length === 0)}
            onClick={handlePublish}
          >
            <Send className="h-3.5 w-3.5 mr-1.5" />
            Publicar
          </Button>
        </div>
      </div>

      {/* Lista */}
      {notesQuery.isLoading ? (
        <p className="text-xs text-muted-foreground py-3 text-center">Carregando histórico...</p>
      ) : timeline.length === 0 ? (
        <div className="text-center py-6">
          <p className="text-sm text-muted-foreground">
            Nenhuma atualização ainda. Publique a primeira aí em cima!
          </p>
        </div>
      ) : (
        <ol className="relative border-l border-border ml-2 space-y-4 pl-4">
          {timeline.map((item) => {
            if (item.kind === "event") {
              const e = item.event;
              return (
                <li key={`ev-${e.id}`} className="relative">
                  <span className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-muted-foreground/40 ring-4 ring-background" />
                  <div className="flex items-start gap-1.5 text-xs text-muted-foreground">
                    <History className="h-3.5 w-3.5 mt-px shrink-0" />
                    <span>
                      <span className="text-foreground">{e.details}</span>
                      {" · "}
                      {e.actorName ?? "Sistema"} · {formatWhen(e.createdAt)}
                    </span>
                  </div>
                </li>
              );
            }
            const n = item.note;
            const author = profilesById.get(n.createdBy) ?? "Usuário";
            const canRemove = currentUserId !== null && n.createdBy === currentUserId;
            const atts = (n.attachments ?? []) as DealNoteAttachment[];
            return (
              <li key={n.id} className="relative">
                <span className="absolute -left-[1.4rem] top-1.5 h-2.5 w-2.5 rounded-full bg-primary ring-4 ring-background" />
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="text-muted-foreground">
                    <span className="font-medium text-foreground">{author}</span>
                    <span> · {formatWhen(n.createdAt)}</span>
                  </div>
                  {canRemove && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-muted-foreground hover:text-destructive"
                      onClick={() => removeMut.mutate({ id: n.id })}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  )}
                </div>
                {n.body && n.body !== "(sem comentário)" && (
                  <p className="mt-1 text-sm text-foreground whitespace-pre-wrap">{n.body}</p>
                )}
                {atts.length > 0 && (
                  <div className="mt-2 space-y-2">
                    {atts.map((a, i) => (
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

// ─── Etapas do projeto (checklist) ──────────────────────────────────────────

function StepIndicator({
  completed,
  onClick,
}: {
  completed: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={completed}
      className={`h-4 w-4 rounded-full border-[1.5px] flex items-center justify-center transition-colors shrink-0 ${
        completed
          ? "border-emerald-500 bg-emerald-500 text-white"
          : "border-muted-foreground/40 bg-transparent hover:border-muted-foreground"
      }`}
    >
      {completed && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
    </button>
  );
}

/**
 * Formata uma data-somente (`YYYY-MM-DD`) sem passar por `new Date(string)`,
 * que interpretaria o valor como UTC e mostraria o dia anterior no Brasil.
 */
function formatDay(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return day;
  return format(new Date(y, m - 1, d), "d 'de' MMM yyyy", { locale: ptBR });
}

function DealSteps({ dealId }: { dealId: number }) {
  const utils = trpc.useUtils();
  const stepsQuery = trpc.dealSteps.listByDeal.useQuery({ dealId });
  const update = trpc.dealSteps.update.useMutation({
    onSuccess: () => {
      utils.dealSteps.listByDeal.invalidate({ dealId });
      utils.dealSteps.listByDeals.invalidate();
    },
  });

  const steps = stepsQuery.data ?? [];
  const total = steps.length;
  const done = steps.filter((s) => s.completed).length;

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
          <ListChecks className="h-3.5 w-3.5 text-muted-foreground" />
          Etapas
        </h3>
        {total > 0 && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {done}/{total}
          </span>
        )}
      </div>

      <div className="rounded-xl border border-border bg-card p-3 space-y-2">
        {stepsQuery.isLoading ? (
          <p className="text-xs text-muted-foreground">Carregando…</p>
        ) : steps.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            Nenhuma etapa. Edite o projeto para selecionar etapas do catálogo.
          </p>
        ) : (
          steps.map((s) => (
            <div key={s.id} className="flex items-center gap-2.5">
              <StepIndicator
                completed={s.completed}
                onClick={() => update.mutate({ id: s.id, completed: !s.completed })}
              />
              <span
                className={`flex-1 text-sm truncate ${
                  s.completed
                    ? "line-through text-muted-foreground"
                    : "text-foreground"
                }`}
              >
                {s.title}
              </span>
            </div>
          ))
        )}
      </div>
    </section>
  );
}

// ─── Painel principal ────────────────────────────────────────────────────────

export function DealDetailPanel({
  deal,
  lead,
  stageName,
  creatorName,
  profilesById,
  currentUserId,
  open,
  onClose,
  onEdit,
}: {
  deal: Deal | null;
  lead: { name: string; company?: string | null } | undefined;
  stageName: string | null;
  creatorName: string | null;
  profilesById: Map<string, string>;
  currentUserId: string | null;
  open: boolean;
  onClose: () => void;
  onEdit: () => void;
}) {
  // Hooks SEMPRE no topo — não pode estar atrás do `if (!deal)`.
  // Quando o painel está fechado, deal é null e a query roda com enabled=false.
  const stepsForRing = trpc.dealSteps.listByDeal.useQuery(
    { dealId: deal?.id ?? 0 },
    { enabled: !!deal },
  );
  const productsQuery = trpc.deals.productsByDeals.useQuery(
    { dealIds: deal ? [deal.id] : [] },
    { enabled: !!deal },
  );
  // Inclui inativas: a sigla gravada no projeto deve continuar aparecendo
  // mesmo depois de desativada no catálogo.
  const siglasQuery = trpc.siglas.list.useQuery({ includeInactive: true });
  const siglas = siglasQuery.data ?? [];
  const utils = trpc.useUtils();
  const [generatingPdf, setGeneratingPdf] = useState(false);

  /**
   * Monta o relatorio completo do projeto em PDF.
   *
   * Os dados vem de `deals.reportData` (uma unica chamada com projeto,
   * cliente, produtos, etapas, tarefas e historico) e o documento e montado
   * com react-pdf — nao e uma captura da tela, entao o texto continua
   * selecionavel e a paginacao e real.
   */
  const handleGeneratePdf = async () => {
    if (!deal) return;
    try {
      setGeneratingPdf(true);
      const [data, { downloadProjectPdf }] = await Promise.all([
        utils.deals.reportData.fetch({ id: deal.id }),
        import("@/lib/projectPdf"),
      ]);
      await downloadProjectPdf(data);
      toast.success("Relatorio gerado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao gerar o relatorio");
    } finally {
      setGeneratingPdf(false);
    }
  };

  if (!deal) return null;

  const products = productsQuery.data ?? [];

  const company = lead?.company ?? "Sem empresa";
  const clientName = lead?.name ?? "Sem cliente";
  const siglaCode = deal.siglaId
    ? (siglas.find(sg => sg.id === deal.siglaId)?.code ?? null)
    : null;
  const initials = getInitials(lead?.company, lead?.name, deal.title);

  const steps = stepsForRing.data ?? [];
  const stepsTotal = steps.length;
  const stepsDone = steps.filter((s) => s.completed).length;
  const stepsProgress = stepsTotal > 0 ? Math.round((stepsDone / stepsTotal) * 100) : 0;

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="w-full sm:max-w-2xl p-0 flex flex-col gap-0 h-full overflow-hidden"
      >
        {/* Esconde o título/descrição internos do shadcn (a11y), substituídos
            pelo header customizado abaixo. */}
        <SheetHeader className="sr-only">
          <SheetTitle>{deal.title}</SheetTitle>
          <SheetDescription>
            {company} {clientName && `· ${clientName}`}
          </SheetDescription>
        </SheetHeader>

        {/* Cabeçalho fixo customizado */}
        <div className="shrink-0 bg-background border-b border-border px-6 pt-6 pb-4 space-y-4 relative z-10">
          <div className="flex items-start gap-4 pr-10">
            {deal.iconUrl ? (
              <div
                className="h-14 w-14 shrink-0 rounded-xl overflow-hidden flex items-center justify-center ring-1 ring-black/5 shadow-sm"
                style={{ backgroundColor: "#FFFFFF" }}
              >
                <SignedImg
                  filename={deal.iconUrl}
                  alt=""
                  className="h-full w-full object-contain p-1.5"
                  draggable={false}
                />
              </div>
            ) : (
              <div className="h-14 w-14 shrink-0 rounded-xl bg-gradient-to-br from-violet-500 to-purple-600 text-white flex items-center justify-center font-semibold shadow-lg">
                {initials}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <h2 className="text-xl font-bold truncate text-foreground">{deal.title}</h2>
              <p className="text-sm text-muted-foreground truncate mt-0.5">
                {company} {clientName && `· ${clientName}`}
              </p>
            </div>
            {stepsTotal > 0 && (
              <ProgressRing value={stepsProgress} size={52} />
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={handleGeneratePdf}
              disabled={generatingPdf}
              className="shrink-0"
              title="Gerar relatório do projeto em PDF"
            >
              {generatingPdf ? (
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
              ) : (
                <FileDown className="h-3.5 w-3.5 mr-1.5" />
              )}
              {generatingPdf ? "Gerando..." : "PDF"}
            </Button>
            <Button variant="outline" size="sm" onClick={onEdit} className="shrink-0">
              <Pencil className="h-3.5 w-3.5 mr-1.5" /> Editar
            </Button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${STATUS_COLOR[deal.status]}`}
            >
              {STATUS_LABEL[deal.status]}
            </span>
            {stageName && (
              <span className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground">
                {stageName}
              </span>
            )}
            {stepsTotal > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                <ListChecks className="h-3 w-3" /> {stepsDone}/{stepsTotal} · {stepsProgress}%
              </span>
            )}
          </div>
        </div>

        {/* Conteúdo rolável (sem ScrollArea — usa overflow-y nativo) */}
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="px-6 py-5 space-y-6">
            {/* Valor */}
            <section className="rounded-xl border border-border bg-card p-4">
              <p className="text-xs uppercase tracking-wider text-muted-foreground">Valor do projeto</p>
              <p className="mt-1 text-3xl font-bold text-foreground tabular-nums">
                {formatBRL(deal.value)}
              </p>
            </section>

            {/* Produtos do projeto */}
            {products.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-foreground">Produtos</h3>
                <div className="flex flex-wrap gap-1.5">
                  {products.map((p) => (
                    <span
                      key={p.productId}
                      className="inline-flex items-center rounded-md bg-violet-500/15 text-violet-600 dark:text-violet-300 ring-1 ring-violet-500/20 px-2 py-0.5 text-xs font-medium"
                    >
                      {p.quantity > 1 ? `${p.quantity}× ${p.name}` : p.name}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {/* Descrição (campo notes existente) */}
            {deal.notes && (
              <section className="space-y-2">
                <h3 className="text-sm font-semibold text-foreground">Descrição</h3>
                <p className="text-sm text-foreground/90 whitespace-pre-wrap">{deal.notes}</p>
              </section>
            )}

            {/* Info detalhada */}
            <section className="space-y-1">
              <h3 className="text-sm font-semibold text-foreground mb-1">Informações</h3>
              <div className="rounded-xl border border-border bg-card divide-y divide-border">
                {deal.proposalNumber && (
                  <div className="px-4">
                    <InfoRow icon={Hash} label="Nº da proposta">
                      {deal.proposalNumber}
                    </InfoRow>
                  </div>
                )}
                {siglaCode && (
                  <div className="px-4">
                    <InfoRow icon={Tags} label="Sigla">
                      {siglaCode}
                    </InfoRow>
                  </div>
                )}
                <div className="px-4">
                  <InfoRow icon={UserIcon} label="Cliente">
                    {clientName}
                  </InfoRow>
                </div>
                <div className="px-4">
                  <InfoRow icon={UserIcon} label="Criado por">
                    {creatorName ?? "—"}
                  </InfoRow>
                </div>
                {deal.startDate && (
                  <div className="px-4">
                    <InfoRow icon={Calendar} label="Início do projeto">
                      {formatDay(deal.startDate)}
                    </InfoRow>
                  </div>
                )}
                {deal.endDate && (
                  <div className="px-4">
                    <InfoRow icon={Calendar} label="Fechamento do projeto">
                      {formatDay(deal.endDate)}
                    </InfoRow>
                  </div>
                )}
                <div className="px-4">
                  <InfoRow icon={Calendar} label="Criado em">
                    {format(new Date(deal.createdAt), "d 'de' MMM yyyy", { locale: ptBR })}
                  </InfoRow>
                </div>
              </div>
            </section>

            {/* Etapas */}
            <DealSteps dealId={deal.id} />

            {/* Timeline / Histórico */}
            <DealTimeline
              dealId={deal.id}
              profilesById={profilesById}
              currentUserId={currentUserId}
            />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
