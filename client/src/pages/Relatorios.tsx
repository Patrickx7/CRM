import { useState } from "react";
import { downloadExcel } from "@/lib/excelExport";
import { endOfMonth, format, startOfMonth, startOfYear, subMonths } from "date-fns";
import { ptBR } from "date-fns/locale";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  CheckSquare,
  Download,
  DollarSign,
  FolderKanban,
  Loader2,
  Package,
  Target,
  UserCheck,
} from "lucide-react";

type ReportModule =
  | "leads"
  | "clientes"
  | "projetos"
  | "tarefas"
  | "produtos"
  | "faturamento";

type PeriodPreset = "all" | "this_month" | "last_month" | "this_year" | "custom";

type ModuleDef = {
  module: ReportModule;
  label: string;
  description: string;
  icon: React.ElementType;
};

const MODULES: ModuleDef[] = [
  {
    module: "leads",
    label: "Leads",
    description: "Todos os leads cadastrados, com resumo mensal de novos leads.",
    icon: Target,
  },
  {
    module: "clientes",
    label: "Clientes",
    description: "Leads com status Ganho (clientes conquistados), com resumo mensal.",
    icon: UserCheck,
  },
  {
    module: "projetos",
    label: "Projetos / Propostas",
    description: "Projetos com nº da proposta, produtos, valor, etapa e status.",
    icon: FolderKanban,
  },
  {
    module: "faturamento",
    label: "Faturamento",
    description: "Projetos finalizados e faturamento consolidado mês a mês.",
    icon: DollarSign,
  },
  {
    module: "tarefas",
    label: "Tarefas",
    description: "Tarefas com status, prioridade, prazo, responsável e vínculos.",
    icon: CheckSquare,
  },
  {
    module: "produtos",
    label: "Produtos",
    description: "Catálogo de produtos com categoria e situação (ativo/inativo).",
    icon: Package,
  },
];

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Resolve o preset em datas "AAAA-MM-DD" (ou nulls = base completa). */
function resolvePeriod(
  preset: PeriodPreset,
  customFrom: string,
  customTo: string,
): { from: string | null; to: string | null } {
  const now = new Date();
  switch (preset) {
    case "all":
      return { from: null, to: null };
    case "this_month":
      return {
        from: format(startOfMonth(now), "yyyy-MM-dd"),
        to: format(endOfMonth(now), "yyyy-MM-dd"),
      };
    case "last_month": {
      const prev = subMonths(now, 1);
      return {
        from: format(startOfMonth(prev), "yyyy-MM-dd"),
        to: format(endOfMonth(prev), "yyyy-MM-dd"),
      };
    }
    case "this_year":
      return {
        from: format(startOfYear(now), "yyyy-MM-dd"),
        to: format(now, "yyyy-MM-dd"),
      };
    case "custom":
      return { from: customFrom || null, to: customTo || null };
  }
}

// ─── Diálogo de exportação ───────────────────────────────────────────────────
// Fluxo guiado: escolhe o período em botões com o nome do mês/ano, vê quantos
// registros existem naquele recorte e só então baixa o Excel.

function ExportDialog({ def, onClose }: { def: ModuleDef; onClose: () => void }) {
  const [preset, setPreset] = useState<PeriodPreset>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [downloading, setDownloading] = useState(false);

  const now = new Date();
  const presetOptions: { value: PeriodPreset; label: string }[] = [
    { value: "all", label: "Toda a base" },
    {
      value: "this_month",
      label: `Este mês (${capitalize(format(now, "MMMM", { locale: ptBR }))})`,
    },
    {
      value: "last_month",
      label: `Mês passado (${capitalize(format(subMonths(now, 1), "MMMM", { locale: ptBR }))})`,
    },
    { value: "this_year", label: `Este ano (${format(now, "yyyy")})` },
    { value: "custom", label: "Escolher datas..." },
  ];

  const { from, to } = resolvePeriod(preset, customFrom, customTo);
  const invalidRange = !!(from && to && from > to);

  // Busca os dados assim que o período muda — serve de prévia ("N registros")
  // e já deixa tudo pronto pra gerar o arquivo sem uma segunda chamada.
  const query = trpc.reports.exportData.useQuery(
    { module: def.module, from: from ?? undefined, to: to ?? undefined },
    { enabled: !invalidRange, staleTime: 30 * 1000 },
  );

  // Conta os registros "de verdade" (ignora a aba de resumo mensal).
  // A aba de detalhe e a que NAO comeca com "Resumo" (ha modulos com resumo
  // mensal e, em Projetos, tambem um resumo por etapa do Kanban).
  const mainSheet = query.data?.sheets.find((s) => !s.name.startsWith("Resumo"));
  const count = mainSheet?.rows.length ?? 0;

  // No Faturamento, mostra também o total do período na prévia.
  let totalLabel: string | null = null;
  if (def.module === "faturamento" && query.data) {
    const resumo = query.data.sheets.find((s) => s.name === "Resumo mensal");
    const totalRow = resumo?.rows.find((r) => r["Mês"] === "Total");
    const total = totalRow?.["Faturamento (R$)"];
    if (typeof total === "number") {
      totalLabel = total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
    }
  }

  const periodLabel =
    preset === "custom"
      ? [
          from ? `de ${format(new Date(`${from}T12:00:00`), "dd/MM/yyyy")}` : null,
          to ? `até ${format(new Date(`${to}T12:00:00`), "dd/MM/yyyy")}` : null,
        ]
          .filter(Boolean)
          .join(" ") || "toda a base"
      : presetOptions
          .find((o) => o.value === preset)!
          .label.replace(/\s*\(.*\)$/, "")
          .toLowerCase();

  const handleDownload = async () => {
    if (!query.data || count === 0) return;
    try {
      setDownloading(true);
      const periodSlug = from || to ? `${from ?? "inicio"}_a_${to ?? "hoje"}` : "completo";
      // downloadExcel cuida do estilo, do congelamento do cabeçalho, do filtro
      // e da proteção contra fórmula injetada (ver client/src/lib/excelExport).
      await downloadExcel({
        filename: `relatorio-${def.module}-${periodSlug}`,
        title: def.label,
        subtitle: `Período: ${periodLabel} · ${count} registro(s) · gerado em ${new Date().toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}`,
        sheets: query.data.sheets,
      });
      toast.success(`Relatório de ${def.label} baixado (${count} registro(s)).`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao gerar o arquivo");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <def.icon className="h-5 w-5 text-primary" />
            Exportar {def.label}
          </DialogTitle>
          <DialogDescription>
            Escolha o período que você quer exportar para Excel.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {presetOptions.map((opt) => (
              <Button
                key={opt.value}
                type="button"
                variant={preset === opt.value ? "default" : "outline"}
                size="sm"
                className={opt.value === "all" ? "col-span-2" : ""}
                onClick={() => setPreset(opt.value)}
              >
                {opt.label}
              </Button>
            ))}
          </div>

          {preset === "custom" && (
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="report-from">De</Label>
                <Input
                  id="report-from"
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="w-40"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="report-to">Até</Label>
                <Input
                  id="report-to"
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="w-40"
                />
              </div>
            </div>
          )}

          {/* Prévia do que será exportado */}
          <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-sm">
            {invalidRange ? (
              <span className="text-destructive">
                A data inicial não pode ser depois da data final.
              </span>
            ) : query.isFetching ? (
              <span className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Contando registros...
              </span>
            ) : query.isError ? (
              <span className="text-destructive">Erro ao buscar os dados. Tente de novo.</span>
            ) : count === 0 ? (
              <span className="text-muted-foreground">
                Nenhum registro encontrado ({periodLabel}).
              </span>
            ) : (
              <span className="text-foreground">
                <strong>{count}</strong> registro(s) serão exportados ({periodLabel})
                {totalLabel && (
                  <>
                    {" "}
                    — total de <strong>{totalLabel}</strong>
                  </>
                )}
                .
              </span>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={invalidRange || query.isFetching || count === 0 || downloading}
            onClick={handleDownload}
          >
            {downloading ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Download className="h-4 w-4 mr-2" />
            )}
            Baixar Excel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────

export default function Relatorios() {
  const [dialogModule, setDialogModule] = useState<ModuleDef | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Relatórios
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Exporte os dados do CRM em Excel (.xlsx). Clique em um módulo e escolha o
          período.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {MODULES.map((def) => (
          <div
            key={def.module}
            className="flex flex-col justify-between gap-4 rounded-xl border border-border bg-card p-4"
          >
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-primary/10 p-2 text-primary">
                <def.icon className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-foreground">{def.label}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">{def.description}</p>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-full"
              onClick={() => setDialogModule(def)}
            >
              <Download className="h-4 w-4 mr-2" />
              Exportar XLSX
            </Button>
          </div>
        ))}
      </div>

      {dialogModule && (
        <ExportDialog def={dialogModule} onClose={() => setDialogModule(null)} />
      )}
    </div>
  );
}
