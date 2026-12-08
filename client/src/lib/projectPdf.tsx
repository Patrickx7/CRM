// ─────────────────────────────────────────────────────────────────────────────
// Relatório de projeto em PDF (@react-pdf/renderer).
//
// O documento é MONTADO, não é uma captura da tela: cada bloco é desenhado com
// primitivas do react-pdf, então o texto continua selecionável, a paginação é
// real e o arquivo fica leve. As cores vêm de shared/reportTheme, que espelha
// a paleta do app — é o que mantém o PDF com a mesma cara do sistema.
//
// Tipografia: usamos Helvetica (embutida no PDF). O app usa Inter, mas
// registrar uma fonte externa exigiria baixá-la em tempo de execução, o que a
// CSP do projeto bloqueia (connect-src não libera fonts.gstatic.com).
//
// Este módulo inteiro é carregado sob demanda (o painel do projeto faz
// `import()` ao clicar em PDF), então a biblioteca — que é grande — fica num
// chunk separado e não pesa no carregamento inicial do app.
// ─────────────────────────────────────────────────────────────────────────────

// React entra explicitamente porque este modulo tambem e renderizado fora do
// Vite (scripts com tsx usam o transform classico de JSX, que precisa de
// `React` no escopo). No build do app o import e simplesmente ignorado.
import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  Image,
  StyleSheet,
  Svg,
  Circle,
  Rect,
  pdf,
} from "@react-pdf/renderer";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
import {
  REPORT_COLORS,
  STATUS_COLORS,
  DEAL_STATUS_TEXT,
  REPORT_BRAND,
  DOC_COLORS,
  DOC_FOOTER,
} from "@shared/reportTheme";
import { LOGO_MARK, LOGO_WORDMARK } from "./reportLogo";
import { formatBRL, priceToNumber } from "@shared/money";

export type ProjectReport = inferRouterOutputs<AppRouter>["deals"]["reportData"];

const C = REPORT_COLORS;

// ─── Helpers de formatação ───────────────────────────────────────────────────

/**
 * Formata uma coluna `date` ("YYYY-MM-DD"). Nao passa por `new Date(string)`,
 * que leria o valor como UTC e mostraria o dia anterior no horario do Brasil.
 */
const day = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const [y, m, d] = value.split("-");
  if (!y || !m || !d) return null;
  return `${d}/${m}/${y}`;
};

const dt = (d: Date | string | null | undefined): string => {
  if (!d) return "—";
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
};

const dtLong = (d: Date | string | null | undefined): string => {
  if (!d) return "—";
  const date = d instanceof Date ? d : new Date(d);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
};

const TASK_STATUS: Record<string, string> = {
  pendente: "Pendente",
  em_andamento: "Em andamento",
  concluida: "Concluída",
};
const TASK_PRIORITY: Record<string, string> = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
  urgente: "Urgente",
};

// ─── Estilos ─────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  page: {
    paddingTop: 0,
    paddingBottom: 46,
    paddingHorizontal: 0,
    fontFamily: "Helvetica",
    fontSize: 9,
    color: C.text,
    backgroundColor: "#FFFFFF",
  },
  // Cabecalho da marca — papel branco com o logo, igual a planilha oficial
  brandBar: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 32,
    paddingTop: 18,
    paddingBottom: 12,
    borderBottomWidth: 2,
    borderBottomColor: DOC_COLORS.ink,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  brandLeft: { flexDirection: "row", alignItems: "flex-end", gap: 7 },
  brandMark: { width: (26 * LOGO_MARK.width) / LOGO_MARK.height, height: 26 },
  brandWordmark: {
    width: (11 * LOGO_WORDMARK.width) / LOGO_WORDMARK.height,
    height: 11,
    marginBottom: 2,
  },
  brandRight: { alignItems: "flex-end" },
  brandDocType: {
    color: DOC_COLORS.ink,
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    letterSpacing: 1,
  },
  brandDate: { color: DOC_COLORS.muted, fontSize: 8, marginTop: 3 },

  body: { paddingHorizontal: 32, paddingTop: 18 },

  // Título do projeto
  projectTitle: { fontSize: 17, fontFamily: "Helvetica-Bold", color: C.text },
  projectSub: { fontSize: 10, color: C.textMuted, marginTop: 3 },
  badgeRow: { flexDirection: "row", marginTop: 8, gap: 6 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 3 },
  badgeText: { fontSize: 8, fontFamily: "Helvetica-Bold", color: "#FFFFFF" },
  badgeOutline: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 3,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.surfaceAlt,
  },
  badgeOutlineText: { fontSize: 8, color: C.textMuted },

  // Cartões de indicador
  kpiRow: { flexDirection: "row", gap: 8, marginTop: 16 },
  kpi: {
    flex: 1,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 5,
    padding: 9,
    backgroundColor: C.surfaceAlt,
  },
  kpiLabel: { fontSize: 7, color: C.textMuted, letterSpacing: 0.6, textTransform: "uppercase" },
  kpiValue: { fontSize: 14, fontFamily: "Helvetica-Bold", color: C.text, marginTop: 4 },
  kpiHint: { fontSize: 7, color: C.textMuted, marginTop: 2 },

  // Seções
  section: { marginTop: 18 },
  sectionTitle: {
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    color: C.text,
    marginBottom: 7,
    paddingBottom: 4,
    borderBottomWidth: 1.5,
    borderBottomColor: C.primary,
  },

  // Grade de informações
  infoGrid: { flexDirection: "row", flexWrap: "wrap" },
  infoCell: { width: "33.33%", paddingVertical: 5, paddingRight: 8 },
  infoLabel: { fontSize: 7, color: C.textMuted, letterSpacing: 0.5, textTransform: "uppercase" },
  infoValue: { fontSize: 9.5, color: C.text, marginTop: 2 },

  // Tabelas
  th: {
    flexDirection: "row",
    backgroundColor: C.primary,
    paddingVertical: 6,
    paddingHorizontal: 7,
  },
  thText: { color: "#FFFFFF", fontSize: 8, fontFamily: "Helvetica-Bold" },
  tr: {
    flexDirection: "row",
    paddingVertical: 5,
    paddingHorizontal: 7,
    borderBottomWidth: 0.5,
    borderBottomColor: C.border,
  },
  trAlt: { backgroundColor: C.surfaceAlt },
  td: { fontSize: 8.5, color: C.text },
  tdMuted: { fontSize: 8.5, color: C.textMuted },
  totalRow: {
    flexDirection: "row",
    paddingVertical: 6,
    paddingHorizontal: 7,
    borderTopWidth: 1.5,
    borderTopColor: C.primary,
    backgroundColor: C.primaryLight,
  },
  totalText: { fontSize: 9, fontFamily: "Helvetica-Bold", color: C.text },

  // Etapas
  stepRow: { flexDirection: "row", alignItems: "center", paddingVertical: 4 },
  stepIndex: { fontSize: 8, color: C.textMuted, width: 16 },
  stepTitle: { fontSize: 9, color: C.text, flex: 1 },
  stepDone: { fontSize: 9, color: C.textMuted, flex: 1, textDecoration: "line-through" },
  stepTag: { fontSize: 7.5, fontFamily: "Helvetica-Bold" },

  // Trilha do funil
  trail: { flexDirection: "row", gap: 4, marginTop: 4 },
  trailItem: { flex: 1, alignItems: "center" },
  trailBar: { height: 4, width: "100%", borderRadius: 2 },
  trailLabel: { fontSize: 6.5, marginTop: 3, textAlign: "center" },

  // Histórico
  noteItem: {
    borderLeftWidth: 2,
    borderLeftColor: C.border,
    paddingLeft: 8,
    paddingVertical: 4,
    marginBottom: 5,
  },
  noteMeta: { fontSize: 7, color: C.textMuted, marginBottom: 2 },
  noteBody: { fontSize: 8.5, color: C.text, lineHeight: 1.35 },

  // Bloco de observações
  notesBox: {
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 5,
    padding: 10,
    backgroundColor: C.surfaceAlt,
  },

  empty: { fontSize: 8.5, color: C.textMuted, fontStyle: "italic", paddingVertical: 4 },

  footer: {
    position: "absolute",
    bottom: 18,
    left: 32,
    right: 32,
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 0.5,
    borderTopColor: C.border,
    paddingTop: 6,
  },
  footerText: { fontSize: 7, color: C.textMuted },
});

// ─── Componentes ─────────────────────────────────────────────────────────────

/** Anel de progresso — mesmo indicador que o card do projeto exibe na tela. */
function ProgressDonut({ percent, size = 78 }: { percent: number; size?: number }) {
  const stroke = 9;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const filled = (Math.min(100, Math.max(0, percent)) / 100) * circ;
  const color = percent >= 100 ? C.success : percent > 0 ? C.primary : C.border;
  return (
    <View style={{ width: size, height: size, position: "relative" }}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={C.border}
          strokeWidth={stroke}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeDasharray={`${filled} ${circ - filled}`}
          strokeLinecap="round"
          // -90° para o preenchimento começar no topo, como no app.
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: size,
          height: size,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ fontSize: 15, fontFamily: "Helvetica-Bold", color: C.text }}>
          {percent}%
        </Text>
        <Text style={{ fontSize: 6, color: C.textMuted }}>concluído</Text>
      </View>
    </View>
  );
}

/** Barra horizontal simples — usada na distribuição de valor por produto. */
function BarChart({
  items,
}: {
  items: { label: string; value: number }[];
}) {
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <View>
      {items.map((it, i) => (
        <View key={i} style={{ marginBottom: 6 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 2 }}>
            <Text style={{ fontSize: 8, color: C.text }}>{it.label}</Text>
            <Text style={{ fontSize: 8, color: C.textMuted }}>{formatBRL(it.value)}</Text>
          </View>
          <Svg width="100%" height={7}>
            <Rect x={0} y={0} width="100%" height={7} rx={3} fill={C.border} />
            <Rect
              x={0}
              y={0}
              width={`${(it.value / max) * 100}%`}
              height={7}
              rx={3}
              fill={C.primary}
            />
          </Svg>
        </View>
      ))}
    </View>
  );
}

function Info({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <View style={s.infoCell}>
      <Text style={s.infoLabel}>{label}</Text>
      <Text style={s.infoValue}>{value?.trim() ? value : "—"}</Text>
    </View>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={s.kpi}>
      <Text style={s.kpiLabel}>{label}</Text>
      <Text style={s.kpiValue}>{value}</Text>
      {hint ? <Text style={s.kpiHint}>{hint}</Text> : null}
    </View>
  );
}

// ─── Documento ───────────────────────────────────────────────────────────────

export function ProjectReportDocument({ data }: { data: ProjectReport }) {
  const { deal, lead, products, steps, tasks, timeline, progress, pipeline } = data;

  const percent =
    progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0;
  // Mapa compartilhado com a planilha, para o selo do PDF nao divergir dela.
  const statusColor = STATUS_COLORS[deal.status] ?? C.info;
  const client = lead?.company?.trim() || lead?.name || "Sem cliente";

  const productRows = products.map((p) => ({
    ...p,
    subtotal: priceToNumber(p.price) * p.quantity,
  }));
  const productsTotal = productRows.reduce((sum, p) => sum + p.subtotal, 0);
  const pricedProducts = productRows.filter((p) => p.subtotal > 0);
  const openTasks = tasks.filter((t) => t.status !== "concluida").length;

  return (
    <Document
      title={`Relatório — ${deal.title}`}
      author="Legacy CRM"
      subject={`Projeto ${deal.title}`}
    >
      <Page size="A4" style={s.page}>
        {/* Faixa da marca — repete em todas as páginas */}
        <View style={s.brandBar} fixed>
          <View style={s.brandLeft}>
            <Image style={s.brandMark} src={LOGO_MARK.dataUri} />
            <Image style={s.brandWordmark} src={LOGO_WORDMARK.dataUri} />
          </View>
          <View style={s.brandRight}>
            <Text style={s.brandDocType}>RELATÓRIO DE PROJETO</Text>
            <Text style={s.brandDate}>Emitido em {dtLong(data.generatedAt)}</Text>
          </View>
        </View>

        <View style={s.body}>
          {/* Identificação */}
          <Text style={s.projectTitle}>{deal.title}</Text>
          <Text style={s.projectSub}>
            {client}
            {lead?.name && lead.company ? ` · ${lead.name}` : ""}
          </Text>
          <View style={s.badgeRow}>
            <View style={[s.badge, { backgroundColor: statusColor }]}>
              <Text style={s.badgeText}>
                {(DEAL_STATUS_TEXT[deal.status] ?? deal.status).toUpperCase()}
              </Text>
            </View>
            {deal.proposalNumber ? (
              <View style={s.badgeOutline}>
                <Text style={s.badgeOutlineText}>Proposta nº {deal.proposalNumber}</Text>
              </View>
            ) : null}
            {data.stageName ? (
              <View style={s.badgeOutline}>
                <Text style={s.badgeOutlineText}>{data.stageName}</Text>
              </View>
            ) : null}
          </View>

          {/* Indicadores */}
          <View style={s.kpiRow}>
            <Kpi
              label="Valor do projeto"
              value={formatBRL(deal.value, "—")}
              hint={productsTotal > 0 ? `Produtos: ${formatBRL(productsTotal)}` : undefined}
            />
            <Kpi
              label="Progresso"
              value={`${percent}%`}
              hint={`${progress.done} de ${progress.total} etapas`}
            />
            <Kpi
              label="Probabilidade"
              value={`${deal.probability}%`}
              hint="Chance de fechamento"
            />
            <Kpi
              label="Tarefas abertas"
              value={String(openTasks)}
              hint={`${tasks.length} no total`}
            />
          </View>

          {/* Progresso + trilha do funil */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>Andamento</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
              <ProgressDonut percent={percent} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 7, color: C.textMuted, letterSpacing: 0.5 }}>
                  ETAPA NO FUNIL
                </Text>
                <View style={s.trail}>
                  {pipeline.map((st) => (
                    <View key={st.id} style={s.trailItem}>
                      <View
                        style={[
                          s.trailBar,
                          { backgroundColor: st.current ? C.primary : C.border },
                        ]}
                      />
                      <Text
                        style={[
                          s.trailLabel,
                          {
                            color: st.current ? C.primary : C.textMuted,
                            fontFamily: st.current ? "Helvetica-Bold" : "Helvetica",
                          },
                        ]}
                      >
                        {st.name}
                      </Text>
                    </View>
                  ))}
                </View>
                {pricedProducts.length > 0 ? (
                  <View style={{ marginTop: 12 }}>
                    <Text
                      style={{ fontSize: 7, color: C.textMuted, letterSpacing: 0.5, marginBottom: 4 }}
                    >
                      COMPOSIÇÃO DO VALOR
                    </Text>
                    <BarChart
                      items={pricedProducts
                        .sort((a, b) => b.subtotal - a.subtotal)
                        .slice(0, 5)
                        .map((p) => ({
                          label: p.quantity > 1 ? `${p.quantity}× ${p.name}` : p.name,
                          value: p.subtotal,
                        }))}
                    />
                  </View>
                ) : null}
              </View>
            </View>
          </View>

          {/* Dados gerais */}
          <View style={s.section} wrap={false}>
            <Text style={s.sectionTitle}>Informações do projeto</Text>
            <View style={s.infoGrid}>
              <Info label="Cliente" value={lead?.company ?? lead?.name} />
              <Info label="Contato" value={lead?.name} />
              <Info label="Responsável" value={data.assignedToName} />
              <Info label="E-mail" value={lead?.email} />
              <Info label="Telefone" value={lead?.phone} />
              <Info
                label="Localidade"
                value={[lead?.city, lead?.state].filter(Boolean).join(" / ") || null}
              />
              <Info label="Etapa atual" value={data.stageName} />
              <Info label="Criado por" value={data.createdByName} />
              <Info label="Sigla" value={data.siglaCode} />
              <Info label="Nº da proposta" value={deal.proposalNumber} />
              <Info label="Início do projeto" value={day(deal.startDate)} />
              <Info label="Fechamento do projeto" value={day(deal.endDate)} />
              <Info label="Criado em" value={dt(deal.createdAt)} />
              <Info label="Atualizado em" value={dt(deal.updatedAt)} />
              <Info label="Fechado em" value={deal.closedAt ? dt(deal.closedAt) : null} />
            </View>
          </View>

          {/* Produtos */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>Produtos</Text>
            {productRows.length === 0 ? (
              <Text style={s.empty}>Nenhum produto vinculado a este projeto.</Text>
            ) : (
              <View>
                <View style={s.th}>
                  <Text style={[s.thText, { flex: 1 }]}>Produto</Text>
                  <Text style={[s.thText, { width: 42, textAlign: "right" }]}>Qtd</Text>
                  <Text style={[s.thText, { width: 78, textAlign: "right" }]}>Valor unit.</Text>
                  <Text style={[s.thText, { width: 82, textAlign: "right" }]}>Subtotal</Text>
                </View>
                {productRows.map((p, i) => (
                  <View key={i} style={[s.tr, ...(i % 2 ? [s.trAlt] : [])]}>
                    <Text style={[s.td, { flex: 1 }]}>{p.name}</Text>
                    <Text style={[s.td, { width: 42, textAlign: "right" }]}>{p.quantity}</Text>
                    <Text style={[s.tdMuted, { width: 78, textAlign: "right" }]}>
                      {p.price ? formatBRL(p.price) : "sem preço"}
                    </Text>
                    <Text style={[s.td, { width: 82, textAlign: "right" }]}>
                      {p.subtotal > 0 ? formatBRL(p.subtotal) : "—"}
                    </Text>
                  </View>
                ))}
                <View style={s.totalRow}>
                  <Text style={[s.totalText, { flex: 1 }]}>TOTAL DOS PRODUTOS</Text>
                  <Text style={[s.totalText, { width: 82, textAlign: "right" }]}>
                    {formatBRL(productsTotal)}
                  </Text>
                </View>
              </View>
            )}
          </View>

          {/* Etapas */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>
              Etapas do projeto ({progress.done}/{progress.total})
            </Text>
            {steps.length === 0 ? (
              <Text style={s.empty}>Nenhuma etapa cadastrada.</Text>
            ) : (
              steps
                .slice()
                .sort((a, b) => a.position - b.position)
                .map((st, i) => (
                  <View key={i} style={s.stepRow}>
                    <Text style={s.stepIndex}>{i + 1}.</Text>
                    <Text style={st.completed ? s.stepDone : s.stepTitle}>{st.title}</Text>
                    <Text
                      style={[
                        s.stepTag,
                        { color: st.completed ? C.success : C.textMuted },
                      ]}
                    >
                      {st.completed ? "CONCLUÍDA" : "PENDENTE"}
                    </Text>
                  </View>
                ))
            )}
          </View>

          {/* Tarefas */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>Tarefas vinculadas</Text>
            {tasks.length === 0 ? (
              <Text style={s.empty}>Nenhuma tarefa vinculada a este projeto.</Text>
            ) : (
              <View>
                <View style={s.th}>
                  <Text style={[s.thText, { flex: 1 }]}>Tarefa</Text>
                  <Text style={[s.thText, { width: 74 }]}>Status</Text>
                  <Text style={[s.thText, { width: 54 }]}>Prioridade</Text>
                  <Text style={[s.thText, { width: 56 }]}>Prazo</Text>
                  <Text style={[s.thText, { width: 82 }]}>Responsável</Text>
                </View>
                {tasks.map((t, i) => (
                  <View key={i} style={[s.tr, ...(i % 2 ? [s.trAlt] : [])]}>
                    <Text style={[s.td, { flex: 1 }]}>{t.title}</Text>
                    <Text style={[s.tdMuted, { width: 74 }]}>
                      {TASK_STATUS[t.status] ?? t.status}
                    </Text>
                    <Text style={[s.tdMuted, { width: 54 }]}>
                      {TASK_PRIORITY[t.priority] ?? t.priority}
                    </Text>
                    <Text style={[s.tdMuted, { width: 56 }]}>{dt(t.dueDate)}</Text>
                    <Text style={[s.tdMuted, { width: 82 }]}>{t.assignedToName ?? "—"}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>

          {/* Observações */}
          {deal.notes?.trim() ? (
            <View style={s.section} wrap={false}>
              <Text style={s.sectionTitle}>Observações</Text>
              <View style={s.notesBox}>
                <Text style={s.noteBody}>{deal.notes}</Text>
              </View>
            </View>
          ) : null}

          {/* Histórico */}
          <View style={s.section}>
            <Text style={s.sectionTitle}>Histórico do projeto</Text>
            {timeline.length === 0 ? (
              <Text style={s.empty}>Nenhuma publicação registrada.</Text>
            ) : (
              timeline.map((n, i) => (
                <View key={i} style={s.noteItem} wrap={false}>
                  <Text style={s.noteMeta}>
                    {dtLong(n.createdAt)} · {n.authorName ?? "Sistema"}
                    {n.attachments > 0 ? ` · ${n.attachments} anexo(s)` : ""}
                  </Text>
                  <Text style={s.noteBody}>{n.body}</Text>
                </View>
              ))
            )}
          </View>
        </View>

        {/* Rodapé com numeração — repete em todas as páginas */}
        <View style={s.footer} fixed>
          <Text style={s.footerText}>
            {DOC_FOOTER} · {REPORT_BRAND.footer} · {deal.title}
          </Text>
          <Text
            style={s.footerText}
            render={({ pageNumber, totalPages }) => `Página ${pageNumber} de ${totalPages}`}
          />
        </View>
      </Page>
    </Document>
  );
}

/** Gera o PDF e dispara o download no navegador. */
export async function downloadProjectPdf(data: ProjectReport): Promise<void> {
  const blob = await pdf(<ProjectReportDocument data={data} />).toBlob();
  const slug = data.deal.title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .toLowerCase()
    .slice(0, 60);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `relatorio-${slug || "projeto"}-${new Date().toISOString().slice(0, 10)}.pdf`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
