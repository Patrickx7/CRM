import {
  boolean,
  date,
  decimal,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

// ─── Perfis de usuário (ligados ao auth.users do Supabase) ───────────────────
// O id é o mesmo UUID que o Supabase Auth cria. Não criamos contas aqui — o
// Supabase Auth cuida das senhas e sessões; esta tabela só armazena os dados
// "de negócio" do usuário (nome, papel, ativo).

export const userRoleEnum = pgEnum("user_role", ["master", "admin", "user"]);

export const profiles = pgTable("profiles", {
  id: uuid("id").primaryKey(),
  email: varchar("email", { length: 320 }).notNull(),
  name: text("name"),
  role: userRoleEnum("role").default("user").notNull(),
  active: boolean("active").default(true).notNull(),
  // Permissão granular: usuário comum autorizado por admin/master a gerenciar
  // o catálogo de produtos (criar/editar/desativar). admin/master já podem.
  canManageProducts: boolean("can_manage_products").default(false).notNull(),
  // Quando true, a sessão desta conta expira 7 dias após o login (relogin
  // obrigatório), em vez das 2h de inatividade das demais. Ver useIdleLogout.
  forceWeeklyRelogin: boolean("force_weekly_relogin").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type Profile = typeof profiles.$inferSelect;
export type InsertProfile = typeof profiles.$inferInsert;

// ─── Registro de auditoria ───────────────────────────────────────────────────

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  actorId: uuid("actor_id"),
  action: varchar("action", { length: 64 }).notNull(),
  targetType: varchar("target_type", { length: 64 }),
  targetId: varchar("target_id", { length: 64 }),
  details: text("details"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type AuditLog = typeof auditLog.$inferSelect;
export type InsertAuditLog = typeof auditLog.$inferInsert;

// ─── Etapas do Pipeline ──────────────────────────────────────────────────────

export const pipelineStages = pgTable("pipeline_stages", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  position: integer("position").notNull().default(0),
  color: varchar("color", { length: 32 }).default("#6366f1"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type PipelineStage = typeof pipelineStages.$inferSelect;
export type InsertPipelineStage = typeof pipelineStages.$inferInsert;

// ─── Leads ───────────────────────────────────────────────────────────────────

export const leadStatusEnum = pgEnum("lead_status", [
  "novo",
  "contactado",
  "qualificado",
  "ganho",
  "perdido",
]);

export const leads = pgTable("leads", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  lastName: varchar("last_name", { length: 200 }),
  badgeName: varchar("badge_name", { length: 200 }),
  position: varchar("position", { length: 200 }),
  email: varchar("email", { length: 320 }),
  phone: varchar("phone", { length: 50 }),
  company: varchar("company", { length: 200 }),
  address: varchar("address", { length: 300 }),
  addressNumber: varchar("address_number", { length: 50 }),
  addressComplement: varchar("address_complement", { length: 200 }),
  neighborhood: varchar("neighborhood", { length: 150 }),
  zipCode: varchar("zip_code", { length: 30 }),
  city: varchar("city", { length: 150 }),
  state: varchar("state", { length: 100 }),
  country: varchar("country", { length: 100 }),
  category: varchar("category", { length: 100 }),
  status: leadStatusEnum("status").default("novo").notNull(),
  source: varchar("source", { length: 200 }),
  notes: text("notes"),
  archived: boolean("archived").default(false).notNull(),
  assignedTo: uuid("assigned_to"),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type Lead = typeof leads.$inferSelect;
export type InsertLead = typeof leads.$inferInsert;

// ─── Projetos / Negócios (deals) ─────────────────────────────────────────────

// `reallocated` = projeto realocado (saiu daqui, mas nao foi perdido).
export const dealStatusEnum = pgEnum("deal_status", [
  "open",
  "won",
  "lost",
  "reallocated",
]);

export const deals = pgTable("deals", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 200 }).notNull(),
  // Nº da proposta comercial. Obrigatório para projetos novos (validado no
  // router/UI); nullable no banco porque projetos antigos não têm.
  proposalNumber: varchar("proposal_number", { length: 50 }),
  iconUrl: varchar("icon_url", { length: 500 }),
  value: decimal("value", { precision: 15, scale: 2 }).default("0"),
  probability: integer("probability").default(0),
  // FK: deals_stage_id_fk → pipeline_stages(id) ON DELETE RESTRICT
  stageId: integer("stage_id")
    .notNull()
    .references(() => pipelineStages.id, { onDelete: "restrict" }),
  // FK: deals_lead_id_fk → leads(id) ON DELETE SET NULL
  leadId: integer("lead_id").references(() => leads.id, { onDelete: "set null" }),
  assignedTo: uuid("assigned_to"),
  createdBy: uuid("created_by").notNull(),
  // FK: deals_sigla_id_fk → siglas(id) ON DELETE SET NULL
  siglaId: integer("sigla_id"),
  // Datas informadas no cadastro (YYYY-MM-DD, sem fuso). Diferente de
  // `closedAt`, que o servidor carimba sozinho na transicao de status.
  startDate: date("start_date"),
  endDate: date("end_date"),
  closedAt: timestamp("closed_at", { withTimezone: true }),
  status: dealStatusEnum("status").default("open").notNull(),
  notes: text("notes"),
  position: integer("position").default(0).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type Deal = typeof deals.$inferSelect;
export type InsertDeal = typeof deals.$inferInsert;

// ─── Interações / Histórico ──────────────────────────────────────────────────

export const interactionTypeEnum = pgEnum("interaction_type", [
  "chamada",
  "email",
  "reuniao",
  "nota",
]);

export const interactions = pgTable("interactions", {
  id: serial("id").primaryKey(),
  // FK: interactions_lead_id_fk → leads(id) ON DELETE CASCADE
  leadId: integer("lead_id")
    .notNull()
    .references(() => leads.id, { onDelete: "cascade" }),
  // FK: interactions_deal_id_fk → deals(id) ON DELETE SET NULL
  dealId: integer("deal_id").references(() => deals.id, { onDelete: "set null" }),
  type: interactionTypeEnum("type").notNull(),
  subject: varchar("subject", { length: 300 }),
  body: text("body"),
  occurredAt: timestamp("occurred_at", { withTimezone: true }).defaultNow().notNull(),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type Interaction = typeof interactions.$inferSelect;
export type InsertInteraction = typeof interactions.$inferInsert;

// ─── Tarefas ─────────────────────────────────────────────────────────────────
// Sistema operacional de gerência. Cada tarefa tem status próprio (pendente,
// em andamento, aguardando, concluída) e prioridade. Pode ou não estar
// vinculada a um projeto via `dealId` — mas **não é "etapa"**. As etapas do
// fluxo são as `pipeline_stages` (colunas do Kanban de projetos).

export const taskStatusEnum = pgEnum("task_status", [
  "pendente",
  "em_andamento",
  "aguardando",
  "concluida",
]);

export const taskPriorityEnum = pgEnum("task_priority", [
  "baixa",
  "media",
  "alta",
  "urgente",
]);

export type TaskAttachment = {
  url: string;
  name: string;
  type: "image" | "pdf" | "file";
};

export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  title: varchar("title", { length: 300 }).notNull(),
  description: text("description"),
  dueDate: timestamp("due_date", { withTimezone: true }),
  status: taskStatusEnum("status").default("pendente").notNull(),
  priority: taskPriorityEnum("priority").default("media").notNull(),
  attachments: jsonb("attachments").$type<TaskAttachment[]>().default([]).notNull(),
  // `completed` é mantido por compat com versões antigas; novas leituras
  // devem usar `status === "concluida"`. Updates do tRPC sincronizam ambos.
  completed: boolean("completed").default(false).notNull(),
  // FK: tasks_lead_id_fk → leads(id) ON DELETE SET NULL
  leadId: integer("lead_id").references(() => leads.id, { onDelete: "set null" }),
  // FK: tasks_deal_id_fk → deals(id) ON DELETE SET NULL
  dealId: integer("deal_id").references(() => deals.id, { onDelete: "set null" }),
  assignedTo: uuid("assigned_to"),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  // Lixeira: excluída = deletedAt preenchido. Some de todas as listagens,
  // pode ser restaurada e é apagada de vez pelo cron após TASK_TRASH_DAYS.
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  deletedBy: uuid("deleted_by"),
});

export type Task = typeof tasks.$inferSelect;
export type InsertTask = typeof tasks.$inferInsert;
export type TaskStatus = (typeof taskStatusEnum.enumValues)[number];
export type TaskPriority = (typeof taskPriorityEnum.enumValues)[number];

// ─── Comentários em tarefas ──────────────────────────────────────────────────

export const taskComments = pgTable("task_comments", {
  id: serial("id").primaryKey(),
  // FK: task_comments_task_id_fk → tasks(id) ON DELETE CASCADE
  taskId: integer("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  attachments: jsonb("attachments").$type<TaskAttachment[]>().default([]).notNull(),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type TaskComment = typeof taskComments.$inferSelect;
export type InsertTaskComment = typeof taskComments.$inferInsert;

// ─── Histórico de tarefas (eventos macro) ────────────────────────────────────
// Registra mudanças significativas: status, prioridade, atribuição, prazo,
// criação, comentário adicionado, anexo adicionado.

export type TaskHistoryPayload = {
  from?: string | null;
  to?: string | null;
  note?: string;
};

export const taskHistory = pgTable("task_history", {
  id: serial("id").primaryKey(),
  // FK: task_history_task_id_fk → tasks(id) ON DELETE CASCADE
  taskId: integer("task_id")
    .notNull()
    .references(() => tasks.id, { onDelete: "cascade" }),
  actorId: uuid("actor_id"),
  event: varchar("event", { length: 64 }).notNull(),
  payload: jsonb("payload").$type<TaskHistoryPayload>().default({}).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type TaskHistory = typeof taskHistory.$inferSelect;
export type InsertTaskHistory = typeof taskHistory.$inferInsert;

// ─── Visualizações de tarefas ────────────────────────────────────────────────
// "Visto por" do feed de tarefas: registra que um usuário marcou a tarefa como
// visualizada (estilo confirmação de leitura). PK composta impede duplicatas.

export const taskViews = pgTable(
  "task_views",
  {
    // FK: task_views_task_id_fk → tasks(id) ON DELETE CASCADE
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    viewedAt: timestamp("viewed_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.userId] })],
);

export type TaskView = typeof taskViews.$inferSelect;
export type InsertTaskView = typeof taskViews.$inferInsert;

// ─── Responsáveis pela tarefa (N:N) ──────────────────────────────────────────
// Uma tarefa pode ter vários responsáveis. `tasks.assigned_to` é mantido como
// espelho do responsável primário (primeiro da lista) por compatibilidade com
// leituras antigas; esta tabela é a fonte de verdade da UI multi-usuário, das
// notificações e do escopo "Atribuídas a mim". PK composta impede duplicatas.

export const taskAssignees = pgTable(
  "task_assignees",
  {
    // FK: task_assignees_task_id_fk → tasks(id) ON DELETE CASCADE
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: uuid("user_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.taskId, t.userId] })],
);

export type TaskAssignee = typeof taskAssignees.$inferSelect;
export type InsertTaskAssignee = typeof taskAssignees.$inferInsert;

// ─── Notificações ────────────────────────────────────────────────────────────

export const notificationTypeEnum = pgEnum("notification_type", [
  "task_assigned",
  "task_due_soon",
  "info",
]);

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  recipientId: uuid("recipient_id").notNull(),
  type: notificationTypeEnum("type").notNull(),
  title: varchar("title", { length: 200 }).notNull(),
  body: text("body"),
  link: varchar("link", { length: 500 }),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type Notification = typeof notifications.$inferSelect;
export type InsertNotification = typeof notifications.$inferInsert;

// ─── Notas / Timeline do projeto ─────────────────────────────────────────────

export type DealNoteAttachment = {
  url: string;
  name: string;
  type: "image" | "pdf" | "file";
};

export const dealNotes = pgTable("deal_notes", {
  id: serial("id").primaryKey(),
  // FK: deal_notes_deal_id_fk → deals(id) ON DELETE CASCADE
  dealId: integer("deal_id")
    .notNull()
    .references(() => deals.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  attachments: jsonb("attachments").$type<DealNoteAttachment[]>().default([]).notNull(),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export type DealNote = typeof dealNotes.$inferSelect;
export type InsertDealNote = typeof dealNotes.$inferInsert;

// ─── Catálogo de Etapas (templates) ──────────────────────────────────────────
// Catálogo global de etapas gerenciado por master/admin (aba "Etapas"). Ao
// criar/editar um projeto, o usuário SELECIONA etapas deste catálogo e define
// a ordem; cada seleção vira uma linha em `deal_steps` (snapshot do nome,
// ligada por `template_id`). NÃO confundir com `pipeline_stages` (colunas do
// Kanban) nem com `tasks`.

export const stageTemplates = pgTable("stage_templates", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  position: integer("position").default(0).notNull(),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type StageTemplate = typeof stageTemplates.$inferSelect;
export type InsertStageTemplate = typeof stageTemplates.$inferInsert;

// ─── Siglas ──────────────────────────────────────────────────────────────────
// Catálogo de siglas dos projetos (ex.: MPPE, PCRO). Cadastro global mantido em
// Cadastros → Siglas; cada projeto aponta para uma sigla (opcional).

export const siglas = pgTable("siglas", {
  id: serial("id").primaryKey(),
  code: varchar("code", { length: 30 }).notNull(),
  description: varchar("description", { length: 200 }),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type Sigla = typeof siglas.$inferSelect;
export type InsertSigla = typeof siglas.$inferInsert;

// ─── Etapas do projeto (checklist) ───────────────────────────────────────────
// Etapas = lista interna de passos do projeto (marca como concluído). NÃO
// confundir com `tasks` (sistema operacional independente) nem com
// `pipeline_stages` (colunas do Kanban). Cada projeto tem suas próprias etapas.
// Novas etapas vêm do catálogo `stage_templates` (via `template_id`); etapas
// legadas (criadas à mão antes do catálogo) têm `template_id` nulo.

export const dealSteps = pgTable("deal_steps", {
  id: serial("id").primaryKey(),
  // FK: deal_steps_deal_id_fk → deals(id) ON DELETE CASCADE
  dealId: integer("deal_id")
    .notNull()
    .references(() => deals.id, { onDelete: "cascade" }),
  title: varchar("title", { length: 300 }).notNull(),
  completed: boolean("completed").default(false).notNull(),
  position: integer("position").default(0).notNull(),
  // Origem no catálogo (null = etapa legada, criada manualmente).
  // FK: deal_steps_template_id_fk → stage_templates(id) ON DELETE SET NULL
  templateId: integer("template_id").references(() => stageTemplates.id, {
    onDelete: "set null",
  }),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type DealStep = typeof dealSteps.$inferSelect;
export type InsertDealStep = typeof dealSteps.$inferInsert;

// ─── Produtos (catálogo) ─────────────────────────────────────────────────────
// Catálogo de produtos gerenciado por admin/master. Um Projeto (deal) passa a
// ser identificado pelos produtos selecionados (ver dealProducts). `active`
// permite desativar (soft-delete) um produto já usado em projetos sem apagá-lo.

// Categorias fixas do catálogo. Slugs estáveis no banco; rótulos no client.
export const productCategoryEnum = pgEnum("product_category", [
  "software",
  "licenca",
  "curso",
  "ferramenta",
  "servico",
]);

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 150 }).notNull(),
  // Nullable: produtos antigos (sem categoria) caem em "Sem categoria".
  // Novos produtos exigem categoria (validado no router/UI).
  category: productCategoryEnum("category"),
  // Preço unitário (opcional). Nullable: produtos antigos não têm preço e
  // produtos novos podem ser cadastrados sem. Usado para somar o valor do
  // projeto automaticamente ao selecionar produtos (ver Projects.tsx).
  price: decimal("price", { precision: 15, scale: 2 }),
  active: boolean("active").default(true).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export type Product = typeof products.$inferSelect;
export type InsertProduct = typeof products.$inferInsert;

// ─── Junção Projeto ↔ Produto (N:N) ──────────────────────────────────────────
// Quais produtos pertencem a cada projeto. PK composta (deal_id, product_id).
// Apagar um projeto remove suas linhas (cascade). Apagar um produto é
// RESTRICT — usa-se `active=false` para descontinuar produtos em uso.

export const dealProducts = pgTable(
  "deal_products",
  {
    dealId: integer("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    quantity: integer("quantity").default(1).notNull(),
  },
  (t) => [primaryKey({ columns: [t.dealId, t.productId] })],
);

export type DealProduct = typeof dealProducts.$inferSelect;
export type InsertDealProduct = typeof dealProducts.$inferInsert;

// ─── Compatibilidade ─────────────────────────────────────────────────────────
// O código antigo importava `users` e `User`. Agora isso é `profiles`.
// Mantemos aliases para evitar quebrar imports já existentes.
export const users = profiles;
export type User = Profile;
export type InsertUser = InsertProfile;
