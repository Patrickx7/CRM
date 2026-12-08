/**
 * Regra de permissão de edição de tarefas (deve bater 1:1 com o servidor
 * em `server/routers.ts` → tasksRouter.update).
 *
 * Pode editar: criador, responsável, admin ou master.
 */
export function canEditTask(
  task: { createdBy: string; assignedTo: string | null } | null | undefined,
  currentUserId: string | null,
  currentUserRole: string | null,
): boolean {
  if (!task || !currentUserId) return false;
  if (currentUserRole === "admin" || currentUserRole === "master") return true;
  if (task.createdBy === currentUserId) return true;
  if (task.assignedTo === currentUserId) return true;
  return false;
}

/**
 * Regra de exclusão: só criador ou admin/master.
 * (Responsável pode editar mas NÃO pode excluir.)
 */
export function canDeleteTask(
  task: { createdBy: string } | null | undefined,
  currentUserId: string | null,
  currentUserRole: string | null,
): boolean {
  if (!task || !currentUserId) return false;
  if (currentUserRole === "admin" || currentUserRole === "master") return true;
  return task.createdBy === currentUserId;
}
