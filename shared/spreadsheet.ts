// ─────────────────────────────────────────────────────────────────────────────
// Proteção contra CSV/Formula Injection na exportação de planilhas.
//
// Excel, LibreOffice e Google Sheets interpretam como FÓRMULA qualquer célula
// que comece com = + - @ (ou TAB/CR). Como o CRM exporta texto digitado pelo
// usuário (nome de lead, título de projeto, anotações), um cadastro como
//   =cmd|'/c calc'!A1
// executaria ao abrir o arquivo na máquina de quem baixou o relatório.
//
// A correção padrão (OWASP) é prefixar a célula com apóstrofo, que força o
// Excel a tratar o conteúdo como texto. O apóstrofo não aparece na célula.
// ─────────────────────────────────────────────────────────────────────────────

const FORMULA_START = /^[=+\-@\t\r]/;

/** Neutraliza uma célula se ela puder ser lida como fórmula. */
export function safeCell<T>(value: T): T | string {
  if (typeof value !== "string") return value;
  return FORMULA_START.test(value) ? `'${value}` : value;
}

/** Aplica `safeCell` a todos os valores de todas as linhas. */
export function sanitizeRows<T extends Record<string, unknown>>(rows: T[]): T[] {
  return rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(row)) {
      out[key] = safeCell(value);
    }
    return out as T;
  });
}

// ─── Metadados de coluna ─────────────────────────────────────────────────────
// O servidor descreve cada coluna (rótulo, tipo e largura) e o cliente usa
// isso para formatar a planilha: datas como data de verdade, dinheiro com
// separador de milhar, percentual como percentual. Sem esses metadados o Excel
// trataria tudo como texto e o usuário não conseguiria somar nem ordenar.

export type ReportColumnType =
  | "text"
  | "integer"
  | "number"
  | "currency"
  | "percent"
  | "date";

export type ReportColumn = {
  /** Chave correspondente no objeto da linha. */
  key: string;
  /** Rótulo exibido no cabeçalho. */
  label: string;
  type?: ReportColumnType;
  /** Largura em caracteres; quando ausente é calculada pelo conteúdo. */
  width?: number;
};

// ─── Agrupamento e resumo ────────────────────────────────────────────────────
// A planilha de projetos segue o formato da planilha de vendas usada pela
// diretoria: um quadro-resumo no topo e, abaixo, a lista quebrada em faixas
// coloridas por etapa, cada uma com subtotal. O servidor decide os grupos (é
// quem conhece as etapas); o cliente só desenha.

/** Chaves auxiliares que viajam na linha mas nunca viram coluna. */
export const META_KEYS = {
  /** Rótulo do grupo (faixa) a que a linha pertence. */
  group: "__grupo",
  /** Cor de destaque da linha, em hexadecimal. */
  color: "__cor",
  /** Marca a linha como total (fundo preto, texto branco). */
  total: "__total",
} as const;

export type ReportGroupDef = {
  /** Texto da faixa, em caixa alta. */
  label: string;
  /** Frase curta explicando o que a etapa significa. */
  description?: string;
  /** Cor de fundo da faixa. */
  color?: string;
};

export type ReportSummary = {
  /** Título do quadro (ex.: "RESUMO POR ETAPA"). */
  title: string;
  columns: ReportColumn[];
  rows: Record<string, unknown>[];
};

/** Remove as chaves auxiliares — o que sobra é o que vira coluna. */
export function stripMeta<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (!k.startsWith("__")) out[k] = v;
  }
  return out as T;
}
