import { trpc } from "@/lib/trpc";
import { authStore } from "@/lib/authStore";

/**
 * Retorna o perfil do usuário logado (do banco) com seu papel.
 * Quando não há sessão, `user` é null e `isAuthenticated` é false.
 */
export function useAuth() {
  // retry: um UNAUTHORIZED transitório (F5 no meio do refresh do token do
  // Supabase, blip de banco) se recupera sozinho — só depois de esgotar as
  // tentativas o erro chega à UI. auth.me = null (sucesso) segue imediato.
  const meQuery = trpc.auth.me.useQuery(undefined, {
    retry: 3,
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
    refetchOnWindowFocus: false,
    staleTime: 30_000,
  });

  const role = meQuery.data?.role ?? null;
  return {
    user: meQuery.data ?? null,
    role,
    // Pode gerenciar o catálogo de produtos: admin/master ou permissão granular.
    canManageProducts:
      role === "admin" ||
      role === "master" ||
      meQuery.data?.canManageProducts === true,
    loading: meQuery.isLoading,
    error: meQuery.error ?? null,
    isAuthenticated: !!meQuery.data,
    refresh: () => meQuery.refetch(),
    logout: async () => {
      await authStore.signOut();
      await meQuery.refetch();
    },
  };
}
