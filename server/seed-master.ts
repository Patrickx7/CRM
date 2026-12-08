// ─────────────────────────────────────────────────────────────────────────────
// Garante que existe um usuário Master no Supabase Auth + profile na tabela.
// Roda no boot do servidor. Não cria nada se MASTER_EMAIL/PASSWORD não
// estiverem configurados.
// ─────────────────────────────────────────────────────────────────────────────

import { ENV } from "./_core/env.js";
import { getSupabaseAdmin } from "./_core/supabase.js";
import { getProfileById, upsertProfile, logAudit } from "./db.js";

export async function seedMaster(): Promise<void> {
  const email = ENV.masterEmail.trim();
  const password = ENV.masterPassword;
  if (!email || !password) {
    console.log("[Seed] MASTER_EMAIL/PASSWORD não configurados — pulando seed do master.");
    return;
  }

  const supa = getSupabaseAdmin();

  // Tenta achar o usuário pelo email
  const { data: list, error: listErr } = await supa.auth.admin.listUsers({
    perPage: 200,
  });
  if (listErr) {
    console.error("[Seed] Falha ao listar usuários do Supabase:", listErr.message);
    return;
  }
  const existing = list.users.find(
    (u) => u.email?.toLowerCase() === email.toLowerCase(),
  );

  let authId: string;

  if (!existing) {
    const { data, error } = await supa.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name: "Master" },
    });
    if (error || !data.user) {
      console.error("[Seed] Falha ao criar conta master:", error?.message);
      return;
    }
    authId = data.user.id;
    console.log(`[Seed] Conta master criada (${email}).`);
  } else {
    authId = existing.id;
  }

  // Garante o profile com papel master
  const profile = await getProfileById(authId).catch(() => undefined);
  await upsertProfile({
    id: authId,
    email,
    name: profile?.name ?? "Master",
    role: "master",
    active: true,
  });

  if (!profile) {
    await logAudit({
      actorId: null as unknown as string,
      action: "seed.master",
      targetType: "profile",
      targetId: authId,
      details: `Conta master inicializada para ${email}`,
    });
    console.log(`[Seed] Profile master pronto (${email}).`);
  }
}
