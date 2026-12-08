import "dotenv/config";
import postgres from "postgres";

/**
 * Adiciona foreign keys formais entre as tabelas. Idempotente:
 * checa pg_constraint antes de aplicar cada FK. Pode rodar quantas
 * vezes precisar.
 *
 * Comportamentos:
 *  - ON DELETE CASCADE: tabelas-filhas perdem o registro quando o pai
 *    é apagado. Usado para deal_notes/deal_steps (vinculados a deals),
 *    task_comments/task_history (vinculados a tasks), e interactions
 *    (vinculadas a leads).
 *  - ON DELETE SET NULL: usado em colunas opcionais (tasks.deal_id,
 *    tasks.lead_id, deals.assigned_to/lead_id, leads.assigned_to,
 *    deals.created_by) para que deletar o "pai" não derrube a "filha".
 *
 * Limpeza de orphans antes de aplicar: registros que apontam para
 * pais inexistentes seriam rejeitados pela FK. O script lista esses
 * antes (sem apagar) — você decide se ajusta manualmente ou deixa o
 * script setar NULL/deletar (parâmetro CLEAN=1).
 */

const CLEAN = process.env.CLEAN === "1";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("[fk] DATABASE_URL não definido");
    process.exit(1);
  }
  const sql = postgres(url, { max: 1, prepare: false, idle_timeout: 5 });

  try {
    // ─── 1. Detectar orphans ──────────────────────────────────────────────
    console.log("[1] procurando registros órfãos...\n");

    const orphanQueries = [
      {
        label: "deal_notes.deal_id sem deal correspondente",
        sql: sql`
          SELECT id, deal_id FROM deal_notes
          WHERE deal_id IS NOT NULL
            AND deal_id NOT IN (SELECT id FROM deals)
        `,
        cleanup: sql`
          DELETE FROM deal_notes
          WHERE deal_id IS NOT NULL
            AND deal_id NOT IN (SELECT id FROM deals)
        `,
      },
      {
        label: "deal_steps.deal_id sem deal correspondente",
        sql: sql`
          SELECT id, deal_id FROM deal_steps
          WHERE deal_id NOT IN (SELECT id FROM deals)
        `,
        cleanup: sql`
          DELETE FROM deal_steps
          WHERE deal_id NOT IN (SELECT id FROM deals)
        `,
      },
      {
        label: "tasks.deal_id sem deal correspondente",
        sql: sql`
          SELECT id, deal_id FROM tasks
          WHERE deal_id IS NOT NULL
            AND deal_id NOT IN (SELECT id FROM deals)
        `,
        cleanup: sql`
          UPDATE tasks SET deal_id = NULL
          WHERE deal_id IS NOT NULL
            AND deal_id NOT IN (SELECT id FROM deals)
        `,
      },
      {
        label: "tasks.lead_id sem lead correspondente",
        sql: sql`
          SELECT id, lead_id FROM tasks
          WHERE lead_id IS NOT NULL
            AND lead_id NOT IN (SELECT id FROM leads)
        `,
        cleanup: sql`
          UPDATE tasks SET lead_id = NULL
          WHERE lead_id IS NOT NULL
            AND lead_id NOT IN (SELECT id FROM leads)
        `,
      },
      {
        label: "task_comments.task_id sem task correspondente",
        sql: sql`
          SELECT id, task_id FROM task_comments
          WHERE task_id NOT IN (SELECT id FROM tasks)
        `,
        cleanup: sql`
          DELETE FROM task_comments
          WHERE task_id NOT IN (SELECT id FROM tasks)
        `,
      },
      {
        label: "task_history.task_id sem task correspondente",
        sql: sql`
          SELECT id, task_id FROM task_history
          WHERE task_id NOT IN (SELECT id FROM tasks)
        `,
        cleanup: sql`
          DELETE FROM task_history
          WHERE task_id NOT IN (SELECT id FROM tasks)
        `,
      },
      {
        label: "interactions.lead_id sem lead correspondente",
        sql: sql`
          SELECT id, lead_id FROM interactions
          WHERE lead_id NOT IN (SELECT id FROM leads)
        `,
        cleanup: sql`
          DELETE FROM interactions
          WHERE lead_id NOT IN (SELECT id FROM leads)
        `,
      },
      {
        label: "interactions.deal_id sem deal correspondente",
        sql: sql`
          SELECT id, deal_id FROM interactions
          WHERE deal_id IS NOT NULL
            AND deal_id NOT IN (SELECT id FROM deals)
        `,
        cleanup: sql`
          UPDATE interactions SET deal_id = NULL
          WHERE deal_id IS NOT NULL
            AND deal_id NOT IN (SELECT id FROM deals)
        `,
      },
      {
        label: "deals.stage_id sem pipeline_stage correspondente",
        sql: sql`
          SELECT id, stage_id FROM deals
          WHERE stage_id NOT IN (SELECT id FROM pipeline_stages)
        `,
        cleanup: null, // não tem como limpar — operador precisa decidir
      },
    ];

    let totalOrphans = 0;
    for (const q of orphanQueries) {
      const rows = await q.sql;
      if (rows.length > 0) {
        totalOrphans += rows.length;
        console.log(`  ⚠️  ${q.label}: ${rows.length} registro(s)`);
        if (CLEAN && q.cleanup) {
          await q.cleanup;
          console.log(`     → limpo (CLEAN=1)`);
        }
      } else {
        console.log(`  ✓  ${q.label}: 0`);
      }
    }

    if (totalOrphans > 0 && !CLEAN) {
      console.log(
        `\n[1] ${totalOrphans} órfão(s) encontrados. Rode novamente com CLEAN=1 para limpar antes de aplicar as FKs.`,
      );
      console.log("    Comando: CLEAN=1 pnpm tsx scripts/migrate-foreign-keys.ts");
      process.exit(1);
    }

    // ─── 2. Adicionar foreign keys ─────────────────────────────────────────
    console.log("\n[2] aplicando foreign keys...\n");

    const fks = [
      // Deals → pipeline_stages (RESTRICT — não pode apagar etapa em uso)
      {
        name: "deals_stage_id_fk",
        table: "deals",
        sql: sql`
          ALTER TABLE deals
          ADD CONSTRAINT deals_stage_id_fk
          FOREIGN KEY (stage_id) REFERENCES pipeline_stages(id)
          ON DELETE RESTRICT
        `,
      },
      // Deals → leads (SET NULL — lead pode ser removido sem matar o deal)
      {
        name: "deals_lead_id_fk",
        table: "deals",
        sql: sql`
          ALTER TABLE deals
          ADD CONSTRAINT deals_lead_id_fk
          FOREIGN KEY (lead_id) REFERENCES leads(id)
          ON DELETE SET NULL
        `,
      },
      // Deal notes → deals (CASCADE — sumir junto)
      {
        name: "deal_notes_deal_id_fk",
        table: "deal_notes",
        sql: sql`
          ALTER TABLE deal_notes
          ADD CONSTRAINT deal_notes_deal_id_fk
          FOREIGN KEY (deal_id) REFERENCES deals(id)
          ON DELETE CASCADE
        `,
      },
      // Deal steps → deals (CASCADE)
      {
        name: "deal_steps_deal_id_fk",
        table: "deal_steps",
        sql: sql`
          ALTER TABLE deal_steps
          ADD CONSTRAINT deal_steps_deal_id_fk
          FOREIGN KEY (deal_id) REFERENCES deals(id)
          ON DELETE CASCADE
        `,
      },
      // Tasks → deals (SET NULL — apagar projeto não apaga tarefa)
      {
        name: "tasks_deal_id_fk",
        table: "tasks",
        sql: sql`
          ALTER TABLE tasks
          ADD CONSTRAINT tasks_deal_id_fk
          FOREIGN KEY (deal_id) REFERENCES deals(id)
          ON DELETE SET NULL
        `,
      },
      // Tasks → leads (SET NULL)
      {
        name: "tasks_lead_id_fk",
        table: "tasks",
        sql: sql`
          ALTER TABLE tasks
          ADD CONSTRAINT tasks_lead_id_fk
          FOREIGN KEY (lead_id) REFERENCES leads(id)
          ON DELETE SET NULL
        `,
      },
      // Task comments → tasks (CASCADE)
      {
        name: "task_comments_task_id_fk",
        table: "task_comments",
        sql: sql`
          ALTER TABLE task_comments
          ADD CONSTRAINT task_comments_task_id_fk
          FOREIGN KEY (task_id) REFERENCES tasks(id)
          ON DELETE CASCADE
        `,
      },
      // Task history → tasks (CASCADE)
      {
        name: "task_history_task_id_fk",
        table: "task_history",
        sql: sql`
          ALTER TABLE task_history
          ADD CONSTRAINT task_history_task_id_fk
          FOREIGN KEY (task_id) REFERENCES tasks(id)
          ON DELETE CASCADE
        `,
      },
      // Interactions → leads (CASCADE — interação não faz sentido sem o lead)
      {
        name: "interactions_lead_id_fk",
        table: "interactions",
        sql: sql`
          ALTER TABLE interactions
          ADD CONSTRAINT interactions_lead_id_fk
          FOREIGN KEY (lead_id) REFERENCES leads(id)
          ON DELETE CASCADE
        `,
      },
      // Interactions → deals (SET NULL)
      {
        name: "interactions_deal_id_fk",
        table: "interactions",
        sql: sql`
          ALTER TABLE interactions
          ADD CONSTRAINT interactions_deal_id_fk
          FOREIGN KEY (deal_id) REFERENCES deals(id)
          ON DELETE SET NULL
        `,
      },
    ];

    for (const fk of fks) {
      const [exists] = await sql`
        SELECT 1 FROM pg_constraint WHERE conname = ${fk.name} LIMIT 1
      `;
      if (exists) {
        console.log(`  ✓  ${fk.name}: já existe`);
        continue;
      }
      try {
        await fk.sql;
        console.log(`  ✓  ${fk.name}: aplicada`);
      } catch (err) {
        console.error(`  ✗  ${fk.name}: ${(err as Error).message}`);
      }
    }

    // ─── 3. Listar FKs ativas ──────────────────────────────────────────────
    console.log("\n[3] FKs ativas no banco:\n");
    const fkList = await sql`
      SELECT
        c.conname AS name,
        t.relname AS table_name,
        pg_get_constraintdef(c.oid) AS definition
      FROM pg_constraint c
      JOIN pg_class t ON c.conrelid = t.oid
      WHERE c.contype = 'f'
        AND t.relname IN (
          'deals', 'deal_notes', 'deal_steps', 'tasks',
          'task_comments', 'task_history', 'interactions'
        )
      ORDER BY t.relname, c.conname
    `;
    for (const f of fkList) {
      console.log(`  ${f.table_name}.${f.name}`);
      console.log(`    ${f.definition}`);
    }

    console.log("\n[fk] concluído.");
  } finally {
    await sql.end({ timeout: 1 });
  }
}

main().catch((err) => {
  console.error("[fk] falhou:", err);
  process.exit(1);
});
