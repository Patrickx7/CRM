import { LifeBuoy, Mail, MessageCircle } from "lucide-react";

export default function Suporte() {
  return (
    <div className="space-y-6 animate-in">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Suporte</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Precisa de ajuda? Entre em contato.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="surface-card-flat p-6">
          <div className="flex items-center gap-3 mb-3">
            <div className="h-10 w-10 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center">
              <Mail className="h-5 w-5" />
            </div>
            <h2 className="font-semibold text-foreground">Email</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Envie sua dúvida ou problema para nossa equipe.
          </p>
          <p className="mt-3 text-sm font-medium text-foreground">legacy.crm.sistema@gmail.com</p>
        </div>

        <div className="surface-card-flat p-6">
          <div className="flex items-center gap-3 mb-3">
            <div className="h-10 w-10 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
              <MessageCircle className="h-5 w-5" />
            </div>
            <h2 className="font-semibold text-foreground">Chat</h2>
          </div>
          <p className="text-sm text-muted-foreground">
            Disponível em breve. Estamos preparando um canal de chat em tempo real para você.
          </p>
        </div>
      </div>

      <div className="surface-card-flat">
        <div className="flex flex-col items-center justify-center gap-3 py-12 px-6 text-center">
          <div className="h-12 w-12 rounded-xl bg-muted flex items-center justify-center">
            <LifeBuoy className="h-6 w-6 text-muted-foreground" />
          </div>
          <p className="text-sm text-muted-foreground max-w-md">
            Central de ajuda e FAQ chegam em breve.
          </p>
        </div>
      </div>
    </div>
  );
}
