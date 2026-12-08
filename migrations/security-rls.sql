-- ============================================================================
-- Legacy CRM — Lockdown de segurança (Row Level Security)
-- ============================================================================
--
-- POR QUE ESTE ARQUIVO EXISTE
-- O Supabase expõe uma API REST pública (https://<projeto>.supabase.co/rest/v1)
-- que aceita a *anon key* — e essa chave fica visível no bundle do navegador
-- (é assim por design). Sem RLS, qualquer pessoa com a anon key consegue ler
-- e escrever TODAS as tabelas direto pela REST, sem passar pelo login do app.
--
-- Este script fecha essa porta. A aplicação NÃO usa a REST pública: todo dado
-- passa por tRPC no servidor, que conecta como `postgres` (dono das tabelas) e
-- usa a `service_role` — ambos IGNORAM RLS. Logo, habilitar RLS não quebra o
-- app; só bloqueia o acesso externo indevido.
--
-- POLÍTICA ADOTADA
--   • anon (visitante não logado) ............ ZERO acesso a qualquer tabela.
--   • authenticated (staff logado) ........... apenas SELECT (leitura) nas 10
--       tabelas que usam Supabase Realtime — necessário porque o Realtime
--       filtra os eventos pela policy de SELECT do usuário. NENHUMA escrita
--       via REST (INSERT/UPDATE/DELETE só pelo servidor).
--   • profiles e audit_log ................... TRANCADAS por completo (sem
--       policy). O navegador nunca as lê pela REST — ficam no nível máximo.
--   • postgres / service_role (servidor) ..... acesso total (bypass de RLS).
--
-- COMO USAR
--   1. Rode PRIMEIRO o migrations/full-schema.sql (cria as tabelas).
--   2. Painel Supabase → SQL Editor → New query → cole TODO este arquivo → Run.
--   3. Confira em Database → Tables: cada tabela deve aparecer com "RLS enabled".
--
-- Idempotente: pode rodar mais de uma vez sem erro.
-- ============================================================================


-- ─── 1. Habilita RLS em TODAS as tabelas ───────────────────────────────────
-- ENABLE ROW LEVEL SECURITY é idempotente. Com RLS ligado e sem policy
-- permissiva, os papéis anon/authenticated não enxergam nada via REST.

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles',
    'audit_log',
    'pipeline_stages',
    'leads',
    'deals',
    'interactions',
    'tasks',
    'task_comments',
    'task_history',
    'task_views',
    'task_assignees',
    'notifications',
    'deal_notes',
    'deal_steps',
    'stage_templates',
    'siglas',
    'products',
    'deal_products'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END
$$;


-- ─── 2. Defesa em profundidade: revoga grants da REST para anon ────────────
-- Mesmo com RLS, é boa prática remover os privilégios que o PostgREST usaria.
-- O anon não deve ter NENHUM acesso. O authenticated mantém só SELECT (a
-- escrita fica 100% no servidor). O service_role não é tocado (bypass).

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'profiles', 'audit_log', 'pipeline_stages', 'leads', 'deals',
    'interactions', 'tasks', 'task_comments', 'task_history', 'task_views',
    'task_assignees', 'notifications', 'deal_notes', 'deal_steps',
    'stage_templates', 'siglas', 'products', 'deal_products'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON public.%I FROM anon', t);
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.%I FROM authenticated', t);
  END LOOP;
END
$$;


-- ─── 3. Policy de leitura p/ authenticated nas tabelas do Realtime ─────────
-- O Supabase Realtime (postgres_changes) só entrega um evento ao cliente se a
-- policy de SELECT daquele papel permitir ver a linha. Sem isto, a atualização
-- em tempo real entre clientes para de funcionar. Liberamos SELECT (USING true)
-- SOMENTE para usuários logados (TO authenticated) — anon continua sem acesso.
--
-- profiles e audit_log NÃO entram aqui de propósito: não usam Realtime e
-- guardam dados sensíveis (e-mails, papéis, auditoria). Ficam trancadas.

DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'pipeline_stages',
    'leads',
    'deals',
    'interactions',
    'tasks',
    'task_comments',
    'task_history',
    'task_views',
    'task_assignees',
    'deal_notes',
    'deal_steps',
    'stage_templates',
    'siglas',
    'products',
    'deal_products'
  ]
  LOOP
    -- DROP + CREATE para ser idempotente (CREATE POLICY não tem IF NOT EXISTS).
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON public.%I',
      t || '_authenticated_select', t
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (true)',
      t || '_authenticated_select', t
    );
    -- Garante o privilégio de SELECT (o REVOKE acima não removeu, mas reforça).
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated', t);
  END LOOP;
END
$$;


-- ─── 3b. notifications: cada um vê apenas as próprias ──────────────────────
-- Esta tabela NÃO pode usar `USING (true)` como as demais. O tRPC já filtra
-- por destinatário (listNotifications), mas a REST do PostgREST não passa pelo
-- tRPC: com a policy aberta, qualquer usuário logado lia as notificações de
-- TODOS via GET /rest/v1/notifications — incluindo os avisos de "esqueci a
-- senha", que revelam quem pediu redefinição.
--
-- `auth.uid()` devolve o id do usuário dono do JWT, então o Realtime continua
-- entregando os eventos das notificações dele (que é o único caso de uso).

DROP POLICY IF EXISTS notifications_authenticated_select ON public.notifications;
CREATE POLICY notifications_authenticated_select ON public.notifications
  FOR SELECT TO authenticated
  USING (recipient_id = auth.uid());
GRANT SELECT ON public.notifications TO authenticated;


-- ─── Hardening da função rls_auto_enable() ─────────────────────────────────
-- A função/event-trigger `rls_auto_enable` (liga RLS automaticamente em novas
-- tabelas do schema public) é SECURITY DEFINER. Por padrão o privilégio de
-- EXECUTE fica com PUBLIC, o que o Security Advisor do Supabase sinaliza
-- ("Public/Signed-In Users Can Execute SECURITY DEFINER Function"). Na prática
-- funções de event trigger NÃO podem ser chamadas diretamente, então o risco
-- é nulo — mas revogamos o EXECUTE para limpar o aviso. O event trigger
-- continua disparando normalmente (independe deste privilégio).
-- Guard: só revoga se a função existir, pra não quebrar em bancos sem ela.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_proc WHERE proname = 'rls_auto_enable'
      AND pronamespace = 'public'::regnamespace
  ) THEN
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC;
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM anon;
    REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM authenticated;
  END IF;
END
$$;


-- ─── Fim. ──────────────────────────────────────────────────────────────────
-- Verificação rápida (opcional) — todas devem retornar rowsecurity = true:
--   SELECT relname, relrowsecurity
--   FROM pg_class
--   WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
--   ORDER BY relname;
