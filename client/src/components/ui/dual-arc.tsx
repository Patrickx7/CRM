import { cn } from "@/lib/utils";

/**
 * Spinner de dois arcos. A velocidade sai da CSS var `--duration` (padrão 1s),
 * e a cor vem de `currentColor` — dá para mudar as duas pela classe.
 *
 * A animação vive num <style> inline de propósito: o keyframe fica junto do
 * componente, sem depender de nada declarado no CSS global.
 */
function DualArc({ className, style, ...props }: React.ComponentProps<"div">) {
  return (
    <>
      <style>{`
        @keyframes loading-ui-dual-arc-spin {
          to {
            transform: rotate(360deg);
          }
        }
      `}</style>
      <div
        className={cn(
          "rounded-full border-[5px] border-transparent border-y-current",
          className,
        )}
        style={{
          animationName: "loading-ui-dual-arc-spin",
          animationDuration: "var(--duration, 1s)",
          animationTimingFunction: "linear",
          animationIterationCount: "infinite",
          ...style,
        }}
        {...props}
      />
    </>
  );
}

/** Spinner + "Carregando", centralizado — o estado de carregamento padrão. */
function LoadingState({
  label = "Carregando",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-3 py-16 text-muted-foreground",
        className,
      )}
      role="status"
      aria-live="polite"
    >
      <DualArc className="h-9 w-9 text-primary" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

export { DualArc, LoadingState };
