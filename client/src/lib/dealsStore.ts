// ─────────────────────────────────────────────────────────────────────────────
// Hooks de deals/projetos (lê e escreve via tRPC → Supabase Postgres).
// ─────────────────────────────────────────────────────────────────────────────

import { trpc } from "./trpc";
import type { Deal } from "@shared/types";

export type { Deal };
export type DealStatus = "open" | "won" | "lost";

// ─── Reads ───────────────────────────────────────────────────────────────────

export function useDealsList(opts: {
  stageId?: number;
  leadId?: number;
  status?: DealStatus;
} = {}) {
  const q = trpc.deals.list.useQuery(opts);
  return { data: q.data, isLoading: q.isLoading, refetch: q.refetch };
}

// ─── Mutations ───────────────────────────────────────────────────────────────

export function useDealCreate() {
  const utils = trpc.useUtils();
  return trpc.deals.create.useMutation({
    onSuccess: () => utils.deals.list.invalidate(),
  });
}

export function useDealUpdate() {
  const utils = trpc.useUtils();
  return trpc.deals.update.useMutation({
    onSuccess: () => {
      utils.deals.list.invalidate();
      // O histórico do projeto mostra as mudanças de situação/valor/responsável
      // — sem invalidar aqui, o evento só apareceria no próximo carregamento.
      utils.deals.history.invalidate();
    },
  });
}

export function useDealDelete() {
  const utils = trpc.useUtils();
  return trpc.deals.delete.useMutation({
    onSuccess: () => utils.deals.list.invalidate(),
  });
}
