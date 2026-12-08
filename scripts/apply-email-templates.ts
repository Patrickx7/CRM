// ─────────────────────────────────────────────────────────────────────────────
// Aplica os templates de e-mail de autenticação (recovery + invite) no Supabase
// via Management API. Os templates ficam versionados em
// supabase/email-templates/*.html — edite o HTML e rode este script para
// publicar. Reproduzível e revisável (em vez de colar HTML no painel).
//
// Uso: corepack pnpm apply:email-templates
// Requer no .env: SUPABASE_ACCESS_TOKEN (token de conta sbp_...) e
// VITE_SUPABASE_URL (de onde derivamos o project ref).
// ─────────────────────────────────────────────────────────────────────────────
import "dotenv/config";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const templatesDir = join(__dirname, "..", "supabase", "email-templates");

const accessToken = process.env.SUPABASE_ACCESS_TOKEN?.trim();
const supabaseUrl = process.env.VITE_SUPABASE_URL?.trim();

if (!accessToken) {
  console.error("[erro] SUPABASE_ACCESS_TOKEN ausente no .env (token sbp_...).");
  process.exit(1);
}
if (!supabaseUrl) {
  console.error("[erro] VITE_SUPABASE_URL ausente no .env.");
  process.exit(1);
}

// Deriva o project ref do subdomínio: https://<ref>.supabase.co
const ref = new URL(supabaseUrl).hostname.split(".")[0];
if (!ref) {
  console.error(`[erro] Não consegui derivar o project ref de ${supabaseUrl}`);
  process.exit(1);
}

const recovery = readFileSync(join(templatesDir, "recovery.html"), "utf8");
const invite = readFileSync(join(templatesDir, "invite.html"), "utf8");

// PATCH parcial: envia SÓ os campos de template/assunto. Os demais
// (mailer_otp_exp, site_url, uri_allow_list, etc.) ficam intactos.
const body = {
  mailer_subjects_recovery: "Redefinição de senha — Legacy CRM",
  mailer_templates_recovery_content: recovery,
  mailer_subjects_invite: "Você foi convidado para o Legacy CRM",
  mailer_templates_invite_content: invite,
};

const res = await fetch(
  `https://api.supabase.com/v1/projects/${ref}/config/auth`,
  {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  },
);

if (!res.ok) {
  console.error(`[erro] PATCH falhou (HTTP ${res.status}):`);
  console.error(await res.text());
  process.exit(1);
}

const cfg = await res.json();
console.log(`[ok] Templates aplicados no projeto ${ref}.`);
console.log(`     recovery: "${cfg.mailer_subjects_recovery}"`);
console.log(`     invite:   "${cfg.mailer_subjects_invite}"`);
console.log(`     (mailer_otp_exp=${cfg.mailer_otp_exp}, site_url=${cfg.site_url})`);
