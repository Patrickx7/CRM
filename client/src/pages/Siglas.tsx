import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Tags, Plus, Pencil, Trash2, Check, Power, X } from "lucide-react";

type Sigla = {
  id: number;
  code: string;
  description: string | null;
  active: boolean;
};

// ─── Linha ───────────────────────────────────────────────────────────────────

function SiglaRow({
  sigla,
  onSave,
  onToggle,
  onDelete,
}: {
  sigla: Sigla;
  onSave: (id: number, code: string, description: string | null) => void;
  onToggle: (id: number, active: boolean) => void;
  onDelete: (id: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [code, setCode] = useState(sigla.code);
  const [description, setDescription] = useState(sigla.description ?? "");

  useEffect(() => {
    if (!editing) {
      setCode(sigla.code);
      setDescription(sigla.description ?? "");
    }
  }, [sigla.code, sigla.description, editing]);

  const cancel = () => {
    setEditing(false);
    setCode(sigla.code);
    setDescription(sigla.description ?? "");
  };

  const save = () => {
    const c = code.trim();
    if (!c) return cancel();
    const d = description.trim();
    if (c !== sigla.code || d !== (sigla.description ?? "")) {
      onSave(sigla.id, c, d || null);
    }
    setEditing(false);
  };

  if (editing) {
    return (
      <div className="flex flex-col gap-2 rounded-lg border border-border/60 bg-background px-3 py-2.5 sm:flex-row sm:items-center">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            }
            if (e.key === "Escape") cancel();
          }}
          autoFocus
          maxLength={30}
          className="h-8 sm:w-40 font-semibold tracking-wide"
          placeholder="MPPE"
        />
        <Input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            }
            if (e.key === "Escape") cancel();
          }}
          maxLength={200}
          className="h-8 flex-1"
          placeholder="Descrição (opcional)"
        />
        <div className="flex items-center gap-0.5 shrink-0">
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={save} title="Salvar">
            <Check className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground"
            onClick={cancel}
            title="Cancelar"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-background px-3 py-2.5">
      <span
        className={`shrink-0 rounded-md px-2 py-0.5 text-xs font-semibold tracking-wide ${
          sigla.active
            ? "bg-violet-500/15 text-violet-600 dark:text-violet-300 ring-1 ring-violet-500/20"
            : "bg-muted text-muted-foreground line-through"
        }`}
      >
        {sigla.code}
      </span>

      <span className="flex-1 truncate text-sm text-muted-foreground">
        {sigla.description || "—"}
      </span>

      {!sigla.active && (
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          Inativa
        </span>
      )}

      <div className="flex items-center gap-0.5 shrink-0">
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-foreground"
          onClick={() => setEditing(true)}
          title="Editar"
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-foreground"
          onClick={() => onToggle(sigla.id, !sigla.active)}
          title={sigla.active ? "Desativar" : "Reativar"}
        >
          <Power className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-destructive"
          onClick={() => onDelete(sigla.id)}
          title="Excluir"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────
// Catálogo de siglas dos projetos (ex.: MPPE, PCRO). Cada projeto aponta para
// uma sigla daqui, e ela sai como coluna na planilha de projetos.

export default function Siglas() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.siglas.list.useQuery({ includeInactive: true });
  const [newCode, setNewCode] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [filter, setFilter] = useState("");

  const invalidate = () => utils.siglas.list.invalidate();

  const createMut = trpc.siglas.create.useMutation({
    onSuccess: () => {
      setNewCode("");
      setNewDescription("");
      invalidate();
    },
    onError: (e) => toast.error(e.message || "Erro ao cadastrar a sigla."),
  });
  const updateMut = trpc.siglas.update.useMutation({
    onSuccess: invalidate,
    onError: (e) => toast.error(e.message || "Erro ao atualizar a sigla."),
  });
  const deleteMut = trpc.siglas.delete.useMutation({
    onSuccess: invalidate,
    onError: (e) => toast.error(e.message || "Erro ao excluir a sigla."),
  });

  const items = data ?? [];
  const activeCount = items.filter((s) => s.active).length;

  const term = filter.trim().toLowerCase();
  const shown = term
    ? items.filter(
        (s) =>
          s.code.toLowerCase().includes(term) ||
          (s.description ?? "").toLowerCase().includes(term),
      )
    : items;

  const handleAdd = () => {
    const c = newCode.trim();
    if (!c) return;
    createMut.mutate({ code: c, description: newDescription.trim() || null });
  };

  return (
    <div className="space-y-6 animate-in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-600 dark:text-violet-400 ring-1 ring-violet-500/20">
            <Tags className="h-3 w-3" />
            Cadastro
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Siglas</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Catálogo de siglas usadas nos projetos.{" "}
            {items.length > 0 && (
              <span className="tabular-nums">
                {activeCount} ativa{activeCount === 1 ? "" : "s"} de {items.length}.
              </span>
            )}
          </p>
        </div>
        {items.length > 6 && (
          <Input
            placeholder="Buscar sigla..."
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="sm:w-56"
          />
        )}
      </div>

      {/* Cadastrar nova sigla */}
      <div className="surface-card-flat rounded-xl p-4">
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input
            placeholder="Sigla (ex.: MPPE)"
            value={newCode}
            // Sigla é sempre em caixa alta — evita "mppe" e "MPPE" duplicados.
            onChange={(e) => setNewCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAdd();
              }
            }}
            maxLength={30}
            className="sm:w-44 font-semibold tracking-wide"
          />
          <Input
            placeholder="Descrição (opcional) — ex.: Ministério Público de Pernambuco"
            value={newDescription}
            onChange={(e) => setNewDescription(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAdd();
              }
            }}
            maxLength={200}
            className="flex-1"
          />
          <Button onClick={handleAdd} disabled={!newCode.trim() || createMut.isPending}>
            <Plus className="h-4 w-4 mr-2" /> Adicionar
          </Button>
        </div>
      </div>

      {/* Lista */}
      <div className="surface-card-flat rounded-xl p-4">
        {isLoading ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-11 rounded-lg bg-muted/50 animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-12 text-center">
            <span className="h-11 w-11 rounded-full bg-muted/60 flex items-center justify-center text-muted-foreground/60">
              <Tags className="h-5 w-5" />
            </span>
            <p className="text-sm font-medium text-foreground mt-1">Nenhuma sigla cadastrada</p>
            <p className="text-xs text-muted-foreground max-w-xs">
              Cadastre a primeira sigla acima — ela ficará disponível para seleção nos projetos.
            </p>
          </div>
        ) : shown.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Nenhuma sigla encontrada para "{filter}".
          </p>
        ) : (
          <div className="space-y-2">
            {shown.map((sigla) => (
              <SiglaRow
                key={sigla.id}
                sigla={sigla}
                onSave={(id, code, description) => updateMut.mutate({ id, code, description })}
                onToggle={(id, active) => updateMut.mutate({ id, active })}
                onDelete={(id) => {
                  if (
                    confirm(
                      "Excluir esta sigla do catálogo? Siglas em uso não podem ser excluídas — desative-as.",
                    )
                  ) {
                    deleteMut.mutate({ id });
                  }
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
