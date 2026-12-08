import { z } from "zod";
import {
  archiveLead,
  bulkCreateLeads,
  countUnreadNotifications,
  createDeal,
  createDealNote,
  createInteraction,
  createLead,
  createNotification,
  countCommentsByTasks,
  countStepsByDeal,
  countTasksByDeal,
  createDealStep,
  createPipelineStage,
  createTask,
  createTaskComment,
  createTaskHistory,
  deleteDeal,
  deleteDealNote,
  deleteDealStep,
  deleteInteraction,
  deleteNotification,
  deleteProfile,
  deleteTask,
  deleteTaskComment,
  listDeletedTasks,
  restoreTask,
  trashTask,
  deletePipelineStage,
  getDealById,
  getDeals,
  getInteractionsByLead,
  getLeadById,
  getLeadCategories,
  getLeads,
  getPipelineStages,
  getProfileByEmail,
  getProfileById,
  getRecentInteractions,
  getTaskById,
  getTaskCommentById,
  getTasks,
  listDealNotes,
  listDealSteps,
  listStepsByDeals,
  listNotifications,
  listProfiles,
  listTaskComments,
  listTaskHistory,
  listViewsByTasks,
  logAudit,
  markAllNotificationsRead,
  markNotificationRead,
  markTaskViewed,
  updateDeal,
  updateDealStep,
  updateLead,
  updatePipelineStage,
  updateProfile,
  updateTask,
  upsertProfile,
  reorderDeals,
  listProducts,
  createProduct,
  updateProduct,
  deleteProduct,
  countDealsUsingProduct,
  setDealProducts,
  listProductsByDeals,
  listProductsByDeal,
  getProductById,
  getProductNameMap,
  deriveDealTitle,
  listDealIdsByProduct,
  isKnownAttachment,
  listAuditLogByTargetType,
  listAuditLogByTarget,
  listStageTemplates,
  createStageTemplate,
  updateStageTemplate,
  deleteStageTemplate,
  reorderStageTemplates,
  listSiglas,
  getSiglaById,
  createSigla,
  updateSigla,
  deleteSigla,
  countDealsUsingSigla,
  syncDealSteps,
  setTaskAssignees,
  listTaskAssignees,
  listAssigneesByTasks,
} from "./db.js";
import {
  dealStatusEnum,
  interactionTypeEnum,
  leadStatusEnum,
  productCategoryEnum,
  taskPriorityEnum,
  taskStatusEnum,
  userRoleEnum,
} from "../drizzle/schema.js";
import { systemRouter } from "./_core/systemRouter.js";
import {
  adminProcedure,
  masterProcedure,
  productManagerProcedure,
  protectedProcedure,
  publicProcedure,
  router,
} from "./_core/trpc.js";
import { getSupabaseAdmin } from "./_core/supabase.js";
import { getSignedUploadUrl } from "./storage.js";
import { rateLimit } from "./_core/rateLimit.js";
import { TRPCError } from "@trpc/server";
import {
  isStrongPassword,
  PASSWORD_POLICY_MESSAGE,
} from "../shared/passwordPolicy.js";
import { productCategoryLabel } from "../shared/productCategories.js";
import { formatBRL } from "../shared/money.js";
import type { ReportColumn, ReportGroupDef } from "../shared/spreadsheet.js";
import { META_KEYS } from "../shared/spreadsheet.js";
import { reportBandFor } from "../shared/reportTheme.js";
import { TASK_TRASH_DAYS } from "../shared/const.js";

const ENV_MASTER_EMAIL = (process.env.MASTER_EMAIL ?? "").toLowerCase();

const userRoleSchema = z.enum(userRoleEnum.enumValues);
const leadStatusSchema = z.enum(leadStatusEnum.enumValues);
const dealStatusSchema = z.enum(dealStatusEnum.enumValues);

/**
 * Valor monetário como string decimal ("1234.56") — formato que o
 * CurrencyInput produz e que as colunas numeric(15,2) aceitam. Sem esta
 * validação, qualquer string chegava ao Postgres e um valor não numérico
 * virava erro 500 de cast em vez de erro de formulário.
 */
const moneySchema = z
  .string()
  .regex(/^\d{1,13}(\.\d{1,2})?$/, "Valor inválido.");

const interactionTypeSchema = z.enum(interactionTypeEnum.enumValues);

// ─── Auth ────────────────────────────────────────────────────────────────────

const authRouter = router({
  /**
   * Retorna o perfil do usuário autenticado, ou null se não logado.
   *
   * Token presente mas inválido/erro de infra → UNAUTHORIZED (o client trata
   * como transitório e re-tenta) em vez de null — null com token válido
   * significa conta desativada/perfil ausente e derruba a sessão no client.
   * Sem essa distinção, um F5 durante o refresh do token do Supabase
   * deslogava o usuário e deixava a tela vazia.
   */
  me: publicProcedure.query(({ ctx }) => {
    if (!ctx.user && (ctx.tokenStatus === "invalid" || ctx.tokenStatus === "error")) {
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "Sessão expirada ou indisponível — tente novamente.",
      });
    }
    return ctx.user;
  }),

  /**
   * Define a senha do próprio usuário autenticado. Usado pelo fluxo de
   * convite: o link do email autentica o usuário (token único, uso único,
   * com expiração — tudo gerenciado pelo Supabase Auth) e a tela
   * /definir-senha chama esta mutation. A política de senha forte é
   * validada AQUI no servidor — o checklist do client é só UX.
   * O hash da senha (bcrypt) fica a cargo do Supabase Auth.
   */
  setPassword: protectedProcedure
    .input(
      z.object({
        password: z
          .string()
          .refine(isStrongPassword, { message: PASSWORD_POLICY_MESSAGE }),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const supa = getSupabaseAdmin();
      const { error } = await supa.auth.admin.updateUserById(ctx.user.authId, {
        password: input.password,
        // Marca que o usuário já criou a própria senha — o client usa esta
        // flag para bloquear o acesso ao app enquanto ela for true. Fica em
        // app_metadata porque só o service role pode alterá-la (o usuário
        // não consegue desligar a flag sozinho via API).
        app_metadata: { must_set_password: false },
      });
      if (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
      }
      await logAudit({
        actorId: ctx.user.id,
        action: "user.set_password",
        targetType: "profile",
        targetId: ctx.user.id,
        details: ctx.user.email,
      });
      return { ok: true };
    }),

  /**
   * "Esqueci minha senha" da tela de login. NÃO envia o link de redefinição
   * direto ao usuário: notifica o Master e os admins (notificação in-app em
   * tempo real), e cabe a eles disparar o link pela tela /usuarios. Sempre
   * responde ok para não revelar se o email existe na base. Rate-limited
   * por IP para evitar spam de notificações.
   */
  requestPasswordReset: publicProcedure
    .input(z.object({ email: z.string().email() }))
    .mutation(async ({ input, ctx }) => {
      const ip =
        (ctx.req.headers["x-forwarded-for"] as string)?.split(",")[0]?.trim() ||
        ctx.req.socket?.remoteAddress ||
        "unknown";
      const { allowed } = rateLimit({
        key: `pwreset:${ip}`,
        max: 5,
        windowMs: 15 * 60 * 1000,
      });
      if (!allowed) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Muitas solicitações. Tente novamente em alguns minutos.",
        });
      }

      const profile = await getProfileByEmail(input.email.trim().toLowerCase());
      if (profile && profile.active) {
        const all = await listProfiles();
        const recipients = all.filter(
          (p) =>
            (p.role === "master" || p.role === "admin") &&
            p.active &&
            p.id !== profile.id,
        );
        for (const r of recipients) {
          await createNotification({
            recipientId: r.id,
            type: "info",
            title: "Solicitação de redefinição de senha",
            body: `${profile.name ?? profile.email} (${profile.email}) esqueceu a senha e pediu uma redefinição. Envie um novo link pela tela de Usuários.`,
            link: "/usuarios",
          });
        }
        await logAudit({
          actorId: profile.id,
          action: "user.password_reset_requested",
          targetType: "profile",
          targetId: profile.id,
          details: profile.email,
        });
      }
      return { ok: true };
    }),
});

// ─── Usuários (admin) ────────────────────────────────────────────────────────

function isMasterEmail(email: string | null | undefined): boolean {
  if (!email || !ENV_MASTER_EMAIL) return false;
  return email.trim().toLowerCase() === ENV_MASTER_EMAIL;
}

/**
 * URL pública do app, usada como destino do link de convite. Em produção
 * defina APP_URL (ex.: https://crm.suaempresa.com). Sem ela, deduz do
 * próprio request (funciona em dev e na Vercel via x-forwarded-*).
 */
// Hosts aceitos quando APP_URL não está definido. O destino do convite/reset
// NUNCA pode sair de um header controlado pelo cliente: com `Host: evil.com`
// o link do e-mail apontaria para o atacante, entregando junto o token de
// autenticação que vem no fragmento da URL (Host header injection).
const TRUSTED_APP_HOSTS = new Set([
  "legacycrm.vercel.app",
  "localhost:3000",
  "127.0.0.1:3000",
]);

function getAppOrigin(req: { headers: Record<string, unknown> }): string {
  const fromEnv = (process.env.APP_URL ?? "").trim().replace(/\/+$/, "");
  if (fromEnv) return fromEnv;

  const proto = ((req.headers["x-forwarded-proto"] as string) || "http")
    .split(",")[0]
    .trim();
  const host = (
    (req.headers["x-forwarded-host"] as string) ||
    (req.headers["host"] as string) ||
    ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();

  if (!TRUSTED_APP_HOSTS.has(host)) {
    // Fail closed: sem APP_URL e com host desconhecido, não montamos link.
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message:
        "APP_URL não configurado e host da requisição não é confiável. Defina APP_URL no ambiente.",
    });
  }
  return `${proto}://${host}`;
}

const usersRouter = router({
  /**
   * Lista todos os perfis, enriquecidos com o último acesso (last_sign_in_at
   * do Supabase Auth — não fica na tabela profiles). Falha ao consultar o
   * Auth não derruba a lista: o campo vem null e a UI mostra "—".
   */
  list: adminProcedure.query(async () => {
    const profs = await listProfiles();
    const lastSignIn = new Map<string, string | null>();
    try {
      const supa = getSupabaseAdmin();
      const perPage = 200;
      for (let page = 1; page <= 10; page++) {
        const { data, error } = await supa.auth.admin.listUsers({ page, perPage });
        if (error || !data?.users?.length) break;
        for (const u of data.users) {
          lastSignIn.set(u.id, u.last_sign_in_at ?? null);
        }
        if (data.users.length < perPage) break;
      }
    } catch (err) {
      console.warn("[users.list] último acesso indisponível:", err);
    }
    return profs.map((p) => ({
      ...p,
      lastSignInAt: lastSignIn.get(p.id) ?? null,
    }));
  }),

  /**
   * Cria um novo usuário: registra no Supabase Auth SEM senha e dispara o
   * email de convite com link único para o próprio usuário definir a senha.
   * O token do link é gerado pelo Supabase (criptograficamente seguro,
   * armazenado com hash, uso único e com expiração) e aponta para a tela
   * /definir-senha do app.
   */
  create: adminProcedure
    .input(
      z.object({
        email: z.string().email(),
        name: z.string().min(1),
        role: z.enum(["admin", "user"]).default("user"),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      // Proteção: ninguém pode criar uma conta com o email da Master via
      // este endpoint. O master só é criado por `pnpm seed` (script CLI
      // protegido) e a regra previne que um admin malicioso/distraído
      // tente "sequestrar" a conta master criando outra com o mesmo email.
      if (isMasterEmail(input.email)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Este email está reservado para a conta Master e não pode ser usado aqui.",
        });
      }

      const supa = getSupabaseAdmin();
      const { data, error } = await supa.auth.admin.inviteUserByEmail(
        input.email,
        {
          data: { name: input.name },
          redirectTo: `${getAppOrigin(ctx.req)}/definir-senha`,
        },
      );
      if (error || !data.user) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            error?.message ?? "Falha ao enviar o convite por email",
        });
      }

      // Flag em app_metadata (imutável pelo usuário): enquanto true, o app
      // só permite a tela de definição de senha. Vira false em
      // auth.setPassword, quando o usuário conclui o cadastro da senha.
      await supa.auth.admin.updateUserById(data.user.id, {
        app_metadata: { must_set_password: true },
      });

      const profile = await upsertProfile({
        id: data.user.id,
        email: input.email,
        name: input.name,
        role: input.role,
        active: true,
      });
      await logAudit({
        actorId: ctx.user.id,
        action: "user.invite",
        targetType: "profile",
        targetId: profile.id,
        details: `${profile.email} (${profile.role})`,
      });
      return profile;
    }),

  /**
   * Envia ao usuário um email com link de redefinição de senha (recovery do
   * Supabase Auth: token único, uso único, expira em 24h, aponta para
   * /definir-senha). Usado pelo Master/admin quando alguém esquece a senha.
   */
  sendPasswordReset: adminProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ input, ctx }) => {
      const target = await getProfileById(input.id);
      if (!target) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Usuário não encontrado." });
      }
      // Só o próprio Master pode disparar redefinição para a conta Master.
      if (
        (target.role === "master" || isMasterEmail(target.email)) &&
        ctx.user.role !== "master"
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Apenas o Master pode redefinir a senha da conta Master.",
        });
      }
      if (!target.active) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Este usuário está desativado. Reative a conta antes de enviar a redefinição.",
        });
      }
      const supa = getSupabaseAdmin();
      const { error } = await supa.auth.resetPasswordForEmail(target.email, {
        redirectTo: `${getAppOrigin(ctx.req)}/definir-senha`,
      });
      if (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
      }
      await logAudit({
        actorId: ctx.user.id,
        action: "user.password_reset_sent",
        targetType: "profile",
        targetId: target.id,
        details: target.email,
      });
      return { ok: true };
    }),

  /** Atualiza nome / papel / ativo / permissão de produtos. Protege a master. */
  update: adminProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        name: z.string().min(1).optional(),
        role: z.enum(["admin", "user"]).optional(),
        active: z.boolean().optional(),
        canManageProducts: z.boolean().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const target = await getProfileById(input.id);
      if (!target) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Usuário não encontrado." });
      }
      if (target.role === "master") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "A conta Master não pode ser modificada por aqui.",
        });
      }
      if (isMasterEmail(target.email)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Esta conta é a Master e está protegida.",
        });
      }
      await updateProfile(input.id, {
        name: input.name,
        role: input.role,
        active: input.active,
        canManageProducts: input.canManageProducts,
      });
      await logAudit({
        actorId: ctx.user.id,
        action: "user.update",
        targetType: "profile",
        targetId: input.id,
        // Campos explícitos em vez de JSON.stringify(input): serializar o
        // payload inteiro faria qualquer campo sensível adicionado no futuro
        // ao schema ir parar em claro no audit_log.
        details: [
          `alvo: ${target.email}`,
          input.name !== undefined ? `nome: ${input.name}` : null,
          input.role !== undefined ? `papel: ${target.role} → ${input.role}` : null,
          input.active !== undefined
            ? `status: ${target.active ? "ativo" : "inativo"} → ${input.active ? "ativo" : "inativo"}`
            : null,
          input.canManageProducts !== undefined
            ? `gerenciar produtos: ${input.canManageProducts ? "sim" : "não"}`
            : null,
        ]
          .filter(Boolean)
          .join("; "),
      });
      return getProfileById(input.id);
    }),

  /** Exclui um usuário (auth + perfil). Protege a conta master. */
  delete: adminProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ input, ctx }) => {
      const target = await getProfileById(input.id);
      if (!target) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Usuário não encontrado." });
      }
      if (target.role === "master" || isMasterEmail(target.email)) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "A conta Master não pode ser excluída.",
        });
      }
      const supa = getSupabaseAdmin();
      const { error } = await supa.auth.admin.deleteUser(input.id);
      if (error) {
        throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
      }
      await deleteProfile(input.id);
      await logAudit({
        actorId: ctx.user.id,
        action: "user.delete",
        targetType: "profile",
        targetId: input.id,
        details: target.email,
      });
      return { ok: true };
    }),
});

// ─── Leads ───────────────────────────────────────────────────────────────────

// Os limites espelham os varchar de `leads` em drizzle/schema.ts. Sem eles o
// Zod deixava passar textos maiores que a coluna e o erro só estourava no
// Postgres (22001), virando 500 em vez de erro de validação tratado.
const leadInputBase = {
  name: z.string().min(1).max(200),
  lastName: z.string().max(200).optional(),
  badgeName: z.string().max(200).optional(),
  position: z.string().max(200).optional(),
  email: z.string().email().max(320).optional().or(z.literal("")),
  phone: z.string().max(50).optional(),
  company: z.string().max(200).optional(),
  address: z.string().max(300).optional(),
  addressNumber: z.string().max(50).optional(),
  addressComplement: z.string().max(200).optional(),
  neighborhood: z.string().max(150).optional(),
  zipCode: z.string().max(30).optional(),
  city: z.string().max(150).optional(),
  state: z.string().max(100).optional(),
  country: z.string().max(100).optional(),
  category: z.string().max(100).optional(),
  status: leadStatusSchema.optional(),
  source: z.string().max(200).optional(),
  notes: z.string().max(20_000).optional(),
  assignedTo: z.string().uuid().optional(),
};

const leadsRouter = router({
  list: protectedProcedure
    .input(
      z.object({
        search: z.string().optional(),
        archived: z.boolean().optional().default(false),
        assignedTo: z.string().uuid().optional(),
        status: leadStatusSchema.optional(),
        category: z.string().optional(),
      }),
    )
    .query(({ input }) => getLeads(input)),

  get: protectedProcedure
    .input(z.object({ id: z.number() }))
    // `?? null`: getLeadById retorna undefined quando o lead não existe, e o
    // React Query no client rejeita `undefined` ("Query data cannot be
    // undefined"). null é aceito e a tela trata com "Lead não encontrado".
    .query(async ({ input }) => (await getLeadById(input.id)) ?? null),

  categories: protectedProcedure.query(() => getLeadCategories()),

  create: protectedProcedure
    .input(z.object(leadInputBase))
    .mutation(({ input, ctx }) =>
      createLead({
        ...input,
        createdBy: ctx.user.id,
        // Quem cria vira responsável por padrão (pode trocar na edição) —
        // sem isso a base fica com quase tudo "sem responsável".
        assignedTo: input.assignedTo ?? ctx.user.id,
        email: input.email || undefined,
      }),
    ),

  // Reaproveita leadInputBase (todos opcionais) para o update seguir EXATAMENTE
  // as mesmas regras do create. Antes o update redeclarava os campos e deixava
  // `email` como string livre — dava para gravar e-mail inválido pela edição.
  update: protectedProcedure
    .input(
      z.object(leadInputBase).partial().extend({
        id: z.number(),
        assignedTo: z.string().uuid().nullable().optional(),
      }),
    )
    .mutation(({ input }) => {
      const { id, ...data } = input;
      return updateLead(id, data as Record<string, unknown>);
    }),

  archive: protectedProcedure
    .input(z.object({ id: z.number(), archived: z.boolean() }))
    .mutation(({ input }) => archiveLead(input.id, input.archived)),

  importBulk: protectedProcedure
    .input(
      z.object({
        source: z.string().max(200).optional(),
        // Mesmos limites por campo do cadastro individual (leadInputBase) —
        // aqui multiplicados por até 2000 linhas, então sem `.max()` um único
        // request podia carregar dezenas de MB de texto.
        rows: z
          .array(
            z.object({
              name: z.string().min(1).max(200),
              lastName: z.string().max(200).optional(),
              badgeName: z.string().max(200).optional(),
              position: z.string().max(200).optional(),
              email: z.string().max(320).optional(),
              phone: z.string().max(50).optional(),
              company: z.string().max(200).optional(),
              address: z.string().max(300).optional(),
              addressNumber: z.string().max(50).optional(),
              addressComplement: z.string().max(200).optional(),
              neighborhood: z.string().max(150).optional(),
              zipCode: z.string().max(30).optional(),
              city: z.string().max(150).optional(),
              state: z.string().max(100).optional(),
              country: z.string().max(100).optional(),
              category: z.string().max(100).optional(),
            }),
          )
          .min(1)
          .max(2000),
      }),
    )
    .mutation(({ input, ctx }) => {
      const rows = input.rows.map((r) => ({
        ...r,
        email: r.email && /.+@.+\..+/.test(r.email) ? r.email : undefined,
        source: input.source,
        status: "novo" as const,
        createdBy: ctx.user.id,
      }));
      return bulkCreateLeads(rows).then((count) => ({ inserted: count }));
    }),
});

// ─── Pipeline ────────────────────────────────────────────────────────────────

const pipelineRouter = router({
  stages: protectedProcedure.query(() => getPipelineStages()),

  createStage: adminProcedure
    .input(
      z.object({
        name: z.string().min(1),
        position: z.number().optional(),
        color: z.string().optional(),
      }),
    )
    .mutation(({ input }) => createPipelineStage(input)),

  updateStage: adminProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().optional(),
        position: z.number().optional(),
        color: z.string().optional(),
      }),
    )
    .mutation(({ input }) => {
      const { id, ...data } = input;
      return updatePipelineStage(id, data);
    }),

  deleteStage: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(({ input }) => deletePipelineStage(input.id)),
});

// ─── Deals / Projetos ────────────────────────────────────────────────────────

const dealProductItemSchema = z.object({
  productId: z.number().int(),
  quantity: z.number().int().min(1).max(9999),
});

/** Resolve os nomes dos produtos e deriva o título do projeto (com quantidade). */
async function deriveTitleFromItems(
  items: { productId: number; quantity: number }[],
): Promise<string> {
  const nameMap = await getProductNameMap(items.map((i) => i.productId));
  return deriveDealTitle(
    items
      .map((i) => ({ name: nameMap.get(i.productId), quantity: i.quantity }))
      .filter((i): i is { name: string; quantity: number } => !!i.name),
  );
}

/**
 * Título do projeto = nome da instituição do lead (campo `company`). Só cai no
 * título derivado dos produtos quando não há lead ou o lead não tem empresa —
 * assim os relatórios usam a instituição, não o nome de um produto.
 */
async function deriveDealTitleFor(opts: {
  leadId?: number | null;
  items: { productId: number; quantity: number }[];
}): Promise<string> {
  if (opts.leadId != null) {
    const lead = await getLeadById(opts.leadId);
    const company = lead?.company?.trim();
    if (company) return company;
  }
  return deriveTitleFromItems(opts.items);
}

/**
 * Datas informadas no cadastro do projeto (inicio e fechamento). Formato
 * ISO `YYYY-MM-DD`, sem hora e sem fuso — a coluna no banco e `date`, entao
 * guardar o dia cru evita o classico "voltou um dia" por conversao de fuso.
 * `null` limpa a data; `undefined` mantem a atual.
 */
const daySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Data invalida.")
  .nullish();

const etapaSelectionSchema = z.object({
  templateId: z.number().int(),
  position: z.number().int(),
});

/** Resolve os nomes das etapas do catálogo e sincroniza os deal_steps. */
async function applyEtapas(
  dealId: number,
  createdBy: string,
  etapas: { templateId: number; position: number }[],
): Promise<void> {
  const templates = await listStageTemplates(true);
  const nameById = new Map(templates.map((t) => [t.id, t.name]));
  const resolved = etapas
    .map((e) => ({
      templateId: e.templateId,
      name: nameById.get(e.templateId),
      position: e.position,
    }))
    .filter((e): e is { templateId: number; name: string; position: number } => !!e.name);
  await syncDealSteps(dealId, createdBy, resolved);
}

const dealsRouter = router({
  list: protectedProcedure
    .input(
      z.object({
        stageId: z.number().optional(),
        leadId: z.number().optional(),
        status: dealStatusSchema.optional(),
      }),
    )
    .query(({ input }) => getDeals(input)),

  get: protectedProcedure
    .input(z.object({ id: z.number() }))
    // `?? null` para não devolver undefined ao React Query (ver leads.get).
    .query(async ({ input }) => (await getDealById(input.id)) ?? null),

  /** Produtos de vários projetos em uma chamada — usado pelos cards do Kanban. */
  productsByDeals: protectedProcedure
    .input(z.object({ dealIds: z.array(z.number()) }))
    .query(({ input }) => listProductsByDeals(input.dealIds)),

  create: protectedProcedure
    .input(
      z.object({
        // Projeto identificado pelos produtos selecionados (com quantidade);
        // o título é derivado no servidor. `title` aceito como legado/opcional.
        items: z.array(dealProductItemSchema).min(1, "Selecione ao menos um produto."),
        // Nº da proposta é opcional — nem todo projeto tem proposta formal.
        proposalNumber: z.string().trim().max(50).nullish(),
        title: z.string().max(200).optional(),
        iconUrl: z.string().max(500).optional(),
        value: moneySchema.optional(),
        probability: z.number().min(0).max(100).optional(),
        stageId: z.number(),
        leadId: z.number().optional(),
        assignedTo: z.string().uuid().optional(),
        siglaId: z.number().int().nullish(),
        startDate: daySchema,
        endDate: daySchema,
        notes: z.string().optional(),
        // Etapas selecionadas do catálogo (com ordem). Opcional.
        etapas: z.array(etapaSelectionSchema).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const { items, title, etapas, ...rest } = input;
      const deal = await createDeal({
        ...rest,
        title:
          title?.trim() ||
          (await deriveDealTitleFor({ leadId: rest.leadId, items })),
        createdBy: ctx.user.id,
        // Quem cria vira responsável por padrão (pode trocar na edição).
        assignedTo: rest.assignedTo ?? ctx.user.id,
      });
      await setDealProducts(deal.id, items);
      if (etapas && etapas.length > 0) {
        await applyEtapas(deal.id, ctx.user.id, etapas);
      }
      return deal;
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        // Se `items` vier, substitui o conjunto e re-deriva o título.
        items: z.array(dealProductItemSchema).optional(),
        // null limpa o número; undefined mantém o atual.
        proposalNumber: z.string().trim().max(50).nullish(),
        title: z.string().max(200).optional(),
        iconUrl: z.string().max(500).nullable().optional(),
        value: moneySchema.optional(),
        probability: z.number().min(0).max(100).optional(),
        stageId: z.number().optional(),
        leadId: z.number().nullable().optional(),
        assignedTo: z.string().uuid().nullable().optional(),
        siglaId: z.number().int().nullish(),
        startDate: daySchema,
        endDate: daySchema,
        status: dealStatusSchema.optional(),
        notes: z.string().optional(),
        position: z.number().optional(),
        // Se `etapas` vier, reconcilia os deal_steps (mantém etapas legadas).
        etapas: z.array(etapaSelectionSchema).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const { id, items, etapas, ...data } = input;
      if (items !== undefined) {
        await setDealProducts(id, items);
      }
      // Recalcula o título (instituição do lead → fallback produtos), salvo se
      // um título explícito foi enviado. Roda quando lead ou produtos mudam.
      if (data.title === undefined && (items !== undefined || data.leadId !== undefined)) {
        const current = await getDealById(id);
        const effectiveLeadId =
          data.leadId !== undefined ? data.leadId : current?.leadId ?? null;
        const effectiveItems =
          items ??
          (await listProductsByDeal(id)).map((p) => ({
            productId: p.productId,
            quantity: p.quantity,
          }));
        data.title = await deriveDealTitleFor({
          leadId: effectiveLeadId,
          items: effectiveItems,
        });
      }
      if (etapas !== undefined) {
        await applyEtapas(id, ctx.user.id, etapas);
      }
      // closedAt marca quando o projeto foi ganho/perdido — é a data usada pelo
      // faturamento e pela dashboard, então só muda em transição real de status.
      const before = await getDealById(id);
      let closedAt: Date | null | undefined;
      if (data.status !== undefined && before && before.status !== data.status) {
        closedAt = data.status === "open" ? null : new Date();
      }
      const result = await updateDeal(
        id,
        closedAt !== undefined ? { ...data, closedAt } : data,
      );

      // Auditoria de valor e status: são os campos que alimentam faturamento e
      // dashboard. Editar projeto é liberado a toda a equipe (trabalho
      // colaborativo), então o controle aqui é rastreabilidade — sem isto uma
      // alteração de valor não deixava nenhum registro de quem fez.
      if (before) {
        const changes: string[] = [];
        if (data.value !== undefined && data.value !== before.value) {
          changes.push(
            `Valor alterado de ${formatBRL(before.value, "sem valor")} para ${formatBRL(data.value, "sem valor")}`,
          );
        }
        if (data.status !== undefined && data.status !== before.status) {
          // Rotulo da interface, nao o valor cru do enum: este texto vai para
          // o historico do projeto, lido por quem nao conhece o banco.
          changes.push(
            `Situação alterada de ${DEAL_STATUS_LABELS[before.status] ?? before.status}` +
              ` para ${DEAL_STATUS_LABELS[data.status] ?? data.status}`,
          );
        }
        if (
          data.assignedTo !== undefined &&
          data.assignedTo !== before.assignedTo
        ) {
          const nomes = await listProfiles();
          const nomeDe = (uid: string | null) =>
            uid ? (nomes.find((x) => x.id === uid)?.name ?? "usuário removido") : "ninguém";
          changes.push(
            `Responsável alterado de ${nomeDe(before.assignedTo)} para ${nomeDe(data.assignedTo)}`,
          );
        }
        if (changes.length > 0) {
          await logAudit({
            actorId: ctx.user.id,
            action: "deal.update",
            targetType: "deal",
            targetId: String(id),
            // Só as mudanças, sem o título na frente: no histórico do projeto
            // o título já é o contexto, e repeti-lo em cada linha polui.
            details: changes.join("; "),
          });
        }
      }
      return result;
    }),

  /**
   * Exclui um projeto. Restrito ao criador, ao responsável ou a admin/master:
   * a exclusão cascateia para produtos, notas e etapas do projeto, então é
   * destrutiva e irreversível. Antes, qualquer usuário autenticado apagava
   * qualquer projeto apenas trocando o `id` na chamada (IDOR/BOLA).
   */
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const before = await getDealById(input.id);
      if (!before) return { ok: true };
      const role = ctx.user.role;
      if (
        before.createdBy !== ctx.user.id &&
        before.assignedTo !== ctx.user.id &&
        role !== "admin" &&
        role !== "master"
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Apenas o criador, o responsável ou um administrador pode excluir este projeto.",
        });
      }
      await deleteDeal(input.id);
      await logAudit({
        actorId: ctx.user.id,
        action: "deal.delete",
        targetType: "deal",
        targetId: String(input.id),
        details: `${before.title} — valor: ${formatBRL(before.value, "sem valor")}`,
      });
      return { ok: true };
    }),

  moveToPipeline: protectedProcedure
    .input(
      z.object({
        dealId: z.number(),
        stageId: z.number(),
        position: z.number(),
      }),
    )
    .mutation(({ input }) =>
      updateDeal(input.dealId, { stageId: input.stageId, position: input.position }),
    ),

  /**
   * Persiste a ordem completa de uma coluna do Kanban após um drag & drop
   * (reordenação na mesma coluna ou soltura vinda de outra coluna).
   */
  reorder: protectedProcedure
    .input(
      z.object({
        stageId: z.number(),
        orderedIds: z.array(z.number()).min(1).max(500),
      }),
    )
    .mutation(({ input }) => reorderDeals(input.stageId, input.orderedIds)),

  /**
   * Pacote completo de um projeto para o relatorio em PDF.
   *
   * Junta numa unica chamada tudo que o documento apresenta (projeto, cliente,
   * responsaveis, produtos, etapas, tarefas e o historico de anotacoes). Sem
   * isso o cliente precisaria disparar seis queries e montar os cruzamentos
   * na mao so para gerar o arquivo.
   */
  /**
   * Eventos de sistema do projeto (mudanca de situacao, valor, responsavel).
   * Alimenta o Historico do painel junto com as atualizacoes escritas a mao —
   * sem isto uma troca de situacao nao deixava rastro visivel a equipe.
   */
  history: protectedProcedure
    .input(z.object({ dealId: z.number() }))
    .query(async ({ input }) => {
      const [entries, profiles] = await Promise.all([
        listAuditLogByTarget("deal", String(input.dealId), 50),
        listProfiles(),
      ]);
      const nomeDe = (id: string | null) => {
        if (!id) return null;
        const p = profiles.find((x) => x.id === id);
        return p ? (p.name?.trim() || p.email) : null;
      };
      return entries.map((e) => ({
        id: e.id,
        action: e.action,
        details: e.details,
        createdAt: e.createdAt,
        actorName: nomeDe(e.actorId),
      }));
    }),

  reportData: protectedProcedure
    .input(z.object({ id: z.number() }))
    .query(async ({ input }) => {
      const deal = await getDealById(input.id);
      if (!deal) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Projeto nao encontrado." });
      }

      // Em dois lotes de propositi: o pool do Postgres tem max: 5 conexoes
      // (server/db.ts) e disparar as sete consultas de uma vez fazia a
      // procedure pendurar ate estourar o timeout. O resto do arquivo tambem
      // nunca passa de quatro consultas simultaneas.
      const [stages, profiles, products, steps] = await Promise.all([
        getPipelineStages(),
        listProfiles(),
        listProductsByDeal(deal.id),
        listDealSteps(deal.id),
      ]);
      const [notes, tasks, lead, sigla] = await Promise.all([
        listDealNotes(deal.id),
        getTasks({ dealId: deal.id }),
        deal.leadId ? getLeadById(deal.leadId) : Promise.resolve(undefined),
        deal.siglaId ? getSiglaById(deal.siglaId) : Promise.resolve(undefined),
      ]);

      const nameOf = (id: string | null | undefined): string | null => {
        if (!id) return null;
        const p = profiles.find((x) => x.id === id);
        return p ? (p.name?.trim() || p.email) : null;
      };

      const stepsDone = steps.filter((st) => st.completed).length;

      return {
        deal: {
          id: deal.id,
          title: deal.title,
          proposalNumber: deal.proposalNumber,
          iconUrl: deal.iconUrl,
          value: deal.value,
          probability: deal.probability ?? 0,
          status: deal.status,
          notes: deal.notes,
          siglaId: deal.siglaId,
          startDate: deal.startDate,
          endDate: deal.endDate,
          createdAt: deal.createdAt,
          updatedAt: deal.updatedAt,
          closedAt: deal.closedAt,
        },
        siglaCode: sigla?.code ?? null,
        stageName: stages.find((st) => st.id === deal.stageId)?.name ?? null,
        /** Ordem das etapas do funil — o PDF desenha o projeto na trilha. */
        pipeline: stages
          .slice()
          .sort((a, b) => a.position - b.position)
          .map((st) => ({ id: st.id, name: st.name, current: st.id === deal.stageId })),
        lead: lead
          ? {
              name: lead.name,
              company: lead.company,
              email: lead.email,
              phone: lead.phone,
              city: lead.city,
              state: lead.state,
            }
          : null,
        assignedToName: nameOf(deal.assignedTo),
        createdByName: nameOf(deal.createdBy),
        products: products.map((pr) => ({
          name: pr.name,
          quantity: pr.quantity,
          price: pr.price ?? null,
        })),
        steps: steps.map((st) => ({
          title: st.title,
          completed: st.completed,
          position: st.position,
        })),
        progress: { done: stepsDone, total: steps.length },
        tasks: tasks.map((t) => ({
          title: t.title,
          status: t.status,
          priority: t.priority,
          dueDate: t.dueDate,
          assignedToName: nameOf(t.assignedTo),
        })),
        timeline: notes.slice(0, 20).map((n) => ({
          body: n.body,
          authorName: nameOf(n.createdBy),
          createdAt: n.createdAt,
          attachments: n.attachments?.length ?? 0,
        })),
        generatedAt: new Date(),
      };
    }),
});

// ─── Produtos (catálogo) ─────────────────────────────────────────────────────
// Catálogo de produtos selecionáveis nos projetos. Leitura para qualquer
// autenticado (multiselect). Criar/editar/desativar: admin/master OU usuário
// com `canManageProducts`. Excluir definitivo: só admin/master.

const productCategorySchema = z.enum(productCategoryEnum.enumValues);

// Preço unitário: string decimal ("1234.56"), como o CurrencyInput produz.
// Opcional em todo lugar — produto sem preço soma 0 no total do projeto.
// `null` limpa o preço; `undefined` mantém o atual (no update).
const productPriceSchema = moneySchema.nullish();

const productsRouter = router({
  /** Catálogo ativo — usado no multiselect ao criar/editar projeto. */
  list: protectedProcedure.query(() => listProducts()),

  /** Catálogo completo (inclui inativos) — usado na tela de gestão. */
  listAll: productManagerProcedure.query(() =>
    listProducts({ includeInactive: true }),
  ),

  create: productManagerProcedure
    .input(
      z.object({
        name: z.string().min(1).max(150),
        category: productCategorySchema,
        price: productPriceSchema,
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const product = await createProduct({
        name: input.name.trim(),
        category: input.category,
        price: input.price ?? null,
      });
      await logAudit({
        actorId: ctx.user.id,
        action: "product.create",
        targetType: "product",
        targetId: String(product.id),
        details: `${product.name} — categoria: ${productCategoryLabel(product.category)}; valor: ${formatBRL(product.price, "sem preço")}`,
      });

      // Notifica todos os usuários ativos (exceto quem criou) sobre o novo
      // produto no catálogo — para todos saberem que há um novo produto a
      // ser vendido. O sino atualiza em tempo real via Realtime (notifications).
      const everyone = await listProfiles();
      const recipients = everyone.filter(
        (p) => p.active && p.id !== ctx.user.id,
      );
      const categoryLabel = productCategoryLabel(product.category);
      await Promise.all(
        recipients.map((r) =>
          createNotification({
            recipientId: r.id,
            type: "info",
            title: "Novo produto no catálogo",
            body: `${product.name} (${categoryLabel}) já está disponível para ser usado em projetos.`,
            // Aponta para /projetos (acessível a todos) — onde o produto é de
            // fato usado/vendido; /produtos é restrito e barraria o usuário comum.
            link: "/projetos",
          }),
        ),
      );
      return product;
    }),

  update: productManagerProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().min(1).max(150).optional(),
        category: productCategorySchema.optional(),
        // null limpa o preço; undefined mantém o atual.
        price: productPriceSchema,
        active: z.boolean().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const { id, ...data } = input;
      const before = await getProductById(id);
      if (!before) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Produto não encontrado." });
      }

      const newName = data.name?.trim();
      await updateProduct(id, {
        ...(newName !== undefined ? { name: newName } : {}),
        ...(data.category !== undefined ? { category: data.category } : {}),
        ...(data.price !== undefined ? { price: data.price } : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
      });

      // Descreve o que mudou de fato (pra auditoria e notificação legíveis).
      const changes: string[] = [];
      const nameChanged = newName !== undefined && newName !== before.name;
      if (nameChanged) {
        changes.push(`nome: "${before.name}" → "${newName}"`);
      }
      if (data.category !== undefined && data.category !== before.category) {
        changes.push(
          `categoria: ${productCategoryLabel(before.category)} → ${productCategoryLabel(data.category)}`,
        );
      }
      if (data.price !== undefined && data.price !== before.price) {
        changes.push(
          `preço: ${formatBRL(before.price, "sem preço")} → ${formatBRL(data.price, "sem preço")}`,
        );
      }
      if (data.active !== undefined && data.active !== before.active) {
        changes.push(data.active ? "produto reativado" : "produto desativado");
      }

      // Renomeou? Re-deriva o título dos projetos que usam o produto, para o
      // novo nome aparecer também nos projetos já existentes. Projetos com
      // instituição no lead mantêm o título dela — quem manda ali é a empresa,
      // não o produto (mesma regra de `deriveDealTitleFor`).
      let updatedDeals = 0;
      if (nameChanged) {
        const dealIds = await listDealIdsByProduct(id);
        for (const dealId of dealIds) {
          const deal = await getDealById(dealId);
          if (!deal) continue;
          if (deal.leadId != null) {
            const lead = await getLeadById(deal.leadId);
            if (lead?.company?.trim()) continue;
          }
          const prods = await listProductsByDeal(dealId);
          await updateDeal(dealId, { title: deriveDealTitle(prods) });
          updatedDeals++;
        }
      }

      await logAudit({
        actorId: ctx.user.id,
        action: "product.update",
        targetType: "product",
        targetId: String(id),
        details:
          changes.length > 0
            ? `${before.name} — ${changes.join("; ")}${updatedDeals > 0 ? ` (${updatedDeals} projeto(s) renomeado(s))` : ""}`
            : `${before.name} — sem mudanças efetivas`,
      });

      // Notifica todos os usuários ativos (exceto quem editou) — mesmo padrão
      // da criação de produto. Só quando houve mudança real.
      if (changes.length > 0) {
        const everyone = await listProfiles();
        const recipients = everyone.filter((p) => p.active && p.id !== ctx.user.id);
        const displayName = newName ?? before.name;
        await Promise.all(
          recipients.map((r) =>
            createNotification({
              recipientId: r.id,
              type: "info",
              title: `Produto atualizado: ${displayName}`,
              body: `${changes.join("; ")}${updatedDeals > 0 ? ` — ${updatedDeals} projeto(s) atualizado(s) com o novo nome` : ""}.`,
              link: "/projetos",
            }),
          ),
        );
      }

      return { ok: true, updatedDeals };
    }),

  /**
   * Histórico de alterações do catálogo (criações, edições, exclusões) a
   * partir da trilha de auditoria — visível apenas para a conta Master.
   */
  history: masterProcedure
    .input(z.object({ limit: z.number().int().min(1).max(200).default(100) }).optional())
    .query(async ({ input }) => {
      const [rows, profiles] = await Promise.all([
        listAuditLogByTargetType("product", input?.limit ?? 100),
        listProfiles(),
      ]);
      const nameOf = (id: string | null) => {
        if (!id) return "Sistema";
        const p = profiles.find((x) => x.id === id);
        return p ? (p.name?.trim() || p.email) : "Usuário removido";
      };
      return rows.map((r) => ({
        id: r.id,
        action: r.action,
        details: r.details,
        actorName: nameOf(r.actorId),
        createdAt: r.createdAt,
      }));
    }),

  /**
   * Remove um produto. Só admin/master (não disponível p/ usuário autorizado).
   * Se já estiver em uso por algum projeto, NÃO apaga (FK RESTRICT) — orienta
   * a desativar via update({ active:false }).
   */
  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const used = await countDealsUsingProduct(input.id);
      if (used > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `Este produto está em ${used} projeto(s). Desative-o em vez de excluir.`,
        });
      }
      // Lê antes de apagar para o histórico não ficar sem identificação.
      const before = await getProductById(input.id);
      await deleteProduct(input.id);
      await logAudit({
        actorId: ctx.user.id,
        action: "product.delete",
        targetType: "product",
        targetId: String(input.id),
        details: before
          ? `${before.name} — categoria: ${productCategoryLabel(before.category)}`
          : null,
      });
      return { ok: true };
    }),
});

// ─── Interações ──────────────────────────────────────────────────────────────

const interactionsRouter = router({
  listByLead: protectedProcedure
    .input(z.object({ leadId: z.number() }))
    .query(({ input }) => getInteractionsByLead(input.leadId)),

  recent: protectedProcedure
    .input(z.object({ limit: z.number().optional().default(10) }))
    .query(({ input }) => getRecentInteractions(input.limit)),

  create: protectedProcedure
    .input(
      z.object({
        leadId: z.number(),
        dealId: z.number().optional(),
        type: interactionTypeSchema,
        subject: z.string().optional(),
        body: z.string().optional(),
        occurredAt: z.date().optional(),
      }),
    )
    .mutation(({ input, ctx }) =>
      createInteraction({ ...input, createdBy: ctx.user.id }),
    ),

  /**
   * Exclui uma interação. Só o autor pode apagar a própria; admin/master
   * apagam qualquer uma. Sem esse escopo, trocar o `id` na chamada permitia
   * a qualquer usuário apagar o histórico de negociação alheio (IDOR).
   */
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const role = ctx.user.role;
      const isAdmin = role === "admin" || role === "master";
      const removed = await deleteInteraction(
        input.id,
        isAdmin ? undefined : ctx.user.id,
      );
      if (removed === 0) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Apenas o autor ou um administrador pode excluir esta interação.",
        });
      }
      return { ok: true };
    }),
});

// ─── Tarefas ─────────────────────────────────────────────────────────────────

const taskStatusSchema = z.enum(taskStatusEnum.enumValues);
const taskPrioritySchema = z.enum(taskPriorityEnum.enumValues);
const taskScopeSchema = z.enum(["all", "assigned-to-me", "created-by-me", "by-deal"]);
const taskAttachmentSchema = z.object({
  url: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["image", "pdf", "file"]),
});

async function notifyAssignment(
  _taskId: number,
  title: string,
  assignedTo: string,
  actorId: string,
) {
  if (!assignedTo || assignedTo === actorId) return;
  await createNotification({
    recipientId: assignedTo,
    type: "task_assigned",
    title: "Nova tarefa atribuída a você",
    body: title,
    link: `/tarefas`,
  });
}

/** Notifica cada responsável (exceto o autor da ação) sobre a atribuição. */
async function notifyAssignees(
  taskId: number,
  title: string,
  assignees: string[],
  actorId: string,
) {
  const targets = Array.from(new Set(assignees)).filter((u) => u && u !== actorId);
  await Promise.all(targets.map((u) => notifyAssignment(taskId, title, u, actorId)));
}

const tasksRouter = router({
  list: protectedProcedure
    .input(
      z.object({
        scope: taskScopeSchema.default("all"),
        status: taskStatusSchema.optional(),
        priority: taskPrioritySchema.optional(),
        dealId: z.number().optional(),
        leadId: z.number().optional(),
        search: z.string().optional(),
      }),
    )
    .query(({ input, ctx }) =>
      getTasks({
        scope: input.scope,
        userId: ctx.user.id,
        status: input.status,
        priority: input.priority,
        dealId: input.dealId,
        leadId: input.leadId,
        search: input.search,
      }),
    ),

  get: protectedProcedure
    .input(z.object({ id: z.number() }))
    // `?? null` para não devolver undefined ao React Query (ver leads.get).
    .query(async ({ input }) => (await getTaskById(input.id)) ?? null),

  /** Conta tarefas por projeto — usado pelo card do Kanban. */
  countByDeal: protectedProcedure
    .input(z.object({ dealIds: z.array(z.number()) }))
    .query(({ input }) => countTasksByDeal(input.dealIds)),

  /** Marca a tarefa como visualizada pelo usuário logado ("visto por"). */
  markViewed: protectedProcedure
    .input(z.object({ taskId: z.number() }))
    .mutation(async ({ input, ctx }) => {
      await markTaskViewed(input.taskId, ctx.user.id);
      return { ok: true };
    }),

  /** Quem visualizou cada tarefa — bulk, uma query pro feed inteiro. */
  viewsByTasks: protectedProcedure
    .input(z.object({ taskIds: z.array(z.number()).max(500) }))
    .query(({ input }) => listViewsByTasks(input.taskIds)),

  /** Responsáveis de cada tarefa — bulk, uma query pro feed inteiro. */
  assigneesByTasks: protectedProcedure
    .input(z.object({ taskIds: z.array(z.number()).max(500) }))
    .query(({ input }) => listAssigneesByTasks(input.taskIds)),

  create: protectedProcedure
    .input(
      z.object({
        title: z.string().min(1),
        description: z.string().optional(),
        dueDate: z.date().nullable().optional(),
        leadId: z.number().nullable().optional(),
        dealId: z.number().nullable().optional(),
        // Vários responsáveis. O primeiro vira o "primário" (espelho legado).
        assignedTo: z.array(z.string().uuid()).default([]),
        priority: taskPrioritySchema.default("media"),
        status: taskStatusSchema.default("pendente"),
        attachments: z.array(taskAttachmentSchema).default([]),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const assignees = Array.from(new Set(input.assignedTo));
      const primary = assignees[0] ?? undefined;
      const task = await createTask({
        title: input.title,
        description: input.description,
        dueDate: input.dueDate ?? undefined,
        leadId: input.leadId ?? undefined,
        dealId: input.dealId ?? undefined,
        assignedTo: primary,
        priority: input.priority,
        status: input.status,
        attachments: input.attachments,
        createdBy: ctx.user.id,
      });
      await createTaskHistory({
        taskId: task.id,
        actorId: ctx.user.id,
        event: "created",
        payload: { note: input.title },
      });
      if (assignees.length > 0) {
        await setTaskAssignees(task.id, assignees);
        await createTaskHistory({
          taskId: task.id,
          actorId: ctx.user.id,
          event: "assigned",
          payload: { from: null, to: primary },
        });
        await notifyAssignees(task.id, task.title, assignees, ctx.user.id);
      }
      return task;
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().min(1).optional(),
        description: z.string().nullable().optional(),
        dueDate: z.date().nullable().optional(),
        status: taskStatusSchema.optional(),
        priority: taskPrioritySchema.optional(),
        // Lista completa de responsáveis (substitui o conjunto). O 1º é o primário.
        assignedTo: z.array(z.string().uuid()).optional(),
        attachments: z.array(taskAttachmentSchema).optional(),
        dealId: z.number().nullable().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const { id, assignedTo, ...data } = input;
      const before = await getTaskById(id);
      if (!before) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não encontrada." });
      }
      const beforeAssignees = await listTaskAssignees(id);
      // Só pode editar: criador, responsável (primário ou não) ou admin/master.
      const role = ctx.user.role;
      const canEdit =
        role === "admin" ||
        role === "master" ||
        before.createdBy === ctx.user.id ||
        before.assignedTo === ctx.user.id ||
        beforeAssignees.includes(ctx.user.id);
      if (!canEdit) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message:
            "Você não tem permissão para editar esta tarefa. Apenas o criador, o responsável ou um administrador podem.",
        });
      }

      // Responsáveis: atualiza o espelho (primário) na tabela tasks e o
      // conjunto em task_assignees.
      let newAssignees: string[] | undefined;
      const updateData: Record<string, unknown> = { ...data };
      if (assignedTo !== undefined) {
        newAssignees = Array.from(new Set(assignedTo));
        updateData.assignedTo = newAssignees[0] ?? null;
      }
      await updateTask(id, updateData);
      if (assignedTo !== undefined && newAssignees) {
        await setTaskAssignees(id, newAssignees);
      }

      // Interagir com a tarefa (mudar status, delegar, editar) já conta
      // como "visto por" — dispensa o botão manual de visualizada.
      await markTaskViewed(id, ctx.user.id);

      // Gera eventos macro no histórico — uma linha por mudança detectada.
      const events: Array<{ event: string; payload: { from?: unknown; to?: unknown } }> = [];
      if (data.status !== undefined && data.status !== before.status) {
        events.push({ event: "status_changed", payload: { from: before.status, to: data.status } });
      }
      if (data.priority !== undefined && data.priority !== before.priority) {
        events.push({
          event: "priority_changed",
          payload: { from: before.priority, to: data.priority },
        });
      }
      if (newAssignees !== undefined) {
        const primary = newAssignees[0] ?? null;
        const changed =
          primary !== before.assignedTo ||
          newAssignees.length !== beforeAssignees.length ||
          newAssignees.some((u) => !beforeAssignees.includes(u));
        if (changed) {
          events.push({
            event: "assigned",
            payload: { from: before.assignedTo, to: primary },
          });
        }
      }
      if (data.dueDate !== undefined) {
        const beforeIso = before.dueDate?.toISOString() ?? null;
        const afterIso = data.dueDate ? data.dueDate.toISOString() : null;
        if (beforeIso !== afterIso) {
          events.push({ event: "due_date_changed", payload: { from: beforeIso, to: afterIso } });
        }
      }
      if (data.attachments !== undefined) {
        const beforeLen = (before.attachments ?? []).length;
        const afterLen = data.attachments.length;
        if (afterLen > beforeLen) {
          events.push({
            event: "attachment_added",
            payload: { from: beforeLen, to: afterLen },
          });
        }
      }
      for (const e of events) {
        await createTaskHistory({
          taskId: id,
          actorId: ctx.user.id,
          event: e.event,
          payload: e.payload as { from?: string | null; to?: string | null },
        });
      }

      // Notificações: avisa apenas os responsáveis recém-adicionados
      // (exceto o próprio editor).
      if (newAssignees !== undefined) {
        const added = newAssignees.filter((u) => !beforeAssignees.includes(u));
        await notifyAssignees(id, before.title, added, ctx.user.id);
      }
      // Notifica criador quando outra pessoa marca como concluída.
      if (
        data.status === "concluida" &&
        before.status !== "concluida" &&
        before.createdBy !== ctx.user.id
      ) {
        await createNotification({
          recipientId: before.createdBy,
          type: "info",
          title: "Tarefa concluída",
          body: before.title,
          link: `/tarefas`,
        });
      }
    }),

  /** Exclui = manda para a lixeira. Some do app, mas pode ser restaurada. */
  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const before = await getTaskById(input.id);
      if (!before) return { ok: true };
      assertCanDeleteTask(before, ctx.user);
      await trashTask(input.id, ctx.user.id);
      await createTaskHistory({
        taskId: input.id,
        actorId: ctx.user.id,
        event: "deleted",
        payload: {},
      });
      return { ok: true };
    }),

  /**
   * Lixeira: admin/master veem todas as excluídas; usuário comum, só as que
   * criou (mesma regra de quem pode excluir).
   */
  trash: protectedProcedure.query(async ({ ctx }) => {
    const role = ctx.user.role;
    const all = role === "admin" || role === "master";
    const rows = await listDeletedTasks(all ? undefined : ctx.user.id);
    return rows.map((t) => ({
      ...t,
      purgeAt: new Date(t.deletedAt!.getTime() + TASK_TRASH_DAYS * 86_400_000),
    }));
  }),

  restore: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const before = await getTaskById(input.id, { includeDeleted: true });
      if (!before || !before.deletedAt) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Tarefa não está na lixeira." });
      }
      assertCanDeleteTask(before, ctx.user);
      await restoreTask(input.id);
      await createTaskHistory({
        taskId: input.id,
        actorId: ctx.user.id,
        event: "restored",
        payload: {},
      });
      return { ok: true };
    }),

  /** Exclui de vez, sem esperar os dias da lixeira. Só para quem está nela. */
  purge: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const before = await getTaskById(input.id, { includeDeleted: true });
      if (!before) return { ok: true };
      if (!before.deletedAt) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Mande a tarefa para a lixeira antes de excluí-la de vez.",
        });
      }
      assertCanDeleteTask(before, ctx.user);
      await deleteTask(input.id);
      return { ok: true };
    }),
});

/** Só criador ou admin/master podem excluir, restaurar ou apagar de vez. */
function assertCanDeleteTask(
  task: { createdBy: string },
  user: { id: string; role: string },
) {
  if (task.createdBy !== user.id && user.role !== "admin" && user.role !== "master") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Apenas o criador ou um administrador pode excluir esta tarefa.",
    });
  }
}

// ─── Comentários em tarefas ──────────────────────────────────────────────────

const taskCommentsRouter = router({
  listByTask: protectedProcedure
    .input(z.object({ taskId: z.number() }))
    .query(({ input }) => listTaskComments(input.taskId)),

  /** Contagem de comentários por tarefa — bulk, uma query pro feed inteiro. */
  countByTasks: protectedProcedure
    .input(z.object({ taskIds: z.array(z.number()).max(500) }))
    .query(({ input }) => countCommentsByTasks(input.taskIds)),

  create: protectedProcedure
    .input(
      z.object({
        taskId: z.number(),
        body: z.string().min(1, "Escreva um texto antes de publicar."),
        attachments: z.array(taskAttachmentSchema).default([]),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const row = await createTaskComment({
        taskId: input.taskId,
        body: input.body,
        attachments: input.attachments,
        createdBy: ctx.user.id,
      });
      await createTaskHistory({
        taskId: input.taskId,
        actorId: ctx.user.id,
        event: "comment_added",
        payload: { note: input.body.slice(0, 120) },
      });
      // Comentar também conta como "visto por" (idempotente).
      await markTaskViewed(input.taskId, ctx.user.id);

      // Notifica criador e responsável da tarefa (nunca o próprio autor).
      const task = await getTaskById(input.taskId);
      if (task) {
        const authorName = ctx.user.name ?? ctx.user.email;
        const shortTitle =
          task.title.length > 60 ? `${task.title.slice(0, 60)}…` : task.title;
        const excerpt =
          input.body.length > 120 ? `${input.body.slice(0, 120)}…` : input.body;
        const recipients = Array.from(
          new Set([task.createdBy, task.assignedTo]),
        ).filter((id): id is string => !!id && id !== ctx.user.id);
        for (const recipientId of recipients) {
          await createNotification({
            recipientId,
            type: "info",
            title: `Novo comentário em: ${shortTitle}`,
            body: `${authorName}: ${excerpt}`,
            link: `/tarefas`,
          });
        }
      }
      return row;
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const comment = await getTaskCommentById(input.id);
      if (!comment) return { ok: true };
      const role = ctx.user.role;
      if (comment.createdBy !== ctx.user.id && role !== "admin" && role !== "master") {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Apenas o autor ou um administrador pode excluir este comentário.",
        });
      }
      await deleteTaskComment(input.id);
      return { ok: true };
    }),
});

// ─── Histórico de tarefas ────────────────────────────────────────────────────

const taskHistoryRouter = router({
  listByTask: protectedProcedure
    .input(z.object({ taskId: z.number() }))
    .query(({ input }) => listTaskHistory(input.taskId)),
});

// ─── Notificações ────────────────────────────────────────────────────────────

const notificationsRouter = router({
  list: protectedProcedure.query(({ ctx }) => listNotifications(ctx.user.id)),

  unreadCount: protectedProcedure.query(({ ctx }) =>
    countUnreadNotifications(ctx.user.id),
  ),

  markRead: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(({ input, ctx }) => markNotificationRead(input.id, ctx.user.id)),

  markAllRead: protectedProcedure.mutation(({ ctx }) =>
    markAllNotificationsRead(ctx.user.id),
  ),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(({ input, ctx }) => deleteNotification(input.id, ctx.user.id)),
});

// ─── Anexos (signed URLs) ────────────────────────────────────────────────────

const attachmentsRouter = router({
  /**
   * Gera uma signed URL de curta duração (5 min) para um arquivo do bucket
   * privado `uploads`. Só usuários autenticados conseguem obter o link.
   */
  getSignedUrl: protectedProcedure
    .input(z.object({ filename: z.string().min(1).max(500) }))
    .query(async ({ input }) => {
      // Filename é gerado por nanoid + extensão no upload. Mas notas antigas
      // podem ter caminhos completos (ex: "/uploads/abc.jpg") salvos no banco.
      // Extraímos apenas o basename e validamos contra path traversal.
      const basename = input.filename.split("/").pop() ?? input.filename;
      if (!basename || basename.includes("..")) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "filename inválido" });
      }
      // Só assina arquivos realmente referenciados por algum registro. Sem
      // isto, informar um nome qualquer do bucket devolvia URL válida — a
      // proteção era só o nanoid ser difícil de adivinhar.
      if (!(await isKnownAttachment(basename))) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "Arquivo não encontrado.",
        });
      }
      return getSignedUploadUrl(basename, 60 * 5);
    }),
});

// ─── Notas / Timeline do projeto ─────────────────────────────────────────────

// Anexos: `url` no nome do campo é legado — o valor armazenado é o
// `filename` do bucket (resolvido sob demanda via attachments.getSignedUrl).
const attachmentSchema = z.object({
  url: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["image", "pdf", "file"]),
});

const dealNotesRouter = router({
  listByDeal: protectedProcedure
    .input(z.object({ dealId: z.number() }))
    .query(({ input }) => listDealNotes(input.dealId)),

  create: protectedProcedure
    .input(
      z.object({
        dealId: z.number(),
        body: z.string().min(1, "Escreva um texto antes de publicar."),
        attachments: z.array(attachmentSchema).default([]),
      }),
    )
    .mutation(({ input, ctx }) =>
      createDealNote({
        dealId: input.dealId,
        body: input.body,
        attachments: input.attachments,
        createdBy: ctx.user.id,
      }),
    ),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(({ input, ctx }) => deleteDealNote(input.id, ctx.user.id)),
});

// ─── Etapas do projeto (checklist) ───────────────────────────────────────────
// Etapas são entidade interna do projeto, SEPARADAS de tarefas e de
// pipeline_stages. Texto livre, marca como concluída. Não tem prioridade,
// prazo nem responsável — pra isso existe a página /tarefas.

const dealStepsRouter = router({
  listByDeal: protectedProcedure
    .input(z.object({ dealId: z.number() }))
    .query(({ input }) => listDealSteps(input.dealId)),

  countByDeal: protectedProcedure
    .input(z.object({ dealIds: z.array(z.number()) }))
    .query(({ input }) => countStepsByDeal(input.dealIds)),

  /** Lista todas as etapas dos dealIds em uma única chamada. Usado pelo card do Kanban. */
  listByDeals: protectedProcedure
    .input(z.object({ dealIds: z.array(z.number()) }))
    .query(({ input }) => listStepsByDeals(input.dealIds)),

  create: protectedProcedure
    .input(
      z.object({
        dealId: z.number(),
        title: z.string().min(1).max(300),
        position: z.number().optional(),
      }),
    )
    .mutation(({ input, ctx }) =>
      createDealStep({
        dealId: input.dealId,
        title: input.title,
        position: input.position,
        createdBy: ctx.user.id,
      }),
    ),

  update: protectedProcedure
    .input(
      z.object({
        id: z.number(),
        title: z.string().min(1).max(300).optional(),
        completed: z.boolean().optional(),
        position: z.number().optional(),
      }),
    )
    .mutation(({ input }) => {
      const { id, ...data } = input;
      return updateDealStep(id, data);
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.number() }))
    .mutation(({ input }) => deleteDealStep(input.id)),
});

// ─── Catálogo de Etapas (stage_templates) ─────────────────────────────────────
// Leitura por qualquer usuário logado (o projeto seleciona etapas). Gestão do
// catálogo (criar/editar/excluir/ordenar) restrita a master/admin.

const stageTemplatesRouter = router({
  list: protectedProcedure
    .input(z.object({ includeInactive: z.boolean().optional() }).optional())
    .query(({ input }) => listStageTemplates(input?.includeInactive ?? false)),

  create: adminProcedure
    .input(z.object({ name: z.string().trim().min(1).max(200) }))
    .mutation(async ({ input }) => {
      // Nova etapa vai para o fim da ordem atual.
      const existing = await listStageTemplates(true);
      return createStageTemplate({ name: input.name, position: existing.length });
    }),

  update: adminProcedure
    .input(
      z.object({
        id: z.number(),
        name: z.string().trim().min(1).max(200).optional(),
        active: z.boolean().optional(),
      }),
    )
    .mutation(({ input }) => {
      const { id, ...data } = input;
      return updateStageTemplate(id, data);
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(({ input }) => deleteStageTemplate(input.id)),

  reorder: adminProcedure
    .input(z.object({ orderedIds: z.array(z.number()) }))
    .mutation(({ input }) => reorderStageTemplates(input.orderedIds)),
});

// ─── Siglas ──────────────────────────────────────────────────────────────────
// Catalogo global (Cadastros → Siglas). Leitura para qualquer usuario logado,
// escrita so para admin/master — mesmo regime do catalogo de etapas.

const siglaCodeSchema = z
  .string()
  .trim()
  .min(1, "Informe a sigla.")
  .max(30, "A sigla deve ter no maximo 30 caracteres.")
  // So letras, numeros, hifen, ponto e barra: sigla nao e frase.
  .regex(/^[A-Za-zÀ-ÿ0-9\-./ ]+$/, "A sigla aceita apenas letras, numeros e - . /");

const siglasRouter = router({
  list: protectedProcedure
    .input(z.object({ includeInactive: z.boolean().optional() }).optional())
    .query(({ input }) => listSiglas(input?.includeInactive ?? false)),

  create: adminProcedure
    .input(
      z.object({
        code: siglaCodeSchema,
        description: z.string().trim().max(200).nullish(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      // A unicidade tambem e garantida por indice unico em upper(code); a
      // checagem aqui existe so para devolver uma mensagem legivel.
      const existing = await listSiglas(true);
      const clash = existing.find(
        (x) => x.code.toUpperCase() === input.code.toUpperCase(),
      );
      if (clash) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `A sigla "${clash.code}" ja esta cadastrada.`,
        });
      }
      const sigla = await createSigla({
        code: input.code,
        description: input.description?.trim() || null,
      });
      await logAudit({
        actorId: ctx.user.id,
        action: "sigla.create",
        targetType: "sigla",
        targetId: String(sigla.id),
        details: sigla.code,
      });
      return sigla;
    }),

  update: adminProcedure
    .input(
      z.object({
        id: z.number(),
        code: siglaCodeSchema.optional(),
        description: z.string().trim().max(200).nullish(),
        active: z.boolean().optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const { id, ...data } = input;
      const before = await getSiglaById(id);
      if (!before) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Sigla nao encontrada." });
      }
      if (data.code && data.code.toUpperCase() !== before.code.toUpperCase()) {
        const existing = await listSiglas(true);
        const clash = existing.find(
          (x) => x.id !== id && x.code.toUpperCase() === data.code!.toUpperCase(),
        );
        if (clash) {
          throw new TRPCError({
            code: "CONFLICT",
            message: `A sigla "${clash.code}" ja esta cadastrada.`,
          });
        }
      }
      await updateSigla(id, {
        ...(data.code !== undefined ? { code: data.code } : {}),
        ...(data.description !== undefined
          ? { description: data.description?.trim() || null }
          : {}),
        ...(data.active !== undefined ? { active: data.active } : {}),
      });
      const changes: string[] = [];
      if (data.code !== undefined && data.code !== before.code) {
        changes.push(`sigla: "${before.code}" → "${data.code}"`);
      }
      if (data.description !== undefined && data.description !== before.description) {
        changes.push("descricao alterada");
      }
      if (data.active !== undefined && data.active !== before.active) {
        changes.push(data.active ? "reativada" : "desativada");
      }
      await logAudit({
        actorId: ctx.user.id,
        action: "sigla.update",
        targetType: "sigla",
        targetId: String(id),
        details: `${before.code} — ${changes.join("; ") || "sem mudancas efetivas"}`,
      });
    }),

  delete: adminProcedure
    .input(z.object({ id: z.number() }))
    .mutation(async ({ input, ctx }) => {
      const before = await getSiglaById(input.id);
      if (!before) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Sigla nao encontrada." });
      }
      // Em uso: desativar mantem o historico dos projetos; excluir apagaria a
      // referencia deles (FK ON DELETE SET NULL).
      const emUso = await countDealsUsingSigla(input.id);
      if (emUso > 0) {
        throw new TRPCError({
          code: "CONFLICT",
          message: `A sigla "${before.code}" esta em ${emUso} projeto(s). Desative-a em vez de excluir.`,
        });
      }
      await deleteSigla(input.id);
      await logAudit({
        actorId: ctx.user.id,
        action: "sigla.delete",
        targetType: "sigla",
        targetId: String(input.id),
        details: before.code,
      });
    }),
});

// ─── Equipa ──────────────────────────────────────────────────────────────────

const teamRouter = router({
  members: protectedProcedure.query(() => listProfiles()),

  recentActivity: protectedProcedure
    .input(z.object({ limit: z.number().optional().default(15) }))
    .query(({ input }) => getRecentInteractions(input.limit)),
});

// ─── Dashboard ───────────────────────────────────────────────────────────────

const dashboardRouter = router({
  /**
   * Endpoint agregador: todos os indicadores estratégicos do Dashboard em uma
   * única chamada. Os dados brutos são pequenos (centenas de linhas), então
   * buscamos as tabelas em paralelo e agregamos em JS — mesma abordagem dos
   * relatórios, o que mantém as regras (fuso, data de ganho) num lugar só.
   */
  insights: protectedProcedure.query(async () => {
    const [leadsAtivos, allDeals, stages, profiles, allTasks] = await Promise.all([
      getLeads({ archived: false }),
      getDeals(),
      getPipelineStages(),
      listProfiles(),
      getTasks({}),
    ]);

    const userName = (id: string | null | undefined): string | null => {
      if (!id) return null;
      const p = profiles.find((x) => x.id === id);
      return p ? (p.name ?? p.email) : null;
    };

    // Janelas de tempo no fuso de São Paulo (offset fixo -03:00, sem horário
    // de verão desde 2019). "Semana" = últimos 7 dias, incluindo hoje.
    const now = new Date();
    const ymd = new Intl.DateTimeFormat("en-CA", {
      timeZone: REPORT_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now);
    const todayStart = new Date(`${ymd}T00:00:00.000-03:00`);
    const weekStart = new Date(todayStart.getTime() - 6 * 24 * 60 * 60 * 1000);
    const [yearNum, monthNum] = ymd.split("-").map(Number);
    const monthStartOf = (y: number, m: number) =>
      new Date(`${y}-${String(m).padStart(2, "0")}-01T00:00:00.000-03:00`);
    const monthStart = monthStartOf(yearNum, monthNum);
    const prevMonthStart =
      monthNum === 1 ? monthStartOf(yearNum - 1, 12) : monthStartOf(yearNum, monthNum - 1);

    // ── Leads criados no dia / semana / mês (+ mês anterior p/ comparativo)
    const leadsHoje = leadsAtivos.filter((l) => l.createdAt >= todayStart).length;
    const leadsSemana = leadsAtivos.filter((l) => l.createdAt >= weekStart).length;
    const leadsMes = leadsAtivos.filter((l) => l.createdAt >= monthStart).length;
    const leadsMesAnterior = leadsAtivos.filter(
      (l) => l.createdAt >= prevMonthStart && l.createdAt < monthStart,
    ).length;

    // ── Taxa de conversão: leads ganhos sobre o total de leads ativos
    const leadsGanhos = leadsAtivos.filter((l) => l.status === "ganho").length;
    const taxaConversao =
      leadsAtivos.length > 0 ? (leadsGanhos / leadsAtivos.length) * 100 : 0;

    // ── Propostas: em negociação (abertas) e aprovadas (ganhas, geral)
    const dealValue = (d: (typeof allDeals)[number]) => Number(d.value ?? 0);
    const abertas = allDeals.filter((d) => d.status === "open");
    const ganhas = allDeals.filter((d) => d.status === "won");
    const wonDate = (d: (typeof allDeals)[number]) => d.closedAt ?? d.updatedAt;

    // ── Faturamento do mês (projetos ganhos no mês) vs mês anterior
    const ganhasMes = ganhas.filter((d) => wonDate(d) >= monthStart);
    const ganhasMesAnterior = ganhas.filter(
      (d) => wonDate(d) >= prevMonthStart && wonDate(d) < monthStart,
    );
    const soma = (list: typeof allDeals) => list.reduce((s, d) => s + dealValue(d), 0);

    // ── Funil: projetos abertos por etapa do pipeline (na ordem do Kanban)
    const funil = stages.map((s) => {
      const daEtapa = abertas.filter((d) => d.stageId === s.id);
      return {
        etapa: s.name,
        cor: s.color ?? "#6366f1",
        qtde: daEtapa.length,
        valor: soma(daEtapa),
      };
    });

    // ── Desempenho: leads criados × faturamento nos últimos 6 meses
    const desempenho: { mes: string; leads: number; faturamento: number }[] = [];
    for (let i = 5; i >= 0; i--) {
      const m = monthNum - i;
      const y = m <= 0 ? yearNum - 1 : yearNum;
      const mm = m <= 0 ? m + 12 : m;
      const ini = monthStartOf(y, mm);
      const fim = mm === 12 ? monthStartOf(y + 1, 1) : monthStartOf(y, mm + 1);
      const label = capitalizeMonthShort(ini);
      desempenho.push({
        mes: label,
        leads: leadsAtivos.filter((l) => l.createdAt >= ini && l.createdAt < fim).length,
        faturamento: soma(ganhas.filter((d) => wonDate(d) >= ini && wonDate(d) < fim)),
      });
    }

    // ── Produtos mais vendidos: unidades nos projetos ganhos (geral)
    const produtosGanhos = await listProductsByDeals(ganhas.map((d) => d.id));
    const porProduto = new Map<string, { qtde: number; projetos: number }>();
    for (const p of produtosGanhos) {
      const acc = porProduto.get(p.name) ?? { qtde: 0, projetos: 0 };
      acc.qtde += p.quantity;
      acc.projetos += 1;
      porProduto.set(p.name, acc);
    }
    const topProdutos = Array.from(porProduto.entries())
      .map(([nome, v]) => ({ nome, ...v }))
      .sort((a, b) => b.qtde - a.qtde)
      .slice(0, 5);

    // ── Próximos compromissos: tarefas não concluídas com prazo definido
    const compromissos = allTasks
      .filter((t) => t.status !== "concluida" && t.dueDate)
      .sort((a, b) => a.dueDate!.getTime() - b.dueDate!.getTime())
      .slice(0, 7)
      .map((t) => ({
        id: t.id,
        titulo: t.title,
        prazo: t.dueDate!,
        prioridade: t.priority,
        responsavel: userName(t.assignedTo),
      }));

    const recentLeads = [...leadsAtivos]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, 5)
      .map((l) => ({
        id: l.id,
        name: l.name,
        company: l.company,
        email: l.email,
        createdAt: l.createdAt,
      }));

    return {
      leads: {
        hoje: leadsHoje,
        semana: leadsSemana,
        mes: leadsMes,
        mesAnterior: leadsMesAnterior,
        total: leadsAtivos.length,
        ganhos: leadsGanhos,
        taxaConversao,
      },
      propostas: {
        abertasQtde: abertas.length,
        abertasValor: soma(abertas),
        ganhasQtde: ganhas.length,
        ganhasValor: soma(ganhas),
      },
      faturamento: {
        mes: soma(ganhasMes),
        mesQtde: ganhasMes.length,
        mesAnterior: soma(ganhasMesAnterior),
        mesAnteriorQtde: ganhasMesAnterior.length,
      },
      funil,
      desempenho,
      topProdutos,
      compromissos,
      recentLeads,
    };
  }),
});

/** "Fev", "Mar"... no fuso de São Paulo, capitalizado e sem ponto. */
function capitalizeMonthShort(d: Date): string {
  const s = d.toLocaleDateString("pt-BR", { month: "short", timeZone: REPORT_TZ });
  return s.charAt(0).toUpperCase() + s.slice(1).replace(".", "");
}

// ─── Relatórios (exportação XLSX) ────────────────────────────────────────────
// O servidor monta as linhas prontas (chaves = cabeçalhos das colunas, em
// português); o client só converte em planilha e baixa. Assim, adicionar ou
// mudar um relatório é alteração apenas de servidor.

const reportModuleSchema = z.enum([
  "leads",
  "clientes",
  "projetos",
  "tarefas",
  "produtos",
  "faturamento",
]);

type ReportRow = Record<string, string | number | boolean | Date | null>;
type ReportSheet = {
  name: string;
  rows: ReportRow[];
  /** Metadados de coluna — quando presentes, o cliente formata a planilha. */
  columns?: ReportColumn[];
  /** Quebra a lista em faixas coloridas (planilha de vendas). */
  groupBy?: { key: string; groups: ReportGroupDef[] };
  /** Quadro-resumo desenhado acima da tabela. */
  summary?: { title: string; columns: ReportColumn[]; rows: ReportRow[] };
};

/**
 * Converte uma coluna `date` do Postgres ("YYYY-MM-DD") em Date no fuso local.
 * `new Date("2026-03-01")` seria lido como meia-noite UTC e, no Brasil, viraria
 * 28/02 — por isso a data e montada campo a campo.
 */
function dayToDate(day: string | null | undefined): Date | null {
  if (!day) return null;
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

const REPORT_TZ = "America/Sao_Paulo";

function reportDate(d: Date | null | undefined): string | null {
  if (!d) return null;
  return d.toLocaleString("pt-BR", {
    timeZone: REPORT_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Chave "AAAA-MM" no fuso de São Paulo, para agrupar por mês. */
function reportMonthKey(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: REPORT_TZ,
    year: "numeric",
    month: "2-digit",
  }).format(d);
}

const MONTH_NAMES_PT = [
  "Janeiro",
  "Fevereiro",
  "Março",
  "Abril",
  "Maio",
  "Junho",
  "Julho",
  "Agosto",
  "Setembro",
  "Outubro",
  "Novembro",
  "Dezembro",
];

function reportMonthLabel(key: string): string {
  const [y, m] = key.split("-");
  return `${MONTH_NAMES_PT[Number(m) - 1]}/${y}`;
}

const LEAD_STATUS_LABELS: Record<string, string> = {
  novo: "Novo",
  contactado: "Contactado",
  qualificado: "Qualificado",
  ganho: "Ganho",
  perdido: "Perdido",
};

const DEAL_STATUS_LABELS: Record<string, string> = {
  open: "Em andamento",
  won: "Finalizado",
  lost: "Perdido",
  reallocated: "Realocado",
};

const TASK_STATUS_LABELS: Record<string, string> = {
  pendente: "Pendente",
  em_andamento: "Em andamento",
  aguardando: "Aguardando",
  concluida: "Concluída",
};

const TASK_PRIORITY_LABELS: Record<string, string> = {
  baixa: "Baixa",
  media: "Média",
  alta: "Alta",
  urgente: "Urgente",
};

const reportsRouter = router({
  exportData: protectedProcedure
    .input(
      z.object({
        module: reportModuleSchema,
        // Datas "AAAA-MM-DD" (dia inteiro, fuso de São Paulo). Ausentes = base completa.
        from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      }),
    )
    .query(async ({ input, ctx }): Promise<{ sheets: ReportSheet[] }> => {
      // A exportação segue liberada a toda a equipe (decisão de negócio), mas
      // passa a deixar rastro: sem período informado ela devolve a base
      // completa, incluindo dados pessoais de leads (LGPD).
      await logAudit({
        actorId: ctx.user.id,
        action: "report.export",
        targetType: "report",
        targetId: input.module,
        details: `período: ${input.from ?? "início"} → ${input.to ?? "hoje"}`,
      });

      // Brasil não tem horário de verão desde 2019 — offset fixo -03:00.
      const fromDate = input.from ? new Date(`${input.from}T00:00:00.000-03:00`) : null;
      const toDate = input.to ? new Date(`${input.to}T23:59:59.999-03:00`) : null;
      const inPeriod = (d: Date | null | undefined): boolean => {
        if (!d) return !fromDate && !toDate;
        if (fromDate && d < fromDate) return false;
        if (toDate && d > toDate) return false;
        return true;
      };

      const profiles = await listProfiles();
      const userName = (id: string | null | undefined): string | null => {
        if (!id) return null;
        const p = profiles.find((x) => x.id === id);
        return p ? (p.name ?? p.email) : null;
      };

      // ── Metadados de coluna dos demais modulos ───────────────────────────
      // Sem eles o cliente deduz o tipo pelo valor e todo numero vira decimal
      // com separador de milhar — o ID do registro saia como "1.234,00".
      const LEAD_COLUMNS: ReportColumn[] = [
        { key: "ID", label: "ID", type: "integer", width: 7 },
        { key: "Nome", label: "Nome", type: "text", width: 22 },
        { key: "Sobrenome", label: "Sobrenome", type: "text", width: 20 },
        { key: "Empresa", label: "Empresa", type: "text", width: 34 },
        { key: "Cargo", label: "Cargo", type: "text", width: 20 },
        { key: "E-mail", label: "E-mail", type: "text", width: 30 },
        { key: "Telefone", label: "Telefone", type: "text", width: 17 },
        { key: "Cidade", label: "Cidade", type: "text", width: 18 },
        { key: "Estado", label: "Estado", type: "text", width: 12 },
        { key: "País", label: "País", type: "text", width: 12 },
        { key: "Categoria", label: "Categoria", type: "text", width: 16 },
        { key: "Status", label: "Status", type: "text", width: 14 },
        { key: "Origem", label: "Origem", type: "text", width: 16 },
        { key: "Responsável", label: "Responsável", type: "text", width: 20 },
        { key: "Criado por", label: "Criado por", type: "text", width: 20 },
        { key: "Criado em", label: "Criado em", type: "text", width: 17 },
        { key: "Arquivado", label: "Arquivado", type: "text", width: 11 },
      ];

      const leadRow = (lead: Awaited<ReturnType<typeof getLeads>>[number]): ReportRow => ({
        ID: lead.id,
        Nome: lead.name,
        Sobrenome: lead.lastName,
        Empresa: lead.company,
        Cargo: lead.position,
        "E-mail": lead.email,
        Telefone: lead.phone,
        Cidade: lead.city,
        Estado: lead.state,
        País: lead.country,
        Categoria: lead.category,
        Status: LEAD_STATUS_LABELS[lead.status] ?? lead.status,
        Origem: lead.source,
        Responsável: userName(lead.assignedTo),
        "Criado por": userName(lead.createdBy),
        "Criado em": reportDate(lead.createdAt),
        Arquivado: lead.archived ? "Sim" : "Não",
      });

      switch (input.module) {
        case "leads":
        case "clientes": {
          const [ativos, arquivados] = await Promise.all([
            getLeads({ archived: false }),
            getLeads({ archived: true }),
          ]);
          let all = [...ativos, ...arquivados].filter((l) => inPeriod(l.createdAt));
          if (input.module === "clientes") {
            all = all.filter((l) => l.status === "ganho");
          }
          all.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

          const byMonth = new Map<string, number>();
          for (const l of all) {
            const k = reportMonthKey(l.createdAt);
            byMonth.set(k, (byMonth.get(k) ?? 0) + 1);
          }
          const countLabel = input.module === "clientes" ? "Novos clientes" : "Novos leads";
          const resumo: ReportRow[] = Array.from(byMonth.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, count]) => ({ Mês: reportMonthLabel(k), [countLabel]: count }));
          resumo.push({ Mês: "Total", [countLabel]: all.length });

          return {
            sheets: [
              {
                name: input.module === "clientes" ? "Clientes" : "Leads",
                rows: all.map(leadRow),
                columns: LEAD_COLUMNS,
              },
              {
                name: "Resumo mensal",
                rows: resumo,
                columns: [
                  { key: "Mês", label: "Mês", type: "text", width: 18 },
                  { key: countLabel, label: countLabel, type: "integer", width: 16 },
                ],
              },
            ],
          };
        }

        case "projetos": {
          // Planilha de vendas: mesmo formato do documento oficial usado pela
          // diretoria — quadro-resumo no topo e a carteira quebrada em faixas
          // por etapa, com subtotal em cada uma. Datas e numeros saem como
          // valores de verdade (nao texto) para permitir ordenar, filtrar e
          // somar no Excel; os metadados de coluna dizem como formatar.
          const [deals, stages, ativos, arquivados] = await Promise.all([
            getDeals(),
            getPipelineStages(),
            getLeads({ archived: false }),
            getLeads({ archived: true }),
          ]);
          const siglaList = await listSiglas(true);
          const siglaById = new Map(siglaList.map((x) => [x.id, x.code] as const));
          const filtered = deals.filter((d) => inPeriod(d.createdAt));
          const ids = filtered.map((d) => d.id);
          const [dealProducts, steps] = await Promise.all([
            listProductsByDeals(ids),
            listStepsByDeals(ids),
          ]);

          const productsByDeal = new Map<number, string>();
          for (const p of dealProducts) {
            const label = p.quantity > 1 ? `${p.quantity}× ${p.name}` : p.name;
            const prev = productsByDeal.get(p.dealId);
            productsByDeal.set(p.dealId, prev ? `${prev}, ${label}` : label);
          }

          // Progresso do projeto = etapas concluidas / total, o mesmo calculo
          // do anel de progresso exibido no card do Kanban.
          const stepStats = new Map<number, { done: number; total: number }>();
          for (const st of steps) {
            const acc = stepStats.get(st.dealId) ?? { done: 0, total: 0 };
            acc.total += 1;
            if (st.completed) acc.done += 1;
            stepStats.set(st.dealId, acc);
          }
          const progressOf = (dealId: number) => {
            const st = stepStats.get(dealId);
            return st && st.total > 0 ? st.done / st.total : 0;
          };

          const leadById = new Map(
            [...ativos, ...arquivados].map((l) => [l.id, l] as const),
          );
          const stageNames = new Map(stages.map((s) => [s.id, s.name] as const));

          // Faixas na ordem do documento: primeiro o que ja fechou, por ultimo
          // o que nem entrou no funil. Ganhos e perdidos saem da etapa e viram
          // faixa propria, porque na tela eles tambem saem do quadro e viram aba.
          const abertos = filtered.filter((d) => d.status === "open");
          const ganhos = filtered.filter((d) => d.status === "won");
          const perdidos = filtered.filter((d) => d.status === "lost");
          const realocados = filtered.filter((d) => d.status === "reallocated");
          const stagesDesc = stages.slice().sort((a, b) => b.position - a.position);

          const buckets: { label: string; deals: typeof filtered }[] = [
            { label: "Finalizados", deals: ganhos },
            ...stagesDesc.map((st) => ({
              label: st.name,
              deals: abertos.filter((d) => d.stageId === st.id),
            })),
            { label: "Realocados", deals: realocados },
            { label: "Perdidos", deals: perdidos },
          ];

          const groups: ReportGroupDef[] = buckets.map((b) => {
            const band = reportBandFor(b.label);
            return { label: b.label, description: band.description, color: band.color };
          });

          const columns: ReportColumn[] = [
            { key: "Sigla", label: "Sigla", type: "text", width: 14 },
            { key: "Cliente / Órgão", label: "Cliente / Órgão", type: "text", width: 40 },
            { key: "Produtos e serviços", label: "Produtos e serviços", type: "text", width: 46 },
            { key: "Valor (R$)", label: "Valor (R$)", type: "currency", width: 17 },
            { key: "Etapa", label: "Etapa", type: "text", width: 19 },
            { key: "Status", label: "Status", type: "text", width: 14 },
            { key: "Responsável", label: "Responsável", type: "text", width: 20 },
            { key: "Progresso", label: "Progresso", type: "percent", width: 11 },
            { key: "Nº da proposta", label: "Nº da proposta", type: "text", width: 13 },
            { key: "Início do projeto", label: "Início do projeto", type: "date", width: 14 },
            { key: "Fechamento do projeto", label: "Fechamento do projeto", type: "date", width: 16 },
            { key: "Cadastrado em", label: "Cadastrado em", type: "date", width: 14 },
          ];

          /** Monta a linha de um projeto ja com a faixa a que ele pertence. */
          const toRow = (d: (typeof filtered)[number], grupo: string): ReportRow => {
            const lead = d.leadId ? leadById.get(d.leadId) : undefined;
            return {
              [META_KEYS.group]: grupo,
              Sigla: d.siglaId ? (siglaById.get(d.siglaId) ?? null) : null,
              // Cliente = empresa do lead; sem empresa cai para o titulo salvo.
              "Cliente / Órgão": lead?.company?.trim() || lead?.name || d.title,
              "Produtos e serviços": productsByDeal.get(d.id) ?? null,
              "Valor (R$)": Number(d.value ?? 0),
              // Projeto ganho ou perdido saiu do funil: a etapa em que ele
              // parou nao vale mais. Sem isso um projeto finalizado aparecia
              // como "Aguardando pagamento" dentro da faixa FINALIZADOS.
              Etapa:
                d.status === "open"
                  ? (stageNames.get(d.stageId) ?? null)
                  : (DEAL_STATUS_LABELS[d.status] ?? d.status),
              Status: DEAL_STATUS_LABELS[d.status] ?? d.status,
              Responsável: userName(d.assignedTo),
              // Fracao de 0 a 1 — o Excel aplica o formato de porcentagem.
              Progresso: progressOf(d.id),
              "Nº da proposta": d.proposalNumber,
              // `date` no banco chega como "YYYY-MM-DD"; vira Date no fuso
              // local para o Excel gravar exatamente o dia informado.
              "Início do projeto": dayToDate(d.startDate),
              "Fechamento do projeto": dayToDate(d.endDate),
              "Cadastrado em": d.createdAt,
            };
          };

          const rows: ReportRow[] = buckets.flatMap((b) =>
            b.deals
              .slice()
              .sort((a, z) => Number(z.value ?? 0) - Number(a.value ?? 0))
              .map((d) => toRow(d, b.label)),
          );

          // Quadro-resumo: uma linha por faixa, mais o total da carteira.
          const carteira = filtered.reduce((sum, d) => sum + Number(d.value ?? 0), 0);
          const resumoColumns: ReportColumn[] = [
            { key: "Etapa", label: "Etapa", type: "text", width: 40 },
            { key: "Descrição", label: "Descrição", type: "text", width: 46 },
            { key: "Projetos", label: "Projetos", type: "integer", width: 17 },
            { key: "Valor total (R$)", label: "Valor total (R$)", type: "currency", width: 19 },
            { key: "% da carteira", label: "% da carteira", type: "percent", width: 14 },
            { key: "Progresso médio", label: "Progresso médio", type: "percent", width: 20 },
          ];

          const resumoRows: ReportRow[] = buckets.map((b) => {
            const band = reportBandFor(b.label);
            const valor = b.deals.reduce((sum, d) => sum + Number(d.value ?? 0), 0);
            let done = 0;
            let totalSteps = 0;
            for (const d of b.deals) {
              const st = stepStats.get(d.id);
              if (!st) continue;
              done += st.done;
              totalSteps += st.total;
            }
            return {
              [META_KEYS.color]: band.color,
              Etapa: b.label,
              Descrição: band.description,
              Projetos: b.deals.length,
              "Valor total (R$)": valor,
              "% da carteira": carteira > 0 ? valor / carteira : 0,
              "Progresso médio": totalSteps > 0 ? done / totalSteps : 0,
            };
          });

          const geral = filtered.reduce(
            (acc, d) => {
              const st = stepStats.get(d.id);
              if (st) {
                acc.done += st.done;
                acc.total += st.total;
              }
              return acc;
            },
            { done: 0, total: 0 },
          );
          resumoRows.push({
            [META_KEYS.total]: true,
            Etapa: "TOTAL",
            Descrição: "Carteira completa",
            Projetos: filtered.length,
            "Valor total (R$)": carteira,
            "% da carteira": carteira > 0 ? 1 : 0,
            "Progresso médio": geral.total > 0 ? geral.done / geral.total : 0,
          });

          return {
            sheets: [
              {
                name: "Planilha de Projetos",
                rows,
                columns,
                groupBy: { key: META_KEYS.group, groups },
                summary: {
                  title: "RESUMO POR ETAPA",
                  columns: resumoColumns,
                  rows: resumoRows,
                },
              },
            ],
          };
        }

        case "tarefas": {
          const [tasks, deals, ativos, arquivados] = await Promise.all([
            getTasks({}),
            getDeals(),
            getLeads({ archived: false }),
            getLeads({ archived: true }),
          ]);
          const dealTitles = new Map(deals.map((d) => [d.id, d.title] as const));
          const leadNames = new Map(
            [...ativos, ...arquivados].map((l) => [l.id, l.name] as const),
          );
          const rows: ReportRow[] = tasks
            .filter((t) => inPeriod(t.createdAt))
            .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
            .map((t) => ({
              ID: t.id,
              Título: t.title,
              Status: TASK_STATUS_LABELS[t.status] ?? t.status,
              Prioridade: TASK_PRIORITY_LABELS[t.priority] ?? t.priority,
              Prazo: reportDate(t.dueDate),
              Projeto: t.dealId ? (dealTitles.get(t.dealId) ?? null) : null,
              Lead: t.leadId ? (leadNames.get(t.leadId) ?? null) : null,
              Responsável: userName(t.assignedTo),
              "Criado por": userName(t.createdBy),
              "Criado em": reportDate(t.createdAt),
            }));
          return {
            sheets: [
              {
                name: "Tarefas",
                rows,
                columns: [
                  { key: "ID", label: "ID", type: "integer", width: 7 },
                  { key: "Título", label: "Título", type: "text", width: 38 },
                  { key: "Status", label: "Status", type: "text", width: 16 },
                  { key: "Prioridade", label: "Prioridade", type: "text", width: 13 },
                  { key: "Prazo", label: "Prazo", type: "text", width: 17 },
                  { key: "Projeto", label: "Projeto", type: "text", width: 34 },
                  { key: "Lead", label: "Lead", type: "text", width: 24 },
                  { key: "Responsável", label: "Responsável", type: "text", width: 20 },
                  { key: "Criado por", label: "Criado por", type: "text", width: 20 },
                  { key: "Criado em", label: "Criado em", type: "text", width: 17 },
                ],
              },
            ],
          };
        }

        case "produtos": {
          const products = await listProducts({ includeInactive: true });
          const rows: ReportRow[] = products
            .filter((p) => inPeriod(p.createdAt))
            .map((p) => ({
              ID: p.id,
              Nome: p.name,
              Categoria: productCategoryLabel(p.category),
              Ativo: p.active ? "Sim" : "Não",
              "Criado em": reportDate(p.createdAt),
            }));
          return {
            sheets: [
              {
                name: "Produtos",
                rows,
                columns: [
                  { key: "ID", label: "ID", type: "integer", width: 7 },
                  { key: "Nome", label: "Nome", type: "text", width: 44 },
                  { key: "Categoria", label: "Categoria", type: "text", width: 18 },
                  { key: "Ativo", label: "Ativo", type: "text", width: 10 },
                  { key: "Criado em", label: "Criado em", type: "text", width: 17 },
                ],
              },
            ],
          };
        }

        case "faturamento": {
          const won = await getDeals({ status: "won" });
          // Data de referência do faturamento: quando o projeto foi ganho.
          const dated = won
            .map((d) => ({ deal: d, date: d.closedAt ?? d.updatedAt }))
            .filter(({ date }) => inPeriod(date))
            .sort((a, b) => a.date.getTime() - b.date.getTime());

          const byMonth = new Map<string, { count: number; total: number }>();
          for (const { deal, date } of dated) {
            const k = reportMonthKey(date);
            const acc = byMonth.get(k) ?? { count: 0, total: 0 };
            acc.count += 1;
            acc.total += Number(deal.value ?? 0);
            byMonth.set(k, acc);
          }
          const resumo: ReportRow[] = Array.from(byMonth.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([k, { count, total }]) => ({
              Mês: reportMonthLabel(k),
              "Projetos ganhos": count,
              "Faturamento (R$)": total,
            }));
          resumo.push({
            Mês: "Total",
            "Projetos ganhos": dated.length,
            "Faturamento (R$)": dated.reduce(
              (sum, { deal }) => sum + Number(deal.value ?? 0),
              0,
            ),
          });

          const detalhes: ReportRow[] = dated.map(({ deal, date }) => ({
            ID: deal.id,
            "Nº da proposta": deal.proposalNumber,
            Título: deal.title,
            "Valor (R$)": Number(deal.value ?? 0),
            Responsável: userName(deal.assignedTo),
            "Ganho em": reportDate(date),
          }));

          return {
            sheets: [
              {
                name: "Resumo mensal",
                rows: resumo,
                columns: [
                  { key: "Mês", label: "Mês", type: "text", width: 18 },
                  { key: "Projetos ganhos", label: "Projetos ganhos", type: "integer", width: 16 },
                  { key: "Faturamento (R$)", label: "Faturamento (R$)", type: "currency", width: 20 },
                ],
              },
              {
                name: "Projetos ganhos",
                rows: detalhes,
                columns: [
                  { key: "ID", label: "ID", type: "integer", width: 7 },
                  { key: "Nº da proposta", label: "Nº da proposta", type: "text", width: 14 },
                  { key: "Título", label: "Título", type: "text", width: 44 },
                  { key: "Valor (R$)", label: "Valor (R$)", type: "currency", width: 18 },
                  { key: "Responsável", label: "Responsável", type: "text", width: 20 },
                  { key: "Ganho em", label: "Ganho em", type: "text", width: 17 },
                ],
              },
            ],
          };
        }
      }
    }),
});

// ─── App Router ──────────────────────────────────────────────────────────────

export const appRouter = router({
  system: systemRouter,
  auth: authRouter,
  users: usersRouter,
  notifications: notificationsRouter,
  leads: leadsRouter,
  pipeline: pipelineRouter,
  deals: dealsRouter,
  products: productsRouter,
  dealNotes: dealNotesRouter,
  dealSteps: dealStepsRouter,
  stageTemplates: stageTemplatesRouter,
  siglas: siglasRouter,
  attachments: attachmentsRouter,
  interactions: interactionsRouter,
  tasks: tasksRouter,
  taskComments: taskCommentsRouter,
  taskHistory: taskHistoryRouter,
  team: teamRouter,
  dashboard: dashboardRouter,
  reports: reportsRouter,
});

export type AppRouter = typeof appRouter;

// Expor o tipo de papel para o cliente
export { masterProcedure };
