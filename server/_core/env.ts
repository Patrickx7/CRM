function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) {
    throw new Error(
      `[env] ${name} não está definido. Verifique seu arquivo .env (veja .env.example).`,
    );
  }
  return v;
}

function optionalEnv(name: string): string {
  return process.env[name] ?? "";
}

export const ENV = {
  // Supabase
  supabaseUrl: optionalEnv("VITE_SUPABASE_URL"),
  supabaseAnonKey: optionalEnv("VITE_SUPABASE_ANON_KEY"),
  supabaseServiceRoleKey: optionalEnv("SUPABASE_SERVICE_ROLE_KEY"),

  // Postgres
  databaseUrl: optionalEnv("DATABASE_URL"),

  // Conta Master (seed automático no boot)
  masterEmail: optionalEnv("MASTER_EMAIL"),
  masterPassword: optionalEnv("MASTER_PASSWORD"),

  isProduction: process.env.NODE_ENV === "production",
};

/**
 * Lança erro se alguma das variáveis obrigatórias não estiver presente.
 * Chamado uma vez no boot do servidor para falhar cedo e claro.
 */
export function assertEnvComplete(): void {
  requireEnv("VITE_SUPABASE_URL");
  requireEnv("VITE_SUPABASE_ANON_KEY");
  requireEnv("SUPABASE_SERVICE_ROLE_KEY");
  requireEnv("DATABASE_URL");
  // MASTER_EMAIL/MASTER_PASSWORD NÃO entram aqui: são usados só pelo
  // `pnpm seed` (scripts/seed.ts), nunca pela API em runtime. Exigi-los no
  // boot obrigava a senha da conta de maior privilégio a ficar permanentemente
  // nas variáveis de ambiente de produção. Quem roda o seed valida por conta
  // própria (assertSeedEnv).
}

/** Exigida apenas pelo script de seed — nunca pela API. */
export function assertSeedEnv(): void {
  requireEnv("MASTER_EMAIL");
  requireEnv("MASTER_PASSWORD");
}
