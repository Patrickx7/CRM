// Cliente Supabase do NAVEGADOR — usa só a anon key (pública).
// Toda a parte de autenticação (login, sessão, logout) passa por aqui.

import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!url || !anonKey) {
  // Não jogamos throw aqui porque o arquivo é importado eagerly. Em vez disso
  // logamos e deixamos o supabase-js falhar com erro mais claro na primeira
  // chamada (auth.signIn etc.).
  // eslint-disable-next-line no-console
  console.warn(
    "[supabase] VITE_SUPABASE_URL ou VITE_SUPABASE_ANON_KEY ausentes. Login não vai funcionar.",
  );
}

export const supabase = createClient(url ?? "http://localhost", anonKey ?? "anon-key-missing", {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
