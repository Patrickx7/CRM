import "dotenv/config";
import postgres from "postgres";

async function main() {
  const sql = postgres(process.env.DATABASE_URL!, {
    max: 1,
    prepare: false,
    idle_timeout: 5,
  });
  try {
    const [exists] = await sql`
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND tablename = 'interactions'
      LIMIT 1
    `;
    if (exists) {
      console.log("interactions: já registrado");
    } else {
      await sql.unsafe(`ALTER PUBLICATION supabase_realtime ADD TABLE interactions`);
      console.log("interactions: registrado");
    }
  } finally {
    await sql.end({ timeout: 1 });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
