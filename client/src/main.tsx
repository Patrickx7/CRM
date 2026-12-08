import { trpc } from "@/lib/trpc";
import { getAccessToken } from "@/lib/authStore";
import { supabase } from "@/lib/supabase";
import { queryClient } from "@/lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { httpBatchLink } from "@trpc/client";
import { createRoot } from "react-dom/client";
import superjson from "superjson";
import { toast } from "sonner";
import App from "./App";
import "./index.css";

// ─── Tratamento global de erros tRPC ─────────────────────────────────────────
// Extrai uma mensagem amigável do erro (prioriza message do servidor,
// cai pra mensagem genérica em caso de falha de rede ou bug do client).

function extractErrorMessage(err: unknown): string {
  if (!err) return "Algo deu errado.";
  if (typeof err === "string") return err;
  if (err instanceof Error) {
    if (err.message.includes("Failed to fetch")) {
      return "Sem conexão com o servidor. Confira sua internet.";
    }
    return err.message;
  }
  return "Algo deu errado.";
}

// Queries que falham normalmente não disparam toast (a UI já mostra estado
// de erro ou empty state). Só logamos no console pra debug.
queryClient.getQueryCache().subscribe((event) => {
  if (event.type === "updated" && event.action.type === "error") {
    console.error("[API Query Error]", event.query.state.error);
  }
});

// Mutations que falham disparam toast — o usuário sempre quer feedback
// quando clica em "Salvar", "Excluir", etc. Mutations com `onError` próprio
// continuam funcionando (esse callback é adicional).
queryClient.getMutationCache().subscribe((event) => {
  if (event.type === "updated" && event.action.type === "error") {
    const err = event.mutation.state.error;
    console.error("[API Mutation Error]", err);
    // Não dispara toast se a mutation já tem onError tratando — verificação
    // simples: se options.onError existe, presume tratamento próprio.
    const hasOwnHandler = !!event.mutation.options.onError;
    if (!hasOwnHandler) {
      toast.error(extractErrorMessage(err));
    }
  }
});

// ─── Recuperação de queries que ficaram em erro ──────────────────────────────
// Se queries falharam (token em renovação, 504 transiente da Vercel, queda de
// internet), elas ficavam em erro até o usuário recarregar — tela "zerada".
// Refazemos só as que falharam (as demais ficam como estão) sempre que surge
// uma chance de sucesso: token novo, aba de volta ao foco, conexão de volta.
function refetchFailedQueries() {
  queryClient.refetchQueries({
    predicate: (q) => q.state.status === "error",
  });
}

supabase.auth.onAuthStateChange((event) => {
  if (event === "TOKEN_REFRESHED" || event === "SIGNED_IN") {
    refetchFailedQueries();
  }
});
window.addEventListener("focus", refetchFailedQueries);
window.addEventListener("online", refetchFailedQueries);

const trpcClient = trpc.createClient({
  links: [
    httpBatchLink({
      url: "/api/trpc",
      transformer: superjson,
      async headers() {
        const token = await getAccessToken();
        return token ? { Authorization: `Bearer ${token}` } : {};
      },
      fetch(input, init) {
        return globalThis.fetch(input, {
          ...(init ?? {}),
          credentials: "include",
        });
      },
    }),
  ],
});

createRoot(document.getElementById("root")!).render(
  <trpc.Provider client={trpcClient} queryClient={queryClient}>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </trpc.Provider>
);
