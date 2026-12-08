import "dotenv/config";
import postgres from "postgres";

/**
 * Migra o banco para o novo modelo de Tarefas + Realtime:
 *
 * 1. Cria os enums task_status e task_priority (idempotente)
 * 2. Adiciona colunas status, priority, attachments em tasks
 * 3. Cria tabelas task_comments e task_history
 * 4. Apaga tasks com deal_id IS NOT NULL (eram "etapas" — gambiarra antiga)
 * 5. Registra as 8 tabelas no publication supabase_realtime
 *
 * Todas as operações são idempotentes — podem rodar quantas vezes precisar.
 * Por isso usamos SQL direto via postgres-js: `pnpm db:push` trava no
 * pgbouncer do Supabase quando há conexões antigas vivas.
 */
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("[migrate-tasks] DATABASE_URL não definido");
    process.exit(1);
  }

  const sql = postgres(url, { max: 1, prepare: false, idle_timeout: 5 });

  try {
    // ─── 1. Enums ────────────────────────────────────────────────────────────
    console.log("\n[1] criando enums task_status e task_priority...");
    await sql`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'task_status') THEN
          CREATE TYPE task_status AS ENUM ('pendente', 'em_andamento', 'aguardando', 'concluida');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'task_priority') THEN
          CREATE TYPE task_priority AS ENUM ('baixa', 'media', 'alta', 'urgente');
        END IF;
      END
      $$;
    `;

    // ─── 2. Colunas novas em tasks ───────────────────────────────────────────
    console.log("[2] adicionando colunas em tasks...");
    await sql`
      ALTER TABLE tasks
        ADD COLUMN IF NOT EXISTS status task_status NOT NULL DEFAULT 'pendente',
        ADD COLUMN IF NOT EXISTS priority task_priority NOT NULL DEFAULT 'media',
        ADD COLUMN IF NOT EXISTS attachments jsonb NOT NULL DEFAULT '[]'::jsonb
    `;

    // ─── 3. task_comments ────────────────────────────────────────────────────
    console.log("[3] garantindo tabela task_comments...");
    await sql`
      CREATE TABLE IF NOT EXISTS task_comments (
        id serial PRIMARY KEY,
        task_id integer NOT NULL,
        body text NOT NULL,
        attachments jsonb NOT NULL DEFAULT '[]'::jsonb,
        created_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS task_comments_task_id_idx ON task_comments (task_id)
    `;

    // ─── 4. task_history ─────────────────────────────────────────────────────
    console.log("[4] garantindo tabela task_history...");
    await sql`
      CREATE TABLE IF NOT EXISTS task_history (
        id serial PRIMARY KEY,
        task_id integer NOT NULL,
        actor_id uuid,
        event varchar(64) NOT NULL,
        payload jsonb NOT NULL DEFAULT '{}'::jsonb,
        created_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS task_history_task_id_idx ON task_history (task_id)
    `;

    // ─── 5. Limpar as "etapas" antigas ───────────────────────────────────────
    console.log("[5] apagando tasks que eram 'etapas' (deal_id preenchido)...");
    const dropped = await sql`
      DELETE FROM tasks WHERE deal_id IS NOT NULL RETURNING id
    `;
    console.log(`    ${dropped.length} tarefas-etapa apagadas.`);

    // ─── 6. Sincronizar status <-> completed para tasks antigas ──────────────
    console.log("[6] sincronizando status para tasks já existentes...");
    await sql`
      UPDATE tasks SET status = 'concluida' WHERE completed = true AND status = 'pendente'
    `;

    // ─── 7. Registrar tabelas no supabase_realtime ───────────────────────────
    console.log("[7] habilitando Realtime nas tabelas-chave...");
    const realtimeTables = [
      "tasks",
      "task_comments",
      "task_history",
      "deals",
      "deal_notes",
      "leads",
      "pipeline_stages",
      "notifications",
    ];
    for (const table of realtimeTables) {
      // ALTER PUBLICATION é idempotente via IF NOT EXISTS… checagem manual
      const [exists] = await sql`
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = ${table}
        LIMIT 1
      `;
      if (exists) {
        console.log(`    - ${table}: já registrado`);
      } else {
        try {
          await sql.unsafe(`ALTER PUBLICATION supabase_realtime ADD TABLE ${table}`);
          console.log(`    - ${table}: registrado`);
        } catch (err) {
          console.warn(
            `    - ${table}: falha ao registrar (${(err as Error).message})`,
          );
        }
      }
    }

    // ─── 8. Resumo ───────────────────────────────────────────────────────────
    console.log("\n[8] resumo de tasks:");
    const cols = await sql`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_name = 'tasks'
      ORDER BY ordinal_position
    `;
    for (const c of cols) {
      console.log(
        `    - ${c.column_name} (${c.data_type}, nullable=${c.is_nullable}, default=${c.column_default ?? "null"})`,
      );
    }

    console.log("\n[migrate-tasks] concluído.");
  } finally {
    await sql.end({ timeout: 1 });
  }
}

main().catch((err) => {
  console.error("[migrate-tasks] falhou:", err);
  process.exit(1);
});
