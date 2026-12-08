import React, { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Plus, Pencil, Trash2, Package, Power, History, Search } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  PRODUCT_CATEGORIES,
  PRODUCT_CATEGORY_LABELS,
  productCategoryLabel,
  type ProductCategory,
} from "@shared/productCategories";
import { formatBRL } from "@shared/money";
import { CurrencyInput } from "@/components/CurrencyInput";

type ProductRow = {
  id: number;
  name: string;
  category: ProductCategory | null;
  price: string | null;
  active: boolean;
  createdAt: string | Date;
};

// ─── Modal criar/editar produto ──────────────────────────────────────────────

function ProductModal({
  open,
  onClose,
  initial,
  productId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  initial?: { name: string; category: ProductCategory | null; price: string | null };
  productId?: number;
  onSaved: () => void;
}) {
  const isEdit = !!productId;
  const [name, setName] = useState(initial?.name ?? "");
  const [category, setCategory] = useState<ProductCategory | "">(initial?.category ?? "");
  const [price, setPrice] = useState(initial?.price ?? "");

  const createMut = trpc.products.create.useMutation();
  const updateMut = trpc.products.update.useMutation();
  const submitting = createMut.isPending || updateMut.isPending;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Informe o nome do produto.");
      return;
    }
    if (!category) {
      toast.error("Selecione a categoria do produto.");
      return;
    }
    try {
      // "" = sem preço → null (limpa no update, fica vazio no create).
      const priceValue = price || null;
      if (isEdit) {
        await updateMut.mutateAsync({ id: productId!, name, category, price: priceValue });
        toast.success("Produto atualizado.");
      } else {
        await createMut.mutateAsync({ name, category, price: priceValue });
        toast.success("Produto criado.");
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Editar Produto" : "Novo Produto"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label>Nome do produto *</Label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: CRM Enterprise, Consultoria..."
              autoFocus
              maxLength={150}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label>Categoria *</Label>
            <Select value={category} onValueChange={(v) => setCategory(v as ProductCategory)}>
              <SelectTrigger>
                <SelectValue placeholder="Selecione uma categoria" />
              </SelectTrigger>
              <SelectContent>
                {PRODUCT_CATEGORIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {PRODUCT_CATEGORY_LABELS[c]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Valor unitário</Label>
            <CurrencyInput value={price} onChange={setPrice} placeholder="R$ 0,00" />
            <p className="text-[11px] text-muted-foreground">
              Opcional. Usado para somar o valor automaticamente ao adicionar o
              produto em um projeto novo. Deixe vazio para não ter preço.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={submitting}>
              {isEdit ? "Salvar" : "Criar produto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Histórico de alterações (auditoria — só Master) ─────────────────────────

const AUDIT_ACTION_META: Record<string, { label: string; cls: string }> = {
  "product.create": {
    label: "Criado",
    cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 ring-emerald-500/20",
  },
  "product.update": {
    label: "Atualizado",
    cls: "bg-blue-500/15 text-blue-600 dark:text-blue-300 ring-blue-500/20",
  },
  "product.delete": {
    label: "Excluído",
    cls: "bg-red-500/15 text-red-600 dark:text-red-300 ring-red-500/20",
  },
};

// O `details` da auditoria acumulou formatos de épocas diferentes:
//   1. antigo   → JSON cru do payload: {"name":"X","category":"curso"}
//   2. criação  → `Nome do produto (slug_da_categoria)`
//   3. atual    → `Nome do produto — preço: R$ 1,00 → R$ 2,00; nome: "A" → "B"`
// Tudo é convertido para { title, lines } para exibir de forma legível — assim
// os registros já gravados no banco também aparecem bonitos, sem migração.

const AUDIT_FIELD_LABELS: Record<string, string> = {
  name: "Nome",
  category: "Categoria",
  price: "Valor",
  active: "Status",
};

function isCategorySlug(v: string): v is ProductCategory {
  return (PRODUCT_CATEGORIES as readonly string[]).includes(v);
}

function auditFieldValue(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "vazio";
  if (field === "category" && typeof value === "string" && isCategorySlug(value)) {
    return productCategoryLabel(value);
  }
  if (field === "price") return formatBRL(value as string, "sem preço");
  if (field === "active") return value ? "Ativo" : "Inativo";
  return String(value);
}

function parseAuditDetails(details: string | null): {
  title: string | null;
  lines: string[];
} {
  const raw = details?.trim();
  if (!raw) return { title: null, lines: [] };

  // 1. JSON cru dos registros antigos.
  if (raw.startsWith("{")) {
    try {
      const { name, ...rest } = JSON.parse(raw) as Record<string, unknown>;
      const lines = Object.entries(rest).map(
        ([k, v]) => `${AUDIT_FIELD_LABELS[k] ?? k}: ${auditFieldValue(k, v)}`,
      );
      return {
        title: typeof name === "string" ? name : null,
        lines: lines.length > 0 ? lines : ["Nome atualizado"],
      };
    } catch {
      // Não era JSON válido — segue para os formatos de texto.
    }
  }

  // 2. Criação: `Nome (slug)`.
  const created = raw.match(/^(.*?)\s+\(([a-z_]+)\)$/);
  if (created && isCategorySlug(created[2])) {
    return {
      title: created[1],
      lines: [`Categoria: ${productCategoryLabel(created[2])}`],
    };
  }

  // 3. Formato atual: `Nome — mudança; mudança`.
  const sep = raw.indexOf(" — ");
  if (sep > 0) {
    return {
      title: raw.slice(0, sep),
      lines: raw
        .slice(sep + 3)
        .split("; ")
        .filter(Boolean)
        .map((l) => l.charAt(0).toUpperCase() + l.slice(1)),
    };
  }

  return { title: raw, lines: [] };
}

function ProductHistoryDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const historyQuery = trpc.products.history.useQuery(undefined, { enabled: open });
  const rows = historyQuery.data ?? [];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <History className="h-5 w-5 text-primary" />
            Histórico de alterações do catálogo
          </DialogTitle>
        </DialogHeader>
        <div className="max-h-[60vh] overflow-y-auto -mx-1 px-1">
          {historyQuery.isLoading ? (
            <div className="space-y-2 py-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-14 rounded-lg bg-muted animate-pulse" />
              ))}
            </div>
          ) : rows.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Nenhuma alteração registrada ainda.
            </p>
          ) : (
            <div className="divide-y divide-border">
              {rows.map((r) => {
                const meta = AUDIT_ACTION_META[r.action] ?? {
                  label: r.action,
                  cls: "bg-muted text-muted-foreground ring-border",
                };
                const { title, lines } = parseAuditDetails(r.details);
                // Exclusão nunca gravou detalhes nos registros antigos.
                const empty = !title && lines.length === 0;
                return (
                  <div key={r.id} className="py-3 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span
                        className={`inline-flex items-center rounded-md ring-1 px-1.5 py-0.5 text-[10px] font-medium ${meta.cls}`}
                      >
                        {meta.label}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {format(new Date(r.createdAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}
                        {" · "}
                        {r.actorName}
                      </span>
                    </div>
                    {title && (
                      <p className="text-sm font-medium text-foreground break-words">
                        {title}
                      </p>
                    )}
                    {lines.length > 0 && (
                      <ul className="space-y-0.5">
                        {lines.map((line, i) => (
                          <li
                            key={i}
                            className="flex gap-1.5 text-xs text-muted-foreground break-words"
                          >
                            <span aria-hidden className="text-muted-foreground/50">
                              •
                            </span>
                            <span className="min-w-0">{line}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {empty && (
                      <p className="text-sm text-muted-foreground italic">
                        Produto removido do catálogo.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ─── Linha de produto ────────────────────────────────────────────────────────
// Estilo "catálogo": ícone, nome com ID abaixo, data de cadastro, badge de
// status em pílula e ações inline (sem menu escondido).

function ProductTableRow({
  p,
  canDelete,
  onEdit,
  onToggleActive,
  onDelete,
}: {
  p: ProductRow;
  canDelete: boolean;
  onEdit: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
}) {
  return (
    <tr className="row-interactive group">
      <td className="px-4 sm:px-6 py-3.5">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-violet-500/15 text-violet-600 dark:text-violet-300 ring-1 ring-inset ring-violet-500/20">
            <Package className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <p
              className={`font-medium truncate ${p.active ? "text-foreground" : "text-muted-foreground line-through"}`}
            >
              {p.name}
            </p>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              ID: {String(p.id).padStart(3, "0")}
            </p>
          </div>
        </div>
      </td>
      <td className="px-4 sm:px-6 py-3.5 text-sm tabular-nums">
        {p.price ? (
          <span className="font-medium text-foreground">{formatBRL(p.price)}</span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td className="hidden md:table-cell px-6 py-3.5 text-sm text-muted-foreground tabular-nums">
        {format(new Date(p.createdAt), "dd/MM/yyyy", { locale: ptBR })}
      </td>
      <td className="hidden sm:table-cell px-6 py-3.5">
        {p.active ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 ring-1 ring-inset ring-emerald-500/20">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            Ativo
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground ring-1 ring-inset ring-border">
            <span className="h-1.5 w-1.5 rounded-full bg-zinc-400" />
            Desativado
          </span>
        )}
      </td>
      <td className="px-3 sm:px-6 py-3.5">
        <div className="flex items-center justify-end gap-0.5 text-muted-foreground">
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 hover:text-foreground"
            title="Editar"
            onClick={onEdit}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 hover:text-foreground"
            title={p.active ? "Desativar" : "Reativar"}
            onClick={onToggleActive}
          >
            <Power className="h-3.5 w-3.5" />
          </Button>
          {canDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 hover:text-destructive"
              title="Excluir"
              onClick={onDelete}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────

type StatusFilter = "all" | "active" | "inactive";
type CategoryFilter = "all" | ProductCategory | "none";

export default function Produtos() {
  const { role } = useAuth();
  const canDelete = role === "master" || role === "admin";

  const [addOpen, setAddOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [editing, setEditing] = useState<{
    id: number;
    initial: { name: string; category: ProductCategory | null; price: string | null };
  } | null>(null);

  // Filtros rápidos (painel lateral)
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");

  const productsQuery = trpc.products.listAll.useQuery();
  const updateMut = trpc.products.update.useMutation();
  const deleteMut = trpc.products.delete.useMutation();

  const refresh = () => productsQuery.refetch();

  // Busca + status aplicados primeiro; os contadores de categoria refletem
  // esse recorte (o número ao lado da categoria = quantos aparecem nela).
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return ((productsQuery.data ?? []) as ProductRow[]).filter((p) => {
      if (term && !p.name.toLowerCase().includes(term)) return false;
      if (statusFilter === "active" && !p.active) return false;
      if (statusFilter === "inactive" && p.active) return false;
      return true;
    });
  }, [productsQuery.data, search, statusFilter]);

  // Grupos por categoria na ordem fixa; "Sem categoria" (null) por último.
  const groups = useMemo(() => {
    const order: (ProductCategory | null)[] = [...PRODUCT_CATEGORIES, null];
    return order
      .map((cat) => ({
        cat,
        items: filtered.filter((p) => (p.category ?? null) === cat),
      }))
      .filter((g) => g.items.length > 0);
  }, [filtered]);

  const visibleGroups = useMemo(
    () =>
      categoryFilter === "all"
        ? groups
        : groups.filter(
            (g) => (g.cat ?? "none") === (categoryFilter === "none" ? "none" : categoryFilter),
          ),
    [groups, categoryFilter],
  );

  const handleToggleActive = async (id: number, active: boolean) => {
    try {
      await updateMut.mutateAsync({ id, active: !active });
      toast.success(active ? "Produto desativado." : "Produto reativado.");
      refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao alterar");
    }
  };

  const handleDelete = async (id: number, name: string) => {
    if (!confirm(`Excluir o produto "${name}"? Esta ação não pode ser desfeita.`)) return;
    try {
      await deleteMut.mutateAsync({ id });
      toast.success("Produto excluído.");
      refresh();
    } catch (err) {
      // Produto em uso → servidor responde CONFLICT orientando a desativar.
      toast.error(err instanceof Error ? err.message : "Erro ao excluir");
    }
  };

  const hasProducts = (productsQuery.data ?? []).length > 0;
  const totalVisible = visibleGroups.reduce((s, g) => s + g.items.length, 0);

  return (
    <div className="space-y-6 animate-in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Produtos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Catálogo de produtos selecionáveis ao criar projetos, separado por categoria.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          {role === "master" && (
            <Button variant="outline" onClick={() => setHistoryOpen(true)}>
              <History className="mr-2 h-4 w-4" /> Histórico
            </Button>
          )}
          <Button onClick={() => setAddOpen(true)}>
            <Plus className="mr-2 h-4 w-4" /> Novo Produto
          </Button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row items-start gap-6">
        {/* Painel lateral: filtros rápidos + categorias */}
        <aside className="w-full lg:w-60 shrink-0 space-y-5 lg:sticky lg:top-6">
          <div className="space-y-4">
            <p className="label-xs">Filtros rápidos</p>
            <div className="space-y-1.5">
              <Label htmlFor="prod-search" className="text-xs text-muted-foreground">
                Busca
              </Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  id="prod-search"
                  placeholder="Buscar produto..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-8 h-9"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">Status</Label>
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as StatusFilter)}
              >
                <SelectTrigger className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os status</SelectItem>
                  <SelectItem value="active">Ativos</SelectItem>
                  <SelectItem value="inactive">Desativados</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="border-t border-border pt-4 space-y-1">
            <p className="label-xs mb-2">Categorias</p>
            <button
              onClick={() => setCategoryFilter("all")}
              className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors ${
                categoryFilter === "all"
                  ? "bg-muted font-medium text-foreground"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              }`}
            >
              <span>Todas</span>
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground tabular-nums ring-1 ring-inset ring-border">
                {String(filtered.length).padStart(2, "0")}
              </span>
            </button>
            {groups.map((g) => {
              const key = g.cat ?? "none";
              const selected = categoryFilter === key;
              return (
                <button
                  key={key}
                  onClick={() => setCategoryFilter(selected ? "all" : (key as CategoryFilter))}
                  className={`w-full flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors ${
                    selected
                      ? "bg-muted font-medium text-foreground"
                      : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                  }`}
                >
                  <span className="truncate">{productCategoryLabel(g.cat)}</span>
                  <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] font-semibold text-muted-foreground tabular-nums ring-1 ring-inset ring-border">
                    {String(g.items.length).padStart(2, "0")}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Tabela única com cabeçalhos de seção por categoria */}
        <div className="flex-1 w-full min-w-0">
          {productsQuery.isLoading ? (
            <div className="surface-card-flat p-6 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="h-11 bg-muted animate-pulse rounded" />
              ))}
            </div>
          ) : !hasProducts ? (
            <div className="surface-card-flat px-6 py-12 text-center text-muted-foreground">
              Nenhum produto cadastrado. Crie o primeiro para selecioná-lo nos projetos.
            </div>
          ) : totalVisible === 0 ? (
            <div className="surface-card-flat px-6 py-12 text-center text-muted-foreground">
              Nenhum produto encontrado com os filtros atuais.
            </div>
          ) : (
            <div className="surface-card-flat overflow-hidden">
              <div className="overflow-x-auto">
                {/* min-w garante a coluna do nome legível; em telas estreitas
                    a tabela rola horizontalmente dentro do card. */}
                <table className="w-full min-w-[620px] text-sm table-fixed">
                  <thead>
                    <tr className="border-b border-border bg-muted/30">
                      <th className="px-4 sm:px-6 py-3 text-left label-xs">Produto</th>
                      <th className="w-28 sm:w-36 px-4 sm:px-6 py-3 text-left label-xs">
                        Valor
                      </th>
                      <th className="hidden md:table-cell w-32 px-6 py-3 text-left label-xs">
                        Criado em
                      </th>
                      <th className="hidden sm:table-cell w-36 px-6 py-3 text-left label-xs">
                        Status
                      </th>
                      <th className="w-28 sm:w-32 px-3 sm:px-6 py-3 text-right label-xs">
                        Ações
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visibleGroups.map((g) => (
                      <React.Fragment key={g.cat ?? "none"}>
                        <tr className="bg-muted/40 border-y border-border">
                          <td colSpan={5} className="px-4 sm:px-6 py-2">
                            <span className="label-xs">
                              {productCategoryLabel(g.cat)}
                              <span className="ml-1.5 text-muted-foreground/70">
                                · {g.items.length}
                              </span>
                            </span>
                          </td>
                        </tr>
                        {g.items.map((p) => (
                          <ProductTableRow
                            key={p.id}
                            p={p}
                            canDelete={canDelete}
                            onEdit={() =>
                              setEditing({
                                id: p.id,
                                initial: { name: p.name, category: p.category, price: p.price },
                              })
                            }
                            onToggleActive={() => handleToggleActive(p.id, p.active)}
                            onDelete={() => handleDelete(p.id, p.name)}
                          />
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {addOpen && (
        <ProductModal open onClose={() => setAddOpen(false)} onSaved={refresh} />
      )}
      {editing && (
        <ProductModal
          open
          onClose={() => setEditing(null)}
          productId={editing.id}
          initial={editing.initial}
          onSaved={refresh}
        />
      )}
      {historyOpen && (
        <ProductHistoryDialog open onClose={() => setHistoryOpen(false)} />
      )}
    </div>
  );
}
