import { useMemo, useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { downloadExcel } from "@/lib/excelExport";
import { useDealsList } from "@/lib/dealsStore";
import { usePipelineStages } from "@/lib/pipelineStore";
import { LoadingState } from "@/components/ui/dual-arc";
import {
  TrendingUp,
  DollarSign,
  Percent,
  Receipt,
  Trophy,
  XCircle,
  Shuffle,
  ArrowUpRight,
  FileSpreadsheet,
  Loader2,
} from "lucide-react";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function formatCurrency(n: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(n);
}

function formatShort(n: number): string {
  if (!Number.isFinite(n) || n === 0) return "R$ 0";
  if (n >= 1_000_000) return `R$ ${(n / 1_000_000).toFixed(n % 1_000_000 === 0 ? 0 : 1)}M`;
  if (n >= 1_000) return `R$ ${(n / 1_000).toFixed(n % 1_000 === 0 ? 0 : 1)}K`;
  return formatCurrency(n);
}

// ─── Card de métrica ─────────────────────────────────────────────────────────

function MetricCard({
  label,
  value,
  sub,
  icon: Icon,
  color,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: React.ElementType;
  color: string;
}) {
  return (
    <div className="crm-stat-card flex items-start justify-between">
      <div className="min-w-0">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
          {label}
        </p>
        <p className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
          {value}
        </p>
        {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
      </div>
      <div className={`rounded-xl p-2.5 shrink-0 ${color}`}>
        <Icon className="h-5 w-5" />
      </div>
    </div>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────

export default function Pipeline() {
  const { data: stages } = usePipelineStages();
  const { data: deals, isLoading: dealsLoading } = useDealsList({});
  const utils = trpc.useUtils();
  const [exporting, setExporting] = useState(false);

  /**
   * Exporta todos os projetos do funil para .xlsx formatado.
   *
   * Os dados vem do mesmo endpoint usado pelo modulo "Projetos / Propostas"
   * da tela Relatorios (reports.exportData), entao as duas telas exportam
   * exatamente a mesma planilha — nao ha duas versoes para manter.
   */
  const handleExport = async () => {
    try {
      setExporting(true);
      const data = await utils.reports.exportData.fetch({ module: "projetos" });
      // Conta so a aba de detalhe; a de resumo tem uma linha por etapa.
      const detalhe = data.sheets.find((sh) => !sh.name.startsWith("Resumo"));
      const total = detalhe?.rows.length ?? 0;
      if (total === 0) {
        toast.info("Nao ha projetos para exportar.");
        return;
      }
      await downloadExcel({
        filename: `pipeline-${new Date().toISOString().slice(0, 10)}`,
        title: "Planilha de vendas — Pipeline de projetos",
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

  const stats = useMemo(() => {
    const all = deals ?? [];
    const sum = (arr: typeof all) =>
      arr.reduce((s, d) => s + parseFloat(d.value ?? "0"), 0);

    const open = all.filter((d) => d.status === "open");
    const won = all.filter((d) => d.status === "won");
    const lost = all.filter((d) => d.status === "lost");
    const reallocated = all.filter((d) => d.status === "reallocated");

    const openValue = sum(open);
    const wonValue = sum(won);
    const lostValue = sum(lost);
    const reallocatedValue = sum(reallocated);

    // Realocado fica FORA da taxa: o projeto saiu daqui, mas nao foi perdido —
    // conta-lo como derrota derrubaria a taxa sem ninguem ter perdido nada.
    const decided = won.length + lost.length;
    const conversionRate = decided > 0 ? (won.length / decided) * 100 : 0;
    const avgTicket = won.length > 0 ? wonValue / won.length : 0;

    // Distribuição por etapa (todos os negócios)
    const byStage = (stages ?? []).map((s) => {
      const stageDeals = all.filter((d) => d.stageId === s.id);
      return {
        stage: s,
        count: stageDeals.length,
        value: sum(stageDeals),
      };
    });
    const maxCount = Math.max(1, ...byStage.map((x) => x.count));

    return {
      total: all.length,
      open,
      won,
      lost,
      reallocated,
      openValue,
      wonValue,
      lostValue,
      reallocatedValue,
      conversionRate,
      avgTicket,
      byStage,
      maxCount,
    };
  }, [deals, stages]);

  const hasData = stats.total > 0;
  const decidedTotal = stats.won.length + stats.lost.length;
  // A barra e os cartoes mostram os tres desfechos; a taxa, so ganho x perda.
  const closedTotal = decidedTotal + stats.reallocated.length;

  // Sem isto o funil aparece zerado enquanto os dados vem, o que le como
  // "nao ha negocio nenhum".
  if (dealsLoading) {
    return (
      <div className="space-y-6 animate-in">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Pipeline de Vendas
        </h1>
        <LoadingState label="Carregando pipeline" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in">
      {/* Cabeçalho */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Pipeline de Vendas
          </h1>
          <p className="text-sm text-muted-foreground">
            Relatório do funil — visão geral dos negócios por etapa e resultado.{" "}
            <Link
              href="/projetos"
              className="text-primary hover:underline inline-flex items-center gap-0.5"
            >
              Gerir no Kanban <ArrowUpRight className="h-3 w-3" />
            </Link>
          </p>
        </div>
        <Button
          onClick={handleExport}
          disabled={exporting}
          className="shrink-0 gap-2"
        >
          {exporting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileSpreadsheet className="h-4 w-4" />
          )}
          {exporting ? "Gerando..." : "Exportar Excel"}
        </Button>
      </div>

      {/* Métricas */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Negócios em Aberto"
          value={String(stats.open.length)}
          sub={`${stats.total} no total`}
          icon={TrendingUp}
          color="bg-blue-50 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400"
        />
        <MetricCard
          label="Valor em Aberto"
          value={formatShort(stats.openValue)}
          sub="Soma dos negócios abertos"
          icon={DollarSign}
          color="bg-violet-50 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400"
        />
        <MetricCard
          label="Taxa de Conversão"
          value={`${stats.conversionRate.toFixed(0)}%`}
          sub={
            decidedTotal > 0
              ? `${stats.won.length} finalizados de ${decidedTotal} fechados`
              : "Sem negócios fechados"
          }
          icon={Percent}
          color="bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400"
        />
        <MetricCard
          label="Ticket Médio"
          value={formatShort(stats.avgTicket)}
          sub="Valor médio dos finalizados"
          icon={Receipt}
          color="bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400"
        />
      </div>

      {/* Funil por etapa */}
      <div className="surface-card-flat">
        <div className="px-6 py-4 border-b border-border">
          <h2 className="text-sm font-semibold text-foreground">Funil por Etapa</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Quantidade e valor dos negócios em cada etapa do pipeline
          </p>
        </div>

        <div className="p-6">
          {!hasData ? (
            <div className="py-10 text-center text-sm text-muted-foreground">
              Sem negócios cadastrados ainda.
            </div>
          ) : (
            <div className="space-y-4">
              {stats.byStage.map(({ stage, count, value }) => {
                const widthPct = Math.round((count / stats.maxCount) * 100);
                const color = stage.color ?? "#6366f1";
                return (
                  <div key={stage.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-sm">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: color }}
                        />
                        <span className="font-medium text-foreground truncate">
                          {stage.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 text-xs">
                        <span className="text-muted-foreground tabular-nums">
                          {count} negócio{count !== 1 ? "s" : ""}
                        </span>
                        <span className="font-semibold text-foreground tabular-nums w-20 text-right">
                          {formatShort(value)}
                        </span>
                      </div>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${count === 0 ? 0 : Math.max(widthPct, 4)}%`,
                          backgroundColor: color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Resultado dos negócios */}
      <div className="surface-card-flat">
        <div className="px-6 py-4 border-b border-border">
          <h2 className="text-sm font-semibold text-foreground">Resultado dos Negócios</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Comparativo entre negócios finalizados, realocados e perdidos
          </p>
        </div>

        <div className="p-6">
          {closedTotal === 0 ? (
            <div className="py-6 text-center text-sm text-muted-foreground">
              Nenhum negócio foi fechado ainda.
            </div>
          ) : (
            <div className="space-y-5">
              {/* Barra dividida finalizados/realocados/perdidos */}
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="bg-emerald-500 transition-all duration-500"
                  style={{ width: `${(stats.won.length / closedTotal) * 100}%` }}
                />
                <div
                  className="bg-violet-500 transition-all duration-500"
                  style={{ width: `${(stats.reallocated.length / closedTotal) * 100}%` }}
                />
                <div
                  className="bg-red-500 transition-all duration-500"
                  style={{ width: `${(stats.lost.length / closedTotal) * 100}%` }}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div className="rounded-lg border border-border p-4">
                  <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
                    <Trophy className="h-4 w-4" />
                    <span className="text-sm font-medium">Finalizados</span>
                  </div>
                  <p className="mt-2 text-2xl font-semibold text-foreground tabular-nums">
                    {stats.won.length}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatShort(stats.wonValue)}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-4">
                  <div className="flex items-center gap-2 text-violet-600 dark:text-violet-400">
                    <Shuffle className="h-4 w-4" />
                    <span className="text-sm font-medium">Realocados</span>
                  </div>
                  <p className="mt-2 text-2xl font-semibold text-foreground tabular-nums">
                    {stats.reallocated.length}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatShort(stats.reallocatedValue)}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-4">
                  <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
                    <XCircle className="h-4 w-4" />
                    <span className="text-sm font-medium">Perdidos</span>
                  </div>
                  <p className="mt-2 text-2xl font-semibold text-foreground tabular-nums">
                    {stats.lost.length}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatShort(stats.lostValue)}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
