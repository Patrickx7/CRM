-- ============================================================================
-- Legacy CRM — Schema completo (snapshot consolidado)
-- ============================================================================
--
-- Como usar (em um Supabase novo, banco vazio):
--   1. Crie o projeto no Supabase (Região: South America São Paulo / sa-east-1).
--   2. Painel → SQL Editor → New query.
--   3. Cole TODO este arquivo e clique em Run.
--   4. Confira no painel: Database → Tables (12 tabelas) e Database →
--      Replication (10 tabelas marcadas na publication 'supabase_realtime').
--
-- O arquivo é idempotente: pode rodar mais de uma vez sem erro (usa
-- IF NOT EXISTS em tudo que cria, e CHECKs antes de adicionar FKs/publication).
--
-- Não cria usuários nem dados — só estrutura. Depois rode no projeto:
--   pnpm tsx scripts/init-storage.ts   (cria bucket privado 'uploads')
--   pnpm seed                          (cria Master e 4 etapas padrão)
-- ============================================================================


-- ─── 1. Enums ──────────────────────────────────────────────────────────────
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE user_role AS ENUM ('master', 'admin', 'user');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'lead_status') THEN
    CREATE TYPE lead_status AS ENUM ('novo', 'contactado', 'qualificado', 'ganho', 'perdido');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'deal_status') THEN
    CREATE TYPE deal_status AS ENUM ('open', 'won', 'lost', 'reallocated');
  END IF;
  -- Banco antigo (criado antes de 'reallocated'): adiciona o valor que falta.
  -- 'realocado' = projeto que saiu daqui mas nao morreu; e desfecho proprio,
  -- separado de 'lost', para nao contar como derrota na taxa de conversao.
  ALTER TYPE deal_status ADD VALUE IF NOT EXISTS 'reallocated';
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'interaction_type') THEN
    CREATE TYPE interaction_type AS ENUM ('chamada', 'email', 'reuniao', 'nota');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'task_status') THEN
    CREATE TYPE task_status AS ENUM ('pendente', 'em_andamento', 'aguardando', 'concluida');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'task_priority') THEN
    CREATE TYPE task_priority AS ENUM ('baixa', 'media', 'alta', 'urgente');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_type') THEN
    CREATE TYPE notification_type AS ENUM ('task_assigned', 'task_due_soon', 'info');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'product_category') THEN
    CREATE TYPE product_category AS ENUM ('software', 'licenca', 'curso', 'ferramenta', 'servico');
  END IF;
  -- Banco antigo (criado antes de 'servico'): adiciona o valor que falta.
  ALTER TYPE product_category ADD VALUE IF NOT EXISTS 'servico';
END
$$;


-- ─── 2. Tabelas ────────────────────────────────────────────────────────────

-- 2.1 profiles  (id casa com auth.users.id)
CREATE TABLE IF NOT EXISTS profiles (
  id                    uuid PRIMARY KEY,
  email                 varchar(320) NOT NULL,
  name                  text,
  role                  user_role NOT NULL DEFAULT 'user',
  active                boolean NOT NULL DEFAULT true,
  can_manage_products   boolean NOT NULL DEFAULT false,
  force_weekly_relogin  boolean NOT NULL DEFAULT false,
  created_at            timestamptz NOT NULL DEFAULT now(),
  updated_at            timestamptz NOT NULL DEFAULT now()
);
-- Coluna force_weekly_relogin adicionada depois do CREATE original — idempotente.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS force_weekly_relogin boolean NOT NULL DEFAULT false;

-- 2.2 audit_log
CREATE TABLE IF NOT EXISTS audit_log (
  id            serial PRIMARY KEY,
  actor_id      uuid,
  action        varchar(64) NOT NULL,
  target_type   varchar(64),
  target_id     varchar(64),
  details       text,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- 2.3 pipeline_stages
CREATE TABLE IF NOT EXISTS pipeline_stages (
  id          serial PRIMARY KEY,
  name        varchar(100) NOT NULL,
  position    integer NOT NULL DEFAULT 0,
  color       varchar(32) DEFAULT '#6366f1',
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 2.4 leads
CREATE TABLE IF NOT EXISTS leads (
  id                   serial PRIMARY KEY,
  name                 varchar(200) NOT NULL,
  last_name            varchar(200),
  badge_name           varchar(200),
  position             varchar(200),
  email                varchar(320),
  phone                varchar(50),
  company              varchar(200),
  address              varchar(300),
  address_number       varchar(50),
  address_complement   varchar(200),
  neighborhood         varchar(150),
  zip_code             varchar(30),
  city                 varchar(150),
  state                varchar(100),
  country              varchar(100),
  category             varchar(100),
  status               lead_status NOT NULL DEFAULT 'novo',
  source               varchar(200),
  notes                text,
  archived             boolean NOT NULL DEFAULT false,
  assigned_to          uuid,
  created_by           uuid NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);

-- 2.5 deals  (FKs adicionadas na Seção 4)
CREATE TABLE IF NOT EXISTS deals (
  id           serial PRIMARY KEY,
  title        varchar(200) NOT NULL,
  proposal_number varchar(50),
  icon_url     varchar(500),
  value        decimal(15,2) DEFAULT 0,
  probability  integer DEFAULT 0,
  stage_id     integer NOT NULL,
  lead_id      integer,
  assigned_to  uuid,
  created_by   uuid NOT NULL,
  sigla_id     integer,
  start_date   date,
  end_date     date,
  closed_at    timestamptz,
  status       deal_status NOT NULL DEFAULT 'open',
  notes        text,
  position     integer NOT NULL DEFAULT 0,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

-- Datas informadas no cadastro do projeto (previsao/realizado). Aditivas: bancos
-- antigos ganham as colunas vazias, e o app trata null como "nao informado".
ALTER TABLE deals ADD COLUMN IF NOT EXISTS sigla_id integer;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS start_date date;
ALTER TABLE deals ADD COLUMN IF NOT EXISTS end_date date;

-- 2.6 interactions
CREATE TABLE IF NOT EXISTS interactions (
  id            serial PRIMARY KEY,
  lead_id       integer NOT NULL,
  deal_id       integer,
  type          interaction_type NOT NULL,
  subject       varchar(300),
  body          text,
  occurred_at   timestamptz NOT NULL DEFAULT now(),
  created_by    uuid NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- 2.7 tasks
CREATE TABLE IF NOT EXISTS tasks (
  id            serial PRIMARY KEY,
  title         varchar(300) NOT NULL,
  description   text,
  due_date      timestamptz,
  status        task_status NOT NULL DEFAULT 'pendente',
  priority      task_priority NOT NULL DEFAULT 'media',
  attachments   jsonb NOT NULL DEFAULT '[]'::jsonb,
  completed     boolean NOT NULL DEFAULT false,
  lead_id       integer,
  deal_id       integer,
  assigned_to   uuid,
  created_by    uuid NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
-- Lixeira: excluir só marca deleted_at; o cron diário apaga de vez após 10 dias.
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
ALTER TABLE tasks ADD COLUMN IF NOT EXISTS deleted_by uuid;
CREATE INDEX IF NOT EXISTS tasks_deleted_at_idx ON tasks (deleted_at) WHERE deleted_at IS NOT NULL;

-- 2.8 task_comments
CREATE TABLE IF NOT EXISTS task_comments (
  id            serial PRIMARY KEY,
  task_id       integer NOT NULL,
  body          text NOT NULL,
  attachments   jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by    uuid NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- 2.9 task_history
CREATE TABLE IF NOT EXISTS task_history (
  id          serial PRIMARY KEY,
  task_id     integer NOT NULL,
  actor_id    uuid,
  event       varchar(64) NOT NULL,
  payload     jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- 2.9b task_views ("visto por" do feed de tarefas — confirmação de leitura)
CREATE TABLE IF NOT EXISTS task_views (
  task_id    integer NOT NULL,
  user_id    uuid NOT NULL,
  viewed_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (task_id, user_id)
);

-- 2.9c task_assignees (responsáveis N:N — uma tarefa pode ter vários)
CREATE TABLE IF NOT EXISTS task_assignees (
  task_id     integer NOT NULL,
  user_id     uuid NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (task_id, user_id)
);

-- 2.10 notifications
CREATE TABLE IF NOT EXISTS notifications (
  id            serial PRIMARY KEY,
  recipient_id  uuid NOT NULL,
  type          notification_type NOT NULL,
  title         varchar(200) NOT NULL,
  body          text,
  link          varchar(500),
  read_at       timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- 2.11 deal_notes
CREATE TABLE IF NOT EXISTS deal_notes (
  id            serial PRIMARY KEY,
  deal_id       integer NOT NULL,
  body          text NOT NULL,
  attachments   jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_by    uuid NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);

-- 2.11b stage_templates — catálogo global de etapas (selecionáveis nos projetos)
CREATE TABLE IF NOT EXISTS stage_templates (
  id            serial PRIMARY KEY,
  name          varchar(200) NOT NULL,
  position      integer NOT NULL DEFAULT 0,
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- 2.11c siglas — catálogo global de siglas dos projetos (ex.: MPPE, PCRO)
CREATE TABLE IF NOT EXISTS siglas (
  id            serial PRIMARY KEY,
  code          varchar(30) NOT NULL,
  description   varchar(200),
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Sigla e case-insensitive: MPPE e mppe sao a mesma coisa.
CREATE UNIQUE INDEX IF NOT EXISTS siglas_code_unique ON siglas (upper(code));

-- 2.12 deal_steps
CREATE TABLE IF NOT EXISTS deal_steps (
  id            serial PRIMARY KEY,
  deal_id       integer NOT NULL,
  title         varchar(300) NOT NULL,
  completed     boolean NOT NULL DEFAULT false,
  position      integer NOT NULL DEFAULT 0,
  template_id   integer,
  created_by    uuid NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
-- Coluna template_id adicionada depois do CREATE original — idempotente.
ALTER TABLE deal_steps ADD COLUMN IF NOT EXISTS template_id integer;

-- 2.13 products — catálogo de produtos (selecionáveis nos projetos)
CREATE TABLE IF NOT EXISTS products (
  id            serial PRIMARY KEY,
  name          varchar(150) NOT NULL,
  category      product_category,
  price         numeric(15,2),
  active        boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
-- Coluna price adicionada depois do CREATE original — idempotente.
-- Nullable de proposito: produtos sem preco somam 0 no total do projeto.
ALTER TABLE products ADD COLUMN IF NOT EXISTS price numeric(15,2);

-- 2.14 deal_products — junção N:N projeto ↔ produto
CREATE TABLE IF NOT EXISTS deal_products (
  deal_id       integer NOT NULL REFERENCES deals(id) ON DELETE CASCADE,
  product_id    integer NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
  quantity      integer NOT NULL DEFAULT 1,
  PRIMARY KEY (deal_id, product_id)
);


-- ─── 3. Índices ────────────────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS task_comments_task_id_idx
  ON task_comments (task_id);

CREATE INDEX IF NOT EXISTS task_history_task_id_idx
  ON task_history (task_id);

CREATE INDEX IF NOT EXISTS deal_steps_deal_id_idx
  ON deal_steps (deal_id, position);

CREATE INDEX IF NOT EXISTS deal_products_product_id_idx
  ON deal_products (product_id);


-- ─── 4. Foreign keys ───────────────────────────────────────────────────────
-- Adicionadas em DO blocks separados pra serem idempotentes (não dá pra usar
-- IF NOT EXISTS direto em ADD CONSTRAINT no Postgres).

DO $$
BEGIN
  -- 4.1 deals.stage_id → pipeline_stages.id  (RESTRICT)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deals_stage_id_fk') THEN
    ALTER TABLE deals
      ADD CONSTRAINT deals_stage_id_fk
      FOREIGN KEY (stage_id) REFERENCES pipeline_stages(id)
      ON DELETE RESTRICT;
  END IF;

  -- 4.2 deals.lead_id → leads.id  (SET NULL)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deals_lead_id_fk') THEN
    ALTER TABLE deals
      ADD CONSTRAINT deals_lead_id_fk
      FOREIGN KEY (lead_id) REFERENCES leads(id)
      ON DELETE SET NULL;
  END IF;

  -- 4.3 deal_notes.deal_id → deals.id  (CASCADE)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deal_notes_deal_id_fk') THEN
    ALTER TABLE deal_notes
      ADD CONSTRAINT deal_notes_deal_id_fk
      FOREIGN KEY (deal_id) REFERENCES deals(id)
      ON DELETE CASCADE;
  END IF;

  -- 4.4 deal_steps.deal_id → deals.id  (CASCADE)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deal_steps_deal_id_fk') THEN
    ALTER TABLE deal_steps
      ADD CONSTRAINT deal_steps_deal_id_fk
      FOREIGN KEY (deal_id) REFERENCES deals(id)
      ON DELETE CASCADE;
  END IF;

  -- 4.5 tasks.deal_id → deals.id  (SET NULL)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tasks_deal_id_fk') THEN
    ALTER TABLE tasks
      ADD CONSTRAINT tasks_deal_id_fk
      FOREIGN KEY (deal_id) REFERENCES deals(id)
      ON DELETE SET NULL;
  END IF;

  -- 4.6 tasks.lead_id → leads.id  (SET NULL)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tasks_lead_id_fk') THEN
    ALTER TABLE tasks
      ADD CONSTRAINT tasks_lead_id_fk
      FOREIGN KEY (lead_id) REFERENCES leads(id)
      ON DELETE SET NULL;
  END IF;

  -- 4.7 task_comments.task_id → tasks.id  (CASCADE)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_comments_task_id_fk') THEN
    ALTER TABLE task_comments
      ADD CONSTRAINT task_comments_task_id_fk
      FOREIGN KEY (task_id) REFERENCES tasks(id)
      ON DELETE CASCADE;
  END IF;

  -- 4.8 task_history.task_id → tasks.id  (CASCADE)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_history_task_id_fk') THEN
    ALTER TABLE task_history
      ADD CONSTRAINT task_history_task_id_fk
      FOREIGN KEY (task_id) REFERENCES tasks(id)
      ON DELETE CASCADE;
  END IF;

  -- 4.8b task_views.task_id → tasks.id  (CASCADE)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_views_task_id_fk') THEN
    ALTER TABLE task_views
      ADD CONSTRAINT task_views_task_id_fk
      FOREIGN KEY (task_id) REFERENCES tasks(id)
      ON DELETE CASCADE;
  END IF;

  -- 4.8c task_assignees.task_id → tasks.id  (CASCADE)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_assignees_task_id_fk') THEN
    ALTER TABLE task_assignees
      ADD CONSTRAINT task_assignees_task_id_fk
      FOREIGN KEY (task_id) REFERENCES tasks(id)
      ON DELETE CASCADE;
  END IF;

  -- 4.2b deals.sigla_id → siglas.id  (SET NULL)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deals_sigla_id_fk') THEN
    ALTER TABLE deals
      ADD CONSTRAINT deals_sigla_id_fk
      FOREIGN KEY (sigla_id) REFERENCES siglas(id)
      ON DELETE SET NULL;
  END IF;

  -- 4.4b deal_steps.template_id → stage_templates.id  (SET NULL)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'deal_steps_template_id_fk') THEN
    ALTER TABLE deal_steps
      ADD CONSTRAINT deal_steps_template_id_fk
      FOREIGN KEY (template_id) REFERENCES stage_templates(id)
      ON DELETE SET NULL;
  END IF;

  -- 4.9 interactions.lead_id → leads.id  (CASCADE)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'interactions_lead_id_fk') THEN
    ALTER TABLE interactions
      ADD CONSTRAINT interactions_lead_id_fk
      FOREIGN KEY (lead_id) REFERENCES leads(id)
      ON DELETE CASCADE;
  END IF;

  -- 4.10 interactions.deal_id → deals.id  (SET NULL)
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'interactions_deal_id_fk') THEN
    ALTER TABLE interactions
      ADD CONSTRAINT interactions_deal_id_fk
      FOREIGN KEY (deal_id) REFERENCES deals(id)
      ON DELETE SET NULL;
  END IF;
END
$$;


-- ─── 5. Supabase Realtime (publication) ───────────────────────────────────
-- Cada ADD TABLE só roda se a tabela ainda não estiver registrada — o ALTER
-- não tem IF NOT EXISTS nativo, então fazemos checagem prévia em DO block.

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'tasks',
    'task_comments',
    'task_history',
    'task_views',
    'task_assignees',
    'deals',
    'deal_notes',
    'deal_steps',
    'stage_templates',
    'siglas',
    'leads',
    'pipeline_stages',
    'notifications',
    'interactions',
    'products',
    'deal_products'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE %I', t);
    END IF;
  END LOOP;
END
$$;


-- ─── Fim. ──────────────────────────────────────────────────────────────────
-- Próximos passos no novo ambiente:
--   1. Rode migrations/security-rls.sql  -- TRANCA o acesso REST público (RLS).
--   2. Configure .env com VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY,
--      SUPABASE_SERVICE_ROLE_KEY, DATABASE_URL, MASTER_EMAIL, MASTER_PASSWORD.
--   3. pnpm install
--   4. pnpm tsx scripts/init-storage.ts   -- cria bucket privado 'uploads'
--   5. pnpm seed                          -- cria Master + etapas padrão
--   6. pnpm dev                           -- testa local
--   7. Conecta no Vercel pra deploy.
