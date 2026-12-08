import "dotenv/config";
import postgres from "postgres";

/**
 * Cria a tabela deal_steps (etapas internas do projeto, separadas de tasks
 * e de pipeline_stages) e a registra no supabase_realtime para
 * atualização em tempo real entre clientes.
 *
 * Idempotente: pode rodar quantas vezes precisar.
 */
async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error("[migrate-deal-steps] DATABASE_URL não definido");
    process.exit(1);
  }

  const sql = postgres(url, { max: 1, prepare: false, idle_timeout: 5 });

  try {
    console.log("[1] garantindo tabela deal_steps...");
    await sql`
      CREATE TABLE IF NOT EXISTS deal_steps (
        id serial PRIMARY KEY,
        deal_id integer NOT NULL,
        title varchar(300) NOT NULL,
        completed boolean NOT NULL DEFAULT false,
        position integer NOT NULL DEFAULT 0,
        created_by uuid NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(),
        updated_at timestamptz NOT NULL DEFAULT now()
      )
    `;
    await sql`
      CREATE INDEX IF NOT EXISTS deal_steps_deal_id_idx
      ON deal_steps (deal_id, position)
    `;

    console.log("[2] habilitando Realtime em deal_steps...");
    const [exists] = await sql`
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND tablename = 'deal_steps'
      LIMIT 1
    `;
    if (exists) {
      console.log("    deal_steps: já registrado");
    } else {
      await sql.unsafe(`ALTER PUBLICATION supabase_realtime ADD TABLE deal_steps`);
      console.log("    deal_steps: registrado");
    }

    console.log("\n[3] resumo:");
    const cols = await sql`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_name = 'deal_steps'
      ORDER BY ordinal_position
    `;
    for (const c of cols) {
      console.log(
        `    - ${c.column_name} (${c.data_type}, nullable=${c.is_nullable}, default=${c.column_default ?? "null"})`,
      );
    }

    console.log("\n[migrate-deal-steps] concluído.");
  } finally {
    await sql.end({ timeout: 1 });
  }
}

main().catch((err) => {
  console.error("[migrate-deal-steps] falhou:", err);
  process.exit(1);
});
