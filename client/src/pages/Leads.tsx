import { useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  useLeadsList,
  useLeadCategories,
  useLeadCreate,
  useLeadUpdate,
  useLeadArchive,
  useLeadBulkImport,
  type LeadStatus,
} from "@/lib/leadsStore";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import {
  Plus,
  Search,
  MoreHorizontal,
  Archive,
  Pencil,
  Eye,
  Building2,
  Mail,
  Phone,
  Target,
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  Check,
  ChevronDown,
  X,
  MapPin,
} from "lucide-react";
import { Link } from "wouter";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

type LeadForm = {
  name: string;
  lastName: string;
  position: string;
  email: string;
  phone: string;
  company: string;
  city: string;
  state: string;
  country: string;
  category: string;
  status: "novo" | "contactado" | "qualificado" | "ganho" | "perdido";
  notes: string;
};

const EMPTY_FORM: LeadForm = {
  name: "",
  lastName: "",
  position: "",
  email: "",
  phone: "",
  company: "",
  city: "",
  state: "",
  country: "",
  category: "",
  status: "novo",
  notes: "",
};

const STATUS_LABELS: Record<LeadStatus, { label: string; tone: string; dot: string }> = {
  novo: {
    label: "Novo",
    tone: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20",
    dot: "bg-blue-500",
  },
  contactado: {
    label: "Contatado",
    tone: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20",
    dot: "bg-amber-500",
  },
  qualificado: {
    label: "Qualificado",
    tone: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20",
    dot: "bg-purple-500",
  },
  ganho: {
    label: "Ganho",
    tone: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20",
    dot: "bg-emerald-500",
  },
  perdido: {
    label: "Perdido",
    tone: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20",
    dot: "bg-rose-500",
  },
};

const STATUS_ORDER: LeadStatus[] = [
  "novo",
  "contactado",
  "qualificado",
  "ganho",
  "perdido",
];

// ─── Importação de planilha ─────────────────────────────────────────────────

const HEADER_ALIASES: Record<string, string[]> = {
  name: ["nome", "primeiro nome", "first name", "firstname"],
  lastName: ["sobrenome", "last name", "lastname", "apelido"],
  badgeName: ["nomecracha", "nome cracha", "nome cracha"],
  position: ["cargo", "posicao", "posição", "função", "funcao", "role", "title"],
  email: ["email", "e-mail", "e_mail"],
  phone: ["tel celular", "telefone", "celular", "phone", "tel"],
  company: ["empresa", "company", "organizacao", "organização"],
  address: ["endereco", "endereço", "address", "rua", "logradouro"],
  addressNumber: ["numero", "número", "number", "num"],
  addressComplement: ["complemento", "complement", "compl"],
  neighborhood: ["bairro", "neighborhood"],
  zipCode: ["cep", "zip", "zipcode", "postal", "codigo postal"],
  city: ["cidade", "city", "municipio", "município"],
  state: ["estado", "state", "uf"],
  country: ["pais", "país", "country"],
  category: ["categoria", "category", "tipo"],
};

function normalizeHeader(s: string): string {
  return s
    .toString()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

type ParsedLead = {
  name: string;
  lastName?: string;
  badgeName?: string;
  position?: string;
  email?: string;
  phone?: string;
  company?: string;
  address?: string;
  addressNumber?: string;
  addressComplement?: string;
  neighborhood?: string;
  zipCode?: string;
  city?: string;
  state?: string;
  country?: string;
  category?: string;
};

type ParseResult = {
  rows: ParsedLead[];
  mapping: Record<string, string>; // sheet column -> field
  unmappedColumns: string[];
  skipped: number;
};

function parseSpreadsheet(buffer: ArrayBuffer): ParseResult {
  const wb = XLSX.read(buffer, { type: "array" });
  const firstSheet = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
    header: 1,
    defval: "",
    blankrows: false,
  });

  // Find header row by looking for a row containing at least 3 known aliases
  let headerRowIdx = -1;
  for (let i = 0; i < Math.min(aoa.length, 10); i++) {
    const row = aoa[i];
    if (!Array.isArray(row)) continue;
    const normalized = row.map((c) => normalizeHeader(String(c ?? "")));
    const matches = normalized.filter((c) =>
      Object.values(HEADER_ALIASES).some((aliases) => aliases.includes(c))
    ).length;
    if (matches >= 3) {
      headerRowIdx = i;
      break;
    }
  }

  if (headerRowIdx === -1) {
    throw new Error("Não foi possível detectar o cabeçalho da planilha.");
  }

  const headerRow = aoa[headerRowIdx] as unknown[];
  const mapping: Record<string, string> = {};
  const unmappedColumns: string[] = [];
  const columnToField: Record<number, string> = {};

  headerRow.forEach((rawHeader, idx) => {
    const norm = normalizeHeader(String(rawHeader ?? ""));
    if (!norm) return;
    const field = Object.entries(HEADER_ALIASES).find(([_, aliases]) =>
      aliases.includes(norm)
    )?.[0];
    if (field) {
      mapping[String(rawHeader)] = field;
      columnToField[idx] = field;
    } else {
      unmappedColumns.push(String(rawHeader));
    }
  });

  const rows: ParsedLead[] = [];
  let skipped = 0;

  for (let i = headerRowIdx + 1; i < aoa.length; i++) {
    const row = aoa[i] as unknown[];
    if (!Array.isArray(row) || row.every((c) => !c || String(c).trim() === "")) continue;

    const lead: ParsedLead = { name: "" };
    Object.entries(columnToField).forEach(([colIdx, field]) => {
      const value = row[Number(colIdx)];
      if (value === undefined || value === null) return;
      const str = String(value).trim();
      if (!str) return;
      (lead as Record<string, string>)[field] = str;
    });

    if (!lead.name) {
      skipped++;
      continue;
    }
    rows.push(lead);
  }

  return { rows, mapping, unmappedColumns, skipped };
}

function ImportModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const bulkImport = useLeadBulkImport();
  const importing = bulkImport.isPending;

  const runImport = async () => {
    if (!parsed) return;
    try {
      const { inserted } = await bulkImport.mutateAsync({
        source: fileName,
        rows: parsed.rows,
      });
      toast.success(`${inserted} leads importados com sucesso.`);
      onClose();
      setParsed(null);
      setFileName("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao importar leads");
    }
  };

  const handleFile = async (file: File) => {
    try {
      setFileName(file.name);
      const buffer = await file.arrayBuffer();
      const result = parseSpreadsheet(buffer);
      if (result.rows.length === 0) {
        toast.error("Nenhuma linha válida encontrada na planilha.");
        return;
      }
      setParsed(result);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao ler planilha");
      setParsed(null);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  };

  const handleConfirm = () => runImport();

  const handleClose = () => {
    setParsed(null);
    setFileName("");
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && handleClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-primary" />
            Importar Leads de Planilha
          </DialogTitle>
          <DialogDescription>
            Carregue um arquivo .xlsx, .xls ou .csv. As colunas serão mapeadas automaticamente
            (Nome, Sobrenome, Cargo, Email, Empresa, Cidade, Categoria, etc.).
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-auto space-y-4">
          {!parsed ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={handleDrop}
              className={`border-2 border-dashed rounded-xl p-10 text-center transition-colors cursor-pointer ${
                dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50"
              }`}
              onClick={() => inputRef.current?.click()}
            >
              <Upload className="h-10 w-10 mx-auto text-muted-foreground mb-3" />
              <p className="font-medium text-foreground">
                Arraste o arquivo aqui ou clique para selecionar
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Formatos suportados: .xlsx, .xls, .csv
              </p>
              <input
                ref={inputRef}
                type="file"
                className="hidden"
                accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFile(f);
                }}
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-border bg-muted/20 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="font-medium text-foreground truncate">{fileName}</p>
                      <p className="text-sm text-muted-foreground mt-1">
                        {parsed.rows.length} leads detectados
                        {parsed.skipped > 0 && ` · ${parsed.skipped} linhas ignoradas (sem nome)`}
                      </p>
                    </div>
                  </div>
                  <Button variant="ghost" size="icon" onClick={() => setParsed(null)}>
                    <X className="h-4 w-4" />
                  </Button>
                </div>

                <div className="mt-3 pt-3 border-t border-border">
                  <p className="text-xs font-medium text-muted-foreground mb-2">
                    Colunas mapeadas:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {Object.entries(parsed.mapping).map(([col, field]) => (
                      <Badge key={col} variant="secondary" className="text-xs">
                        {col} → {field}
                      </Badge>
                    ))}
                  </div>
                  {parsed.unmappedColumns.length > 0 && (
                    <p className="text-xs text-muted-foreground mt-2">
                      Ignoradas: {parsed.unmappedColumns.join(", ")}
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-border overflow-hidden">
                <div className="bg-muted/30 px-4 py-2 text-xs font-medium text-muted-foreground">
                  Pré-visualização (primeiras 5 linhas)
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border bg-muted/10">
                        <th className="px-3 py-2 text-left font-medium">Nome</th>
                        <th className="px-3 py-2 text-left font-medium">Empresa</th>
                        <th className="px-3 py-2 text-left font-medium">Cargo</th>
                        <th className="px-3 py-2 text-left font-medium">Email</th>
                        <th className="px-3 py-2 text-left font-medium">Cidade</th>
                        <th className="px-3 py-2 text-left font-medium">Categoria</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {parsed.rows.slice(0, 5).map((r, i) => (
                        <tr key={i}>
                          <td className="px-3 py-2 truncate max-w-[150px]">
                            {r.name} {r.lastName ?? ""}
                          </td>
                          <td className="px-3 py-2 truncate max-w-[120px] text-muted-foreground">
                            {r.company ?? "—"}
                          </td>
                          <td className="px-3 py-2 truncate max-w-[120px] text-muted-foreground">
                            {r.position ?? "—"}
                          </td>
                          <td className="px-3 py-2 truncate max-w-[150px] text-muted-foreground">
                            {r.email ?? "—"}
                          </td>
                          <td className="px-3 py-2 truncate text-muted-foreground">
                            {r.city ?? "—"}
                          </td>
                          <td className="px-3 py-2 truncate text-muted-foreground">
                            {r.category ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={!parsed || importing}>
            {importing
              ? "A importar..."
              : parsed
                ? `Importar ${parsed.rows.length} leads`
                : "Importar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Modal de criação/edição manual ──────────────────────────────────────────

function LeadModal({
  open,
  onClose,
  initial,
  leadId,
}: {
  open: boolean;
  onClose: () => void;
  initial?: LeadForm;
  leadId?: number;
}) {
  const [form, setForm] = useState<LeadForm>(initial ?? EMPTY_FORM);
  const createMut = useLeadCreate();
  const updateMut = useLeadUpdate();
  const saving = createMut.isPending || updateMut.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return toast.error("O nome é obrigatório.");
    try {
      if (leadId) {
        await updateMut.mutateAsync({ id: leadId, ...form });
        toast.success("Lead atualizado.");
      } else {
        await createMut.mutateAsync(form);
        toast.success("Lead criado com sucesso.");
      }
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar lead");
    }
  };

  const field = (key: keyof LeadForm) => ({
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value })),
  });

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{leadId ? "Editar Lead" : "Novo Lead"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="name">Nome *</Label>
              <Input id="name" placeholder="Nome" {...field("name")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="lastName">Sobrenome</Label>
              <Input id="lastName" placeholder="Sobrenome" {...field("lastName")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="company">Empresa</Label>
              <Input id="company" placeholder="Nome da empresa" {...field("company")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="position">Cargo</Label>
              <Input id="position" placeholder="Ex: Diretor de Vendas" {...field("position")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" placeholder="email@exemplo.com" {...field("email")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="phone">Telefone</Label>
              <Input id="phone" placeholder="+55 11 99999-9999" {...field("phone")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="city">Cidade</Label>
              <Input id="city" placeholder="Cidade" {...field("city")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="state">Estado</Label>
              <Input id="state" placeholder="Estado / UF" {...field("state")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="country">País</Label>
              <Input id="country" placeholder="País" {...field("country")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="category">Categoria</Label>
              <Input id="category" placeholder="Ex: Expositor, Visitante" {...field("category")} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Status</Label>
              <Select
                value={form.status}
                onValueChange={(v) => setForm((f) => ({ ...f, status: v as LeadForm["status"] }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(STATUS_LABELS).map(([k, v]) => (
                    <SelectItem key={k} value={k}>
                      {v.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="notes">Notas</Label>
            <Textarea id="notes" placeholder="Observações sobre este lead..." rows={3} {...field("notes")} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={saving}>
              {leadId ? "Salvar alterações" : "Criar lead"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Seletor de status (click no badge troca o status) ──────────────────────

function LeadStatusPicker({
  leadId,
  currentStatus,
}: {
  leadId: number;
  currentStatus: LeadStatus;
}) {
  const updateMut = useLeadUpdate();
  const current = STATUS_LABELS[currentStatus];

  const handlePick = (next: LeadStatus) => {
    if (next === currentStatus) return;
    updateMut.mutate(
      { id: leadId, status: next },
      {
        onSuccess: () => toast.success(`Status: ${STATUS_LABELS[next].label}`),
        onError: (e) => toast.error(e.message || "Erro ao mudar status"),
      },
    );
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Mudar status. Atual: ${current.label}`}
          disabled={updateMut.isPending}
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset ring-transparent hover:ring-current/30 transition-all focus:outline-none ${current.tone} ${updateMut.isPending ? "opacity-60" : ""}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${current.dot}`} />
          {current.label}
          <ChevronDown className="h-3 w-3 opacity-60" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-44">
        {STATUS_ORDER.map((s) => {
          const info = STATUS_LABELS[s];
          const isCurrent = s === currentStatus;
          return (
            <DropdownMenuItem
              key={s}
              onClick={() => handlePick(s)}
              className={`flex items-center gap-2 ${isCurrent ? "font-semibold" : ""}`}
            >
              <span className={`h-2 w-2 rounded-full shrink-0 ${info.dot}`} />
              <span className="flex-1">{info.label}</span>
              {isCurrent && <Check className="h-3.5 w-3.5 text-muted-foreground" />}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// ─── Página principal ───────────────────────────────────────────────────────

export default function Leads() {
  const [search, setSearch] = useState("");
  const [showArchived, setShowArchived] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editLead, setEditLead] = useState<{ id: number; form: LeadForm } | null>(null);

  const { data: leads, isLoading } = useLeadsList({
    search: search || undefined,
    archived: showArchived,
    status: statusFilter !== "all" ? (statusFilter as LeadStatus) : undefined,
    category: categoryFilter !== "all" ? categoryFilter : undefined,
  });

  const { data: categories } = useLeadCategories();
  const archiveMut = useLeadArchive();

  const handleArchive = async (id: number, archived: boolean) => {
    try {
      await archiveMut.mutateAsync({ id, archived });
      toast.success(archived ? "Lead arquivado." : "Lead restaurado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao arquivar");
    }
  };

  return (
    <div className="space-y-6 animate-in">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Leads</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Gerencie potenciais clientes e importe listas de eventos/feiras.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <Button variant="outline" onClick={() => setImportOpen(true)}>
            <FileSpreadsheet className="mr-2 h-4 w-4" /> Importar Planilha
          </Button>
          <Button onClick={() => setModalOpen(true)}>
            <Plus className="mr-2 h-4 w-4" /> Novo Lead
          </Button>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:flex-wrap">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar por nome, email, empresa ou cidade..."
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[160px]">
            <SelectValue placeholder="Todos os status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os status</SelectItem>
            {Object.entries(STATUS_LABELS).map(([k, v]) => (
              <SelectItem key={k} value={k}>
                {v.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {categories && categories.length > 0 && (
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-[180px]">
              <SelectValue placeholder="Todas as categorias" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as categorias</SelectItem>
              {categories.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Button
          variant={showArchived ? "default" : "outline"}
          size="sm"
          onClick={() => setShowArchived((v) => !v)}
        >
          <Archive className="mr-2 h-3.5 w-3.5" />
          {showArchived ? "Ver ativos" : "Ver arquivados"}
        </Button>
      </div>

      {/* Tabela */}
      <div className="surface-card-flat overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="px-3 sm:px-6 py-3 text-left label-xs">Nome</th>
                <th className="hidden sm:table-cell px-6 py-3 text-left label-xs">Empresa / Cargo</th>
                <th className="hidden md:table-cell px-6 py-3 text-left label-xs">Contato</th>
                <th className="hidden lg:table-cell px-6 py-3 text-left label-xs">Localização</th>
                <th className="px-3 sm:px-6 py-3 text-left label-xs">Status</th>
                <th className="hidden lg:table-cell px-6 py-3 text-left label-xs">Categoria</th>
                <th className="sticky right-0 z-20 bg-card border-l border-border/60 px-3 sm:px-6 py-3 text-right label-xs">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 7 }).map((_, j) => (
                      <td key={j} className="px-6 py-4">
                        <div className="h-4 bg-muted animate-pulse rounded" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : !leads || leads.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <Target className="h-8 w-8 text-muted-foreground/40" />
                      <p className="text-muted-foreground">
                        {search ? "Nenhum lead encontrado." : "Ainda não há leads cadastrados."}
                      </p>
                      {!search && (
                        <div className="flex gap-2 mt-2">
                          <Button size="sm" variant="outline" onClick={() => setImportOpen(true)}>
                            <FileSpreadsheet className="mr-2 h-3.5 w-3.5" /> Importar planilha
                          </Button>
                          <Button size="sm" onClick={() => setModalOpen(true)}>
                            <Plus className="mr-2 h-3.5 w-3.5" /> Criar primeiro lead
                          </Button>
                        </div>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                leads.map((l) => {
                  const fullName = [l.name, l.lastName].filter(Boolean).join(" ");
                  const location = [l.city, l.state].filter(Boolean).join(", ");
                  return (
                    <tr key={l.id} className="row-interactive group">
                      <td className="px-3 sm:px-6 py-4">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                            <span className="text-xs font-semibold text-primary">
                              {l.name.charAt(0).toUpperCase()}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <Link
                              href={`/leads/${l.id}`}
                              className="font-medium text-foreground hover:text-primary transition-colors truncate block"
                            >
                              {fullName}
                            </Link>
                            {/* Sub-linha apenas em mobile: empresa + contato compactos */}
                            <div className="sm:hidden flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground mt-0.5">
                              {l.company && (
                                <span className="inline-flex items-center gap-1 truncate max-w-[140px]">
                                  <Building2 className="h-2.5 w-2.5 shrink-0" />
                                  {l.company}
                                </span>
                              )}
                              {l.phone && (
                                <span className="inline-flex items-center gap-1">
                                  <Phone className="h-2.5 w-2.5 shrink-0" />
                                  {l.phone}
                                </span>
                              )}
                            </div>
                          </div>
                          {l.archived && <Badge variant="secondary" className="text-xs shrink-0">Arquivado</Badge>}
                        </div>
                      </td>
                      <td className="hidden sm:table-cell px-6 py-4">
                        <div className="flex flex-col gap-0.5">
                          {l.company ? (
                            <div className="flex items-center gap-1.5 text-foreground text-sm">
                              <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                              {l.company}
                            </div>
                          ) : <span className="text-muted-foreground">—</span>}
                          {l.position && (
                            <span className="text-xs text-muted-foreground truncate max-w-[200px]">{l.position}</span>
                          )}
                        </div>
                      </td>
                      <td className="hidden md:table-cell px-6 py-4">
                        <div className="flex flex-col gap-0.5">
                          {l.email && (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Mail className="h-3 w-3 shrink-0" />
                              <span className="truncate max-w-[180px]">{l.email}</span>
                            </div>
                          )}
                          {l.phone && (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Phone className="h-3 w-3 shrink-0" />
                              {l.phone}
                            </div>
                          )}
                          {!l.email && !l.phone && <span className="text-muted-foreground">—</span>}
                        </div>
                      </td>
                      <td className="hidden lg:table-cell px-6 py-4">
                        {location ? (
                          <div className="flex items-center gap-1.5 text-muted-foreground text-sm">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            {location}
                          </div>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="px-3 sm:px-6 py-4">
                        <LeadStatusPicker leadId={l.id} currentStatus={l.status} />
                      </td>
                      <td className="hidden lg:table-cell px-6 py-4">
                        {l.category ? (
                          <Badge variant="secondary" className="text-xs">{l.category}</Badge>
                        ) : <span className="text-muted-foreground">—</span>}
                      </td>
                      <td className="sticky right-0 z-10 bg-card group-hover:bg-muted/60 border-l border-border/60 px-3 sm:px-6 py-4 text-right">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem asChild>
                              <Link href={`/leads/${l.id}`} className="flex items-center gap-2">
                                <Eye className="h-4 w-4" /> Ver detalhe
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onClick={() =>
                                setEditLead({
                                  id: l.id,
                                  form: {
                                    name: l.name,
                                    lastName: l.lastName ?? "",
                                    position: l.position ?? "",
                                    email: l.email ?? "",
                                    phone: l.phone ?? "",
                                    company: l.company ?? "",
                                    city: l.city ?? "",
                                    state: l.state ?? "",
                                    country: l.country ?? "",
                                    category: l.category ?? "",
                                    status: l.status,
                                    notes: l.notes ?? "",
                                  },
                                })
                              }
                            >
                              <Pencil className="h-4 w-4 mr-2" /> Editar
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onClick={() => handleArchive(l.id, !l.archived)}
                              className={l.archived ? "text-primary" : "text-muted-foreground"}
                            >
                              <Archive className="h-4 w-4 mr-2" />
                              {l.archived ? "Restaurar" : "Arquivar"}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {leads && leads.length > 0 && (
          <div className="px-6 py-3 border-t border-border bg-muted/10 text-xs text-muted-foreground">
            {leads.length} lead{leads.length !== 1 ? "s" : ""}
          </div>
        )}
      </div>

      <LeadModal open={modalOpen} onClose={() => setModalOpen(false)} />
      {editLead && (
        <LeadModal
          open
          onClose={() => setEditLead(null)}
          initial={editLead.form}
          leadId={editLead.id}
        />
      )}
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />
    </div>
  );
}
