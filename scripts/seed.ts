import "dotenv/config";
import { assertEnvComplete, assertSeedEnv } from "../server/_core/env.js";
import { seedDefaultStages } from "../server/seed-stages.js";
import { seedMaster } from "../server/seed-master.js";

async function main() {
  assertEnvComplete();
  // MASTER_EMAIL/MASTER_PASSWORD são exigidos só aqui — a API não precisa
  // deles em runtime (ver server/_core/env.ts).
  assertSeedEnv();
  console.log("[seed] etapas padrão...");
  await seedDefaultStages();
  console.log("[seed] usuário master...");
  await seedMaster();
  console.log("[seed] concluído");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[seed] falhou:", err);
    process.exit(1);
  });
