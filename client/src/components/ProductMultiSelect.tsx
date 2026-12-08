// ─────────────────────────────────────────────────────────────────────────────
// Multi-seleção de Produtos COM quantidade para o formulário de Projeto.
// O catálogo vem de `products.list` (apenas ativos) e o valor é um array
// { productId, quantity }. Cada produto selecionado vira uma linha com stepper
// (− N +). Na lista o clique é um toggle simples (marca/desmarca) — quantidade
// só pelo stepper.
//
// A escolha acontece num diálogo centralizado (não num popover ancorado): a
// lista cabe inteira na tela, os produtos vêm agrupados por categoria e o
// catálogo não fica espremido ao lado do cabeçalho da seção.
// ─────────────────────────────────────────────────────────────────────────────
import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Check, ChevronsUpDown, Minus, Plus, X } from "lucide-react";
import { formatBRL, priceToNumber } from "@shared/money";
import {
  PRODUCT_CATEGORIES,
  productCategoryLabel,
  type ProductCategory,
} from "@shared/productCategories";

export type ProductItem = { productId: number; quantity: number };

export function ProductMultiSelect({
  value,
  onChange,
  sectionTitle,
}: {
  value: ProductItem[];
  onChange: (items: ProductItem[]) => void;
  /**
   * Quando informado, o componente desenha o proprio cabecalho de secao e o
   * gatilho "Adicionar" sobe para a direita dele, no lugar de ficar como um
   * campo largo embaixo da lista.
   */
  sectionTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const { data: products, isLoading } = trpc.products.list.useQuery();

  const nameById = new Map((products ?? []).map((p) => [p.id, p.name]));
  const priceById = new Map((products ?? []).map((p) => [p.id, p.price]));
  const qtyById = new Map(value.map((it) => [it.productId, it.quantity]));

  // Grupos por categoria na ordem fixa; "Sem categoria" (null) por último —
  // mesma ordenação da tela Produtos, para o catálogo ler igual nos dois lugares.
  const groups = useMemo(() => {
    const order: (ProductCategory | null)[] = [...PRODUCT_CATEGORIES, null];
    const all = products ?? [];
    return order
      .map((cat) => ({
        cat,
        items: all.filter((p) => (p.category ?? null) === cat),
      }))
      .filter((g) => g.items.length > 0);
  }, [products]);

  /**
   * Clica na lista: marca (qty 1) se ausente, desmarca se já estiver escolhido.
   * A lista é só seleção — quantidade se ajusta no stepper (− N +) da linha.
   */
  const toggle = (productId: number) => {
    if (value.some((it) => it.productId === productId)) return remove(productId);
    onChange([...value, { productId, quantity: 1 }]);
  };

  const setQuantity = (productId: number, quantity: number) => {
    if (quantity < 1) return remove(productId);
    onChange(value.map((it) => (it.productId === productId ? { ...it, quantity } : it)));
  };

  const remove = (productId: number) => {
    onChange(value.filter((it) => it.productId !== productId));
  };

  /** Gatilho do seletor — muda de forma conforme o componente tem secao. */
  const trigger = sectionTitle ? (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      aria-haspopup="dialog"
      onClick={() => setOpen(true)}
      className="h-6 px-1.5 text-[11px] text-primary hover:text-primary"
    >
      <Plus className="h-3 w-3 mr-1" /> Adicionar
    </Button>
  ) : (
    <Button
      type="button"
      variant="outline"
      aria-haspopup="dialog"
      onClick={() => setOpen(true)}
      className="w-full justify-between font-normal"
    >
      <span className="text-muted-foreground">
        {value.length === 0 ? "Selecionar produtos..." : "Adicionar mais produtos..."}
      </span>
      <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0 ml-2" />
    </Button>
  );

  const catalogIsEmpty = (products ?? []).length === 0 && !isLoading;

  const picker = (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-xl gap-0 p-0 overflow-hidden">
        <DialogHeader className="shrink-0 space-y-1 border-b border-border px-6 py-4 text-left">
          <DialogTitle className="text-base">Adicionar produtos</DialogTitle>
          <DialogDescription className="text-xs">
            Clique para marcar ou desmarcar. A quantidade você ajusta depois, na
            lista do projeto.
          </DialogDescription>
        </DialogHeader>

        <Command className="rounded-none bg-transparent">
          <CommandInput placeholder="Buscar produto..." className="h-11" />
          <CommandList className="max-h-[55vh] px-2 py-2">
            <CommandEmpty>
              {isLoading ? "Carregando..." : "Nenhum produto encontrado."}
            </CommandEmpty>
            {groups.map((g) => (
              <CommandGroup
                key={g.cat ?? "sem-categoria"}
                heading={productCategoryLabel(g.cat)}
                className="[&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.16em] [&_[cmdk-group-heading]]:text-primary"
              >
                {g.items.map((p) => {
                  const qty = qtyById.get(p.id);
                  const isSelected = qty !== undefined;
                  return (
                    <CommandItem
                      key={p.id}
                      value={p.name}
                      onSelect={() => toggle(p.id)}
                      className="gap-2 py-2.5"
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border ${
                          isSelected
                            ? "bg-primary border-primary text-primary-foreground"
                            : "border-muted-foreground/40"
                        }`}
                      >
                        {isSelected && <Check className="h-3 w-3" />}
                      </span>
                      <span className="flex-1 truncate">{p.name}</span>
                      <span
                        className="ml-2 shrink-0 text-xs text-muted-foreground tabular-nums"
                        title={p.price ? undefined : "Sem preço cadastrado"}
                      >
                        {formatBRL(p.price)}
                      </span>
                      {isSelected && (
                        <span className="ml-1 shrink-0 text-xs font-medium text-primary tabular-nums">
                          ×{qty}
                        </span>
                      )}
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>

        {catalogIsEmpty && (
          <div className="flex items-center gap-1.5 border-t border-border px-6 py-3 text-xs text-muted-foreground">
            <Plus className="h-3 w-3" /> Cadastre produtos em Produtos (menu Sistema).
          </div>
        )}

        <DialogFooter className="shrink-0 flex-row items-center justify-between gap-3 border-t border-border px-6 py-3 sm:justify-between">
          <span className="text-xs text-muted-foreground">
            {value.length === 0
              ? "Nenhum produto selecionado"
              : `${value.length} ${value.length === 1 ? "produto selecionado" : "produtos selecionados"}`}
          </span>
          <Button type="button" size="sm" onClick={() => setOpen(false)}>
            Concluir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return (
    <section className="space-y-3">
      {sectionTitle && (
        <div className="flex items-center gap-3">
          <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-primary shrink-0">
            {sectionTitle}
          </span>
          <span className="h-px flex-1 bg-border" />
          {trigger}
        </div>
      )}

      {sectionTitle && value.length === 0 && (
        <p className="text-xs text-muted-foreground">
          Nenhum produto selecionado — o projeto é identificado por eles.
        </p>
      )}

      {/* Cartoes dos produtos selecionados — nome + subtotal + stepper */}
      {value.length > 0 && (
        <div className="space-y-2">
          {value.map((it) => (
            <div
              key={it.productId}
              className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5"
            >
              <span className="flex-1 min-w-0 text-sm">
                <span className="block truncate font-medium text-foreground">
                  {nameById.get(it.productId) ?? `Produto #${it.productId}`}
                </span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground tabular-nums">
                  {priceById.get(it.productId)
                    ? `${formatBRL(priceById.get(it.productId))} × ${it.quantity} = ${formatBRL(
                        priceToNumber(priceById.get(it.productId)) * it.quantity,
                      )}`
                    : "Sem preço cadastrado"}
                </span>
              </span>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-6 w-6"
                  aria-label="Diminuir quantidade"
                  onClick={() => setQuantity(it.productId, it.quantity - 1)}
                >
                  <Minus className="h-3 w-3" />
                </Button>
                <span className="w-7 text-center text-sm font-medium tabular-nums">
                  {it.quantity}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-6 w-6"
                  aria-label="Aumentar quantidade"
                  onClick={() => setQuantity(it.productId, it.quantity + 1)}
                >
                  <Plus className="h-3 w-3" />
                </Button>
              </div>
              <button
                type="button"
                aria-label={`Remover ${nameById.get(it.productId) ?? "produto"}`}
                onClick={() => remove(it.productId)}
                className="shrink-0 rounded-sm p-1 text-muted-foreground hover:bg-foreground/10 hover:text-foreground transition-colors"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Sem cabecalho de secao o gatilho fica embaixo, como campo largo. */}
      {!sectionTitle && trigger}

      {picker}
    </section>
  );
}
