// ─────────────────────────────────────────────────────────────────────────────
// Identidade visual dos documentos exportados (Excel e PDF).
//
// O app define as cores em oklch (client/src/index.css), formato que nem o
// Excel nem o gerador de PDF entendem. Aqui ficam os mesmos tons já
// convertidos para hexadecimal, para que planilha e relatório saiam com a
// mesma cara do sistema.
//
// Se a paleta do app mudar, converta os novos valores e atualize aqui.
// ─────────────────────────────────────────────────────────────────────────────

export const REPORT_COLORS = {
  /** Azul da marca — cabeçalhos e destaques. */
  primary: "#214DBA",
  primaryDark: "#183A8C",
  primaryLight: "#EBEFF5",
  /** Texto principal e secundário. */
  text: "#0D1217",
  textMuted: "#646A70",
  /** Linhas, fundos e zebra das tabelas. */
  border: "#DFE2E4",
  surface: "#FFFFFF",
  surfaceAlt: "#F6F8FA",
  background: "#F9FAFB",
  /** Semânticas — mesmas do app. */
  success: "#20A04E",
  warning: "#D89700",
  danger: "#E7000B",
  info: "#008ECC",
} as const;

/** Cor de cada status de projeto, igual à usada nos badges do sistema. */
export const STATUS_COLORS: Record<string, string> = {
  open: REPORT_COLORS.info,
  won: REPORT_COLORS.success,
  lost: REPORT_COLORS.danger,
  reallocated: "#6D4AA3",
};

/** Rótulos de status de projeto (mesma nomenclatura da interface). */
export const DEAL_STATUS_TEXT: Record<string, string> = {
  open: "Em aberto",
  won: "Finalizado",
  lost: "Perdido",
  reallocated: "Realocado",
};

/** Nome exibido no cabeçalho dos documentos. */
export const REPORT_BRAND = {
  name: "LEGACY",
  subtitle: "CRM",
  /** Rodapé dos documentos. */
  footer: "Documento gerado automaticamente pelo Legacy CRM",
} as const;

// ─────────────────────────────────────────────────────────────────────────────
// Paleta dos documentos oficiais (planilha de vendas / relatórios impressos).
//
// Aqui o visual é o da papelaria da empresa — preto, cinza e as cores de
// etapa — e não o azul da interface. É intencional: o arquivo sai do sistema
// para reuniões e para o cliente, então segue a identidade da marca.
// ─────────────────────────────────────────────────────────────────────────────

export const DOC_COLORS = {
  /** Preto da marca — títulos, cabeçalho de tabela e linha de total. */
  ink: "#1A1A1A",
  /** Cinza dos textos de apoio (subtítulo, rodapé, confidencialidade). */
  muted: "#7A7A7A",
  /** Cinza dos rótulos de seção. */
  label: "#404040",
  /** Zebra das linhas. */
  zebra: "#F6F6F6",
  /** Fundo das linhas de subtotal. */
  subtotal: "#DEDEDE",
  border: "#D9D9D9",
  white: "#FFFFFF",
} as const;

/** Aviso de confidencialidade do cabeçalho. */
export const DOC_CONFIDENTIAL =
  "LEGACY TECNOLOGIA, TREINAMENTOS E IMPORTAÇÃO LTDA\nDocumento confidencial";

/** Rodapé dos documentos. */
export const DOC_FOOTER =
  "Legacy Tecnologia, Treinamentos e Importação Ltda";

/** Normaliza para comparar nomes de etapa sem depender de acento/caixa. */
function slug(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Cor e descrição de cada faixa da planilha de projetos. As chaves cobrem as
 * colunas do Kanban e as duas situações que no sistema são abas (finalizados
 * e perdidos). Etapa nova que não esteja aqui cai no cinza padrão.
 */
const BANDS: Record<string, { color: string; description: string }> = {
  finalizados: { color: "#1E7B4D", description: "Projetos ganhos e encerrados" },
  "aguardando pagamento": {
    color: "#0F766E",
    description: "Entregue, aguardando pagamento",
  },
  "fase de entrega": {
    color: "#B8860B",
    description: "Contratados, em execução / entrega",
  },
  "em andamento": { color: "#2E5C8A", description: "Negociação em curso" },
  planejamento: {
    color: "#5B6E80",
    description: "Demanda mapeada, processo ainda não aberto",
  },
  perdidos: { color: "#8A2E2E", description: "Oportunidades não convertidas" },
  realocados: {
    color: "#6D4AA3",
    description: "Encaminhados para outro processo ou exercício",
  },
};

export function reportBandFor(name: string): { color: string; description: string } {
  return BANDS[slug(name)] ?? { color: DOC_COLORS.label, description: "" };
}
