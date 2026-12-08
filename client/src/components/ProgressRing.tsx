import { useId } from "react";

/**
 * Anel de progresso circular (SVG) com gradiente colorido por faixa.
 * - <30%: vermelho   - <60%: laranja   - <80%: amarelo   - ≥80%: verde
 * Usado em ProjectCard (size=36) e no header do DealDetailPanel (size=56).
 */
export function ProgressRing({
  value,
  size = 36,
  stroke,
}: {
  /** 0–100. */
  value: number;
  /** diâmetro em px. */
  size?: number;
  /** largura do traço. Default: ~10% do size. */
  stroke?: number;
}) {
  const reactId = useId();
  const gradId = `progress-grad-${reactId.replace(/[:]/g, "")}`;
  const colors = ringColors(value);
  const strokeWidth = stroke ?? Math.max(3, Math.round(size / 10));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(100, value)) / 100);
  const fontSize = size >= 48 ? 12 : 10;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-muted/40"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={strokeWidth}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          style={{ transition: "stroke-dashoffset 300ms ease" }}
        />
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={colors.from} />
            <stop offset="100%" stopColor={colors.to} />
          </linearGradient>
        </defs>
      </svg>
      <span
        className="absolute inset-0 flex items-center justify-center font-semibold text-foreground tabular-nums"
        style={{ fontSize }}
      >
        {Math.round(value)}%
      </span>
    </div>
  );
}

function ringColors(value: number): { from: string; to: string } {
  if (value < 30) return { from: "#ef4444", to: "#f87171" };
  if (value < 60) return { from: "#f97316", to: "#fb923c" };
  if (value < 80) return { from: "#eab308", to: "#facc15" };
  return { from: "#16a34a", to: "#4ade80" };
}
