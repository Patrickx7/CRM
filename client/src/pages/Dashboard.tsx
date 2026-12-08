import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { KpiCard } from "@/components/KpiCard";
import { SectionHeader } from "@/components/SectionHeader";
import { Link } from "wouter";
import {
  Users,
  Briefcase,
  TrendingUp,
  DollarSign,
  Trophy,
  CalendarClock,
  Filter,
  Inbox,
} from "lucide-react";
import {
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Area,
} from "recharts";
import { format, isToday, isTomorrow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { LoadingState } from "@/components/ui/dual-arc";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "Boa madrugada";
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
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

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const formatCurrency = (v: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0,
  }).format(v);

/**
 * "R$ 1,2 mi" / "R$ 480 mil" — pra caber em barras e rodapés. Usa espaço
 * não separável ( ) pra o valor nunca quebrar em duas linhas.
 */
function formatCurrencyShort(v: number): string {
  if (v >= 1_000_000)
    return `R$ ${(v / 1_000_000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (v >= 1_000) return `R$ ${Math.round(v / 1_000)} mil`;
  return formatCurrency(v);
}

/** Valor herói dos KPIs: completo até R$ 999.999; abreviado a partir de milhões. */
function formatCurrencySmart(v: number): string {
  return v >= 1_000_000 ? formatCurrencyShort(v) : formatCurrency(v);
}

/** Variação percentual vs mês anterior, no formato do KpiCard. */
function deltaVsAnterior(
  atual: number,
  anterior: number,
): { value: string; trend: "up" | "down" | "flat" } | undefined {
  if (anterior === 0) {
    if (atual === 0) return { value: "sem movimento", trend: "flat" };
    return { value: "novo vs mês anterior", trend: "up" };
  }
  const pct = ((atual - anterior) / anterior) * 100;
  if (Math.abs(pct) < 0.5) return { value: "estável vs mês anterior", trend: "flat" };
  return {
    value: `${pct > 0 ? "+" : ""}${pct.toFixed(0)}% vs mês anterior`,
    trend: pct > 0 ? "up" : "down",
  };
}

// ─── Tooltip do gráfico de desempenho (duas séries) ──────────────────────────

function PerformanceTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { value: number; dataKey: string }[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const leads = payload.find((p) => p.dataKey === "leads")?.value ?? 0;
  const fat = payload.find((p) => p.dataKey === "faturamento")?.value ?? 0;
  return (
    <div className="surface-card-flat px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-foreground">{label}</p>
      <p className="text-muted-foreground mt-0.5 tabular-nums">{leads} lead(s)</p>
      <p className="text-muted-foreground tabular-nums">{formatCurrency(fat)}</p>
    </div>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────

export default function Dashboard() {
  const { user } = useAuth();
  const { data, isLoading } = trpc.dashboard.insights.useQuery();

  const firstName = user?.name?.split(" ")[0] ?? "Operador";
  const greeting = getGreeting();
  const today = format(new Date(), "EEEE, d 'de' MMMM", { locale: ptBR });
  const todayCapitalized = today.charAt(0).toUpperCase() + today.slice(1);
  const mesAtual = format(new Date(), "MMMM", { locale: ptBR });

  const leads = data?.leads;
  const propostas = data?.propostas;
  const faturamento = data?.faturamento;
  const funil = data?.funil ?? [];
  const desempenho = data?.desempenho ?? [];
  const topProdutos = data?.topProdutos ?? [];
  const compromissos = data?.compromissos ?? [];
  const recentLeads = data?.recentLeads ?? [];

  const funilMax = Math.max(1, ...funil.map((f) => f.qtde));
  const produtosMax = Math.max(1, ...topProdutos.map((p) => p.qtde));

  // Sem isto os indicadores aparecem todos em zero enquanto carregam.
  if (isLoading) {
    return (
      <div className="space-y-8 animate-in">
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">
          {greeting}, {firstName}
        </h1>
        <LoadingState label="Carregando indicadores" />
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-in">
      {/* Cabeçalho com saudação dinâmica */}
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-foreground">
          {greeting}, {firstName}
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Aqui está o resumo de{" "}
          <span className="text-foreground/80 font-medium">{todayCapitalized}</span>.
        </p>
      </div>

      {/* Indicadores estratégicos do mês */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4 stagger-in">
        <KpiCard
          label="Leads no Mês"
          value={leads?.mes ?? 0}
          icon={Users}
          tone="info"
          sub={`Hoje ${leads?.hoje ?? 0} · 7 dias ${leads?.semana ?? 0}`}
          delta={leads && deltaVsAnterior(leads.mes, leads.mesAnterior)}
        />
        <KpiCard
          label="Faturamento do Mês"
          value={formatCurrencySmart(faturamento?.mes ?? 0)}
          icon={DollarSign}
          tone="success"
          sub={`${faturamento?.mesQtde ?? 0} ganho(s) em ${mesAtual}`}
          delta={faturamento && deltaVsAnterior(faturamento.mes, faturamento.mesAnterior)}
        />
        <KpiCard
          label="Taxa de Conversão"
          value={`${(leads?.taxaConversao ?? 0).toFixed(1)}%`}
          icon={TrendingUp}
          tone="violet"
          sub={`${leads?.ganhos ?? 0} de ${leads?.total ?? 0} leads ganhos`}
        />
        <KpiCard
          label="Propostas em Aberto"
          value={formatCurrencySmart(propostas?.abertasValor ?? 0)}
          icon={Briefcase}
          tone="warning"
          sub={`${propostas?.abertasQtde ?? 0} em negociação`}
        />
      </div>

      {/* Desempenho + Funil */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Desempenho: leads criados × faturamento (6 meses) */}
        <div className="surface-card-flat p-6 lg:col-span-2">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-foreground">Desempenho</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Leads criados (barras) × faturamento (área) nos últimos 6 meses
            </p>
          </div>
          <ResponsiveContainer width="100%" height={230}>
            <ComposedChart data={desempenho} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="fatGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--success)" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="var(--success)" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="leadsGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--primary)" stopOpacity={0.95} />
                  <stop offset="100%" stopColor="var(--primary)" stopOpacity={0.45} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="2 6"
                stroke="var(--border)"
                strokeOpacity={0.5}
                vertical={false}
              />
              <XAxis
                dataKey="mes"
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                yAxisId="leads"
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
                allowDecimals={false}
              />
              <YAxis
                yAxisId="fat"
                orientation="right"
                tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(v) => `R$ ${Math.round(v / 1000)}k`}
              />
              <Tooltip
                cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                content={<PerformanceTooltip />}
              />
              <Bar
                yAxisId="leads"
                dataKey="leads"
                fill="url(#leadsGrad)"
                radius={[6, 6, 0, 0]}
                maxBarSize={34}
              />
              <Area
                yAxisId="fat"
                type="monotone"
                dataKey="faturamento"
                stroke="var(--success)"
                strokeWidth={2}
                fill="url(#fatGrad)"
                activeDot={{
                  r: 5,
                  fill: "var(--success)",
                  strokeWidth: 2,
                  stroke: "var(--background)",
                }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Funil de vendas por etapa do Kanban */}
        <div className="surface-card-flat p-6">
          <div className="mb-4">
            <h2 className="text-sm font-semibold text-foreground">Funil de Vendas</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Projetos em negociação por etapa
            </p>
          </div>
          {funil.length === 0 || funil.every((f) => f.qtde === 0) ? (
            <EmptyState
              icon={Filter}
              title="Funil vazio"
              description="Crie projetos no Kanban para acompanhar as etapas aqui."
            />
          ) : (
            <div className="space-y-3.5 stagger-in">
              {funil.map((f) => (
                <div key={f.etapa}>
                  <div className="flex items-baseline justify-between gap-2 text-xs mb-1.5">
                    <span className="font-medium text-foreground truncate">{f.etapa}</span>
                    <span className="text-muted-foreground shrink-0 tabular-nums">
                      {f.qtde} · {formatCurrencyShort(f.valor)}
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-muted/70 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${Math.max(3, (f.qtde / funilMax) * 100)}%`,
                        backgroundColor: f.cor,
                      }}
                    />
                  </div>
                </div>
              ))}
              <div className="text-xs text-muted-foreground pt-2 border-t border-border/60 space-y-1">
                <p>
                  Em negociação:{" "}
                  <span className="font-medium text-foreground">
                    {formatCurrency(propostas?.abertasValor ?? 0)}
                  </span>
                </p>
                <p>
                  Aprovadas (geral): {propostas?.ganhasQtde ?? 0} ·{" "}
                  <span className="font-medium text-foreground">
                    {formatCurrency(propostas?.ganhasValor ?? 0)}
                  </span>
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Produtos mais vendidos + Próximos compromissos */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Produtos mais vendidos (projetos finalizados) */}
        <div className="surface-card-flat overflow-hidden">
          <SectionHeader
            title="Produtos Mais Vendidos"
            actionLabel="Ver produtos"
            actionHref="/produtos"
          />
          {topProdutos.length === 0 ? (
            <EmptyState
              icon={Trophy}
              title="Nenhuma venda registrada"
              description="Quando um projeto com produtos for marcado como Finalizado, o ranking aparece aqui."
            />
          ) : (
            <div className="divide-y divide-border stagger-in">
              {topProdutos.map((p, i) => (
                <div key={p.nome} className="flex items-center gap-3 px-6 py-3">
                  <span className="w-5 text-sm font-semibold text-muted-foreground tabular-nums shrink-0">
                    {i + 1}º
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{p.nome}</p>
                    <div className="mt-1.5 h-1.5 rounded-full bg-muted/70 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-linear-to-r from-primary to-violet-500"
                        style={{ width: `${Math.max(4, (p.qtde / produtosMax) * 100)}%` }}
                      />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-sm font-semibold text-foreground tabular-nums">
                      {p.qtde} un.
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {p.projetos} projeto{p.projetos > 1 ? "s" : ""}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Próximos compromissos (tarefas com prazo) */}
        <div className="surface-card-flat overflow-hidden">
          <SectionHeader
            title="Próximos Compromissos"
            actionLabel="Ver tarefas"
            actionHref="/tarefas"
          />
          {compromissos.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="Nenhum compromisso com prazo"
              description="Tarefas com data de vencimento aparecem aqui, das mais urgentes às futuras."
            />
          ) : (
            <div className="divide-y divide-border stagger-in">
              {compromissos.map((c) => {
                const prazo = new Date(c.prazo);
                const atrasada = prazo < new Date() && !isToday(prazo);
                const prazoLabel = atrasada
                  ? `Atrasada · ${format(prazo, "d MMM", { locale: ptBR })}`
                  : isToday(prazo)
                    ? "Vence hoje"
                    : isTomorrow(prazo)
                      ? "Vence amanhã"
                      : `Vence ${format(prazo, "d MMM", { locale: ptBR })}`;
                const urgente = c.prioridade === "urgente" || c.prioridade === "alta";
                return (
                  <div key={c.id} className="row-interactive flex items-start gap-3 px-6 py-3">
                    <div
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        atrasada ? "bg-destructive" : urgente ? "bg-warning" : "bg-primary"
                      }`}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-foreground">{c.titulo}</p>
                      <p
                        className={`text-xs mt-0.5 ${
                          atrasada ? "text-destructive font-medium" : "text-muted-foreground"
                        }`}
                      >
                        {prazoLabel}
                        {c.responsavel ? ` · ${c.responsavel}` : ""}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Leads recentes */}
      <div className="surface-card-flat overflow-hidden">
        <SectionHeader title="Leads Recentes" actionLabel="Ver todos" actionHref="/leads" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/30">
                <th className="px-6 py-3 text-left label-xs">Nome</th>
                <th className="px-6 py-3 text-left label-xs">Empresa</th>
                <th className="px-6 py-3 text-left label-xs">Email</th>
                <th className="px-6 py-3 text-left label-xs">Criado em</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {recentLeads.length === 0 ? (
                <tr>
                  <td colSpan={4}>
                    <EmptyState
                      icon={Inbox}
                      title="Sem leads cadastrados"
                      description="Adicione seus primeiros contatos para começar a acompanhar."
                    />
                  </td>
                </tr>
              ) : (
                recentLeads.map((c) => {
                  const display = c.name?.trim() || "—";
                  return (
                    <tr key={c.id} className="row-interactive">
                      <td className="px-6 py-3.5">
                        <Link
                          href={`/leads/${c.id}`}
                          className="flex items-center gap-2.5 group min-w-0"
                        >
                          <span
                            className={`h-7 w-7 shrink-0 rounded-full flex items-center justify-center text-[10px] font-semibold text-white bg-linear-to-br ${gradientFor(display)} shadow-sm`}
                          >
                            {initialsOf(display)}
                          </span>
                          <span className="font-medium text-foreground group-hover:text-primary transition-colors truncate">
                            {display}
                          </span>
                        </Link>
                      </td>
                      <td className="px-6 py-3.5 text-muted-foreground">{c.company ?? "—"}</td>
                      <td className="px-6 py-3.5 text-muted-foreground truncate max-w-[260px]">
                        {c.email ?? "—"}
                      </td>
                      <td className="px-6 py-3.5 text-muted-foreground">
                        {format(new Date(c.createdAt), "d MMM yyyy", { locale: ptBR })}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// ─── Empty state simples ─────────────────────────────────────────────────────

function EmptyState({
  icon: Icon,
  title,
  description,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
}) {
  return (
    <div className="px-6 py-10 flex flex-col items-center text-center gap-2">
      <span className="h-10 w-10 rounded-full bg-muted/60 flex items-center justify-center text-muted-foreground/60">
        <Icon className="h-5 w-5" />
      </span>
      <p className="text-sm font-medium text-foreground mt-1">{title}</p>
      <p className="text-xs text-muted-foreground max-w-xs">{description}</p>
    </div>
  );
}
