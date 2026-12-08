import type { IncomingMessage, ServerResponse } from "http";
import type { Express } from "express";
import { assertEnvComplete } from "../server/_core/env.js";
import { buildApiApp } from "../server/_core/index.js";

let app: Express | null = null;
let initError: { name: string; message: string; stack?: string } | null = null;

function getApp(): Express {
  if (app) return app;
  if (initError) {
    const e = new Error(initError.message);
    e.name = initError.name;
    throw e;
  }
  try {
    assertEnvComplete();
    app = buildApiApp();
    return app;
  } catch (err) {
    const e = err as Error;
    initError = { name: e.name, message: e.message, stack: e.stack };
    console.error("[api/index] init failed:", e);
    throw e;
  }
}

export default function handler(req: IncomingMessage, res: ServerResponse) {
  // Healthcheck — não importa nenhum módulo do projeto, sempre responde.
  if (req.url === "/api/health" || req.url?.startsWith("/api/health?")) {
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    // Responde apenas "no ar". O inventário de variáveis de ambiente que
    // ficava aqui era público (endpoint sem autenticação) e servia de
    // reconhecimento: confirmava a stack e a existência de conta Master.
    // Para diagnosticar configuração, use os Runtime Logs da Vercel.
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  try {
    const a = getApp();
    return (a as unknown as (req: IncomingMessage, res: ServerResponse) => void)(req, res);
  } catch (err) {
    const e = err as Error;
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error: "init_failed",
        name: e?.name ?? "Error",
        message: e?.message ?? "function init failed",
      }),
    );
  }
}

export const config = {
  runtime: "nodejs",
  maxDuration: 30,
};
