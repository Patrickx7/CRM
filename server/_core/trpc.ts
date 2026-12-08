import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { resetDb } from "../db.js";
import type { TrpcContext } from "./context.js";

/**
 * Extrai info útil de erros propagados pelo Postgres/Drizzle, que ficam
 * em `error.cause`. Sem isso, a mensagem chega no client como apenas
 * "Failed query: ..." e a razão real (constraint, código SQLSTATE, etc)
 * fica escondida.
 */
function extractCause(err: unknown): Record<string, unknown> {
  if (!err || typeof err !== "object") return {};
  const out: Record<string, unknown> = {};
  const e = err as Record<string, unknown>;
  for (const key of [
    "message",
    "name",
    "code",
    "severity",
    "detail",
    "hint",
    "where",
    "schema",
    "table",
    "column",
    "constraint",
    "routine",
  ]) {
    if (e[key] !== undefined) out[`cause_${key}`] = e[key];
  }
  return out;
}

const isDev = process.env.NODE_ENV !== "production";

const t = initTRPC.context<TrpcContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    const causeInfo = extractCause(error.cause);
    // Loga o stack completo nos Runtime Logs (Vercel Functions) — sempre,
    // inclusive em produção: é o canal seguro para depurar.
    console.error("[tRPC Error]", {
      path: shape.data?.path,
      code: error.code,
      message: error.message,
      ...causeInfo,
      stack: error.stack,
    });
    // NÃO devolvemos detalhes do Postgres (tabela, coluna, constraint,
    // SQLSTATE) ao client em produção — isso mapeava o schema do banco para
    // qualquer usuário logado. Em desenvolvimento mantemos, para depurar.
    return {
      ...shape,
      data: {
        ...shape.data,
        ...(isDev ? causeInfo : {}),
      },
    };
  },
});

export const router = t.router;

/**
 * Timeout global de procedure, bem abaixo dos 30s da Vercel. Se uma query
 * pegar uma conexão morta do pooler ela fica pendurada para sempre — sem
 * isto a função estoura o limite da Vercel e o client recebe um 504 em
 * texto puro (tela "zerada"). Aqui falhamos rápido com um erro JSON
 * (TIMEOUT), descartamos o pool suspeito e o retry do client refaz a
 * chamada em cima de conexões novas.
 */
const PROCEDURE_TIMEOUT_MS = 12_000;

const timeoutMiddleware = t.middleware(async ({ next }) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      resetDb();
      reject(
        new TRPCError({
          code: "TIMEOUT",
          message: "O servidor demorou para responder. Tente novamente.",
        }),
      );
    }, PROCEDURE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([next(), timeout]);
  } finally {
    clearTimeout(timer);
  }
});

export const publicProcedure = t.procedure.use(timeoutMiddleware);

/** Exige usuário autenticado. */
export const protectedProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "É preciso estar autenticado para acessar este recurso.",
    });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});

/** Exige usuário com papel admin ou master. */
export const adminProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Não autenticado." });
  }
  if (ctx.user.role !== "admin" && ctx.user.role !== "master") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Acesso restrito a administradores.",
    });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});

/**
 * Permite gerenciar o catálogo de produtos: admin/master OU usuário comum
 * com a permissão granular `canManageProducts` ligada por um admin/master.
 */
export const productManagerProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Não autenticado." });
  }
  const allowed =
    ctx.user.role === "admin" ||
    ctx.user.role === "master" ||
    ctx.user.canManageProducts === true;
  if (!allowed) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Você não tem permissão para gerenciar produtos.",
    });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});

/** Exige usuário com papel master. */
export const masterProcedure = publicProcedure.use(({ ctx, next }) => {
  if (!ctx.user) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Não autenticado." });
  }
  if (ctx.user.role !== "master") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Acesso restrito ao usuário Master.",
    });
  }
  return next({ ctx: { ...ctx, user: ctx.user } });
});
