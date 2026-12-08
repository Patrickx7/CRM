import "dotenv/config";
import { assertEnvComplete } from "../server/_core/env.js";
import { getSupabaseAdmin } from "../server/_core/supabase.js";
import { UPLOAD_BUCKET } from "../server/storage.js";

async function main() {
  assertEnvComplete();
  const supa = getSupabaseAdmin();

  console.log(`[storage] garantindo bucket '${UPLOAD_BUCKET}' (privado)...`);
  const { error } = await supa.storage.createBucket(UPLOAD_BUCKET, {
    public: false,
  });

  if (error) {
    const msg = error.message.toLowerCase();
    if (msg.includes("already exists") || msg.includes("duplicate")) {
      console.log(`[storage] bucket '${UPLOAD_BUCKET}' já existe — ok`);
    } else {
      throw error;
    }
  } else {
    console.log(`[storage] bucket '${UPLOAD_BUCKET}' criado`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[storage] falhou:", err);
    process.exit(1);
  });
