import { ArrowDown, ArrowRight, ArrowUp } from "lucide-react";
import { Sparkline } from "./Sparkline";

/**
 * Card de KPI premium: label em uppercase compacto, valor herói em Orbitron
 * com tabular-nums, ícone tonal com gradiente sutil, delta opcional
 * (↑/↓ + %) e slot pra sparkline. Usa a família `.surface-card` (hover
 * eleva discretamente).
 */
export type KpiTone = "primary" | "info" | "warning" | "success" | "violet";

const TONE_CLASSES: Record<
  KpiTone,
  { iconBg: string; iconText: string; trendColor: string }
> = {
  primary: {
    iconBg: "bg-linear-to-br from-primary/20 to-primary/5",
    iconText: "text-primary",
    trendColor: "text-primary",
  },
  info: {
    iconBg: "bg-linear-to-br from-info/20 to-info/5",
    iconText: "text-info",
    trendColor: "text-info",
  },
  warning: {
    iconBg: "bg-linear-to-br from-warning/25 to-warning/5",
    iconText: "text-warning",
    trendColor: "text-warning",
  },
  success: {
    iconBg: "bg-linear-to-br from-success/20 to-success/5",
    iconText: "text-success",
    trendColor: "text-success",
  },
  violet: {
    iconBg:
      "bg-linear-to-br from-violet-500/20 to-violet-500/5 dark:from-violet-400/20 dark:to-violet-400/5",
    iconText: "text-violet-600 dark:text-violet-300",
    trendColor: "text-violet-600 dark:text-violet-300",
  },
};

export function KpiCard({
  label,
  value,
  icon: Icon,
  tone = "primary",
  delta,
  sparkline,
  sub,
}: {
  label: string;
  value: string | number;
  icon: React.ElementType;
  tone?: KpiTone;
  delta?: { value: string; trend: "up" | "down" | "flat" };
  sparkline?: number[];
  sub?: string;
}) {
  const classes = TONE_CLASSES[tone];
  const TrendIcon =
    delta?.trend === "up"
      ? ArrowUp
      : delta?.trend === "down"
        ? ArrowDown
        : ArrowRight;
  const trendColor =
    delta?.trend === "up"
      ? "text-success"
      : delta?.trend === "down"
        ? "text-destructive"
        : "text-muted-foreground";

  return (
    <div className="surface-card p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="label-xs truncate">{label}</p>
          <p className="display-num text-3xl text-foreground mt-2">
            {value}
          </p>
          {sub && (
            <p className="text-xs text-muted-foreground mt-1.5 truncate">
              {sub}
            </p>
          )}
        </div>
        <div
          className={`rounded-xl p-2.5 ${classes.iconBg} ${classes.iconText} ring-1 ring-inset ring-current/10 shrink-0`}
        >
          <Icon className="h-5 w-5" />
        </div>
      </div>

      {(delta || sparkline) && (
        <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/60 mt-1">
          {delta ? (
            <span
              className={`inline-flex items-center gap-1 text-xs font-medium ${trendColor}`}
            >
              <TrendIcon className="h-3 w-3" />
              {delta.value}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">—</span>
          )}
          {sparkline && sparkline.length >= 2 && (
            <div className={classes.trendColor}>
              <Sparkline values={sparkline} width={80} height={24} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
