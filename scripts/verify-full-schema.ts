/**
 * Smoke test: roda o full-schema.sql contra o banco atual (que já tem o
 * schema) e confirma que é idempotente (não dá erro, não muda nada).
 * Não deve ser usado em produção — só para validar o arquivo antes do commit.
 */
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL não definido");

  const sqlText = fs.readFileSync(
    path.resolve("migrations/full-schema.sql"),
    "utf-8",
  );

  const sql = postgres(url, { max: 1, prepare: false, idle_timeout: 5 });
  try {
    console.log("[verify] rodando migrations/full-schema.sql contra o banco atual...");
    await sql.unsafe(sqlText);
    console.log("[verify] ✓ sem erro — arquivo é idempotente.");

    // Validações pós-execução
    const [tabCount] = await sql<{ count: number }[]>`
      SELECT count(*)::int FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_name IN (
          'profiles', 'audit_log', 'pipeline_stages', 'leads', 'deals',
          'interactions', 'tasks', 'task_comments', 'task_history',
          'notifications', 'deal_notes', 'deal_steps'
        )
    `;
    console.log(`[verify] tabelas presentes: ${tabCount.count}/12`);

    const [fkCount] = await sql<{ count: number }[]>`
      SELECT count(*)::int FROM pg_constraint WHERE contype = 'f'
        AND conname IN (
          'deals_stage_id_fk', 'deals_lead_id_fk',
          'deal_notes_deal_id_fk', 'deal_steps_deal_id_fk',
          'tasks_deal_id_fk', 'tasks_lead_id_fk',
          'task_comments_task_id_fk', 'task_history_task_id_fk',
          'interactions_lead_id_fk', 'interactions_deal_id_fk'
        )
    `;
    console.log(`[verify] foreign keys presentes: ${fkCount.count}/10`);

    const [pubCount] = await sql<{ count: number }[]>`
      SELECT count(*)::int FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND tablename IN (
        'tasks', 'task_comments', 'task_history', 'deals', 'deal_notes',
        'deal_steps', 'leads', 'pipeline_stages', 'notifications', 'interactions'
      )
    `;
    console.log(`[verify] tabelas em supabase_realtime: ${pubCount.count}/10`);

    if (tabCount.count === 12 && fkCount.count === 10 && pubCount.count === 10) {
      console.log("\n[verify] ✓ tudo conferido. SQL pronto pra usar no Supabase novo.");
    } else {
      console.log("\n[verify] ⚠ algo não bate — confira os números acima.");
      process.exit(1);
    }
  } finally {
    await sql.end({ timeout: 1 });
  }
}

main().catch((err) => {
  console.error("[verify] falhou:", err);
  process.exit(1);
});
