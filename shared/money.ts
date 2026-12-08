// ─────────────────────────────────────────────────────────────────────────────
// Formatação e soma de valores monetários (BRL), compartilhada client/server.
//
// Convenção do projeto: valores monetários trafegam como STRING decimal
// ("1234.56") — é assim que o Postgres devolve `numeric` e o que o
// CurrencyInput produz. Converter para Number só na hora de somar/exibir.
// ─────────────────────────────────────────────────────────────────────────────

const BRL = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "1234.56" → "R$ 1.234,56". Valor ausente/inválido vira `fallback`. */
export function formatBRL(
  value: string | number | null | undefined,
  fallback = "—",
): string {
  const n = typeof value === "number" ? value : Number(value ?? NaN);
  if (!Number.isFinite(n)) return fallback;
  return BRL.format(n);
}

/** Preço unitário como número; produto sem preço (null) vale 0. */
export function priceToNumber(value: string | null | undefined): number {
  const n = Number(value ?? NaN);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Soma `preço unitário × quantidade` dos itens de um projeto.
 * Retorna string decimal com 2 casas ("1234.56"), pronta para o campo `value`.
 */
export function sumItemsTotal(
  items: { quantity: number; price: string | null | undefined }[],
): string {
  const total = items.reduce(
    (sum, it) => sum + priceToNumber(it.price) * (it.quantity || 0),
    0,
  );
  return total.toFixed(2);
}
