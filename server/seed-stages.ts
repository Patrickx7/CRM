// Cria/atualiza as etapas padrão do pipeline.
// Se a tabela está vazia: insere as 4 etapas padrão.
// Se já tem etapas que diferem do padrão E não há deals criados ainda:
// limpa e re-insere. Caso existam deals, mantém as etapas atuais
// (para não quebrar referências) e loga um aviso.

import { sql } from "drizzle-orm";
import { getDb } from "./db.js";
import { deals, pipelineStages } from "../drizzle/schema.js";

const DEFAULT_STAGES = [
  { name: "Planejamento", position: 0, color: "#3b82f6" },   // azul
  { name: "Em andamento", position: 1, color: "#f59e0b" },   // âmbar
  { name: "Fase de entrega", position: 2, color: "#8b5cf6" }, // violeta
  { name: "Aguardando pagamento", position: 3, color: "#10b981" },      // verde
];

export async function seedDefaultStages(): Promise<void> {
  try {
    const db = await getDb();
    const existing = await db.select().from(pipelineStages);

    // 1) Tabela vazia: insere
    if (existing.length === 0) {
      await db.insert(pipelineStages).values(DEFAULT_STAGES);
      console.log(`[Seed] ${DEFAULT_STAGES.length} etapas padrão criadas.`);
      return;
    }

    // 2) Já bate com o esperado: nada a fazer
    const expectedNames = DEFAULT_STAGES.map((s) => s.name);
    const existingNames = existing.map((s) => s.name);
    const matches =
      existing.length === DEFAULT_STAGES.length &&
      expectedNames.every((n) => existingNames.includes(n));
    if (matches) return;

    // 3) Diferem — só substitui se não houver deals
    const [{ c: dealCount }] = await db
      .select({ c: sql<number>`count(*)::int` })
      .from(deals);

    if (dealCount > 0) {
      console.warn(
        `[Seed] Etapas atuais diferem do padrão, mas existem ${dealCount} projetos. ` +
          `Para aplicar (${expectedNames.join(", ")}), apague os projetos e reinicie o servidor.`,
      );
      return;
    }

    await db.delete(pipelineStages);
    await db.insert(pipelineStages).values(DEFAULT_STAGES);
    console.log("[Seed] Etapas substituídas pelo novo padrão (Planejamento → Aguardando pagamento).");
  } catch (err) {
    console.error("[Seed] Falha ao seedar etapas:", err);
  }
}
