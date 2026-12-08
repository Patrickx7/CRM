import express, { type Express } from "express";
import { createHash, timingSafeEqual } from "crypto";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { appRouter } from "../routers.js";
import { createContext } from "./context.js";
import {
  ALLOWED_UPLOAD_MIME,
  MAX_UPLOAD_BYTES,
  createSignedUpload,
  matchesDeclaredType,
  saveUpload,
} from "../storage.js";
import { verifyAccessToken } from "./supabase.js";
import { rateLimit } from "./rateLimit.js";
import {
  createNotification,
  createTaskHistory,
  getTasks,
  listTasksRemindedOn,
  purgeDeletedTasks,
} from "../db.js";
import { TASK_TRASH_DAYS } from "../../shared/const.js";

/**
 * Comparação de segredos em tempo constante. `!==` sai no primeiro byte
 * diferente, o que teoricamente permite descobrir o valor por medição de
 * tempo. O hash iguala o tamanho dos buffers (timingSafeEqual exige isso).
 */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

function extractBearer(req: express.Request): string | null {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== "string") return null;
  const m = auth.match(/^Bearer\s+(.+)$/i);
  return m ? m[1].trim() : null;
}

/**
 * Monta o app Express com middlewares, /api/upload e /api/trpc.
 * Reutilizado pelo modo local (server/dev.ts) e pela função Vercel (api/index.ts).
 * NÃO inclui Vite (dev) nem serveStatic (prod) — isso é responsabilidade do
 * entrypoint local; no Vercel o estático sai direto do CDN.
 */
export function buildApiApp(): Express {
  const app = express();
  // 6 MB cobre o maior payload legítimo (o /api/upload legado manda base64,
  // ~1,37x o tamanho do arquivo). Arquivos grandes usam /api/upload-url e vão
  // direto ao Supabase, sem passar por aqui. O limite antigo de 30 MB permitia
  // que poucos requests simultâneos consumissem memória da função.
  app.use(express.json({ limit: "6mb" }));
  app.use(express.urlencoded({ limit: "6mb", extended: true }));

  // Upload autenticado: exige Bearer válido, valida MIME e tamanho.
  app.post("/api/upload", async (req, res) => {
    try {
      const token = extractBearer(req);
      if (!token) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }
      const authUser = await verifyAccessToken(token);
      if (!authUser) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }

      // Rate limit: 30 uploads / min por usuário. Generoso pra uso normal,
      // bloqueia abuso (esgotar cota de 1 GB de storage gratuito).
      const rl = rateLimit({
        key: `upload:${authUser.id}`,
        max: 30,
        windowMs: 60_000,
      });
      if (!rl.allowed) {
        res
          .status(429)
          .setHeader("Retry-After", String(Math.ceil(rl.resetIn / 1000)))
          .json({
            error: "rate_limited",
            message: `Muitos uploads. Tente novamente em ${Math.ceil(rl.resetIn / 1000)}s.`,
          });
        return;
      }

      const { contentBase64, contentType } = req.body ?? {};
      if (typeof contentBase64 !== "string" || typeof contentType !== "string") {
        res.status(400).json({ error: "contentBase64 and contentType are required" });
        return;
      }
      if (!ALLOWED_UPLOAD_MIME.includes(contentType)) {
        res.status(415).json({ error: "unsupported media type" });
        return;
      }
      const buffer = Buffer.from(contentBase64, "base64");
      if (buffer.length === 0) {
        res.status(400).json({ error: "empty body" });
        return;
      }
      // O contentType é declarado pelo cliente; sem conferir a assinatura do
      // arquivo dava para subir qualquer conteúdo sob um MIME permitido.
      if (!matchesDeclaredType(buffer, contentType)) {
        res
          .status(415)
          .json({ error: "conteúdo do arquivo não corresponde ao tipo declarado" });
        return;
      }
      if (buffer.length > MAX_UPLOAD_BYTES) {
        res.status(413).json({ error: "file too large" });
        return;
      }

      const result = await saveUpload(buffer, contentType);
      res.json(result);
    } catch (error) {
      console.error("[Upload] Failed", error);
      res.status(500).json({ error: "upload failed" });
    }
  });

  // Emite uma signed UPLOAD URL para o navegador enviar o arquivo DIRETO ao
  // Supabase Storage. O corpo aqui é minúsculo ({ contentType }), então nunca
  // esbarra no limite de ~4,5 MB de payload das funções da Vercel — que era a
  // causa do 413 FUNCTION_PAYLOAD_TOO_LARGE em PDFs maiores via /api/upload.
  app.post("/api/upload-url", async (req, res) => {
    try {
      const token = extractBearer(req);
      if (!token) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }
      const authUser = await verifyAccessToken(token);
      if (!authUser) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }

      const rl = rateLimit({
        key: `upload:${authUser.id}`,
        max: 30,
        windowMs: 60_000,
      });
      if (!rl.allowed) {
        res
          .status(429)
          .setHeader("Retry-After", String(Math.ceil(rl.resetIn / 1000)))
          .json({
            error: "rate_limited",
            message: `Muitos uploads. Tente novamente em ${Math.ceil(rl.resetIn / 1000)}s.`,
          });
        return;
      }

      const { contentType } = req.body ?? {};
      if (typeof contentType !== "string" || !ALLOWED_UPLOAD_MIME.includes(contentType)) {
        res.status(415).json({ error: "unsupported media type" });
        return;
      }

      const result = await createSignedUpload(contentType);
      res.json(result);
    } catch (error) {
      console.error("[UploadUrl] Failed", error);
      res.status(500).json({ error: "upload url failed" });
    }
  });

  // Lembrete diário de prazos: notifica o responsável (ou criador) de cada
  // tarefa não concluída que vence hoje ou já está atrasada. Disparado pelo
  // Vercel Cron (vercel.json), que envia `Authorization: Bearer ${CRON_SECRET}`
  // automaticamente. Dedupe: no máx. 1 lembrete por tarefa por dia, registrado
  // como evento `due_reminder_sent` no task_history.
  // Também esvazia a lixeira: tarefas excluídas há mais de TASK_TRASH_DAYS
  // dias são apagadas de vez (com comentários e histórico, via CASCADE).
  app.get("/api/cron/task-reminders", async (req, res) => {
    try {
      const secret = process.env.CRON_SECRET;
      const auth = req.headers.authorization ?? "";
      if (!secret || !safeEqual(auth, `Bearer ${secret}`)) {
        res.status(401).json({ error: "unauthorized" });
        return;
      }

      // Datas no fuso de São Paulo (offset fixo -03:00, sem horário de verão).
      const spDay = (d: Date) =>
        new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Sao_Paulo",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).format(d);
      const todayKey = spDay(new Date());

      const [tasks, reminded] = await Promise.all([
        getTasks({}),
        listTasksRemindedOn(todayKey),
      ]);
      const alreadySent = new Set(reminded);

      let sent = 0;
      for (const t of tasks) {
        if (t.status === "concluida" || !t.dueDate) continue;
        if (alreadySent.has(t.id)) continue;
        const dueKey = spDay(t.dueDate);
        if (dueKey > todayKey) continue; // ainda no prazo

        const overdue = dueKey < todayKey;
        const shortTitle = t.title.length > 60 ? `${t.title.slice(0, 60)}…` : t.title;
        await createNotification({
          recipientId: t.assignedTo ?? t.createdBy,
          type: "task_due_soon",
          title: overdue
            ? `Tarefa atrasada: ${shortTitle}`
            : `Tarefa vence hoje: ${shortTitle}`,
          body: overdue
            ? "O prazo desta tarefa já passou. Conclua ou ajuste o prazo."
            : "O prazo desta tarefa termina hoje.",
          link: "/tarefas",
        });
        await createTaskHistory({
          taskId: t.id,
          actorId: null,
          event: "due_reminder_sent",
          payload: { note: todayKey },
        });
        sent++;
      }

      const purged = await purgeDeletedTasks(
        new Date(Date.now() - TASK_TRASH_DAYS * 86_400_000),
      );

      res.json({ ok: true, date: todayKey, sent, purged });
    } catch (error) {
      console.error("[CronTaskReminders] Failed", error);
      res.status(500).json({ error: "cron failed" });
    }
  });

  // tRPC
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    }),
  );

  return app;
}
