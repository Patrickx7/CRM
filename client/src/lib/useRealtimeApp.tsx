import { getQueryKey } from "@trpc/react-query";
import { trpc } from "@/lib/trpc";
import { useRealtimeTable } from "./realtime";

/**
 * Componente sem UI que monta os subscriptions globais do Supabase Realtime.
 * Renderizar dentro do DashboardLayout (apenas quando logado) para ligar
 * a atualização em tempo real entre todos os clientes conectados.
 *
 * Cada `useRealtimeTable` abre um WebSocket que invalida as queries TanStack
 * indicadas quando a tabela recebe INSERT/UPDATE/DELETE.
 */
export function RealtimeApp() {
  // ─── Tarefas e dependentes ────────────────────────────────────────────────
  useRealtimeTable({
    table: "tasks",
    queryKeys: [
      getQueryKey(trpc.tasks.list),
      getQueryKey(trpc.tasks.countByDeal),
      getQueryKey(trpc.tasks.trash),
      getQueryKey(trpc.dashboard.insights),
    ],
  });
  useRealtimeTable({
    table: "task_comments",
    queryKeys: [
      getQueryKey(trpc.taskComments.listByTask),
      getQueryKey(trpc.taskComments.countByTasks),
    ],
  });
  useRealtimeTable({
    table: "task_views",
    queryKeys: [getQueryKey(trpc.tasks.viewsByTasks)],
  });
  useRealtimeTable({
    table: "task_assignees",
    queryKeys: [
      getQueryKey(trpc.tasks.assigneesByTasks),
      getQueryKey(trpc.tasks.list),
    ],
  });
  useRealtimeTable({
    table: "task_history",
    queryKeys: [getQueryKey(trpc.taskHistory.listByTask)],
  });

  // ─── Projetos / negócios ──────────────────────────────────────────────────
  useRealtimeTable({
    table: "deals",
    queryKeys: [
      getQueryKey(trpc.deals.list),
      getQueryKey(trpc.dashboard.insights),
    ],
  });
  useRealtimeTable({
    table: "deal_notes",
    queryKeys: [getQueryKey(trpc.dealNotes.listByDeal)],
  });
  useRealtimeTable({
    table: "deal_steps",
    queryKeys: [
      getQueryKey(trpc.dealSteps.listByDeal),
      getQueryKey(trpc.dealSteps.listByDeals),
      getQueryKey(trpc.dealSteps.countByDeal),
    ],
  });
  useRealtimeTable({
    table: "deal_products",
    queryKeys: [getQueryKey(trpc.deals.productsByDeals)],
  });

  // ─── Catálogo de Etapas ───────────────────────────────────────────────────
  useRealtimeTable({
    table: "stage_templates",
    queryKeys: [getQueryKey(trpc.stageTemplates.list)],
  });

  // ─── Catálogo de Siglas ───────────────────────────────────────────────────
  useRealtimeTable({
    table: "siglas",
    queryKeys: [getQueryKey(trpc.siglas.list)],
  });

  // ─── Produtos (catálogo) ──────────────────────────────────────────────────
  useRealtimeTable({
    table: "products",
    queryKeys: [
      getQueryKey(trpc.products.list),
      getQueryKey(trpc.products.listAll),
      getQueryKey(trpc.deals.productsByDeals),
    ],
  });

  // ─── Leads ────────────────────────────────────────────────────────────────
  useRealtimeTable({
    table: "leads",
    queryKeys: [
      getQueryKey(trpc.leads.list),
      getQueryKey(trpc.leads.categories),
      getQueryKey(trpc.dashboard.insights),
    ],
  });

  // ─── Pipeline (colunas do Kanban) ────────────────────────────────────────
  useRealtimeTable({
    table: "pipeline_stages",
    queryKeys: [getQueryKey(trpc.pipeline.stages)],
  });

  // ─── Interações (chamada/email/reunião/nota) ─────────────────────────────
  useRealtimeTable({
    table: "interactions",
    queryKeys: [
      getQueryKey(trpc.interactions.listByLead),
      getQueryKey(trpc.interactions.recent),
      getQueryKey(trpc.dashboard.insights),
    ],
  });

  // ─── Notificações ─────────────────────────────────────────────────────────
  useRealtimeTable({
    table: "notifications",
    queryKeys: [
      getQueryKey(trpc.notifications.list),
      getQueryKey(trpc.notifications.unreadCount),
    ],
  });

  return null;
}
