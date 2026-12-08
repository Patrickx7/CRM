import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import type { Profile } from "../../drizzle/schema.js";
import { verifyAccessToken } from "./supabase.js";
import { getProfileById } from "../db.js";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  /** Usuário autenticado + perfil completo, ou null se não autenticado. */
  user: (Profile & { authId: string }) | null;
  /**
   * Como o token do request foi avaliado — permite ao auth.me distinguir
   * "não logado" (none) de "token expirado/erro transitório" (invalid/error)
   * e de "token ok mas conta desativada" (valid + user null). Sem isso, um
   * F5 durante o refresh do token derrubava a sessão inteira no client.
   */
  tokenStatus: "none" | "valid" | "invalid" | "error";
};

function extractToken(req: CreateExpressContextOptions["req"]): string | null {
  const auth = req.headers.authorization;
  if (!auth || typeof auth !== "string") return null;
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export async function createContext(
  opts: CreateExpressContextOptions,
): Promise<TrpcContext> {
  const token = extractToken(opts.req);
  let user: TrpcContext["user"] = null;
  let tokenStatus: TrpcContext["tokenStatus"] = "none";

  if (token) {
    try {
      const authUser = await verifyAccessToken(token);
      if (authUser) {
        tokenStatus = "valid";
        const profile = await getProfileById(authUser.id);
        if (profile && profile.active) {
          user = { ...profile, authId: authUser.id };
        }
      } else {
        tokenStatus = "invalid";
      }
    } catch (err) {
      // Token inválido / expirado / DB indisponível — segue sem usuário
      console.warn("[Auth] Falha ao validar token:", err);
      tokenStatus = "error";
    }
  }

  return {
    req: opts.req,
    res: opts.res,
    user,
    tokenStatus,
  };
}
