import { useState } from "react";
import { useParams, Link } from "wouter";
import { trpc } from "@/lib/trpc";
import { useLeadById } from "@/lib/leadsStore";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { toast } from "sonner";
import {
  ArrowLeft,
  Phone,
  Mail,
  Calendar,
  FileText,
  Plus,
  Trash2,
  Building2,
  Target,
  MapPin,
  Briefcase,
  Tag,
} from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

const INTERACTION_ICONS: Record<string, React.ReactNode> = {
  chamada: <Phone className="h-4 w-4" />,
  email: <Mail className="h-4 w-4" />,
  reuniao: <Calendar className="h-4 w-4" />,
  nota: <FileText className="h-4 w-4" />,
};

const INTERACTION_LABELS: Record<string, string> = {
  chamada: "Chamada",
  email: "Email",
  reuniao: "Reunião",
  nota: "Nota",
};

const INTERACTION_COLORS: Record<string, string> = {
  chamada: "bg-blue-100 text-blue-700 border-blue-200",
  email: "bg-violet-100 text-violet-700 border-violet-200",
  reuniao: "bg-amber-100 text-amber-700 border-amber-200",
  nota: "bg-slate-100 text-slate-700 border-slate-200",
};

const STATUS_LABELS: Record<string, { label: string; tone: string }> = {
  novo: { label: "Novo", tone: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20" },
  contactado: { label: "Contatado", tone: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20" },
  qualificado: { label: "Qualificado", tone: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20" },
  ganho: { label: "Ganho", tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20" },
  perdido: { label: "Perdido", tone: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20" },
};

function AddInteractionModal({
  leadId,
  open,
  onClose,
}: {
  leadId: number;
  open: boolean;
  onClose: () => void;
}) {
  const [type, setType] = useState<"chamada" | "email" | "reuniao" | "nota">("nota");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const utils = trpc.useUtils();

  const create = trpc.interactions.create.useMutation({
    onSuccess: () => {
      utils.interactions.listByLead.invalidate({ leadId });
      utils.interactions.recent.invalidate();
      toast.success("Interação registrada.");
      onClose();
      setSubject("");
      setBody("");
    },
    onError: () => toast.error("Erro ao registrar interação."),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Registrar Interação</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label>Tipo</Label>
            <Select value={type} onValueChange={(v) => setType(v as typeof type)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="chamada">Chamada</SelectItem>
                <SelectItem value="email">Email</SelectItem>
                <SelectItem value="reuniao">Reunião</SelectItem>
                <SelectItem value="nota">Nota</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Assunto</Label>
            <Input
              placeholder="Assunto da interação..."
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Descrição</Label>
            <Textarea
              placeholder="Detalhes da interação..."
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button
            onClick={() => create.mutate({ leadId, type, subject, body })}
            disabled={create.isPending}
          >
            Registrar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function LeadDetail() {
  const params = useParams<{ id: string }>();
  const leadId = parseInt(params.id ?? "0");
  const [interactionModal, setInteractionModal] = useState(false);

  const { data: lead, isLoading } = useLeadById(leadId);
  const { data: interactions } = trpc.interactions.listByLead.useQuery({ leadId });
  const utils = trpc.useUtils();

  const deleteInteraction = trpc.interactions.delete.useMutation({
    onSuccess: () => {
      utils.interactions.listByLead.invalidate({ leadId });
      toast.success("Interação excluída.");
    },
  });

  if (isLoading) {
    return (
      <div className="space-y-6 animate-in">
        <div className="h-8 w-48 bg-muted animate-pulse rounded" />
        <div className="h-40 bg-muted animate-pulse rounded-xl" />
      </div>
    );
  }

  if (!lead) {
    return (
      <div className="flex flex-col items-center gap-4 py-20">
        <Target className="h-12 w-12 text-muted-foreground/40" />
        <p className="text-muted-foreground">Lead não encontrado.</p>
        <Button asChild variant="outline">
          <Link href="/leads">Voltar aos leads</Link>
        </Button>
      </div>
    );
  }

  const fullName = [lead.name, lead.lastName].filter(Boolean).join(" ");
  const location = [lead.city, lead.state, lead.country].filter(Boolean).join(", ");
  const statusInfo = STATUS_LABELS[lead.status];

  return (
    <div className="space-y-6 animate-in">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/leads">
            <ArrowLeft className="mr-2 h-4 w-4" /> LEADS
          </Link>
        </Button>
      </div>

      {/* Cabeçalho do lead */}
      <div className="surface-card-flat p-6">
        <div className="flex items-start gap-4">
          <div className="h-14 w-14 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
            <span className="text-xl font-semibold text-primary">
              {lead.name.charAt(0).toUpperCase()}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl font-semibold tracking-tight text-foreground">{fullName}</h1>
              <Badge variant="outline" className={statusInfo.tone}>{statusInfo.label}</Badge>
              {lead.category && <Badge variant="secondary">{lead.category}</Badge>}
              {lead.archived && <Badge variant="secondary">Arquivado</Badge>}
            </div>
            {lead.position && (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                <Briefcase className="h-3.5 w-3.5" /> {lead.position}
              </p>
            )}
            {lead.company && (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                <Building2 className="h-3.5 w-3.5" /> {lead.company}
              </p>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {lead.email && (
            <div className="flex items-center gap-2 text-sm">
              <Mail className="h-4 w-4 text-muted-foreground shrink-0" />
              <a href={`mailto:${lead.email}`} className="text-primary hover:underline truncate">
                {lead.email}
              </a>
            </div>
          )}
          {lead.phone && (
            <div className="flex items-center gap-2 text-sm">
              <Phone className="h-4 w-4 text-muted-foreground shrink-0" />
              <a href={`tel:${lead.phone}`} className="text-foreground hover:text-primary transition-colors">
                {lead.phone}
              </a>
            </div>
          )}
          {location && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <MapPin className="h-4 w-4 shrink-0" />
              <span className="truncate">{location}</span>
            </div>
          )}
          {lead.source && (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Tag className="h-4 w-4 shrink-0" />
              <span className="truncate">Origem: {lead.source}</span>
            </div>
          )}
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Calendar className="h-4 w-4 shrink-0" />
            Criado em {format(new Date(lead.createdAt), "d 'de' MMMM 'de' yyyy", { locale: ptBR })}
          </div>
        </div>

        {(lead.address || lead.neighborhood || lead.zipCode) && (
          <div className="mt-4 rounded-lg bg-muted/40 p-4">
            <p className="text-sm font-medium text-foreground mb-1">Endereço</p>
            <p className="text-sm text-muted-foreground">
              {[lead.address, lead.addressNumber, lead.addressComplement, lead.neighborhood, lead.zipCode]
                .filter(Boolean)
                .join(", ")}
            </p>
          </div>
        )}

        {lead.notes && (
          <div className="mt-4 rounded-lg bg-muted/40 p-4">
            <p className="text-sm font-medium text-foreground mb-1">Notas</p>
            <p className="text-sm text-muted-foreground whitespace-pre-wrap">{lead.notes}</p>
          </div>
        )}
      </div>

      {/* Histórico de interações */}
      <div className="surface-card-flat">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Histórico de Interações</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {interactions?.length ?? 0} interaç{(interactions?.length ?? 0) !== 1 ? "ões" : "ão"} registrada{(interactions?.length ?? 0) !== 1 ? "s" : ""}
            </p>
          </div>
          <Button size="sm" onClick={() => setInteractionModal(true)}>
            <Plus className="mr-2 h-3.5 w-3.5" /> Registrar
          </Button>
        </div>

        <div className="divide-y divide-border">
          {!interactions || interactions.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <FileText className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">Sem interações registradas.</p>
              <Button size="sm" variant="outline" className="mt-3" onClick={() => setInteractionModal(true)}>
                <Plus className="mr-2 h-3.5 w-3.5" /> Registrar primeira interação
              </Button>
            </div>
          ) : (
            interactions.map((i) => (
              <div key={i.id} className="flex items-start gap-4 px-6 py-4 group row-interactive">
                <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-sm ${INTERACTION_COLORS[i.type] ?? ""}`}>
                  {INTERACTION_ICONS[i.type]}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Badge variant="outline" className="text-xs font-medium">
                      {INTERACTION_LABELS[i.type]}
                    </Badge>
                    {i.subject && (
                      <span className="text-sm font-medium text-foreground">{i.subject}</span>
                    )}
                  </div>
                  {i.body && (
                    <p className="mt-1.5 text-sm text-muted-foreground whitespace-pre-wrap">{i.body}</p>
                  )}
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    {format(new Date(i.occurredAt), "d 'de' MMMM 'de' yyyy 'às' HH:mm", { locale: ptBR })}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity text-muted-foreground hover:text-destructive"
                  onClick={() => deleteInteraction.mutate({ id: i.id })}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))
          )}
        </div>
      </div>

      <AddInteractionModal
        leadId={leadId}
        open={interactionModal}
        onClose={() => setInteractionModal(false)}
      />
    </div>
  );
}
