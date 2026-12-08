import { CheckCircle2, Clock, Hourglass, PauseCircle } from "lucide-react";

export type TaskStatus = "pendente" | "em_andamento" | "aguardando" | "concluida";

const META: Record<
  TaskStatus,
  { label: string; cls: string; Icon: React.ElementType }
> = {
  pendente: {
    label: "Pendente",
    cls: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300 ring-zinc-500/20",
    Icon: Clock,
  },
  em_andamento: {
    label: "Em andamento",
    cls: "bg-blue-500/15 text-blue-600 dark:text-blue-300 ring-blue-500/20",
    Icon: Hourglass,
  },
  aguardando: {
    label: "Aguardando",
    cls: "bg-amber-500/15 text-amber-600 dark:text-amber-300 ring-amber-500/20",
    Icon: PauseCircle,
  },
  concluida: {
    label: "Concluída",
    cls: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 ring-emerald-500/20",
    Icon: CheckCircle2,
  },
};

export function TaskStatusBadge({
  status,
  size = "md",
}: {
  status: TaskStatus;
  size?: "sm" | "md";
}) {
  const m = META[status];
  const { Icon } = m;
  const padding = size === "sm" ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-xs";
  const iconSize = size === "sm" ? "h-2.5 w-2.5" : "h-3 w-3";
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md ring-1 font-medium ${padding} ${m.cls}`}
    >
      <Icon className={iconSize} />
      {m.label}
    </span>
  );
}

export const TASK_STATUS_OPTIONS: TaskStatus[] = [
  "pendente",
  "em_andamento",
  "aguardando",
  "concluida",
];

export function taskStatusLabel(status: TaskStatus): string {
  return META[status].label;
}
