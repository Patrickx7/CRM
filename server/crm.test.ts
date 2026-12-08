import { describe, expect, it } from "vitest";
import { appRouter } from "./routers.js";
import type { TrpcContext } from "./_core/context.js";

function createAuthContext(overrides?: Partial<TrpcContext["user"]>): TrpcContext {
  const user: TrpcContext["user"] = {
    id: 1,
    openId: "test-user-001",
    email: "teste@exemplo.pt",
    name: "Utilizador Teste",
    loginMethod: "local",
    role: "user",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
    ...overrides,
  };

  return {
    user,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {} as TrpcContext["res"],
  };
}

// ─── Pipeline ─────────────────────────────────────────────────────────────────

describe("pipeline.stages", () => {
  it("retorna a lista de etapas do pipeline", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const stages = await caller.pipeline.stages();
    expect(Array.isArray(stages)).toBe(true);
  });
});

// ─── Leads ────────────────────────────────────────────────────────────────────

describe("leads.list", () => {
  it("retorna lista de leads não arquivados por defeito", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.leads.list({ archived: false });
    expect(Array.isArray(result)).toBe(true);
    result.forEach((c) => {
      expect(c.archived).toBe(false);
    });
  });

  it("aceita filtro de pesquisa sem erros", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.leads.list({ search: "teste", archived: false });
    expect(Array.isArray(result)).toBe(true);
  });
});

// ─── Negócios ─────────────────────────────────────────────────────────────────

describe("deals.list", () => {
  it("retorna lista de negócios sem filtros", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.deals.list({});
    expect(Array.isArray(result)).toBe(true);
  });

  it("filtra por estado 'open'", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.deals.list({ status: "open" });
    expect(Array.isArray(result)).toBe(true);
    result.forEach((d) => expect(d.status).toBe("open"));
  });
});

// ─── Tarefas ──────────────────────────────────────────────────────────────────

describe("tasks.list", () => {
  it("retorna lista de tarefas sem filtros", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const result = await caller.tasks.list({});
    expect(Array.isArray(result)).toBe(true);
  });

  it("filtra por tarefas pendentes", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    // `status` é o filtro real do router (não existe filtro `completed`).
    const result = await caller.tasks.list({ status: "pendente" });
    expect(Array.isArray(result)).toBe(true);
    result.forEach((t) => expect(t.status).toBe("pendente"));
  });
});

// ─── Dashboard ────────────────────────────────────────────────────────────────

describe("dashboard.insights", () => {
  it("retorna os indicadores estratégicos do dashboard", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const insights = await caller.dashboard.insights();
    expect(typeof insights.leads.mes).toBe("number");
    expect(typeof insights.leads.taxaConversao).toBe("number");
    expect(typeof insights.propostas.abertasValor).toBe("number");
    expect(typeof insights.faturamento.mes).toBe("number");
    expect(Array.isArray(insights.funil)).toBe(true);
    expect(insights.desempenho).toHaveLength(6);
    expect(Array.isArray(insights.topProdutos)).toBe(true);
    expect(Array.isArray(insights.compromissos)).toBe(true);
  });
});

// ─── Equipa ───────────────────────────────────────────────────────────────────

describe("team.members", () => {
  it("retorna lista de membros da equipa", async () => {
    const ctx = createAuthContext();
    const caller = appRouter.createCaller(ctx);
    const members = await caller.team.members();
    expect(Array.isArray(members)).toBe(true);
  });
});
