// Cliente Supabase do SERVIDOR — usa a service_role key.
// NUNCA importar este arquivo no client/ — ele dá controle total do projeto.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ENV } from "./env.js";

let _admin: SupabaseClient | null = null;

/** Cliente com permissão de admin (Service Role). Use só no servidor. */
export function getSupabaseAdmin(): SupabaseClient {
  if (_admin) return _admin;
  if (!ENV.supabaseUrl || !ENV.supabaseServiceRoleKey) {
    throw new Error(
      "Supabase não configurado: defina VITE_SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no .env",
    );
  }
  _admin = createClient(ENV.supabaseUrl, ENV.supabaseServiceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
  return _admin;
}

/**
 * Verifica o JWT do usuário (vindo do header Authorization). Retorna o usuário
 * autenticado se válido, ou null se inválido/expirado.
 */
export async function verifyAccessToken(token: string) {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return null;
  return data.user;
}
