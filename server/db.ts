import { and, desc, eq, gte, ilike, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import {
  AuditLog,
  Deal,
  DealNote,
  DealStep,
  InsertAuditLog,
  InsertDeal,
  InsertDealNote,
  InsertDealStep,
  InsertInteraction,
  InsertLead,
  InsertNotification,
  InsertPipelineStage,
  InsertProduct,
  InsertProfile,
  InsertStageTemplate,
  InsertSigla,
  InsertTask,
  InsertTaskComment,
  InsertTaskHistory,
  Interaction,
  Lead,
  Notification,
  PipelineStage,
  Product,
  Profile,
  StageTemplate,
  Sigla,
  Task,
  TaskComment,
  TaskHistory,
  TaskPriority,
  TaskStatus,
  auditLog,
  dealNotes,
  dealProducts,
  dealSteps,
  deals,
  interactions,
  leads,
  notifications,
  pipelineStages,
  products,
  profiles,
  stageTemplates,
  siglas,
  taskAssignees,
  taskComments,
  taskHistory,
  taskViews,
  tasks,
} from "../drizzle/schema.js";

// ─── Conexão ─────────────────────────────────────────────────────────────────

let _sql: ReturnType<typeof postgres> | null = null;
let _db: ReturnType<typeof drizzle> | null = null;

const POOL_MAX = 5;

/**
 * Fila de no máximo `max` consultas em andamento ao mesmo tempo.
 *
 * O pooler do Supabase em modo transação (porta 6543) PENDURA consultas
 * quando o postgres-js enfileira mais de uma por conexão: com pool de 5,
 * 12 consultas simultâneas já travavam para sempre (até o timeout de 12s),
 * e nem `max_pipeline: 1` resolve. Uma batch do tRPC ao abrir uma tela
 * (ex.: Projetos) dispara bem mais que isso — era a tela "em branco".
 * Segurando a fila aqui, cada conexão só recebe uma consulta por vez
 * (testado: 100 simultâneas terminam em ~0,5s).
 */
function createLimiter(max: number) {
  let active = 0;
  const waiters: Array<() => void> = [];
  const acquire = () =>
    active < max
      ? (active++, Promise.resolve())
      : new Promise<void>((resolve) => waiters.push(resolve));
  const release = () => {
    const next = waiters.shift();
    if (next) next();
    else active--;
  };
  return async <T>(fn: () => PromiseLike<T>): Promise<T> => {
    await acquire();
    try {
      return await fn();
    } finally {
      release();
    }
  };
}

/**
 * Envolve o client do postgres-js para que tudo que o Drizzle executa passe
 * pela fila: `unsafe` (todas as consultas) e `begin` (transações, que prendem
 * uma conexão inteira). As consultas do postgres-js são preguiçosas — só
 * rodam no `then` — então segurar o `then` basta.
 */
function withConcurrencyLimit(client: ReturnType<typeof postgres>, max: number) {
  const limit = createLimiter(max);
  type Pending = { values(): Pending; then: PromiseLike<unknown>["then"] };
  const gate = (query: { values(): unknown }): Pending => ({
    values: () => gate(query.values() as { values(): unknown }),
    then: (onFulfilled, onRejected) =>
      limit(() => query as unknown as PromiseLike<unknown>).then(onFulfilled, onRejected),
  });
  return new Proxy(client, {
    get(target, prop, receiver) {
      if (prop === "unsafe") {
        return (...args: Parameters<typeof target.unsafe>) => gate(target.unsafe(...args));
      }
      if (prop === "begin") {
        return (...args: unknown[]) =>
          limit(() => (target.begin as (...a: unknown[]) => PromiseLike<unknown>)(...args));
      }
      return Reflect.get(target, prop, receiver);
    },
  });
}

function ensureDb() {
  if (_db) return _db;
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "[Database] DATABASE_URL não configurado. Preencha o .env e reinicie o servidor.",
    );
  }
  try {
    _sql = postgres(url, {
      max: POOL_MAX,
      prepare: false, // pgbouncer (transaction pooler, porta 6543) não aceita prepared statements
      // ── Resiliência em serverless + pgbouncer ──────────────────────────────
      // Sem isto, o postgres-js mantém conexões ociosas abertas e tenta reusá-las
      // depois que o pgbouncer já as reciclou/fechou — em rajadas (ex.: vários
      // refresh seguidos) alguma query pega uma conexão "morta" e falha, deixando
      // dados incompletos de forma aleatória. idle_timeout fecha conexões ociosas
      // antes do pooler; max_lifetime recicla periodicamente; connect_timeout
      // evita pendurar a request indefinidamente.
      idle_timeout: 20, // segundos
      max_lifetime: 60 * 30, // 30 min
      connect_timeout: 15, // segundos
    });
    // Fila por pool: se o resetDb trocar o pool, o novo começa com a fila livre.
    _db = drizzle(withConcurrencyLimit(_sql, POOL_MAX));
    return _db;
  } catch (error) {
    console.error("[Database] Falha ao conectar:", error);
    throw error;
  }
}

export async function getDb() {
  return ensureDb();
}

/**
 * Descarta o pool de conexões atual. Chamado quando uma procedure estoura o
 * timeout: em serverless a causa típica é o pooler ter reciclado uma conexão
 * em silêncio — a query fica pendurada para sempre e o pool inteiro vira
 * suspeito. Destruir tudo é barato; a próxima chamada abre conexões novas.
 */
export function resetDb(): void {
  const old = _sql;
  _sql = null;
  _db = null;
  if (old) {
    old.end({ timeout: 0 }).catch(() => {});
  }
}

// ─── Perfis ──────────────────────────────────────────────────────────────────

export async function getProfileById(id: string): Promise<Profile | undefined> {
  const db = await getDb();
  const [row] = await db.select().from(profiles).where(eq(profiles.id, id));
  return row;
}

export async function getProfileByEmail(email: string): Promise<Profile | undefined> {
  const db = await getDb();
  const [row] = await db.select().from(profiles).where(eq(profiles.email, email));
  return row;
}

export async function listProfiles(): Promise<Profile[]> {
  const db = await getDb();
  return db.select().from(profiles).orderBy(profiles.email);
}

export async function upsertProfile(data: InsertProfile): Promise<Profile> {
  const db = await getDb();
  await db
    .insert(profiles)
    .values(data)
    .onConflictDoUpdate({
      target: profiles.id,
      set: {
        email: data.email,
        name: data.name,
        role: data.role,
        active: data.active,
        updatedAt: new Date(),
      },
    });
  const row = await getProfileById(data.id);
  if (!row) throw new Error("Profile não encontrado após upsert");
  return row;
}

export async function updateProfile(id: string, data: Partial<InsertProfile>): Promise<void> {
  const db = await getDb();
  await db
    .update(profiles)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(profiles.id, id));
}

export async function deleteProfile(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(profiles).where(eq(profiles.id, id));
}

/** Alias mantido por compatibilidade — o restante do código ainda chama. */
export async function getAllUsers() {
  return listProfiles();
}

// ─── Auditoria ───────────────────────────────────────────────────────────────

export async function logAudit(entry: InsertAuditLog): Promise<void> {
  try {
    const db = await getDb();
    await db.insert(auditLog).values(entry);
  } catch (err) {
    console.error("[Audit] Falha ao registrar:", err);
  }
}

// ─── Etapas do Pipeline ──────────────────────────────────────────────────────

export async function getPipelineStages(): Promise<PipelineStage[]> {
  const db = await getDb();
  return db.select().from(pipelineStages).orderBy(pipelineStages.position);
}

export async function createPipelineStage(data: InsertPipelineStage): Promise<PipelineStage> {
  const db = await getDb();
  const [row] = await db.insert(pipelineStages).values(data).returning();
  return row;
}

export async function updatePipelineStage(id: number, data: Partial<InsertPipelineStage>) {
  const db = await getDb();
  await db.update(pipelineStages).set(data).where(eq(pipelineStages.id, id));
}

export async function deletePipelineStage(id: number) {
  const db = await getDb();
  await db.delete(pipelineStages).where(eq(pipelineStages.id, id));
}

// ─── Leads ───────────────────────────────────────────────────────────────────

export async function getLeads(opts: {
  search?: string;
  archived?: boolean;
  assignedTo?: string;
  status?: string;
  category?: string;
}): Promise<Lead[]> {
  const db = await getDb();

  const conditions = [eq(leads.archived, opts.archived ?? false)];

  if (opts.search) {
    const term = `%${opts.search}%`;
    conditions.push(
      or(
        ilike(leads.name, term),
        ilike(leads.email, term),
        ilike(leads.company, term),
        ilike(leads.phone, term),
        ilike(leads.city, term),
      )!,
    );
  }
  if (opts.assignedTo) {
    conditions.push(eq(leads.assignedTo, opts.assignedTo));
  }
  if (opts.status) {
    conditions.push(eq(leads.status, opts.status as Lead["status"]));
  }
  if (opts.category) {
    conditions.push(eq(leads.category, opts.category));
  }

  return db
    .select()
    .from(leads)
    .where(and(...conditions))
    .orderBy(desc(leads.createdAt));
}

export async function getLeadById(id: number): Promise<Lead | undefined> {
  const db = await getDb();
  const [row] = await db.select().from(leads).where(eq(leads.id, id));
  return row;
}

export async function createLead(data: InsertLead): Promise<Lead> {
  const db = await getDb();
  const [row] = await db.insert(leads).values(data).returning();
  return row;
}

export async function updateLead(id: number, data: Partial<InsertLead>) {
  const db = await getDb();
  await db
    .update(leads)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(leads.id, id));
}

export async function archiveLead(id: number, archived: boolean) {
  const db = await getDb();
  await db
    .update(leads)
    .set({ archived, updatedAt: new Date() })
    .where(eq(leads.id, id));
}

export async function bulkCreateLeads(rows: InsertLead[]): Promise<number> {
  const db = await getDb();
  if (rows.length === 0) return 0;
  await db.insert(leads).values(rows);
  return rows.length;
}

export async function getLeadCategories(): Promise<string[]> {
  const db = await getDb();
  const result = await db
    .selectDistinct({ category: leads.category })
    .from(leads)
    .where(and(eq(leads.archived, false)));
  return result.map((r) => r.category).filter((c): c is string => Boolean(c));
}

// ─── Deals ───────────────────────────────────────────────────────────────────

export async function getDeals(
  opts: { stageId?: number; leadId?: number; status?: string } = {},
): Promise<Deal[]> {
  const db = await getDb();

  const conditions = [];
  if (opts.stageId !== undefined) conditions.push(eq(deals.stageId, opts.stageId));
  if (opts.leadId !== undefined) conditions.push(eq(deals.leadId, opts.leadId));
  if (opts.status !== undefined)
    conditions.push(eq(deals.status, opts.status as Deal["status"]));

  const query = db.select().from(deals);
  if (conditions.length > 0) {
    return query.where(and(...conditions)).orderBy(deals.position, desc(deals.createdAt));
  }
  return query.orderBy(deals.position, desc(deals.createdAt));
}

export async function getDealById(id: number): Promise<Deal | undefined> {
  const db = await getDb();
  const [row] = await db.select().from(deals).where(eq(deals.id, id));
  return row;
}

export async function createDeal(data: InsertDeal): Promise<Deal> {
  const db = await getDb();
  const [row] = await db.insert(deals).values(data).returning();
  return row;
}

export async function updateDeal(id: number, data: Partial<InsertDeal>) {
  const db = await getDb();
  await db
    .update(deals)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(deals.id, id));
}

export async function deleteDeal(id: number) {
  const db = await getDb();
  await db.delete(deals).where(eq(deals.id, id));
}

/**
 * Persiste a ordem dos projetos de uma coluna do Kanban: cada id recebe
 * position = índice no array (e o stageId da coluna — cobre também o card
 * que acabou de ser arrastado de outra coluna).
 */
export async function reorderDeals(stageId: number, orderedIds: number[]) {
  const db = await getDb();
  await Promise.all(
    orderedIds.map((id, index) =>
      db
        .update(deals)
        .set({ stageId, position: index, updatedAt: new Date() })
        .where(eq(deals.id, id)),
    ),
  );
}

// ─── Interações ──────────────────────────────────────────────────────────────

export async function getInteractionsByLead(leadId: number): Promise<Interaction[]> {
  const db = await getDb();
  return db
    .select()
    .from(interactions)
    .where(eq(interactions.leadId, leadId))
    .orderBy(desc(interactions.occurredAt));
}

export async function createInteraction(data: InsertInteraction): Promise<Interaction> {
  const db = await getDb();
  const [row] = await db.insert(interactions).values(data).returning();
  return row;
}

/**
 * Remove uma interação. Quando `createdBy` é informado, só apaga se o
 * registro for daquele autor — é o escopo que impede um usuário de apagar o
 * histórico de outro trocando o id na chamada (mesmo padrão de
 * deleteDealNote). Admin/master passam `undefined` e apagam qualquer uma.
 * Retorna quantas linhas foram removidas (0 = não existia ou não era dele).
 */
export async function deleteInteraction(
  id: number,
  createdBy?: string,
): Promise<number> {
  const db = await getDb();
  const rows = await db
    .delete(interactions)
    .where(
      createdBy
        ? and(eq(interactions.id, id), eq(interactions.createdBy, createdBy))
        : eq(interactions.id, id),
    )
    .returning({ id: interactions.id });
  return rows.length;
}

export async function getRecentInteractions(limit = 10): Promise<Interaction[]> {
  const db = await getDb();
  return db
    .select()
    .from(interactions)
    .orderBy(desc(interactions.createdAt))
    .limit(limit);
}

// ─── Tarefas ─────────────────────────────────────────────────────────────────

export type TaskScope = "all" | "assigned-to-me" | "created-by-me" | "by-deal";

export async function getTasks(opts: {
  scope?: TaskScope;
  userId?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  leadId?: number;
  dealId?: number;
  search?: string;
}): Promise<Task[]> {
  const db = await getDb();

  // Tarefas na lixeira nunca entram nas listagens (ver listDeletedTasks).
  const conditions = [isNull(tasks.deletedAt)];
  // Escopo
  if (opts.scope === "assigned-to-me" && opts.userId) {
    // Responsável pode estar em task_assignees (multi) ou no espelho legado.
    conditions.push(
      or(
        eq(tasks.assignedTo, opts.userId),
        inArray(
          tasks.id,
          db
            .select({ id: taskAssignees.taskId })
            .from(taskAssignees)
            .where(eq(taskAssignees.userId, opts.userId)),
        ),
      )!,
    );
  } else if (opts.scope === "created-by-me" && opts.userId) {
    conditions.push(eq(tasks.createdBy, opts.userId));
  } else if (opts.scope === "by-deal" && opts.dealId !== undefined) {
    conditions.push(eq(tasks.dealId, opts.dealId));
  }
  // Filtros extras
  if (opts.status) conditions.push(eq(tasks.status, opts.status));
  if (opts.priority) conditions.push(eq(tasks.priority, opts.priority));
  if (opts.leadId !== undefined) conditions.push(eq(tasks.leadId, opts.leadId));
  if (opts.dealId !== undefined && opts.scope !== "by-deal") {
    conditions.push(eq(tasks.dealId, opts.dealId));
  }
  if (opts.search) {
    const term = `%${opts.search}%`;
    conditions.push(or(ilike(tasks.title, term), ilike(tasks.description, term))!);
  }

  return db
    .select()
    .from(tasks)
    .where(and(...conditions))
    .orderBy(desc(tasks.createdAt));
}

export async function createTask(data: InsertTask): Promise<Task> {
  const db = await getDb();
  const [row] = await db.insert(tasks).values(data).returning();
  return row;
}

export async function updateTask(id: number, data: Partial<InsertTask>) {
  const db = await getDb();
  // Sincroniza o campo legacy `completed` quando `status` muda.
  const patched: Partial<InsertTask> = { ...data };
  if (data.status !== undefined) {
    patched.completed = data.status === "concluida";
  }
  await db
    .update(tasks)
    .set({ ...patched, updatedAt: new Date() })
    .where(eq(tasks.id, id));
}

/** Manda a tarefa para a lixeira (soft delete). */
export async function trashTask(id: number, deletedBy: string) {
  const db = await getDb();
  await db
    .update(tasks)
    .set({ deletedAt: new Date(), deletedBy, updatedAt: new Date() })
    .where(eq(tasks.id, id));
}

/** Tira a tarefa da lixeira, voltando ao estado em que foi excluída. */
export async function restoreTask(id: number) {
  const db = await getDb();
  await db
    .update(tasks)
    .set({ deletedAt: null, deletedBy: null, updatedAt: new Date() })
    .where(eq(tasks.id, id));
}

export async function deleteTask(id: number) {
  const db = await getDb();
  // FK ON DELETE CASCADE cuida de apagar task_comments e task_history
  // automaticamente (ver scripts/migrate-foreign-keys.ts).
  await db.delete(tasks).where(eq(tasks.id, id));
}

/**
 * Tarefas na lixeira, mais recentes primeiro. Com `createdBy`, só as que a
 * pessoa criou (usuário comum só vê/restaura as próprias).
 */
export async function listDeletedTasks(createdBy?: string): Promise<Task[]> {
  const db = await getDb();
  const conditions = [isNotNull(tasks.deletedAt)];
  if (createdBy) conditions.push(eq(tasks.createdBy, createdBy));
  return db
    .select()
    .from(tasks)
    .where(and(...conditions))
    .orderBy(desc(tasks.deletedAt));
}

/** Apaga de vez as tarefas que estão na lixeira desde antes de `before`. */
export async function purgeDeletedTasks(before: Date): Promise<number> {
  const db = await getDb();
  const rows = await db
    .delete(tasks)
    .where(and(isNotNull(tasks.deletedAt), lt(tasks.deletedAt, before)))
    .returning({ id: tasks.id });
  return rows.length;
}

/**
 * Busca a tarefa pelo id. Tarefas na lixeira contam como inexistentes, a não
 * ser com `includeDeleted` (restaurar / excluir de vez).
 */
export async function getTaskById(
  id: number,
  opts: { includeDeleted?: boolean } = {},
): Promise<Task | undefined> {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(tasks)
    .where(
      opts.includeDeleted ? eq(tasks.id, id) : and(eq(tasks.id, id), isNull(tasks.deletedAt)),
    );
  return row;
}

/** Conta tarefas por status agrupado por dealId — usado pelo card do Kanban. */
export async function countTasksByDeal(
  dealIds: number[],
): Promise<Record<number, { total: number; done: number }>> {
  if (dealIds.length === 0) return {};
  const db = await getDb();
  const rows = await db
    .select({
      dealId: tasks.dealId,
      total: sql<number>`count(*)`,
      done: sql<number>`count(*) FILTER (WHERE status = 'concluida')`,
    })
    .from(tasks)
    .where(and(inArray(tasks.dealId, dealIds), isNull(tasks.deletedAt)))
    .groupBy(tasks.dealId);
  const out: Record<number, { total: number; done: number }> = {};
  for (const r of rows) {
    if (r.dealId !== null) {
      out[r.dealId] = { total: Number(r.total), done: Number(r.done) };
    }
  }
  return out;
}

// ─── Comentários em tarefas ──────────────────────────────────────────────────

export async function listTaskComments(taskId: number): Promise<TaskComment[]> {
  const db = await getDb();
  return db
    .select()
    .from(taskComments)
    .where(eq(taskComments.taskId, taskId))
    .orderBy(desc(taskComments.createdAt));
}

export async function createTaskComment(data: InsertTaskComment): Promise<TaskComment> {
  const db = await getDb();
  const [row] = await db.insert(taskComments).values(data).returning();
  return row;
}

export async function getTaskCommentById(id: number): Promise<TaskComment | undefined> {
  const db = await getDb();
  const [row] = await db.select().from(taskComments).where(eq(taskComments.id, id));
  return row;
}

export async function deleteTaskComment(id: number): Promise<void> {
  const db = await getDb();
  await db.delete(taskComments).where(eq(taskComments.id, id));
}

/** Contagem de comentários por tarefa em uma query só (pro feed). */
export async function countCommentsByTasks(
  taskIds: number[],
): Promise<{ taskId: number; count: number }[]> {
  if (taskIds.length === 0) return [];
  const db = await getDb();
  const rows = await db
    .select({ taskId: taskComments.taskId, count: sql<number>`count(*)` })
    .from(taskComments)
    .where(inArray(taskComments.taskId, taskIds))
    .groupBy(taskComments.taskId);
  return rows.map((r) => ({ taskId: r.taskId, count: Number(r.count) }));
}

/**
 * IDs das tarefas que já receberam lembrete de prazo na data (AAAA-MM-DD).
 * Usado pelo cron /api/cron/task-reminders pra não notificar 2x no mesmo dia.
 */
export async function listTasksRemindedOn(dateKey: string): Promise<number[]> {
  const db = await getDb();
  const rows = await db
    .select({ taskId: taskHistory.taskId })
    .from(taskHistory)
    .where(
      and(
        eq(taskHistory.event, "due_reminder_sent"),
        sql`${taskHistory.payload}->>'note' = ${dateKey}`,
      ),
    );
  return rows.map((r) => r.taskId);
}

// ─── Visualizações de tarefas ("visto por") ──────────────────────────────────

/** Marca a tarefa como visualizada pelo usuário (repetir não duplica). */
export async function markTaskViewed(taskId: number, userId: string): Promise<void> {
  const db = await getDb();
  await db.insert(taskViews).values({ taskId, userId }).onConflictDoNothing();
}

export type TaskViewRow = { taskId: number; userId: string; viewedAt: Date };

export async function listViewsByTasks(taskIds: number[]): Promise<TaskViewRow[]> {
  if (taskIds.length === 0) return [];
  const db = await getDb();
  return db
    .select({
      taskId: taskViews.taskId,
      userId: taskViews.userId,
      viewedAt: taskViews.viewedAt,
    })
    .from(taskViews)
    .where(inArray(taskViews.taskId, taskIds))
    .orderBy(taskViews.viewedAt);
}

// ─── Histórico de tarefas ────────────────────────────────────────────────────

export async function listTaskHistory(taskId: number): Promise<TaskHistory[]> {
  const db = await getDb();
  return db
    .select()
    .from(taskHistory)
    .where(eq(taskHistory.taskId, taskId))
    .orderBy(taskHistory.createdAt);
}

export async function createTaskHistory(data: InsertTaskHistory): Promise<TaskHistory> {
  const db = await getDb();
  const [row] = await db.insert(taskHistory).values(data).returning();
  return row;
}

// ─── Notificações ────────────────────────────────────────────────────────────

export async function listNotifications(recipientId: string, limit = 50): Promise<Notification[]> {
  const db = await getDb();
  return db
    .select()
    .from(notifications)
    .where(eq(notifications.recipientId, recipientId))
    .orderBy(desc(notifications.createdAt))
    .limit(limit);
}

export async function countUnreadNotifications(recipientId: string): Promise<number> {
  const db = await getDb();
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(notifications)
    .where(and(eq(notifications.recipientId, recipientId), sql`${notifications.readAt} IS NULL`));
  return Number(row?.count ?? 0);
}

export async function createNotification(data: InsertNotification): Promise<Notification> {
  const db = await getDb();
  const [row] = await db.insert(notifications).values(data).returning();
  return row;
}

export async function markNotificationRead(id: number, recipientId: string): Promise<void> {
  const db = await getDb();
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.id, id), eq(notifications.recipientId, recipientId)));
}

export async function markAllNotificationsRead(recipientId: string): Promise<void> {
  const db = await getDb();
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.recipientId, recipientId), sql`${notifications.readAt} IS NULL`));
}

export async function deleteNotification(id: number, recipientId: string): Promise<void> {
  const db = await getDb();
  await db
    .delete(notifications)
    .where(and(eq(notifications.id, id), eq(notifications.recipientId, recipientId)));
}

// ─── Notas / Timeline do projeto ─────────────────────────────────────────────

export async function listDealNotes(dealId: number): Promise<DealNote[]> {
  const db = await getDb();
  return db
    .select()
    .from(dealNotes)
    .where(eq(dealNotes.dealId, dealId))
    .orderBy(desc(dealNotes.createdAt));
}

export async function createDealNote(data: InsertDealNote): Promise<DealNote> {
  const db = await getDb();
  const [row] = await db.insert(dealNotes).values(data).returning();
  return row;
}

export async function deleteDealNote(id: number, createdBy: string): Promise<void> {
  const db = await getDb();
  await db
    .delete(dealNotes)
    .where(and(eq(dealNotes.id, id), eq(dealNotes.createdBy, createdBy)));
}

// ─── Etapas do projeto ───────────────────────────────────────────────────────

export async function listDealSteps(dealId: number): Promise<DealStep[]> {
  const db = await getDb();
  return db
    .select()
    .from(dealSteps)
    .where(eq(dealSteps.dealId, dealId))
    .orderBy(dealSteps.position, dealSteps.createdAt);
}

export async function createDealStep(data: InsertDealStep): Promise<DealStep> {
  const db = await getDb();
  const [row] = await db.insert(dealSteps).values(data).returning();
  return row;
}

export async function updateDealStep(id: number, data: Partial<InsertDealStep>): Promise<void> {
  const db = await getDb();
  await db
    .update(dealSteps)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(dealSteps.id, id));
}

export async function deleteDealStep(id: number): Promise<void> {
  const db = await getDb();
  await db.delete(dealSteps).where(eq(dealSteps.id, id));
}

/** Retorna todas as etapas de uma lista de projetos em uma só consulta. */
export async function listStepsByDeals(dealIds: number[]): Promise<DealStep[]> {
  if (dealIds.length === 0) return [];
  const db = await getDb();
  return db
    .select()
    .from(dealSteps)
    .where(inArray(dealSteps.dealId, dealIds))
    .orderBy(dealSteps.dealId, dealSteps.position, dealSteps.createdAt);
}

/** Conta etapas por projeto — usado pelo card do Kanban. */
export async function countStepsByDeal(
  dealIds: number[],
): Promise<Record<number, { total: number; done: number }>> {
  if (dealIds.length === 0) return {};
  const db = await getDb();
  const rows = await db
    .select({
      dealId: dealSteps.dealId,
      total: sql<number>`count(*)`,
      done: sql<number>`count(*) FILTER (WHERE completed = true)`,
    })
    .from(dealSteps)
    .where(inArray(dealSteps.dealId, dealIds))
    .groupBy(dealSteps.dealId);
  const out: Record<number, { total: number; done: number }> = {};
  for (const r of rows) {
    out[r.dealId] = { total: Number(r.total), done: Number(r.done) };
  }
  return out;
}

// ─── Catálogo de Etapas (stage_templates) ────────────────────────────────────

export async function listStageTemplates(
  includeInactive = false,
): Promise<StageTemplate[]> {
  const db = await getDb();
  const q = db.select().from(stageTemplates);
  if (includeInactive) {
    return q.orderBy(stageTemplates.position, stageTemplates.id);
  }
  return q
    .where(eq(stageTemplates.active, true))
    .orderBy(stageTemplates.position, stageTemplates.id);
}

export async function createStageTemplate(
  data: InsertStageTemplate,
): Promise<StageTemplate> {
  const db = await getDb();
  const [row] = await db.insert(stageTemplates).values(data).returning();
  return row;
}

export async function updateStageTemplate(
  id: number,
  data: Partial<InsertStageTemplate>,
): Promise<void> {
  const db = await getDb();
  await db
    .update(stageTemplates)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(stageTemplates.id, id));
}

export async function deleteStageTemplate(id: number): Promise<void> {
  const db = await getDb();
  await db.delete(stageTemplates).where(eq(stageTemplates.id, id));
}

// ─── Siglas ──────────────────────────────────────────────────────────────────

export async function listSiglas(includeInactive = false): Promise<Sigla[]> {
  const db = await getDb();
  const q = db.select().from(siglas);
  if (includeInactive) return q.orderBy(siglas.code);
  return q.where(eq(siglas.active, true)).orderBy(siglas.code);
}

export async function getSiglaById(id: number): Promise<Sigla | undefined> {
  const db = await getDb();
  const [row] = await db.select().from(siglas).where(eq(siglas.id, id)).limit(1);
  return row;
}

export async function createSigla(data: InsertSigla): Promise<Sigla> {
  const db = await getDb();
  const [row] = await db.insert(siglas).values(data).returning();
  return row;
}

export async function updateSigla(
  id: number,
  data: Partial<InsertSigla>,
): Promise<void> {
  const db = await getDb();
  await db
    .update(siglas)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(siglas.id, id));
}

export async function deleteSigla(id: number): Promise<void> {
  const db = await getDb();
  await db.delete(siglas).where(eq(siglas.id, id));
}

/** Quantos projetos usam a sigla — barra a exclusão quando está em uso. */
export async function countDealsUsingSigla(siglaId: number): Promise<number> {
  const db = await getDb();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(deals)
    .where(eq(deals.siglaId, siglaId));
  return row?.n ?? 0;
}

/** Reordena o catálogo aplicando a posição pela ordem dos ids recebidos. */
export async function reorderStageTemplates(orderedIds: number[]): Promise<void> {
  if (orderedIds.length === 0) return;
  const db = await getDb();
  await Promise.all(
    orderedIds.map((id, i) =>
      db
        .update(stageTemplates)
        .set({ position: i, updatedAt: new Date() })
        .where(eq(stageTemplates.id, id)),
    ),
  );
}

/**
 * Reconcilia as etapas de um projeto com a seleção do catálogo, SEM tocar em
 * etapas legadas (template_id nulo, criadas antes do catálogo):
 *  - etapas de template que continuam: atualiza a posição (preserva `completed`);
 *  - templates novos: cria a etapa (snapshot do nome);
 *  - templates removidos da seleção: apaga a etapa correspondente.
 */
export async function syncDealSteps(
  dealId: number,
  createdBy: string,
  etapas: { templateId: number; name: string; position: number }[],
): Promise<void> {
  const db = await getDb();
  const existing = await db
    .select()
    .from(dealSteps)
    .where(eq(dealSteps.dealId, dealId));

  const byTemplate = new Map<number, DealStep>();
  for (const s of existing) {
    if (s.templateId != null) byTemplate.set(s.templateId, s);
  }
  const wantedIds = new Set(etapas.map((e) => e.templateId));

  // Remove etapas baseadas em template que saíram da seleção (legadas ficam).
  const toRemove = existing.filter(
    (s) => s.templateId != null && !wantedIds.has(s.templateId),
  );
  if (toRemove.length > 0) {
    await db.delete(dealSteps).where(
      inArray(
        dealSteps.id,
        toRemove.map((s) => s.id),
      ),
    );
  }

  for (const e of etapas) {
    const current = byTemplate.get(e.templateId);
    if (current) {
      if (current.position !== e.position) {
        await db
          .update(dealSteps)
          .set({ position: e.position, updatedAt: new Date() })
          .where(eq(dealSteps.id, current.id));
      }
    } else {
      await db.insert(dealSteps).values({
        dealId,
        title: e.name,
        position: e.position,
        templateId: e.templateId,
        createdBy,
      });
    }
  }
}

// ─── Responsáveis de tarefas (task_assignees) ────────────────────────────────

/** Substitui o conjunto de responsáveis de uma tarefa pela lista informada. */
export async function setTaskAssignees(
  taskId: number,
  userIds: string[],
): Promise<void> {
  const db = await getDb();
  const unique = Array.from(new Set(userIds));
  await db.delete(taskAssignees).where(eq(taskAssignees.taskId, taskId));
  if (unique.length > 0) {
    await db
      .insert(taskAssignees)
      .values(unique.map((userId) => ({ taskId, userId })))
      .onConflictDoNothing();
  }
}

/** Responsáveis de uma tarefa. */
export async function listTaskAssignees(taskId: number): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ userId: taskAssignees.userId })
    .from(taskAssignees)
    .where(eq(taskAssignees.taskId, taskId));
  return rows.map((r) => r.userId);
}

/** Responsáveis de várias tarefas em uma consulta — usado pelo feed. */
export async function listAssigneesByTasks(
  taskIds: number[],
): Promise<{ taskId: number; userId: string }[]> {
  if (taskIds.length === 0) return [];
  const db = await getDb();
  return db
    .select({ taskId: taskAssignees.taskId, userId: taskAssignees.userId })
    .from(taskAssignees)
    .where(inArray(taskAssignees.taskId, taskIds));
}

// ─── Produtos (catálogo) ─────────────────────────────────────────────────────

export async function listProducts(
  opts: { includeInactive?: boolean } = {},
): Promise<Product[]> {
  const db = await getDb();
  const query = db.select().from(products);
  if (!opts.includeInactive) {
    return query.where(eq(products.active, true)).orderBy(products.name);
  }
  return query.orderBy(desc(products.active), products.name);
}

export async function createProduct(data: InsertProduct): Promise<Product> {
  const db = await getDb();
  const [row] = await db.insert(products).values(data).returning();
  return row;
}

export async function updateProduct(id: number, data: Partial<InsertProduct>) {
  const db = await getDb();
  await db
    .update(products)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(products.id, id));
}

/** Quantos projetos usam este produto (para decidir entre apagar e desativar). */
export async function countDealsUsingProduct(productId: number): Promise<number> {
  const db = await getDb();
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(dealProducts)
    .where(eq(dealProducts.productId, productId));
  return Number(row?.count ?? 0);
}

export async function deleteProduct(id: number) {
  const db = await getDb();
  await db.delete(products).where(eq(products.id, id));
}

export async function getProductById(id: number): Promise<Product | undefined> {
  const db = await getDb();
  const [row] = await db.select().from(products).where(eq(products.id, id));
  return row;
}

/** IDs dos projetos que usam o produto — pra re-derivar títulos ao renomear. */
export async function listDealIdsByProduct(productId: number): Promise<number[]> {
  const db = await getDb();
  const rows = await db
    .select({ dealId: dealProducts.dealId })
    .from(dealProducts)
    .where(eq(dealProducts.productId, productId));
  return rows.map((r) => r.dealId);
}

/** Trilha de auditoria por tipo de alvo (ex.: "product"), mais recentes primeiro. */
export async function listAuditLogByTargetType(
  targetType: string,
  limit: number = 100,
): Promise<AuditLog[]> {
  const db = await getDb();
  return db
    .select()
    .from(auditLog)
    .where(eq(auditLog.targetType, targetType))
    .orderBy(desc(auditLog.createdAt))
    .limit(limit);
}

/** Eventos de auditoria de UM alvo — alimenta o histórico do projeto. */
export async function listAuditLogByTarget(
  targetType: string,
  targetId: string,
  limit: number = 50,
): Promise<AuditLog[]> {
  const db = await getDb();
  return db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.targetType, targetType), eq(auditLog.targetId, targetId)))
    .orderBy(desc(auditLog.createdAt))
    .limit(limit);
}

// ─── Junção Projeto ↔ Produto ────────────────────────────────────────────────

export type DealProductItem = { productId: number; quantity: number };

/** Substitui o conjunto de produtos de um projeto (remove os antigos, insere os novos). */
export async function setDealProducts(dealId: number, items: DealProductItem[]) {
  const db = await getDb();
  await db.delete(dealProducts).where(eq(dealProducts.dealId, dealId));
  // Dedupe por productId (soma as quantidades) e garante quantity >= 1.
  const byId = new Map<number, number>();
  for (const it of items) {
    const qty = Math.max(1, Math.floor(it.quantity || 1));
    byId.set(it.productId, (byId.get(it.productId) ?? 0) + qty);
  }
  if (byId.size > 0) {
    await db.insert(dealProducts).values(
      Array.from(byId, ([productId, quantity]) => ({ dealId, productId, quantity })),
    );
  }
}

export type DealProductRow = {
  dealId: number;
  productId: number;
  name: string;
  quantity: number;
  /** Preço unitário do catálogo; null quando o produto não tem preço. */
  price: string | null;
};

/** Produtos de vários projetos em uma chamada — usado pelos cards do Kanban. */
export async function listProductsByDeals(dealIds: number[]): Promise<DealProductRow[]> {
  if (dealIds.length === 0) return [];
  const db = await getDb();
  return db
    .select({
      dealId: dealProducts.dealId,
      productId: dealProducts.productId,
      name: products.name,
      quantity: dealProducts.quantity,
      price: products.price,
    })
    .from(dealProducts)
    .innerJoin(products, eq(dealProducts.productId, products.id))
    .where(inArray(dealProducts.dealId, dealIds))
    .orderBy(dealProducts.dealId, products.name);
}

export async function listProductsByDeal(dealId: number): Promise<DealProductRow[]> {
  return listProductsByDeals([dealId]);
}

/** Mapa id→nome dos produtos (para derivar o título preservando a ordem do input). */
export async function getProductNameMap(
  productIds: number[],
): Promise<Map<number, string>> {
  if (productIds.length === 0) return new Map();
  const db = await getDb();
  const rows = await db
    .select({ id: products.id, name: products.name })
    .from(products)
    .where(inArray(products.id, productIds));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Gera o título exibível do projeto a partir dos produtos (com quantidade). */
export function deriveDealTitle(items: { name: string; quantity: number }[]): string {
  const joined = items
    .map((it) => (it.quantity > 1 ? `${it.quantity}× ${it.name}` : it.name))
    .join(", ")
    .trim();
  return (joined || "Projeto sem produtos").slice(0, 200);
}

// ─── Dashboard ───────────────────────────────────────────────────────────────

// (getDashboardStats/getDashboardChartData removidos — o Dashboard consome
// apenas dashboard.insights, que agrega tudo no router em uma chamada.)

/**
 * O arquivo está referenciado por algum registro do CRM?
 *
 * Usado antes de emitir uma signed URL: sem esta checagem, qualquer usuário
 * autenticado conseguia assinar QUALQUER objeto do bucket informando o nome,
 * e a única barreira era o nome ser um nanoid difícil de adivinhar (segurança
 * por obscuridade). Aqui confirmamos que o arquivo pertence a um anexo de
 * tarefa, comentário ou nota de projeto — ou ao ícone de um projeto.
 *
 * O nome vai como parâmetro ligado (nunca concatenado) na consulta.
 */
export async function isKnownAttachment(filename: string): Promise<boolean> {
  const db = await getDb();
  const [row] = await db.execute<{ found: boolean }>(sql`
    SELECT EXISTS (
      SELECT 1 FROM deals WHERE icon_url = ${filename}
      UNION ALL
      SELECT 1 FROM tasks t,
        LATERAL jsonb_array_elements(t.attachments) a
        WHERE a->>'url' = ${filename}
      UNION ALL
      SELECT 1 FROM task_comments c,
        LATERAL jsonb_array_elements(c.attachments) a
        WHERE a->>'url' = ${filename}
      UNION ALL
      SELECT 1 FROM deal_notes n,
        LATERAL jsonb_array_elements(n.attachments) a
        WHERE a->>'url' = ${filename}
    ) AS found
  `);
  return row?.found === true;
}
