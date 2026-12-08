import { ArrowDown, ArrowUp, Equal, Flame } from "lucide-react";

export type TaskPriority = "baixa" | "media" | "alta" | "urgente";

const META: Record<
  TaskPriority,
  { label: string; cls: string; Icon: React.ElementType; borderColor: string }
> = {
  baixa: {
    label: "Baixa",
    cls: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300 ring-zinc-500/20",
    Icon: ArrowDown,
    borderColor: "border-l-zinc-400",
  },
  media: {
    label: "Média",
    cls: "bg-yellow-500/15 text-yellow-700 dark:text-yellow-300 ring-yellow-500/20",
    Icon: Equal,
    borderColor: "border-l-yellow-500",
  },
  alta: {
    label: "Alta",
    cls: "bg-orange-500/15 text-orange-600 dark:text-orange-300 ring-orange-500/20",
    Icon: ArrowUp,
    borderColor: "border-l-orange-500",
  },
  urgente: {
    label: "Urgente",
    cls: "bg-red-500/15 text-red-600 dark:text-red-300 ring-red-500/20",
    Icon: Flame,
    borderColor: "border-l-red-500",
  },
};

export function TaskPriorityBadge({
  priority,
  size = "md",
}: {
  priority: TaskPriority;
  size?: "sm" | "md";
}) {
  const m = META[priority];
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

export const TASK_PRIORITY_OPTIONS: TaskPriority[] = ["baixa", "media", "alta", "urgente"];

export function taskPriorityLabel(priority: TaskPriority): string {
  return META[priority].label;
}

/** Classe Tailwind para a borda esquerda colorida do card. */
export function taskPriorityBorderClass(priority: TaskPriority): string {
  return META[priority].borderColor;
}
