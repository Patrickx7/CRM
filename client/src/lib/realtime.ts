import { useEffect } from "react";
import type { QueryKey } from "@tanstack/react-query";
import { supabase } from "./supabase";
import { queryClient } from "./queryClient";

type RealtimeOpts = {
  /** Nome da tabela Postgres (sem schema). Ex: "tasks", "deals". */
  table: string;
  /** Query keys do TanStack a invalidar quando algo mudar na tabela. */
  queryKeys: QueryKey[];
  /** Se false, não conecta (default: true). */
  enabled?: boolean;
};

/**
 * Hook genérico que assina mudanças (INSERT/UPDATE/DELETE) em uma tabela
 * Postgres via Supabase Realtime e invalida as query keys do TanStack
 * correspondentes. Resultado: dados na UI atualizam automaticamente entre
 * clientes em ~200ms, sem polling e sem refresh manual.
 *
 * Pré-requisitos no banco:
 *   ALTER PUBLICATION supabase_realtime ADD TABLE <tabela>;
 * (já feito pelo scripts/migrate-tasks.ts)
 */
export function useRealtimeTable(opts: RealtimeOpts) {
  const { table, queryKeys, enabled = true } = opts;
  // Estabiliza o array de queryKeys via JSON (em vez de exigir useMemo no caller).
  const keysSignature = JSON.stringify(queryKeys);

  useEffect(() => {
    if (!enabled) return;
    const channel = supabase
      .channel(`legacy:${table}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          for (const key of queryKeys) {
            queryClient.invalidateQueries({ queryKey: key });
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, enabled, keysSignature]);
}
