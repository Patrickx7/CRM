# Legacy CRM — Contexto

Responder sempre em **PT-BR**.

## Projeto

CRM corporativo: leads, pipeline/kanban, projetos (deals), tarefas, equipe, usuários, catálogo de produtos.

- Produção: https://legacycrm.vercel.app — deploy automático a cada push em `master` (Vercel Pro).
- Repo privado: https://github.com/legacycrmsistema/Legacy-v2-main (conta `legacycrmsistema`). `gh` CLI não instalado.

## Stack

- Frontend: React 19 + Vite + TypeScript, Tailwind v4, shadcn/ui, wouter, TanStack Query + tRPC v11.
- Backend: Express + tRPC v11, Drizzle ORM (postgres-js), Node v24.
- Supabase Pro (Postgres + Auth + Storage + Realtime), ref `ycgdxjsuffhrammoapis`, região São Paulo.
- Pacotes: `corepack pnpm <cmd>` sempre (pnpm não está no PATH).

## Comandos

- `corepack pnpm dev` — porta 3000; **sem hot-reload do backend** (mudou `server/` → reiniciar).
- `corepack pnpm check` — tsc; `corepack pnpm test` — vitest (não carrega `.env`, ver Gotchas).
- `corepack pnpm apply:email-templates` — aplica templates de e-mail no Supabase.
- `corepack pnpm seed` — cria conta Master.
- `corepack pnpm db:push` — **QUEBRADO** (bug drizzle-kit). Nunca usar; ver "Banco".

## Arquivos-chave

```
drizzle/schema.ts                # schema Drizzle (tipos)
migrations/full-schema.sql       # DDL canônica idempotente (fonte da verdade)
migrations/security-rls.sql      # RLS/grants/policies (rodar após full-schema)
server/routers.ts                # routers tRPC (arquivo central)
server/db.ts                     # acesso ao banco
server/_core/trpc.ts             # procedures: public/protected/admin/master/productManager
server/_core/context.ts          # resolve ctx.user do JWT (exige active=true)
server/_core/supabase.ts         # client admin (service_role)
client/src/App.tsx               # rotas + guards (AdminOnly, ProductAccess, RequireProfile)
client/src/_core/hooks/useAuth.ts        # perfil/permissões (trpc.auth.me)
client/src/lib/authStore.ts              # Supabase Auth + useAuthState
client/src/lib/useRealtimeApp.tsx        # assinaturas Realtime
client/src/components/DashboardLayout.tsx # shell + sidebar (menuSections)
client/src/pages/                # uma página por rota
shared/passwordPolicy.ts         # política de senha (client + server)
shared/productCategories.ts      # categorias de produto
supabase/email-templates/        # recovery.html, invite.html (PT-BR)
```

## Auth e papéis

- Supabase Auth. Papéis: `master`, `admin`, `user`. Conta Master protegida (só via seed; em prod: `legacy.crm.sistema@gmail.com`).
- `productManagerProcedure` = admin/master OU `profiles.can_manage_products=true` (pode criar/editar/desativar produtos; excluir é só admin/master e bloqueia se em uso).
- Novo usuário: `users.create` sem senha → convite por e-mail → `/definir-senha`; flag `must_set_password` em `app_metadata` bloqueia o app até definir.
- "Esqueci senha": notifica master+admins in-app (rate-limit); admin envia o link de reset pela tela Usuários.
- Config de Auth via Management API (`SUPABASE_ACCESS_TOKEN` no `.env`, PATCH parcial). Sem SMTP próprio (remetente Supabase embutido).

## RLS (migrations/security-rls.sql)

- `anon`: zero acesso. `authenticated`: só SELECT nas tabelas do Realtime. Escrita só pelo servidor (service_role/postgres direto). `profiles` e `audit_log` totalmente trancadas.
- Event-trigger `ensure_rls` liga RLS em tabelas novas automaticamente.

## Banco — como alterar schema

1. Editar `drizzle/schema.ts` **e** `migrations/full-schema.sql` (sempre idempotente: IF NOT EXISTS / enum guarded).
2. Aplicar via SQL direto (script `tsx` com client `postgres` lendo `DATABASE_URL`). **Atenção: `DATABASE_URL` é o Supabase de PRODUÇÃO** — não há banco local.
3. Tabela nova: adicionar aos arrays de `security-rls.sql`, à publicação Realtime e a `useRealtimeApp.tsx`.
4. Mudanças aditivas são seguras (app ignora até o deploy).

Tabelas: `profiles, audit_log, pipeline_stages, stage_templates, leads, deals, interactions, tasks, task_assignees, task_comments, task_history, task_views, notifications, deal_notes, deal_steps, products, deal_products`.

## Regras obrigatórias

- **Não use o navegador para testar. Após alterações, peça para o usuário testar manualmente e aguarde o retorno.**
- Antes de commitar: `corepack pnpm check` + `corepack pnpm test` verdes.
- Commits em PT-BR **sem acentos**, terminando com `Co-Authored-By: Claude <noreply@anthropic.com>`; multi-linha via `git commit -F <arquivo>`.
- **Push em `master` só com aprovação explícita do usuário** (dispara deploy).
- Scripts temporários em `scripts/tmp-*.ts` — apagar após uso; limpar dados de teste do banco.
- Aviso "Auth OTP Long Expiry" no Security Advisor é intencional (link 24h) — não corrigir.

## Regras de domínio

- `deals.title` é derivado no servidor dos produtos (`items: [{productId, quantity}]`, ex. `2× Nome`); projetos antigos mantêm o title salvo.
- Categorias de produto fixas (enum `product_category`): `software, licenca, curso, ferramenta` — obrigatória ao criar; null = "Sem categoria".
- Criar produto notifica todos os usuários ativos exceto o criador (`type: "info"`).
- Notificações: types `task_assigned, task_due_soon, info`; sino com contador via Realtime.
- Endpoints `.get` retornam `null`, nunca `undefined` (React Query rejeita undefined).

## Gotchas (Windows)

- `corepack pnpm test` sem `.env` falha. Carregar antes:
  ```powershell
  Get-Content .env | ForEach-Object { if ($_ -match '^\s*([^#=\s][^=]*)=(.*)$') { [Environment]::SetEnvironmentVariable($matches[1].Trim(), $matches[2].Trim().Trim('"'), 'Process') } }; corepack pnpm test
  ```
- Node v24 pode soltar `Assertion failed ... uv_handle` ao sair — crash inofensivo no exit.
- Arquivos de config preferem CRLF.

## Pendências

- SMTP próprio (Resend) adiado até existir domínio próprio (hoje: remetente Supabase embutido).
- `SUPABASE_ACCESS_TOKEN` do `.env` está revogado (401 na Management API) — gerar novo token para usar `apply:email-templates` ou alterar config de Auth.
- `db:push` segue inutilizável (introspecção do drizzle-kit 0.31.5 trava contra o banco) — manter fluxo de SQL direto.
