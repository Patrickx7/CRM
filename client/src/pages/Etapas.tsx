import { useEffect, useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ListChecks, Plus, Pencil, Trash2, Check, Power } from "lucide-react";

type Template = {
  id: number;
  name: string;
  position: number;
  active: boolean;
};

// ─── Linha ───────────────────────────────────────────────────────────────────

function TemplateRow({
  tpl,
  index,
  onRename,
  onToggle,
  onDelete,
}: {
  tpl: Template;
  index: number;
  onRename: (id: number, name: string) => void;
  onToggle: (id: number, active: boolean) => void;
  onDelete: (id: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(tpl.name);

  useEffect(() => {
    if (!editing) setDraft(tpl.name);
  }, [tpl.name, editing]);

  const save = () => {
    const v = draft.trim();
    if (!v) {
      setEditing(false);
      setDraft(tpl.name);
      return;
    }
    if (v !== tpl.name) onRename(tpl.id, v);
    setEditing(false);
  };

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-background px-3 py-2.5">
      <span className="w-6 text-right text-xs font-semibold text-muted-foreground tabular-nums shrink-0">
        {String(index + 1).padStart(2, "0")}
      </span>

      {editing ? (
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            }
            if (e.key === "Escape") {
              setEditing(false);
              setDraft(tpl.name);
            }
          }}
          autoFocus
          className="h-8 flex-1"
        />
      ) : (
        <span
          className={`flex-1 text-sm truncate ${
            tpl.active ? "text-foreground" : "text-muted-foreground line-through"
          }`}
        >
          {tpl.name}
        </span>
      )}

      {!tpl.active && (
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
          Inativa
        </span>
      )}

      <div className="flex items-center gap-0.5 shrink-0">
        {editing ? (
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={save}>
            <Check className="h-3.5 w-3.5" />
          </Button>
        ) : (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-foreground"
            onClick={() => setEditing(true)}
            title="Renomear"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-foreground"
          onClick={() => onToggle(tpl.id, !tpl.active)}
          title={tpl.active ? "Desativar" : "Reativar"}
        >
          <Power className="h-3.5 w-3.5" />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-destructive"
          onClick={() => onDelete(tpl.id)}
          title="Excluir"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}

// ─── Página ──────────────────────────────────────────────────────────────────
// Catálogo de etapas: aqui só se cadastra/renomeia/ativa/exclui. A ordem de
// exibição em cada projeto (arrastar e soltar) é definida na hora de montar
// o projeto, não no catálogo.

export default function Etapas() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.stageTemplates.list.useQuery({ includeInactive: true });
  const [newName, setNewName] = useState("");

  const invalidate = () => utils.stageTemplates.list.invalidate();

  const createMut = trpc.stageTemplates.create.useMutation({
    onSuccess: () => {
      setNewName("");
      invalidate();
    },
    onError: (e) => toast.error(e.message || "Erro ao criar etapa."),
  });
  const updateMut = trpc.stageTemplates.update.useMutation({
    onSuccess: invalidate,
    onError: (e) => toast.error(e.message || "Erro ao atualizar etapa."),
  });
  const deleteMut = trpc.stageTemplates.delete.useMutation({
    onSuccess: invalidate,
    onError: (e) => toast.error(e.message || "Erro ao excluir etapa."),
  });

  const items = data ?? [];
  const activeCount = items.filter((t) => t.active).length;

  const handleAdd = () => {
    const v = newName.trim();
    if (!v) return;
    createMut.mutate({ name: v });
  };

  return (
    <div className="space-y-6 animate-in">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-600 dark:text-violet-400 ring-1 ring-violet-500/20">
            <ListChecks className="h-3 w-3" />
            Cadastro
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Etapas</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Catálogo de etapas usadas nos projetos.{" "}
            {items.length > 0 && (
              <span className="tabular-nums">
                {activeCount} ativa{activeCount === 1 ? "" : "s"} de {items.length}.
              </span>
            )}
          </p>
        </div>
      </div>

      {/* Adicionar nova etapa */}
      <div className="surface-card-flat rounded-xl p-4">
        <div className="flex gap-2">
          <Input
            placeholder="Nova etapa... (ex.: Envio de Propostas)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                handleAdd();
              }
            }}
            maxLength={200}
            className="flex-1"
          />
          <Button onClick={handleAdd} disabled={!newName.trim() || createMut.isPending}>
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
              <ListChecks className="h-5 w-5" />
            </span>
            <p className="text-sm font-medium text-foreground mt-1">Nenhuma etapa cadastrada</p>
            <p className="text-xs text-muted-foreground max-w-xs">
              Adicione a primeira etapa acima — ela ficará disponível para seleção nos projetos.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {items.map((tpl, i) => (
              <TemplateRow
                key={tpl.id}
                tpl={tpl}
                index={i}
                onRename={(id, name) => updateMut.mutate({ id, name })}
                onToggle={(id, active) => updateMut.mutate({ id, active })}
                onDelete={(id) => {
                  if (
                    confirm(
                      "Excluir esta etapa do catálogo? Projetos que já a usam mantêm suas etapas.",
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
