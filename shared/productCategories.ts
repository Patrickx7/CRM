// Categorias fixas do catálogo de produtos. Os slugs batem com o pgEnum
// `product_category` no schema; os rótulos são exibidos na UI.
export const PRODUCT_CATEGORIES = [
  "software",
  "licenca",
  "curso",
  "ferramenta",
  "servico",
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  software: "Softwares",
  licenca: "Licenças",
  curso: "Cursos",
  ferramenta: "Ferramentas",
  servico: "Serviços",
};

/** Rótulo de categoria (ou "Sem categoria" quando null). */
export function productCategoryLabel(c: ProductCategory | null | undefined): string {
  return c ? PRODUCT_CATEGORY_LABELS[c] : "Sem categoria";
}
