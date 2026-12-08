import { Settings } from "lucide-react";

export default function Configuracoes() {
  return (
    <div className="space-y-6 animate-in">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Configurações</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ajustes da sua conta e do sistema.
        </p>
      </div>

      <div className="surface-card-flat">
        <div className="flex flex-col items-center justify-center gap-3 py-16 px-6 text-center">
          <div className="h-12 w-12 rounded-xl bg-muted flex items-center justify-center">
            <Settings className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm text-muted-foreground max-w-md">
            Em breve você poderá ajustar preferências, notificações por email, integração com
            calendário e outros parâmetros aqui.
          </p>
        </div>
      </div>
    </div>
  );
}
