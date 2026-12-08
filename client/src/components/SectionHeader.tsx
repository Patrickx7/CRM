import { ArrowUpRight } from "lucide-react";
import { Link } from "wouter";

/**
 * Cabeçalho de seção padrão: título, subtítulo opcional, link de ação à
 * direita. Usado em containers do Dashboard ("Atividade Recente",
 * "Tarefas Pendentes", etc.) e qualquer outra seção que precise do mesmo
 * padrão visual.
 */
export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  actionHref,
  rightSlot,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  actionHref?: string;
  /** Conteúdo customizado à direita (substitui actionLabel/Href se informado). */
  rightSlot?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-6 py-4 border-b border-border">
      <div className="min-w-0">
        <h2 className="text-sm font-semibold text-foreground truncate">
          {title}
        </h2>
        {subtitle && (
          <p className="text-xs text-muted-foreground mt-0.5 truncate">
            {subtitle}
          </p>
        )}
      </div>
      {rightSlot ??
        (actionHref && actionLabel ? (
          <Link
            href={actionHref}
            className="inline-flex items-center gap-1 text-xs text-primary hover:underline shrink-0"
          >
            {actionLabel}
            <ArrowUpRight className="h-3 w-3" />
          </Link>
        ) : null)}
    </div>
  );
}
