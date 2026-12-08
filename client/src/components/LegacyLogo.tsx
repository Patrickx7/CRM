/**
 * Logo "LEGACY" com estilo cromado/prateado.
 *
 * Reutilizado no sidebar (DashboardLayout) e na tela de login. A fonte é
 * Orbitron (Google Fonts, carregada no index.html), que aparece igual em
 * todos os dispositivos. Fallbacks de sistema garantem render mesmo
 * offline ou com Google Fonts bloqueado.
 */

type Size = "sm" | "md" | "lg";

const SIZE_CLASSES: Record<Size, string> = {
  sm: "text-lg tracking-[0.22em]",
  md: "text-2xl tracking-[0.24em]",
  lg: "text-4xl tracking-[0.28em]",
};

const CHROME_GRADIENT =
  "linear-gradient(180deg, #f4f4f4 0%, #ffffff 20%, #a8a8a8 50%, #555 51%, #c8c8c8 80%, #ffffff 100%)";

export function LegacyLogo({
  size = "md",
  className = "",
}: {
  size?: Size;
  className?: string;
}) {
  return (
    <span
      className={`font-black select-none whitespace-nowrap bg-clip-text text-transparent ${SIZE_CLASSES[size]} ${className}`}
      style={{
        backgroundImage: CHROME_GRADIENT,
        WebkitBackgroundClip: "text",
        fontFamily: "'Orbitron', 'Inter', ui-sans-serif, system-ui, sans-serif",
      }}
    >
      LEGACY
    </span>
  );
}
