import { Button } from "@/components/ui/button";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, type ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

/**
 * Captura crashes não-tratados em qualquer componente da árvore React.
 * Mostra uma tela amigável com botão de recarregar — e loga no console
 * (e no futuro: envia pra um observability provider como Sentry).
 */
class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    // Log estruturado pra console — fica visível no Vercel Functions logs e
    // em qualquer ferramenta de observability que conectar (ex: Sentry).
    console.error("[ErrorBoundary]", {
      message: error.message,
      name: error.name,
      stack: error.stack,
      componentStack: info.componentStack,
    });
  }

  render() {
    if (this.state.hasError) {
      const err = this.state.error;
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-background">
          <div className="surface-card-flat w-full max-w-xl p-8 space-y-6">
            <div className="flex items-center gap-3">
              <span className="rounded-xl bg-destructive/10 p-2.5 text-destructive ring-1 ring-inset ring-destructive/20">
                <AlertTriangle className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-foreground">
                  Algo deu errado
                </h2>
                <p className="text-sm text-muted-foreground">
                  Ocorreu um erro inesperado. Recarregue para tentar de novo.
                </p>
              </div>
            </div>

            {err && (
              <details className="rounded-lg border border-border bg-muted/40 p-3 text-xs">
                <summary className="cursor-pointer font-medium text-foreground">
                  Detalhes técnicos
                </summary>
                <pre className="mt-3 whitespace-pre-wrap break-words text-muted-foreground">
                  {err.name}: {err.message}
                  {err.stack && `\n\n${err.stack.split("\n").slice(0, 6).join("\n")}`}
                </pre>
              </details>
            )}

            <div className="flex items-center gap-2">
              <Button onClick={() => window.location.reload()}>
                <RotateCcw className="mr-2 h-4 w-4" />
                Recarregar página
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  this.setState({ hasError: false, error: null });
                }}
              >
                Tentar novamente
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
