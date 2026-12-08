// ─────────────────────────────────────────────────────────────────────────────
// Busca "inteligente" de texto, compartilhada pela UI.
//
// Objetivos (nesta ordem):
// 1. Ignorar acentuação e caixa — "licenca" acha "Licença".
// 2. Vários termos: "mobiledit pro" acha o registro que tenha as duas
//    palavras, em QUALQUER campo e em qualquer ordem.
// 3. Tolerar erro de digitação — "mobledit" ainda acha "MobilEdit".
//
// A tolerância a erro só entra quando o termo NÃO é encontrado como trecho
// exato, e nunca em termos muito curtos (senão "pro" acharia "pra", "top"...).
// ─────────────────────────────────────────────────────────────────────────────

/** "Licença Pro" → "licenca pro" (sem acento, minúsculo). */
export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Quebra a busca em termos já normalizados. */
export function searchTerms(query: string): string[] {
  const normalized = normalizeText(query).trim();
  return normalized ? normalized.split(/\s+/).filter(Boolean) : [];
}

/**
 * Distância de edição (Levenshtein) com corte: para assim que passa de `max`,
 * evitando trabalho à toa em palavras longas e sem relação.
 */
function editDistanceWithin(a: string, b: string, max: number): boolean {
  if (Math.abs(a.length - b.length) > max) return false;
  if (a === b) return true;

  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(
        prev[j] + 1, // remoção
        curr[j - 1] + 1, // inserção
        prev[j - 1] + cost, // substituição
      );
      curr.push(value);
      if (value < rowMin) rowMin = value;
    }
    // Nenhuma célula da linha está dentro do limite → não há como melhorar.
    if (rowMin > max) return false;
    prev = curr;
  }
  return prev[b.length] <= max;
}

/** Quantos erros de digitação tolerar num termo desse tamanho. */
function typoBudget(term: string): number {
  if (term.length >= 8) return 2;
  if (term.length >= 5) return 1;
  return 0; // termos curtos exigem correspondência exata
}

/**
 * O termo aparece no texto? Primeiro como trecho exato; se não, compara com
 * cada palavra do texto tolerando erro de digitação.
 */
function termMatches(term: string, haystack: string, words: string[]): boolean {
  if (haystack.includes(term)) return true;
  const budget = typoBudget(term);
  if (budget === 0) return false;
  return words.some((word) => editDistanceWithin(term, word, budget));
}

/**
 * Todos os termos precisam ser encontrados em algum dos campos (E entre os
 * termos, OU entre os campos). Sem termos = tudo passa.
 */
export function matchesSearch(
  fields: (string | null | undefined)[],
  terms: string[],
): boolean {
  if (terms.length === 0) return true;
  const haystack = normalizeText(fields.filter(Boolean).join(" "));
  const words = haystack.split(/[^a-z0-9]+/).filter(Boolean);
  return terms.every((term) => termMatches(term, haystack, words));
}
