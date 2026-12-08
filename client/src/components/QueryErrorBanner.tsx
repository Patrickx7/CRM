// Banner global de recuperação: quando alguma query em uso na tela ficou em
// erro (ex.: 504 transiente da Vercel, queda de conexão), a página renderiza
// o estado vazio e parece "zerada" sem explicação. Este banner avisa que os
// dados não carregaram e oferece "Tentar novamente", que refaz apenas as
// queries que falharam.

import { useSyncExternalStore } from "react";
import type { Query } from "@tanstack/react-query";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";

const cache = queryClient.getQueryCache();

function subscribe(onChange: () => void) {
  return cache.subscribe(onChange);
}

/**
 * Uma query só conta para o banner se o botão conseguir consertá-la.
 *
 * `refetchQueries` ignora queries desabilitadas e estáticas, então contar uma
 * delas deixava o banner preso: a pessoa clicava, os dados carregavam e o
 * aviso continuava na tela para sempre. Acontece com query condicional — por
 * exemplo `listByDeals({ enabled: dealIds.length > 0 })`, que erra enquanto
 * está ligada e depois fica desligada quando a lista esvazia, guardando o erro
 * antigo. Usamos aqui a MESMA condição do refetchQueries para os dois nunca
 * discordarem.
 */
function isRetryable(q: Query): boolean {
  return q.getObserversCount() > 0 && !q.isDisabled() && !q.isStatic();
}

function countErrored(): number {
  return cache.getAll().filter((q) => q.state.status === "error" && isRetryable(q)).length;
}

function countRetrying(): number {
  return cache
    .getAll()
    .filter(
      (q) =>
        q.state.status === "error" && q.state.fetchStatus === "fetching" && isRetryable(q),
    ).length;
}

export default function QueryErrorBanner() {
  const errored = useSyncExternalStore(subscribe, countErrored);
  const retrying = useSyncExternalStore(subscribe, countRetrying);

  if (errored === 0) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3">
      <div className="flex items-center gap-2 text-sm text-foreground">
        <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
        <span>Alguns dados não carregaram.</span>
      </div>
      <Button
        size="sm"
        variant="outline"
        disabled={retrying > 0}
        onClick={() =>
          queryClient.refetchQueries({
            predicate: (q) => q.state.status === "error",
          })
        }
      >
        <RefreshCw className={`h-4 w-4 ${retrying > 0 ? "animate-spin" : ""}`} />
        {retrying > 0 ? "Recarregando..." : "Tentar novamente"}
      </Button>
    </div>
  );
}
