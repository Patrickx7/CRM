// Singleton do QueryClient. Exportado em arquivo separado para que o
// authStore consiga chamar queryClient.clear() em login/logout sem
// virar hook nem importar de main.tsx.

import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // O frescor dos dados é mantido pelo Supabase Realtime (invalida as
      // queries quando algo muda). Por isso não precisamos refazer tudo a cada
      // foco de janela — isso só amplificava a rajada de requisições a cada
      // refresh. staleTime evita refetch redundante; o retry com backoff
      // recupera falhas transientes (ex.: conexão reciclada pelo pooler) sem
      // deixar o card "incompleto".
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: 2,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
    },
  },
});
