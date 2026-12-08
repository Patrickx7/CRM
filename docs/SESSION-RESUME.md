# Resumo da sessão — Legacy CRM

Este documento existe para que um novo agente (ou eu mesmo numa nova sessão) consiga retomar o trabalho do projeto sem precisar reler todo o histórico.

---

## Visão geral

**Nome:** Legacy CRM (sistema corporativo de gestão de leads e projetos)
**Repositório:** https://github.com/Patrickx7/Legacy-v2 (branch `main`)
**Diretório local:** `C:\Users\Patrick\Desktop\Legacyv2`
**Idioma do produto e dos commits:** Português (Brasil)

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | React 19 + Vite + TypeScript + wouter (router) |
| UI | shadcn/ui + Tailwind v4 + lucide-react + Framer Motion |
| Estado/dados | TanStack Query + tRPC v11 (client/server) |
| Servidor | Express + tsx + tRPC adapter |
| ORM | Drizzle ORM com `drizzle-orm/postgres-js` |
| Banco | Supabase Postgres (região **São Paulo**) |
| Auth | Supabase Auth (JWT) |
| Tema | Dark padrão + toggle Sol/Lua (next-themes + ThemeContext próprio) |

Não há build SSR. `pnpm dev` roda servidor Express com Vite em middleware.

## Estado atual — o que já está pronto

### Fundação
- Sistema 100% em PT-BR, todos os commits em português
- Tema **dark por padrão** (com toggle pra claro, escolha salva no localStorage)
- Logo "LEGACY" cromado (gradiente prata) — usa fonte Fauna Pro se disponível em `client/public/fonts/`
- Sidebar com **divisórias**: WORKSPACE (Dashboard, Leads, Pipeline, Projetos, Tarefas, Equipe) + CONTA (Notificações, Configurações, Suporte, Usuários)
- Item "Usuários" só aparece para `master`/`admin`
- Tela de **Login** real (Supabase Auth) — campo email + senha + toggle visibilidade

### Autenticação e permissões
- Supabase Auth com JWT
- `protectedProcedure`, `adminProcedure`, `masterProcedure` no tRPC
- Conta **Master criada automaticamente** no boot pelo `server/seed-master.ts` usando `MASTER_EMAIL`/`MASTER_PASSWORD` do `.env`
- Master é protegido: não pode ser excluído nem rebaixado pela API
- Página `/usuarios` (somente master/admin): tabela com criar/editar/excluir, papéis com ícones (Crown/Shield/User)
- `audit_log` registra ações sensíveis (criar/editar/excluir usuário)

### Kanban de Projetos (`/projetos`)
- 4 colunas seedadas: **Planejamento · Em andamento · Em revisão · Concluído**
- Cards drag-and-drop via `@dnd-kit`
- **Card mostra**: avatar (gradiente determinístico ou imagem PNG/JPG enviada com fundo branco sólido), empresa/cliente, anel de progresso colorido por faixa (vermelho<30, laranja, amarelo, verde>80), valor formatado curto (R$ 78K), título como pill violeta, **bloco "ETAPAS X/Y"** com checkbox redondo verde, "+N etapas" se houver mais, nome de quem criou
- **Etapas** = tasks com `deal_id` setado. Adicionadas no modal de criação (rascunho em memória) ou edição (live no banco)
- Barra de **busca** no topo (filtra por nome do projeto, empresa ou cliente)
- Ao **clicar no card** → abre **painel lateral deslizante** (`DealDetailPanel`) com:
  - Avatar grande, título, empresa/cliente
  - Badges: status (open/won/lost), etapa do Kanban, progresso X/Y · %
  - Botão "Editar" (reabre o modal)
  - Card de valor em destaque (R$ formatado)
  - Descrição (campo `notes`)
  - Bloco "Informações": cliente, criado por, criado em
  - Etapas toggleáveis (mesma lógica do card)
  - **Timeline cronológica** (histórico): textarea + upload múltiplo de imagens/PDF, lista com bullets, datas (Hoje/Ontem/data), autor, anexos com preview inline (imagens via `object-contain`, PDF como chip clicável)
- Modal de projeto: campo de valor com **máscara de moeda BRL** em tempo real (`CurrencyInput.tsx`)
- Combobox de Lead/Cliente com filtro por status e busca

### Pipeline (`/pipeline`)
- Antes era um Kanban duplicado. Virou **relatório do funil**:
- 4 métricas no topo: Negócios em Aberto, Valor em Aberto, Taxa de Conversão, Ticket Médio
- Funil por etapa com barras horizontais coloridas
- Comparativo Ganhos × Perdidos (barra dividida)
- Link "Gerir no Kanban" → `/projetos`

### Notificações (`/notificacoes`)
- Tabela `notifications` no banco
- Sino com badge vermelho no menu (contador de não lidas, polling 30s)
- `tasks.create` e `tasks.update` criam notificação `task_assigned` para o `assignedTo` (se diferente do criador)
- Página `/notificacoes` lista todas, com ícones por tipo, marcar lida individual/todas, excluir; click abre o `link` da notificação

### Outras telas
- Dashboard, Leads (com import bulk de XLSX/CSV), LeadDetail, Tasks (global), Team
- Configurações e Suporte = páginas-stub com placeholder
- Upload de imagem: endpoint `POST /api/upload` salva em `./uploads/` local, servido por `express.static`

## Esquema do banco (Drizzle, Postgres em São Paulo)

Tabelas em `drizzle/schema.ts`:
- `profiles` (uuid → auth.users do Supabase) — email, name, role (master|admin|user), active
- `audit_log` — actor_id, action, target_*, details, created_at
- `notifications` — recipient_id (uuid), type (task_assigned|task_due_soon|info), title, body, link, read_at
- `pipeline_stages` — name, position, color
- `leads` — todos os campos de contato + status enum (novo|contactado|qualificado|ganho|perdido) + archived + createdBy uuid
- `deals` (=projetos) — title, iconUrl, value, probability (deprecated na UI), stageId, leadId, assignedTo, createdBy, status (open|won|lost), notes, position
- `interactions` — leadId, dealId, type, subject, body, occurredAt
- `tasks` — title, description, dueDate, completed, leadId, dealId, assignedTo, createdBy
- `deal_notes` — dealId, body, attachments (jsonb: [{url,name,type:"image"|"pdf"|"file"}]), createdBy

Aliases mantidos: `users = profiles`, `User = Profile` (compatibilidade).

## Variáveis de ambiente (`.env`, fora do Git)

```
VITE_SUPABASE_URL=https://<projeto>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
DATABASE_URL=postgresql://postgres.<id>:<senha>@<host>.pooler.supabase.com:6543/postgres
MASTER_EMAIL=<email-do-master>
MASTER_PASSWORD=<senha-do-master>
```

`.env.example` na raiz tem o modelo. **Nunca colar essas chaves em chat.**

## Comandos do dia-a-dia

| Comando | O que faz |
|---|---|
| `pnpm dev` | Sobe servidor (porta 3000 ou próxima livre) |
| `pnpm check` | Type-check (tsc --noEmit) |
| `pnpm test` | Vitest |
| `pnpm db:push` | Drizzle aplica schema no Supabase (idempotente) |
| `pnpm format` | Prettier |
| `pnpm build` / `pnpm start` | Produção |

## Preferências do usuário (importantes)

- **Português Brasil** em UI, mensagens, commits — não usar PT-PT
- **Commits em PT** com mensagem descritiva multilinha
- **Sem IA** nos cards (já decidiu antes): não mostrar "IA: Alto/Médio/Baixo"
- **Sem migração para TanStack Start** — manter Vite + Express + wouter
- **Sem cadastro público** — apenas Master/Admin criam usuários
- Ícones de projeto: **fundo branco sólido** sem tint, `object-contain`, ring discreto (preservar PNG transparente)
- Dark theme = padrão, mas com toggle disponível
- **Não colar secrets no chat** — sempre via `.env`

## Pendências e itens pausados

- **Plano de Fase 2** original (migrar leads/projetos/tarefas/pipeline para o banco) — **já concluído** durante esta sessão
- **Migração de região do Supabase** — **já feita** (West US → São Paulo). Projeto antigo do US deveria ser deletado pelo usuário (Settings → General → Delete project) pra invalidar chaves antigas
- **Conta antiga (West US)** — ainda pode estar viva. Verificar e deletar
- O `drizzle-kit push` às vezes trava em "Pulling schema from database" quando há conexões antigas no pgbouncer. Solução típica: matar todos os processos node (`Stop-Process -Name node -Force`) e tentar de novo. Se persistir, rodar SQL manualmente no Supabase SQL Editor.

## Deploy no Vercel (Hobby) — feito nesta sessão

**Arquitetura:**
- Estático (`dist/public/`) servido pelo CDN do Vercel.
- API roda como **Vercel Function serverless** em `api/index.ts` (região `gru1`, São Paulo).
- O Express é reaproveitado via `buildApiApp()` em [`server/_core/index.ts`](server/_core/index.ts) — o mesmo código serve tanto o `pnpm dev` local quanto a função do Vercel.
- Uploads em **Supabase Storage privado** (bucket `uploads`, `public: false`). Banco guarda apenas o `filename` (no campo `iconUrl` do deal e no campo `url` do attachment — nome legado mas conteúdo é só o filename).
- Anexos só são exibíveis após login: o cliente pede uma signed URL temporária (5 min) via `attachments.getSignedUrl` no tRPC. Componente `<SignedImg filename={...}>` ([`client/src/components/SignedImg.tsx`](client/src/components/SignedImg.tsx)) e hook `useSignedUrl` em [`client/src/lib/uploads.ts`](client/src/lib/uploads.ts).
- `/api/upload` agora **exige Bearer token válido**, valida MIME (PNG/JPG/WEBP/GIF/PDF) e tamanho ≤ 20 MB.
- Headers de segurança no `vercel.json`: HSTS, `noindex`, `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`.
- Privacidade: `client/public/robots.txt` com `Disallow: /` + `<meta name="robots" content="noindex, nofollow">` no `client/index.html` + URL não divulgada. Sem cadastro público.

**Scripts CLI** (rodar manualmente):
- `pnpm init-storage` — cria o bucket privado `uploads` no Supabase (idempotente).
- `pnpm seed` — cria etapas padrão + usuário master (idempotente). As seeds **não** rodam mais no boot.

**Passo a passo do primeiro deploy:**
1. No painel **Supabase**, conferir que a conta master pode escrever em Storage (a service_role já tem isso).
2. No painel **Vercel** (Settings → Environment Variables), cadastrar **todas** as variáveis do `.env.example`. Marcar `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `MASTER_PASSWORD` como **Sensitive**.
3. Localmente: `pnpm init-storage` (cria bucket) e `pnpm seed` (cria master).
4. `pnpm dlx vercel` para preview, depois `pnpm dlx vercel --prod`.
5. Abrir a URL final, fazer login como master (credenciais do `.env`), criar usuários reais em `/usuarios`. **Não divulgar a URL.**

**Limitações conhecidas:**
- Vercel Hobby não tem Password Protection em produção — a privacidade depende de robots.txt + URL não divulgada + login obrigatório.
- Uploads antigos em `./uploads/` local não migraram automaticamente (eram só dados de teste).
- Sem rate limit no `/api/upload` (autenticação + limites de tamanho/tipo já bloqueiam abuso anônimo).

## Arquivos-chave (mapa rápido)

```
client/src/
  pages/
    Dashboard.tsx, Leads.tsx, LeadDetail.tsx
    Projects.tsx          ← Kanban + modal + etapas + busca
    Pipeline.tsx          ← Relatório do funil
    Tasks.tsx, Team.tsx
    Notificacoes.tsx, Configuracoes.tsx, Suporte.tsx
    Users.tsx             ← admin de usuários
    Login.tsx             ← Supabase Auth real
  components/
    DashboardLayout.tsx   ← sidebar com seções + toggle tema
    LegacyLogo.tsx        ← logo cromado
    DealDetailPanel.tsx   ← painel lateral de detalhes do projeto
    CurrencyInput.tsx     ← máscara de moeda BRL
    ui/                   ← shadcn (Sheet, Dialog, Command, etc.)
  lib/
    supabase.ts           ← cliente do navegador (anon key)
    authStore.ts          ← signIn/signOut/useAuthState/getAccessToken
    trpc.ts               ← cliente tRPC
    leadsStore.ts, dealsStore.ts, pipelineStore.ts  ← wrappers tRPC dos hooks
  _core/hooks/useAuth.ts  ← useAuth que retorna profile + role
  contexts/ThemeContext.tsx
  main.tsx                ← injeta JWT no header tRPC

server/
  _core/
    index.ts              ← Express + tRPC + /api/upload + seeds no boot
    context.ts            ← extrai JWT, valida via Supabase, carrega profile
    trpc.ts               ← protected/admin/master procedures
    supabase.ts           ← cliente Admin (service_role)
    env.ts                ← validação obrigatória das env vars
  routers.ts              ← todos os routers tRPC (auth/users/leads/deals/pipeline/tasks/interactions/team/dashboard/notifications/dealNotes)
  db.ts                   ← funções Drizzle
  storage.ts              ← saveUpload
  seed-master.ts          ← garante conta master
  seed-stages.ts          ← garante 4 etapas padrão

drizzle/
  schema.ts               ← schema Postgres completo
drizzle.config.ts         ← dialect postgresql

docs/SESSION-RESUME.md    ← este arquivo
.env.example              ← modelo do .env (sem valores)
```

## Como retomar numa nova sessão

1. Abra esta pasta no Claude Code
2. Cole o conteúdo de **`docs/SESSION-RESUME.md`** (este arquivo) na primeira mensagem
3. Confirme que o `.env` ainda está preenchido e que o projeto Supabase em São Paulo está ativo
4. Rode `pnpm dev` para subir o servidor
5. Abra `http://localhost:3000/login`, entre como master (credenciais do `.env`)
6. Continue dali

---

**Última atualização da sessão:** reformulação completa de Tarefas (status, prioridade, comentários, histórico, anexos) + Supabase Realtime nas 8 tabelas principais. Separação Etapas (= `pipeline_stages`) e Tarefas como entidades distintas.

---

## Reformulação Tarefas + Etapas + Realtime

### Conceitos separados
- **Etapa = `pipeline_stage`** (coluna do Kanban de projetos: Planejamento, Em andamento, Em revisão, Concluído). Já existia, sem mudança de schema.
- **Tarefa = entidade operacional independente** com status próprio, prioridade, comentários, anexos, histórico. Pode ou não estar vinculada a um projeto via `dealId`.
- **"Etapas dentro do projeto" foram REMOVIDAS** — eram `tasks` com `deal_id`, gambiarra antiga. As tasks de teste foram dropadas via `scripts/migrate-tasks.ts`.

### Schema (`drizzle/schema.ts`)
- `tasks` ganhou `status` (enum `task_status`: pendente / em_andamento / aguardando / concluida), `priority` (enum `task_priority`: baixa / media / alta / urgente), `attachments` jsonb. `completed` boolean mantido como alias depreciado, sincronizado pelo `updateTask`.
- **`task_comments`** (id, taskId, body, attachments jsonb, createdBy, createdAt) — espelha `deal_notes`.
- **`task_history`** (id, taskId, actorId, event varchar, payload jsonb, createdAt) — eventos macro: `created`, `status_changed`, `priority_changed`, `assigned`, `due_date_changed`, `attachment_added`, `comment_added`.

Migration: `pnpm tsx scripts/migrate-tasks.ts` (idempotente, contorna pgbouncer travado).

### Backend (`server/routers.ts`)
- `tasksRouter`: `list({ scope, status?, priority?, dealId?, leadId?, search? })`, `get`, `countByDeal({ dealIds })`, `create`, `update` (gera `task_history` automático), `delete` (só criador/admin/master).
- `taskCommentsRouter`: `listByTask`, `create` (gera history `comment_added`), `delete` (só autor/admin/master).
- `taskHistoryRouter`: `listByTask`.
- `errorFormatter` no tRPC agora extrai `cause_code`/`cause_message` etc. dos erros do Postgres (já existia).

### Supabase Realtime
- `scripts/migrate-tasks.ts` registra 8 tabelas na `supabase_realtime` publication: `tasks`, `task_comments`, `task_history`, `deals`, `deal_notes`, `leads`, `pipeline_stages`, `notifications`.
- Cliente: `client/src/lib/realtime.ts` (`useRealtimeTable` hook) + `client/src/lib/useRealtimeApp.tsx` (`<RealtimeApp />`) montado no `DashboardLayout` quando logado. Cada mudança no banco invalida as query keys do TanStack Query correspondentes → UI atualiza em ~200ms entre clientes via WebSocket.

### UI nova
- **`client/src/pages/Tasks.tsx`** — Kanban com 4 colunas (uma por status), filtros (escopo: Todas / Atribuídas a mim / Criadas por mim + prioridade), drag-and-drop entre colunas atualiza status. Card moderno com borda esquerda colorida pela prioridade, avatar do responsável, badges de prioridade/projeto vinculado, contadores de anexos.
- **`client/src/components/TaskDetailPanel.tsx`** — sheet lateral com edição inline (título, descrição, status, prioridade, prazo, responsável), anexos (signed URLs do bucket privado), aba **Atividade** unificada que entrelaça `task_history` e `task_comments` em ordem cronológica.
- **`client/src/components/TaskStatusBadge.tsx` / `TaskPriorityBadge.tsx`** — badges visuais reutilizáveis.
- **`client/src/pages/Projects.tsx`** — bloco "ETAPAS X/Y" do card vira **"X/Y tarefas"** via `trpc.tasks.countByDeal`. Modal de novo projeto perdeu o `EtapasDraftInput`.
- **`client/src/components/DealDetailPanel.tsx`** — bloco "Etapas" trocado por mini-lista de tarefas vinculadas (via `tasks.list({ scope: "by-deal", dealId })`).

### Comandos novos
| Comando | O que faz |
|---|---|
| `pnpm tsx scripts/migrate-tasks.ts` | Aplica schema novo + registra Realtime + dropa "etapas" antigas |

### Custo / limites
- Plano grátis do Supabase: 200 conexões Realtime simultâneas, 2M mensagens/mês.
- 8 canais por cliente → suporta ~25 usuários simultâneos no grátis. Pra equipe pequena, sobra.
