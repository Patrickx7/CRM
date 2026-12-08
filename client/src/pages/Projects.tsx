import { useState, useMemo, useRef, useEffect } from "react";
import { useLeadsList } from "@/lib/leadsStore";
import { usePipelineStages } from "@/lib/pipelineStore";
import {
  useDealsList,
  useDealCreate,
  useDealUpdate,
  useDealDelete,
  type Deal,
} from "@/lib/dealsStore";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CurrencyInput } from "@/components/CurrencyInput";
import { formatBRL, sumItemsTotal } from "@shared/money";
import { matchesSearch, searchTerms } from "@shared/smartSearch";
import { DealDetailPanel } from "@/components/DealDetailPanel";
import { ProductMultiSelect } from "@/components/ProductMultiSelect";
import { SignedImg } from "@/components/SignedImg";
import { uploadFile as uploadFileToBucket } from "@/lib/uploads";
import { ProgressRing } from "@/components/ProgressRing";
import { useAuth } from "@/_core/hooks/useAuth";
import { Checkbox } from "@/components/ui/checkbox";
import { LoadingState } from "@/components/ui/dual-arc";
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
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  useDroppable,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { toast } from "sonner";
import {
  Plus,
  MoreHorizontal,
  Pencil,
  Trash2,
  Zap,
  Upload,
  X,
  FolderKanban,
  Search,
  ChevronsUpDown,
  Check,
  ListChecks,
  RotateCcw,
  GripVertical,
  FileSpreadsheet,
  Loader2,
} from "lucide-react";
import { format, isAfter } from "date-fns";
import { ptBR } from "date-fns/locale";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatValueShort(v: string | null): string {
  if (!v) return "R$ —";
  const n = parseFloat(v);
  if (!Number.isFinite(n) || n === 0) return "R$ —";
  if (n >= 1_000_000)
    return `R$ ${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_000) return `R$ ${(n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1)}K`;
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(n);
}

function getInitials(...sources: (string | null | undefined)[]): string {
  const first = sources.find(s => s && s.trim().length > 0);
  if (!first) return "??";
  const parts = first.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Gradientes saturados para o avatar — escolhidos de forma determinística. */
const AVATAR_GRADIENTS = [
  "from-violet-500 to-purple-600",
  "from-orange-500 to-amber-600",
  "from-emerald-500 to-green-600",
  "from-cyan-500 to-sky-600",
  "from-blue-500 to-indigo-600",
  "from-pink-500 to-rose-600",
  "from-rose-500 to-red-600",
  "from-teal-500 to-cyan-600",
];

function gradientFor(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return AVATAR_GRADIENTS[Math.abs(h) % AVATAR_GRADIENTS.length];
}

async function uploadIcon(file: File): Promise<string> {
  const { filename } = await uploadFileToBucket(file);
  return filename;
}

// ─── Status do projeto (ganho/perdido/aberto) ────────────────────────────────

const DEAL_STATUS_VIEWS = [
  { key: "open" as const, label: "Em aberto" },
  { key: "won" as const, label: "Finalizados" },
  { key: "reallocated" as const, label: "Realocados" },
  { key: "lost" as const, label: "Perdidos" },
];

/** Como cada desfecho e chamado no meio de uma frase ("projetos ..."). */
const DEAL_STATUS_NOUN: Record<Deal["status"], string> = {
  open: "em aberto",
  won: "finalizados",
  reallocated: "realocados",
  lost: "perdidos",
};

// ─── Card ────────────────────────────────────────────────────────────────────

function ProjectCard({
  deal,
  lead,
  steps,
  products,
  creatorName,
  onToggleStep,
  onEdit,
  onDelete,
  onReopen,
  onOpen,
  isDragging,
  draggable = true,
}: {
  deal: Deal;
  lead: { name: string; company?: string | null } | undefined;
  steps: { id: number; title: string; completed: boolean }[];
  products: { productId: number; name: string; quantity: number }[];
  creatorName: string | null;
  onToggleStep: (id: number, completed: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
  onReopen?: () => void;
  onOpen?: () => void;
  isDragging?: boolean;
  draggable?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition } =
    useSortable({
      id: `deal-${deal.id}`,
      data: { type: "deal", deal },
    });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  const company = lead?.company ?? "Sem empresa";
  const clientName = lead?.name ?? "Sem cliente";
  const initials = getInitials(lead?.company, lead?.name, deal.title);
  const valueLabel = formatValueShort(deal.value);
  const completedSteps = steps.filter(s => s.completed).length;
  const totalSteps = steps.length;
  const progress =
    totalSteps > 0 ? Math.round((completedSteps / totalSteps) * 100) : 0;
  // Mostra até 3 etapas; o restante vira "+N". Sempre renderizamos 3 linhas
  // (com espaços reservados) para todos os cards terem a mesma altura.
  const visibleSteps = steps.slice(0, 3);
  const extraSteps = Math.max(0, steps.length - visibleSteps.length);

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...(draggable ? attributes : {})}
      {...(draggable ? listeners : {})}
      onClick={() => onOpen?.()}
      className={`glass-card group relative rounded-2xl p-5 cursor-pointer select-none ${
        draggable ? "active:cursor-grabbing" : ""
      }`}
    >
      {/* Linha 1: ícone + empresa/cliente + ring de progresso */}
      <div className="flex items-start gap-3">
        {deal.iconUrl ? (
          // Ícone personalizado: fundo branco sólido, sem tint/gradient/blend
          <div
            className="h-10 w-10 shrink-0 rounded-xl overflow-hidden flex items-center justify-center shadow-sm ring-1 ring-black/5"
            style={{ backgroundColor: "#FFFFFF" }}
          >
            <SignedImg
              filename={deal.iconUrl}
              alt=""
              className="h-full w-full object-contain p-1"
              draggable={false}
            />
          </div>
        ) : (
          // Sem ícone: avatar com gradiente + iniciais
          <div
            className={`h-10 w-10 shrink-0 rounded-xl overflow-hidden flex items-center justify-center font-semibold text-xs text-white bg-gradient-to-br ${gradientFor(
              company + clientName
            )} shadow-lg`}
          >
            {initials}
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground leading-tight truncate">
            {company}
          </p>
          <p className="text-xs text-muted-foreground truncate mt-0.5">
            {clientName}
          </p>
          {/* Sempre reserva a linha (mesmo sem proposta) para alinhar os cards. */}
          <p className="text-[10px] text-muted-foreground/80 truncate mt-0.5 tabular-nums h-3.5 leading-[14px]">
            {deal.proposalNumber ? `Proposta Nº ${deal.proposalNumber}` : ""}
          </p>
        </div>
        {totalSteps > 0 && (
          <div className="mt-5 shrink-0">
            <ProgressRing value={progress} size={36} />
          </div>
        )}
      </div>

      {/* Menu de ações (visível no hover) */}
      <div
        className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 transition-opacity"
        onPointerDown={e => e.stopPropagation()}
        onClick={e => e.stopPropagation()}
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-6 w-6">
              <MoreHorizontal className="h-3.5 w-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            <DropdownMenuItem onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5 mr-2" /> Editar
            </DropdownMenuItem>
            {deal.status !== "open" && onReopen && (
              <DropdownMenuItem onClick={onReopen}>
                <RotateCcw className="h-3.5 w-3.5 mr-2" /> Reabrir projeto
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={onDelete}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5 mr-2" /> Excluir
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Linha 2: valor */}
      <p className="mt-4 text-2xl font-bold text-foreground tracking-tight tabular-nums">
        {valueLabel}
      </p>

      {/* Linha 3: produtos do projeto — primeiro produto + "+N" */}
      <div className="mt-2.5 flex items-center gap-1.5">
        {products.length > 0 ? (
          <>
            <span
              className="inline-flex items-center rounded-md bg-violet-500/15 text-violet-600 dark:text-violet-300 ring-1 ring-violet-500/20 px-2 py-0.5 text-xs font-medium max-w-[70%] truncate"
              title={products
                .map(p =>
                  p.quantity > 1 ? `${p.quantity}× ${p.name}` : p.name
                )
                .join(", ")}
            >
              {products[0].quantity > 1
                ? `${products[0].quantity}× ${products[0].name}`
                : products[0].name}
            </span>
            {products.length > 1 && (
              <span
                className="inline-flex items-center rounded-md bg-muted text-muted-foreground ring-1 ring-border px-1.5 py-0.5 text-xs font-medium shrink-0"
                title={products
                  .slice(1)
                  .map(p => p.name)
                  .join(", ")}
              >
                +{products.length - 1}
              </span>
            )}
          </>
        ) : (
          <span className="inline-flex items-center rounded-md bg-violet-500/15 text-violet-600 dark:text-violet-300 ring-1 ring-violet-500/20 px-2 py-0.5 text-xs font-medium truncate">
            {deal.title}
          </span>
        )}
      </div>

      {/* Bloco de Etapas — checklist do projeto. Sempre presente e com 3
          linhas fixas (+ linha de "+N") para todos os cards ficarem do mesmo
          tamanho, independentemente da quantidade de etapas. */}
      <div
        className="mt-3.5 rounded-lg border border-border/60 bg-muted/40 dark:bg-white/[0.03] p-3"
        onPointerDown={e => e.stopPropagation()}
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2">
          <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground flex items-center gap-1">
            <ListChecks className="h-3 w-3" />
            Etapas
          </span>
          <span className="text-[10px] font-semibold text-muted-foreground tabular-nums">
            {completedSteps}/{totalSteps}
          </span>
        </div>
        <div className="space-y-1.5">
          {[0, 1, 2].map(i => {
            const s = visibleSteps[i];
            if (!s) {
              return (
                <div key={i} className="flex items-center gap-2 text-xs h-4">
                  {i === 0 && totalSteps === 0 ? (
                    <span className="flex-1 text-muted-foreground">
                      Sem etapas
                    </span>
                  ) : (
                    <span className="flex-1 opacity-0 select-none">—</span>
                  )}
                </div>
              );
            }
            return (
              <div
                key={s.id}
                className="flex items-center gap-2 text-xs h-4"
                onPointerDown={e => e.stopPropagation()}
              >
                <EtapaIndicator
                  completed={s.completed}
                  onClick={() => onToggleStep(s.id, !s.completed)}
                />
                <span
                  className={`flex-1 truncate ${
                    s.completed
                      ? "line-through text-muted-foreground"
                      : "text-foreground font-medium"
                  }`}
                >
                  {s.title}
                </span>
              </div>
            );
          })}
        </div>
        <p className="text-[10px] text-muted-foreground mt-2 pl-6 h-3.5 leading-[14px]">
          {extraSteps > 0
            ? `+ ${extraSteps} etapa${extraSteps > 1 ? "s" : ""}`
            : ""}
        </p>
      </div>

      {/* Rodapé: quem criou */}
      {creatorName && (
        <div className="mt-3 flex items-center justify-end text-[11px] text-muted-foreground">
          <Zap className="h-3 w-3 mr-1 text-amber-500" />
          <span className="truncate max-w-[140px]">{creatorName}</span>
        </div>
      )}
    </div>
  );
}

// ─── Coluna ──────────────────────────────────────────────────────────────────

function KanbanColumn({
  stage,
  deals,
  leadsById,
  stepsByDealId,
  productsByDealId,
  profilesById,
  onAdd,
  onEdit,
  onDelete,
  onReopen,
  onToggleStep,
  onOpenDeal,
  showAdd,
}: {
  stage: { id: number; name: string; color: string | null };
  deals: Deal[];
  leadsById: Map<number, { name: string; company?: string | null }>;
  stepsByDealId: Map<
    number,
    { id: number; title: string; completed: boolean }[]
  >;
  productsByDealId: Map<
    number,
    { productId: number; name: string; quantity: number }[]
  >;
  profilesById: Map<string, string>;
  onAdd: (stageId: number) => void;
  onEdit: (deal: Deal) => void;
  onDelete: (id: number) => void;
  onReopen: (id: number) => void;
  onToggleStep: (id: number, completed: boolean) => void;
  onOpenDeal: (deal: Deal) => void;
  showAdd: boolean;
}) {
  const totalValue = deals.reduce(
    (sum, d) => sum + parseFloat(d.value ?? "0"),
    0
  );
  const { setNodeRef, isOver } = useDroppable({ id: `stage-${stage.id}` });

  return (
    <div
      ref={setNodeRef}
      className="flex flex-col gap-3 w-80 shrink-0"
      style={{
        outline: isOver ? "2px solid oklch(0.46 0.18 264 / 0.4)" : undefined,
        borderRadius: 12,
      }}
    >
      <div className="flex items-center justify-between px-1.5">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="h-2 w-2 rounded-full shrink-0"
            style={{
              backgroundColor: stage.color ?? "#6366f1",
              boxShadow: `0 0 8px ${stage.color ?? "#6366f1"}`,
            }}
          />
          <span className="text-xs font-semibold text-foreground uppercase tracking-wide truncate">
            {stage.name}
          </span>
          <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground tabular-nums">
            {deals.length}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {totalValue > 0 && (
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              {formatValueShort(String(totalValue))}
            </span>
          )}
          {showAdd && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onClick={() => onAdd(stage.id)}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      <SortableContext
        items={deals.map(d => `deal-${d.id}`)}
        strategy={verticalListSortingStrategy}
      >
        <div className="flex flex-col gap-3 flex-1 min-h-[60px]">
          {deals.map(deal => (
            <ProjectCard
              key={deal.id}
              deal={deal}
              lead={deal.leadId ? leadsById.get(deal.leadId) : undefined}
              steps={stepsByDealId.get(deal.id) ?? []}
              products={productsByDealId.get(deal.id) ?? []}
              creatorName={profilesById.get(deal.createdBy) ?? null}
              onToggleStep={onToggleStep}
              onEdit={() => onEdit(deal)}
              onDelete={() => onDelete(deal.id)}
              onReopen={() => onReopen(deal.id)}
              onOpen={() => onOpenDeal(deal)}
            />
          ))}
          {deals.length === 0 &&
            (showAdd ? (
              <div
                className="flex items-center justify-center rounded-xl border border-dashed border-border/60 p-6 text-center cursor-pointer hover:border-primary/40 transition-colors"
                onClick={() => onAdd(stage.id)}
              >
                <p className="text-xs text-muted-foreground">Sem projetos</p>
              </div>
            ) : (
              <div className="flex items-center justify-center rounded-xl border border-dashed border-border/60 p-6 text-center">
                <p className="text-xs text-muted-foreground">
                  Nenhum projeto aqui
                </p>
              </div>
            ))}
        </div>
      </SortableContext>
    </div>
  );
}

// ─── Combobox de Lead com busca e filtro por status ──────────────────────────

type LeadOption = {
  id: number;
  name: string;
  company?: string | null;
  status: "novo" | "contactado" | "qualificado" | "ganho" | "perdido";
};

const LEAD_STATUS_LABEL: Record<LeadOption["status"], string> = {
  novo: "Novo",
  contactado: "Contatado",
  qualificado: "Qualificado",
  ganho: "Ganho",
  perdido: "Perdido",
};

const LEAD_STATUS_COLOR: Record<LeadOption["status"], string> = {
  novo: "bg-blue-500/15 text-blue-600 dark:text-blue-300 ring-blue-500/20",
  contactado:
    "bg-amber-500/15 text-amber-600 dark:text-amber-300 ring-amber-500/20",
  qualificado:
    "bg-violet-500/15 text-violet-600 dark:text-violet-300 ring-violet-500/20",
  ganho:
    "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 ring-emerald-500/20",
  perdido: "bg-red-500/15 text-red-600 dark:text-red-300 ring-red-500/20",
};

function LeadCombobox({
  leads,
  value,
  onChange,
}: {
  leads: LeadOption[];
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<
    LeadOption["status"] | "all"
  >("all");

  const selected = leads.find(l => String(l.id) === value);
  const filtered =
    statusFilter === "all"
      ? leads
      : leads.filter(l => l.status === statusFilter);

  const renderLabel = (l: LeadOption) =>
    l.company ? `${l.company} — ${l.name}` : l.name;

  // `modal`: dentro de um Dialog a roda do mouse nao rolava esta lista. O
  // Dialog usa react-remove-scroll, que bloqueia o scroll de tudo que esta
  // fora dele — e o popover e renderizado em portal, no body. Com `modal` o
  // popover passa a ser o bloqueio ativo e a lista volta a rolar.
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
          <span className="truncate text-left">
            {selected ? renderLabel(selected) : "Selecionar lead..."}
          </span>
          <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0 ml-2" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="p-0 w-[--radix-popover-trigger-width]"
        align="start"
      >
        {/* Filtros por status */}
        <div className="flex flex-wrap gap-1 p-2 border-b border-border">
          {(
            [
              "all",
              "novo",
              "contactado",
              "qualificado",
              "ganho",
              "perdido",
            ] as const
          ).map(s => (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(s)}
              className={`px-2 py-0.5 rounded-full text-[10px] font-medium transition-colors ${
                statusFilter === s
                  ? "bg-foreground text-background"
                  : "bg-muted text-muted-foreground hover:bg-muted/80"
              }`}
            >
              {s === "all" ? "Todos" : LEAD_STATUS_LABEL[s]}
            </button>
          ))}
        </div>

        <Command shouldFilter={true}>
          <CommandInput placeholder="Buscar por nome ou empresa..." />
          <CommandList className="max-h-72">
            <CommandEmpty>Nenhum lead encontrado.</CommandEmpty>
            <CommandItem
              value=""
              onSelect={() => {
                onChange("");
                setOpen(false);
              }}
              className="text-muted-foreground italic"
            >
              {!value && <Check className="mr-2 h-4 w-4" />}
              {value && <span className="mr-2 h-4 w-4 inline-block" />}
              Nenhum lead
            </CommandItem>
            {filtered.map(l => {
              const isSelected = String(l.id) === value;
              return (
                <CommandItem
                  key={l.id}
                  value={`${l.company ?? ""} ${l.name}`}
                  onSelect={() => {
                    onChange(String(l.id));
                    setOpen(false);
                  }}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex items-center min-w-0 flex-1">
                    {isSelected ? (
                      <Check className="mr-2 h-4 w-4 shrink-0" />
                    ) : (
                      <span className="mr-2 h-4 w-4 inline-block shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm">
                        {l.company ?? l.name}
                      </div>
                      {l.company && (
                        <div className="truncate text-xs text-muted-foreground">
                          {l.name}
                        </div>
                      )}
                    </div>
                  </div>
                  <span
                    className={`shrink-0 inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium ring-1 ${
                      LEAD_STATUS_COLOR[l.status]
                    }`}
                  >
                    {LEAD_STATUS_LABEL[l.status]}
                  </span>
                </CommandItem>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// ─── Indicador circular (round checkbox) ─────────────────────────────────────

function EtapaIndicator({
  completed,
  onClick,
  className = "",
}: {
  completed: boolean;
  onClick?: () => void;
  className?: string;
}) {
  const base =
    "h-4 w-4 rounded-full border-[1.5px] flex items-center justify-center transition-colors shrink-0";
  const cls = completed
    ? "border-emerald-500 bg-emerald-500 text-white"
    : "border-muted-foreground/40 bg-transparent text-transparent hover:border-muted-foreground";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={completed}
      className={`${base} ${cls} ${className}`}
    >
      {completed && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
    </button>
  );
}

// ─── Seleção de etapas do catálogo (usada na criação e edição) ───────────────
// As etapas vêm do catálogo global (aba Etapas). O usuário seleciona quais
// aplicar ao projeto e reordena arrastando (drag and drop). No submit, viram
// deal_steps reconciliadas no servidor — projetos existentes preservam suas
// etapas legadas (sem template).

function SortableEtapaRow({
  id,
  index,
  name,
  active,
  onRemove,
}: {
  id: number;
  index: number;
  name: string;
  active: boolean;
  onRemove: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      // Sem borda por linha: o filete vertical da lista ja da a leitura de
      // sequencia, e caixas empilhadas deixavam o bloco pesado.
      className="group flex items-center gap-2 rounded-md px-1.5 py-1.5 hover:bg-muted/40"
    >
      <button
        type="button"
        className="cursor-grab active:cursor-grabbing text-muted-foreground/40 hover:text-foreground shrink-0"
        aria-label="Arrastar para reordenar"
        {...attributes}
        {...listeners}
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>
      <span className="w-6 text-right text-[10px] font-semibold text-muted-foreground/70 tabular-nums shrink-0">
        {String(index + 1).padStart(2, "0")}
      </span>
      <span className="flex-1 text-sm text-foreground truncate">
        {name}
        {!active && (
          <span className="ml-1.5 text-[10px] text-muted-foreground">
            (inativa)
          </span>
        )}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-6 w-6 shrink-0 text-muted-foreground opacity-0 transition-opacity hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100"
        onClick={onRemove}
        aria-label={`Remover etapa ${name}`}
      >
        <X className="h-3 w-3" />
      </Button>
    </div>
  );
}

function StageTemplateSelect({
  value,
  onChange,
}: {
  value: number[];
  onChange: (next: number[]) => void;
}) {
  const { data: templates } = trpc.stageTemplates.list.useQuery({
    includeInactive: true,
  });
  const [open, setOpen] = useState(false);
  const all = templates ?? [];
  const byId = useMemo(() => new Map(all.map(t => [t.id, t])), [all]);
  // Disponíveis para escolher: ativas + as já selecionadas (mesmo se inativas).
  const selectable = all.filter(t => t.active || value.includes(t.id));
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const toggle = (id: number) =>
    onChange(value.includes(id) ? value.filter(v => v !== id) : [...value, id]);

  const handleDragEnd = (e: DragEndEvent) => {
    const { active, over } = e;
    if (!over || active.id === over.id) return;
    const from = value.indexOf(Number(active.id));
    const to = value.indexOf(Number(over.id));
    if (from === -1 || to === -1) return;
    onChange(arrayMove(value, from, to));
  };

  return (
    <section className="space-y-3">
      <div className="flex items-center gap-3">
        <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary shrink-0">
          Fluxo operacional
        </span>
        <span className="h-px flex-1 bg-border" />
        <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
          {value.length} {value.length === 1 ? "etapa" : "etapas"}
        </span>
      </div>

      {value.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          Nenhuma etapa selecionada. Use “Adicionar etapa” para escolher do
          catálogo.
        </p>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragEnd={handleDragEnd}
        >
          <SortableContext items={value} strategy={verticalListSortingStrategy}>
            <div className="space-y-0.5 border-l border-border pl-2">
              {value.map((id, i) => {
                const tpl = byId.get(id);
                if (!tpl) return null;
                return (
                  <SortableEtapaRow
                    key={id}
                    id={id}
                    index={i}
                    name={tpl.name}
                    active={tpl.active}
                    onRemove={() => toggle(id)}
                  />
                );
              })}
            </div>
          </SortableContext>
        </DndContext>
      )}

      {/* `modal` pelo mesmo motivo do combobox de leads: sem isso a roda
          do mouse nao rola a lista dentro do modal de projeto. */}
      <Popover open={open} onOpenChange={setOpen} modal>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="w-full border-dashed text-muted-foreground"
          >
            <Plus className="h-3.5 w-3.5 mr-2" /> Adicionar etapa
          </Button>
        </PopoverTrigger>
        <PopoverContent
          className="p-0 w-[--radix-popover-trigger-width]"
          align="start"
        >
          <Command>
            <CommandInput placeholder="Buscar etapa..." />
            <CommandList className="max-h-64">
              <CommandEmpty>Nenhuma etapa no catálogo.</CommandEmpty>
              {selectable.map(t => {
                const isSel = value.includes(t.id);
                return (
                  <CommandItem
                    key={t.id}
                    value={t.name}
                    onSelect={() => toggle(t.id)}
                    className="flex items-center gap-2"
                  >
                    <Checkbox checked={isSel} className="pointer-events-none" />
                    <span className="truncate">{t.name}</span>
                  </CommandItem>
                );
              })}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      <p className="text-[11px] text-muted-foreground">
        Gerencie o catálogo de etapas em{" "}
        <span className="font-medium">Cadastros → Etapas</span>.
      </p>
    </section>
  );
}

// ─── Modal de criação/edição ─────────────────────────────────────────────────

type ProjectForm = {
  items: { productId: number; quantity: number }[];
  proposalNumber: string;
  iconUrl: string | null;
  value: string;
  probability: string;
  stageId: string;
  leadId: string;
  /** Sigla do catálogo (Cadastros → Siglas); "" quando não há. */
  siglaId: string;
  /** Datas do cadastro, no formato do <input type="date"> (YYYY-MM-DD). */
  startDate: string;
  endDate: string;
  notes: string;
  status: Deal["status"];
  /** Etapas do catálogo selecionadas, na ordem escolhida (templateIds). */
  etapaIds: number[];
  /** Etapas antigas do projeto (criadas antes do catálogo, sem template). */
  legacySteps: { id: number; title: string; completed: boolean }[];
  /** Etapas antigas marcadas para exclusão — aplicada só ao salvar. */
  removedLegacyIds: number[];
};

function emptyForm(stageId: number): ProjectForm {
  return {
    items: [],
    proposalNumber: "",
    iconUrl: null,
    value: "",
    probability: "50",
    stageId: String(stageId),
    leadId: "",
    siglaId: "",
    startDate: "",
    endDate: "",
    notes: "",
    status: "open",
    etapaIds: [],
    legacySteps: [],
    removedLegacyIds: [],
  };
}

/**
 * Rotulo de secao do formulario: caixa alta, espacado e com um filete que
 * ocupa o resto da linha. E o que quebra o modal em blocos legiveis em vez de
 * uma pilha continua de campos.
 */
function SectionTitle({
  children,
  right,
}: {
  children: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary shrink-0">
        {children}
      </span>
      <span className="h-px flex-1 bg-border" />
      {right != null && <span className="shrink-0">{right}</span>}
    </div>
  );
}

/** Radix não aceita `value=""` num item, então "sem sigla" tem sentinela. */
const NO_SIGLA = "__sem_sigla__";
/** Rótulo do projeto sem sigla — lê melhor que um campo vazio. */
const NO_SIGLA_LABEL = "Não se aplica";

function ProjectModal({
  open,
  onClose,
  initial,
  dealId,
  stages,
  leads,
}: {
  open: boolean;
  onClose: () => void;
  initial: ProjectForm;
  dealId?: number;
  stages: { id: number; name: string }[];
  leads: LeadOption[];
}) {
  const [form, setForm] = useState<ProjectForm>(initial);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  // Só as ativas viram opção em projeto novo — mas a sigla já gravada no
  // projeto continua na lista mesmo desativada, senão a edição a apagaria.
  const { data: siglasData } = trpc.siglas.list.useQuery({ includeInactive: true });
  const siglas = (siglasData ?? []).filter(
    sg => sg.active || String(sg.id) === initial.siglaId,
  );

  const set =
    <K extends keyof ProjectForm>(key: K) =>
    (v: ProjectForm[K]) =>
      setForm(f => ({ ...f, [key]: v }));

  const handleFile = async (file: File) => {
    if (!file.type.startsWith("image/")) {
      toast.error("Selecione um arquivo de imagem.");
      return;
    }
    try {
      setUploading(true);
      const url = await uploadIcon(file);
      set("iconUrl")(url);
      toast.success("Ícone carregado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha no upload");
    } finally {
      setUploading(false);
    }
  };

  const createMut = useDealCreate();
  const updateMut = useDealUpdate();
  const deleteStepMut = trpc.dealSteps.delete.useMutation();
  const utils = trpc.useUtils();

  // Modo criação: pré-seleciona todas as etapas ativas do catálogo (na ordem).
  const { data: activeTemplates } = trpc.stageTemplates.list.useQuery();
  const etapasInited = useRef(false);
  useEffect(() => {
    if (dealId || etapasInited.current || !activeTemplates) return;
    etapasInited.current = true;
    if (form.etapaIds.length === 0) {
      setForm(f => ({ ...f, etapaIds: activeTemplates.map(t => t.id) }));
    }
  }, [activeTemplates, dealId, form.etapaIds.length]);

  // ── Valor somado a partir dos produtos ─────────────────────────────────────
  // Regra: em PROJETO NOVO o valor é preenchido sozinho conforme os produtos
  // vão sendo escolhidos. Em projeto já existente o valor NUNCA muda sozinho
  // (preserva o histórico e os relatórios) — mas há um botão para recalcular
  // sob demanda. Em ambos os casos o campo continua editável à mão.
  const { data: catalog } = trpc.products.list.useQuery();
  const isNewProject = !dealId;

  const priced = form.items.map(it => {
    const p = catalog?.find(c => c.id === it.productId);
    return { quantity: it.quantity, price: p?.price ?? null, name: p?.name ?? "" };
  });
  const itemsTotal = sumItemsTotal(priced);
  const missingPrice = priced.filter(p => p.price === null).length;
  const hasPricedItems = priced.some(p => p.price !== null);

  // Assinatura dos itens: dispara o recálculo só quando a seleção muda de fato
  // (não na montagem — senão sobrescreveria o valor de um projeto existente).
  const itemsKey = form.items.map(it => `${it.productId}x${it.quantity}`).join(",");
  const lastItemsKey = useRef<string | null>(null);
  useEffect(() => {
    if (lastItemsKey.current === null) {
      lastItemsKey.current = itemsKey; // montagem: não mexe no valor
      return;
    }
    if (lastItemsKey.current === itemsKey) return;
    lastItemsKey.current = itemsKey;
    if (!isNewProject) return; // projeto antigo: só recalcula pelo botão
    setForm(f => ({ ...f, value: itemsTotal === "0.00" ? "" : itemsTotal }));
  }, [itemsKey, isNewProject, itemsTotal]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.items.length === 0)
      return toast.error("Selecione ao menos um produto.");
    const base = {
      items: form.items,
      // Opcional: null limpa/omite o número (nem todo projeto tem proposta).
      proposalNumber: form.proposalNumber.trim() || null,
      value: form.value || undefined,
      probability: form.probability ? parseInt(form.probability) : undefined,
      stageId: parseInt(form.stageId),
      // null desvincula a sigla; string vazia nunca chega ao servidor.
      siglaId: form.siglaId ? parseInt(form.siglaId) : null,
      // null limpa a data no banco; string vazia nunca chega ao servidor.
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      notes: form.notes || undefined,
      // Etapas selecionadas do catálogo, com a ordem escolhida.
      etapas: form.etapaIds.map((templateId, position) => ({
        templateId,
        position,
      })),
    };
    try {
      if (dealId) {
        await updateMut.mutateAsync({
          id: dealId,
          ...base,
          iconUrl: form.iconUrl,
          leadId: form.leadId ? parseInt(form.leadId) : null,
          status: form.status,
        });
        // Exclui as etapas antigas marcadas para remoção (fora do catálogo,
        // por isso não passam pela reconciliação de `etapas`).
        if (form.removedLegacyIds.length > 0) {
          await Promise.all(
            form.removedLegacyIds.map(id => deleteStepMut.mutateAsync({ id }))
          );
          utils.dealSteps.listByDeals.invalidate();
          utils.dealSteps.listByDeal.invalidate();
        }
        toast.success(
          form.removedLegacyIds.length > 0
            ? `Projeto atualizado — ${form.removedLegacyIds.length} etapa${form.removedLegacyIds.length > 1 ? "s antigas excluídas" : " antiga excluída"}.`
            : "Projeto atualizado."
        );
      } else {
        await createMut.mutateAsync({
          ...base,
          iconUrl: form.iconUrl ?? undefined,
          leadId: form.leadId ? parseInt(form.leadId) : undefined,
        });
        toast.success(
          form.etapaIds.length > 0
            ? `Projeto criado com ${form.etapaIds.length} etapa${form.etapaIds.length > 1 ? "s" : ""}.`
            : "Projeto criado."
        );
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    }
  };

  return (
    <Dialog open={open} onOpenChange={o => !o && onClose()}>
      {/* Layout em coluna: só a área de campos rola; o rodapé fica FORA do
          scroll (nada passa por baixo dele nem aparece cortado ao meio,
          como acontecia com o rodapé sticky sobreposto ao conteúdo). */}
      <DialogContent className="sm:max-w-2xl flex flex-col gap-0 p-0 overflow-hidden">
        <DialogHeader className="shrink-0 space-y-0 px-6 pt-6 text-left">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
            Projeto comercial
          </p>
          <DialogTitle className="text-xl">
            {dealId ? "Editar Projeto" : "Novo Projeto"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-6 pt-5 pb-6">
            {/* ── Identificação ────────────────────────────────────────────
                Ícone, sigla e, à direita, o resumo do projeto (proposta e
                valor). O resumo é só leitura: repete o que está nos campos
                abaixo, para a pessoa conferir sem rolar. */}
            <div className="flex flex-wrap items-start gap-4 pb-5 border-b border-border">
              {form.iconUrl ? (
                <div
                  className="h-16 w-16 shrink-0 rounded-xl overflow-hidden flex items-center justify-center ring-1 ring-black/5 shadow-sm"
                  style={{ backgroundColor: "#FFFFFF" }}
                >
                  <SignedImg
                    filename={form.iconUrl}
                    alt=""
                    className="h-full w-full object-contain p-1.5"
                    draggable={false}
                  />
                </div>
              ) : (
                <div className="h-16 w-16 shrink-0 rounded-xl overflow-hidden bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <FolderKanban className="h-6 w-6" />
                </div>
              )}

              <div className="space-y-1">
                <Label
                  htmlFor="project-sigla"
                  className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground"
                >
                  Sigla
                </Label>
                <Select
                  value={form.siglaId || NO_SIGLA}
                  onValueChange={v => set("siglaId")(v === NO_SIGLA ? "" : v)}
                >
                  {/* Sem largura fixa: o SelectTrigger ja e `w-fit`, entao a caixa
                      encolhe para o tamanho da sigla e so estica no "Nao se
                      aplica". */}
                  <SelectTrigger
                    id="project-sigla"
                    className="h-7 gap-1 px-2 text-[11px] [&_svg]:size-3"
                  >
                    <SelectValue placeholder={NO_SIGLA_LABEL} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NO_SIGLA}>{NO_SIGLA_LABEL}</SelectItem>
                    {siglas.map(sg => (
                      <SelectItem key={sg.id} value={String(sg.id)}>
                        {sg.code}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-1.5 text-[11px] text-muted-foreground hover:text-foreground"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-3 w-3 mr-1.5" />
                    {uploading ? "Enviando..." : "Enviar imagem"}
                  </Button>
                  {form.iconUrl && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-destructive"
                      onClick={() => set("iconUrl")(null)}
                      title="Remover imagem"
                      aria-label="Remover imagem"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) handleFile(f);
                      e.target.value = "";
                    }}
                  />
                </div>
              </div>

              <div className="ml-auto flex items-start gap-8 text-right">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Proposta
                  </p>
                  <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                    {form.proposalNumber ? `#${form.proposalNumber}` : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                    Valor total
                  </p>
                  <p className="mt-1 text-sm font-semibold text-foreground tabular-nums">
                    {form.value ? formatBRL(form.value) : "—"}
                  </p>
                </div>
              </div>
            </div>

            {/* ── Informações básicas ──────────────────────────────────── */}
            <section className="space-y-4">
              <SectionTitle>Informações básicas</SectionTitle>

              <div className="space-y-1.5">
                <Label>Lead/Cliente (define empresa e nome do cliente)</Label>
                <LeadCombobox
                  leads={leads}
                  value={form.leadId}
                  onChange={set("leadId")}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="proposal-number">Nº da proposta</Label>
                <Input
                  id="proposal-number"
                  value={form.proposalNumber}
                  // Apenas dígitos: remove letras/símbolos/espaços na digitação e colagem.
                  onChange={e =>
                    set("proposalNumber")(e.target.value.replace(/\D/g, ""))
                  }
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="Ex.: 42 (opcional)"
                  maxLength={50}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="project-start-date">Data de início</Label>
                  <Input
                    id="project-start-date"
                    type="date"
                    value={form.startDate}
                    onChange={e => set("startDate")(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="project-end-date">Data de fechamento</Label>
                  <Input
                    id="project-end-date"
                    type="date"
                    value={form.endDate}
                    // Não deixa fechar antes de começar.
                    min={form.startDate || undefined}
                    onChange={e => set("endDate")(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="project-value">Valor do projeto</Label>
                  {hasPricedItems && (
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      Produtos somam {formatBRL(itemsTotal)}
                    </span>
                  )}
                </div>
                <CurrencyInput
                  id="project-value"
                  value={form.value}
                  onChange={v => set("value")(v)}
                  placeholder="R$ 0,00"
                />
                {/* Projeto existente: nunca recalcula sozinho — o usuário decide. */}
                {!isNewProject && hasPricedItems && form.value !== itemsTotal && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-[11px]"
                    onClick={() => set("value")(itemsTotal)}
                  >
                    Usar a soma dos produtos ({formatBRL(itemsTotal)})
                  </Button>
                )}
                <p className="text-[11px] text-muted-foreground">
                  {isNewProject
                    ? "Somado automaticamente conforme os produtos escolhidos — você pode editar à mão."
                    : "Não é recalculado sozinho para preservar o histórico. Edite à mão se precisar."}
                </p>
                {missingPrice > 0 && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400">
                    {missingPrice === 1
                      ? "1 produto sem preço cadastrado não entrou na soma."
                      : `${missingPrice} produtos sem preço cadastrado não entraram na soma.`}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Etapa</Label>
                  <Select value={form.stageId} onValueChange={set("stageId")}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {stages.map(s => (
                        <SelectItem key={s.id} value={String(s.id)}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Estado</Label>
                  <Select
                    value={form.status}
                    onValueChange={v => set("status")(v as Deal["status"])}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="open">Em aberto</SelectItem>
                      <SelectItem value="won">Finalizado</SelectItem>
                      <SelectItem value="reallocated">Realocado</SelectItem>
                      <SelectItem value="lost">Perdido</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </section>

            {/* ── Produtos ─────────────────────────────────────────────── */}
            <ProductMultiSelect
              value={form.items}
              onChange={set("items")}
              sectionTitle="Produtos selecionados"
            />

            {/* ── Fluxo operacional ────────────────────────────────────── */}
            <StageTemplateSelect
              value={form.etapaIds}
              onChange={v => set("etapaIds")(v)}
            />

            {/* ── Notas ────────────────────────────────────────────────── */}
            <div className="space-y-1.5">
              <Label>Notas</Label>
              <Textarea
                placeholder="Observações..."
                rows={3}
                value={form.notes}
                onChange={e => set("notes")(e.target.value)}
              />
            </div>

            {/* Etapas antigas (criadas antes do catálogo). Não entram no seletor
              acima; aqui podem ser excluídas — aplicado só ao salvar. */}
            {dealId != null && form.legacySteps.length > 0 && (
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">
                  <ListChecks className="h-3.5 w-3.5 text-muted-foreground" />
                  Etapas antigas (fora do catálogo)
                </Label>
                <p className="text-[11px] text-muted-foreground">
                  Criadas antes do catálogo de etapas. Clique no X para excluir
                  — a exclusão só é aplicada ao salvar.
                </p>
                <div className="space-y-1">
                  {form.legacySteps.map(s => {
                    const removed = form.removedLegacyIds.includes(s.id);
                    return (
                      <div
                        key={s.id}
                        className={`flex items-center gap-2 rounded-md border px-2 py-1.5 ${
                          removed
                            ? "border-destructive/30 bg-destructive/5"
                            : "border-border/60 bg-background"
                        }`}
                      >
                        {s.completed && !removed && (
                          <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                        )}
                        <span
                          className={`flex-1 text-sm truncate ${
                            removed
                              ? "text-muted-foreground line-through"
                              : "text-foreground"
                          }`}
                        >
                          {s.title}
                        </span>
                        {removed ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground shrink-0"
                            onClick={() =>
                              set("removedLegacyIds")(
                                form.removedLegacyIds.filter(id => id !== s.id)
                              )
                            }
                          >
                            Desfazer
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 text-muted-foreground hover:text-destructive shrink-0"
                            onClick={() =>
                              set("removedLegacyIds")([
                                ...form.removedLegacyIds,
                                s.id,
                              ])
                            }
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Rodapé fora da área de scroll: Salvar/Cancelar sempre visíveis
              e sem sobrepor o conteúdo do formulário. */}
          <DialogFooter className="shrink-0 border-t border-border bg-background px-6 py-4">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={uploading}>
              {dealId ? "Salvar alterações" : "Criar projeto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Página principal ───────────────────────────────────────────────────────

export default function Projects() {
  const [addStage, setAddStage] = useState<number | null>(null);
  const [editing, setEditing] = useState<{
    id: number;
    form: ProjectForm;
  } | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);
  const [openDealId, setOpenDealId] = useState<number | null>(null);
  // Qual resultado o Kanban exibe: em aberto (padrão), finalizados ou perdidos.
  const [statusView, setStatusView] = useState<Deal["status"]>("open");
  const { user: currentUser } = useAuth();

  const {
    data: stages,
    isError: stagesError,
    refetch: refetchStages,
  } = usePipelineStages();
  const { data: deals, isLoading: dealsLoading } = useDealsList({});
  const { data: leads } = useLeadsList({ archived: false });
  const { data: members } = trpc.team.members.useQuery();

  const dealIds = useMemo(
    () => (deals ?? []).filter(d => d.status === statusView).map(d => d.id),
    [deals, statusView]
  );
  const { data: allSteps } = trpc.dealSteps.listByDeals.useQuery(
    { dealIds },
    { enabled: dealIds.length > 0 }
  );
  const { data: allProducts } = trpc.deals.productsByDeals.useQuery(
    { dealIds },
    { enabled: dealIds.length > 0 }
  );
  const utils = trpc.useUtils();
  const updateStepMut = trpc.dealSteps.update.useMutation({
    onSuccess: () => {
      utils.dealSteps.listByDeals.invalidate();
      utils.dealSteps.listByDeal.invalidate();
    },
  });
  const handleToggleStep = (id: number, completed: boolean) => {
    updateStepMut.mutate({ id, completed });
  };

  const leadsById = useMemo(() => {
    const map = new Map<number, { name: string; company?: string | null }>();
    (leads ?? []).forEach(l =>
      map.set(l.id, { name: l.name, company: l.company })
    );
    return map;
  }, [leads]);

  const profilesById = useMemo(() => {
    const map = new Map<string, string>();
    (members ?? []).forEach(m => {
      const displayName = m.name?.trim() || m.email.split("@")[0];
      map.set(m.id, displayName);
    });
    return map;
  }, [members]);

  type StepLite = {
    id: number;
    title: string;
    completed: boolean;
    templateId: number | null;
  };
  const stepsByDealId = useMemo(() => {
    const map = new Map<number, StepLite[]>();
    for (const s of allSteps ?? []) {
      const arr = map.get(s.dealId) ?? [];
      arr.push({
        id: s.id,
        title: s.title,
        completed: s.completed,
        templateId: s.templateId ?? null,
      });
      map.set(s.dealId, arr);
    }
    return map;
  }, [allSteps]);

  type ProductLite = { productId: number; name: string; quantity: number };
  const productsByDealId = useMemo(() => {
    const map = new Map<number, ProductLite[]>();
    for (const p of allProducts ?? []) {
      const arr = map.get(p.dealId) ?? [];
      arr.push({ productId: p.productId, name: p.name, quantity: p.quantity });
      map.set(p.dealId, arr);
    }
    return map;
  }, [allProducts]);

  const dealsByStage = useMemo(() => {
    // Busca inteligente: ignora acento/caixa, aceita vários termos em campos
    // diferentes e tolera erro de digitação. Cobre também o nome dos PRODUTOS
    // — projeto com lead vinculado tem o nome da empresa como título, então
    // sem isso buscar pelo produto vendido não achava nada.
    const terms = searchTerms(search);
    const map = new Map<number, Deal[]>();
    (deals ?? [])
      .filter(d => d.status === statusView)
      .filter(d => {
        if (terms.length === 0) return true;
        const lead = d.leadId ? leadsById.get(d.leadId) : undefined;
        return matchesSearch(
          [
            d.title,
            d.proposalNumber,
            lead?.company,
            lead?.name,
            d.notes,
            d.assignedTo ? profilesById.get(d.assignedTo) : null,
            ...(productsByDealId.get(d.id) ?? []).map(p => p.name),
          ],
          terms
        );
      })
      .forEach(d => {
        const arr = map.get(d.stageId) ?? [];
        arr.push(d);
        map.set(d.stageId, arr);
      });
    map.forEach(arr => arr.sort((a, b) => a.position - b.position));
    return map;
  }, [deals, search, leadsById, statusView, productsByDealId, profilesById]);

  // Lista plana (sem colunas de etapa) dos projetos da visão atual — usada
  // nas abas Finalizados/Perdidos, onde os projetos já estão fechados e não há
  // o que mover entre etapas.
  const flatDeals = useMemo(
    () => Array.from(dealsByStage.values()).flat(),
    [dealsByStage]
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } })
  );
  const updateDealMut = useDealUpdate();
  const deleteDealMut = useDealDelete();
  const reorderMut = trpc.deals.reorder.useMutation({
    onSettled: () => utils.deals.list.invalidate(),
  });

  const activeDeal = activeId
    ? (deals ?? []).find(d => `deal-${d.id}` === activeId)
    : null;

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveId(null);
    const { active, over } = event;
    if (!over) return;

    const all = deals ?? [];
    const dealId = parseInt(String(active.id).replace("deal-", ""));
    const deal = all.find(d => d.id === dealId);
    if (!deal) return;

    // Coluna alvo + card sobre o qual soltou (se houver).
    const overId = String(over.id);
    let targetStageId: number | null = null;
    let overDealId: number | null = null;
    if (overId.startsWith("stage-")) {
      targetStageId = parseInt(overId.replace("stage-", ""));
    } else if (overId.startsWith("deal-")) {
      overDealId = parseInt(overId.replace("deal-", ""));
      const overDeal = all.find(d => d.id === overDealId);
      if (overDeal) targetStageId = overDeal.stageId;
    }
    if (!targetStageId) return;

    // Ordem real da coluna alvo (lista completa da visão, ignorando o filtro
    // de busca — senão os índices sairiam errados com a busca ativa).
    const column = all
      .filter(d => d.status === statusView && d.stageId === targetStageId)
      .sort((a, b) => a.position - b.position)
      .map(d => d.id);

    let newOrder: number[];
    if (deal.stageId === targetStageId) {
      // Mesma coluna: reordena para o índice do card alvo.
      if (overDealId === null || overDealId === dealId) return;
      const from = column.indexOf(dealId);
      const to = column.indexOf(overDealId);
      if (from === -1 || to === -1 || from === to) return;
      newOrder = arrayMove(column, from, to);
    } else {
      // Veio de outra coluna: insere na posição do card alvo (ou no fim).
      const without = column.filter(id => id !== dealId);
      const insertAt =
        overDealId === null
          ? without.length
          : Math.max(0, without.indexOf(overDealId));
      without.splice(insertAt, 0, dealId);
      newOrder = without;
    }

    // Atualização otimista: aplica coluna/posição no cache para o card não
    // "voltar" enquanto o servidor persiste (o Realtime revalida em seguida).
    const positions = new Map(newOrder.map((id, i) => [id, i]));
    utils.deals.list.setData({}, old =>
      old?.map(d =>
        positions.has(d.id)
          ? { ...d, stageId: targetStageId, position: positions.get(d.id)! }
          : d
      )
    );
    reorderMut.mutate({ stageId: targetStageId, orderedIds: newOrder });
  };

  const handleDelete = async (id: number) => {
    try {
      await deleteDealMut.mutateAsync({ id });
      toast.success("Projeto excluído.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao excluir");
    }
  };

  // Reabre um projeto finalizado (ganho/perdido) — volta para "Em aberto".
  const handleReopen = async (id: number) => {
    try {
      await updateDealMut.mutateAsync({ id, status: "open" });
      toast.success("Projeto reaberto. Veja-o em “Em aberto”.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao reabrir");
    }
  };

  const startEdit = (deal: Deal) => {
    setEditing({
      id: deal.id,
      form: {
        items: (productsByDealId.get(deal.id) ?? []).map(p => ({
          productId: p.productId,
          quantity: p.quantity,
        })),
        proposalNumber: deal.proposalNumber ?? "",
        iconUrl: deal.iconUrl,
        value: deal.value ?? "",
        probability: String(deal.probability ?? 50),
        stageId: String(deal.stageId),
        leadId: deal.leadId ? String(deal.leadId) : "",
        siglaId: deal.siglaId ? String(deal.siglaId) : "",
        startDate: deal.startDate ?? "",
        endDate: deal.endDate ?? "",
        notes: deal.notes ?? "",
        status: deal.status,
        // Etapas do catálogo já vinculadas (na ordem atual); etapas legadas
        // (sem template) vão para a seção própria, onde podem ser excluídas.
        etapaIds: (stepsByDealId.get(deal.id) ?? [])
          .filter(s => s.templateId != null)
          .map(s => s.templateId as number),
        legacySteps: (stepsByDealId.get(deal.id) ?? [])
          .filter(s => s.templateId == null)
          .map(s => ({ id: s.id, title: s.title, completed: s.completed })),
        removedLegacyIds: [],
      },
    });
  };

  const totalValue = (deals ?? [])
    .filter(d => d.status === "open")
    .reduce((sum, d) => sum + parseFloat(d.value ?? "0"), 0);

  /**
   * Exporta TODOS os projetos para .xlsx formatado.
   *
   * Sai a base inteira — em aberto, finalizados e perdidos — independentemente
   * da aba ou da busca ativa, porque a intencao aqui e ter a visao completa
   * fora do sistema. A planilha vem com duas abas: um resumo por etapa do
   * Kanban (quantidade, valor e progresso medio de cada coluna) e o detalhe
   * projeto a projeto. E o mesmo endpoint usado pelo Pipeline e por
   * Relatorios, entao as tres telas exportam exatamente a mesma coisa.
   */
  const handleExportExcel = async () => {
    try {
      setExporting(true);
      const data = await utils.reports.exportData.fetch({ module: "projetos" });
      const detalhe = data.sheets.find(sh => !sh.name.startsWith("Resumo"));
      const total = detalhe?.rows.length ?? 0;
      if (total === 0) {
        toast.info("Não há projetos para exportar.");
        return;
      }
      const { downloadExcel } = await import("@/lib/excelExport");
      await downloadExcel({
        filename: `projetos-${new Date().toISOString().slice(0, 10)}`,
        title: "Planilha de vendas — Carteira de projetos",
        subtitle: `Posição em ${new Date().toLocaleDateString("pt-BR")}  ·  ${total} ${total === 1 ? "projeto" : "projetos"}  ·  Valores em Reais (R$)`,
        sheets: data.sheets,
      });
      toast.success(`Planilha gerada com ${total} projeto(s).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao gerar a planilha");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="kanban-canvas space-y-6 animate-in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 ring-1 ring-emerald-500/20">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Tempo real
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Projetos
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {/* Sem isto a tela anuncia "0 projetos em aberto" enquanto os
                dados ainda estao a caminho — parece que sumiu tudo. */}
            {dealsLoading ? (
              " "
            ) : search.trim() ? (
              <>
                {flatDeals.length} de{" "}
                {(deals ?? []).filter(d => d.status === statusView).length}{" "}
                projetos {DEAL_STATUS_NOUN[statusView]}
              </>
            ) : (
              <>
                {(deals ?? []).filter(d => d.status === statusView).length}{" "}
                projetos {DEAL_STATUS_NOUN[statusView]}
                {statusView === "open" &&
                  totalValue > 0 &&
                  ` · ${formatValueShort(String(totalValue))} no pipeline`}
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Buscar por produto, empresa, proposta..."
              className="pl-9 w-full sm:w-60"
            />
            {search && (
              <button
                type="button"
                aria-label="Limpar busca"
                onClick={() => setSearch("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          <Button
            variant="outline"
            onClick={handleExportExcel}
            disabled={exporting}
            className="shrink-0"
            title="Exportar todos os projetos para Excel"
          >
            {exporting ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="mr-2 h-4 w-4" />
            )}
            {exporting ? "Gerando..." : "Exportar Excel"}
          </Button>
          <Button
            onClick={() => setAddStage(stages?.[0]?.id ?? 1)}
            className="shrink-0"
          >
            <Plus className="mr-2 h-4 w-4" /> Novo Projeto
          </Button>
        </div>
      </div>

      {/* Filtro por resultado: Em aberto / Finalizados / Perdidos */}
      <div className="flex flex-wrap gap-1.5">
        {DEAL_STATUS_VIEWS.map(v => {
          const count = (deals ?? []).filter(d => d.status === v.key).length;
          const countLabel = dealsLoading ? "—" : String(count);
          const active = statusView === v.key;
          return (
            <button
              key={v.key}
              type="button"
              onClick={() => setStatusView(v.key)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 transition-colors ${
                active
                  ? "bg-primary text-primary-foreground ring-primary"
                  : "bg-transparent text-muted-foreground ring-border hover:bg-muted"
              }`}
            >
              {v.label}
              <span
                className={`tabular-nums ${active ? "opacity-90" : "opacity-70"}`}
              >
                {countLabel}
              </span>
            </button>
          );
        })}
      </div>

      <div className="overflow-x-auto pb-4">
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))}
          onDragEnd={handleDragEnd}
        >
          {dealsLoading ? (
            // Sem isto o quadro desenhava colunas vazias enquanto carregava,
            // o que le como "nao ha projetos".
            <LoadingState label="Carregando projetos" />
          ) : statusView === "open" && search.trim() && flatDeals.length === 0 ? (
            // Busca sem resultado: uma mensagem só, em vez de quatro colunas
            // vazias repetindo "Sem projetos".
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/60 p-10 text-center">
              <p className="text-sm text-muted-foreground">
                Nenhum projeto encontrado para{" "}
                <span className="font-medium text-foreground">
                  "{search.trim()}"
                </span>
                .
              </p>
              <Button variant="outline" size="sm" onClick={() => setSearch("")}>
                Limpar busca
              </Button>
            </div>
          ) : statusView === "open" && !stages ? (
            // Sem etapas o Kanban não tem colunas e a tela ficava em branco.
            stagesError ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/60 p-10 text-center">
                <p className="text-sm text-muted-foreground">
                  Não foi possível carregar as etapas.
                </p>
                <Button variant="outline" size="sm" onClick={() => refetchStages()}>
                  Tentar de novo
                </Button>
              </div>
            ) : (
              <LoadingState label="Carregando etapas" />
            )
          ) : statusView === "open" ? (
            // Em aberto: Kanban com colunas de etapa (arrastável entre etapas).
            <div className="flex gap-4 min-w-max">
              {(stages ?? []).map(stage => (
                <KanbanColumn
                  key={stage.id}
                  stage={stage}
                  deals={dealsByStage.get(stage.id) ?? []}
                  leadsById={leadsById}
                  stepsByDealId={stepsByDealId}
                  productsByDealId={productsByDealId}
                  profilesById={profilesById}
                  onAdd={id => setAddStage(id)}
                  onEdit={startEdit}
                  onDelete={handleDelete}
                  onReopen={handleReopen}
                  onToggleStep={handleToggleStep}
                  onOpenDeal={d => setOpenDealId(d.id)}
                  showAdd={statusView === "open"}
                />
              ))}
            </div>
          ) : flatDeals.length === 0 ? (
            // Finalizados/Perdidos sem itens.
            <div className="flex items-center justify-center rounded-xl border border-dashed border-border/60 p-10 text-center">
              <p className="text-sm text-muted-foreground">
                Nenhum projeto {DEAL_STATUS_NOUN[statusView]} ainda.
              </p>
            </div>
          ) : (
            // Finalizados/Perdidos: grade simples (sem colunas de etapa, sem arrastar)
            // — os projetos aqui já estão finalizados.
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {flatDeals.map(deal => (
                <ProjectCard
                  key={deal.id}
                  deal={deal}
                  lead={deal.leadId ? leadsById.get(deal.leadId) : undefined}
                  steps={stepsByDealId.get(deal.id) ?? []}
                  products={productsByDealId.get(deal.id) ?? []}
                  creatorName={profilesById.get(deal.createdBy) ?? null}
                  onToggleStep={handleToggleStep}
                  onEdit={() => startEdit(deal)}
                  onDelete={() => handleDelete(deal.id)}
                  onReopen={() => handleReopen(deal.id)}
                  onOpen={() => setOpenDealId(deal.id)}
                  draggable={false}
                />
              ))}
            </div>
          )}
          <DragOverlay>
            {activeDeal && (
              <ProjectCard
                deal={activeDeal}
                lead={
                  activeDeal.leadId
                    ? leadsById.get(activeDeal.leadId)
                    : undefined
                }
                steps={stepsByDealId.get(activeDeal.id) ?? []}
                products={productsByDealId.get(activeDeal.id) ?? []}
                creatorName={profilesById.get(activeDeal.createdBy) ?? null}
                onToggleStep={() => {}}
                onEdit={() => {}}
                onDelete={() => {}}
                onReopen={() => {}}
                isDragging
              />
            )}
          </DragOverlay>
        </DndContext>
      </div>

      {addStage !== null && stages && (
        <ProjectModal
          open
          onClose={() => setAddStage(null)}
          initial={emptyForm(addStage)}
          stages={stages}
          leads={(leads ?? []).map(l => ({
            id: l.id,
            name: l.name,
            company: l.company,
            status: l.status,
          }))}
        />
      )}

      {editing && stages && (
        <ProjectModal
          open
          onClose={() => setEditing(null)}
          initial={editing.form}
          dealId={editing.id}
          stages={stages}
          leads={(leads ?? []).map(l => ({
            id: l.id,
            name: l.name,
            company: l.company,
            status: l.status,
          }))}
        />
      )}

      {/* Painel lateral de detalhes do projeto */}
      <DealDetailPanel
        deal={
          openDealId !== null
            ? ((deals ?? []).find(d => d.id === openDealId) ?? null)
            : null
        }
        lead={(() => {
          const od =
            openDealId !== null
              ? (deals ?? []).find(d => d.id === openDealId)
              : null;
          return od?.leadId ? leadsById.get(od.leadId) : undefined;
        })()}
        stageName={(() => {
          const od =
            openDealId !== null
              ? (deals ?? []).find(d => d.id === openDealId)
              : null;
          return od
            ? (stages?.find(s => s.id === od.stageId)?.name ?? null)
            : null;
        })()}
        creatorName={(() => {
          const od =
            openDealId !== null
              ? (deals ?? []).find(d => d.id === openDealId)
              : null;
          return od ? (profilesById.get(od.createdBy) ?? null) : null;
        })()}
        profilesById={profilesById}
        currentUserId={currentUser?.id ?? null}
        open={openDealId !== null}
        onClose={() => setOpenDealId(null)}
        onEdit={() => {
          const od =
            openDealId !== null
              ? (deals ?? []).find(d => d.id === openDealId)
              : null;
          if (od) {
            setOpenDealId(null);
            startEdit(od);
          }
        }}
      />
    </div>
  );
}
