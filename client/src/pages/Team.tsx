import { trpc } from "@/lib/trpc";
import { useAuth } from "@/_core/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import {
  Phone,
  Mail,
  Calendar,
  FileText,
  Users,
  Crown,
} from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

const INTERACTION_ICONS: Record<string, React.ReactNode> = {
  chamada: <Phone className="h-3.5 w-3.5" />,
  email: <Mail className="h-3.5 w-3.5" />,
  reuniao: <Calendar className="h-3.5 w-3.5" />,
  nota: <FileText className="h-3.5 w-3.5" />,
};

const INTERACTION_LABELS: Record<string, string> = {
  chamada: "Chamada",
  email: "Email",
  reuniao: "Reunião",
  nota: "Nota",
};

const INTERACTION_COLORS: Record<string, string> = {
  chamada: "bg-info/15 text-info",
  email: "bg-primary/15 text-primary",
  reuniao: "bg-warning/20 text-warning",
  nota: "bg-muted-foreground/15 text-muted-foreground",
};

function getInitials(name: string | null) {
  if (!name) return "?";
  const parts = name.trim().split(" ");
  if (parts.length === 1) return parts[0]!.charAt(0).toUpperCase();
  return (parts[0]!.charAt(0) + parts[parts.length - 1]!.charAt(0)).toUpperCase();
}

function getAvatarColor(id: string | number) {
  // Gradientes determinísticos: rendem em qualquer tema sem override.
  const colors = [
    "bg-linear-to-br from-violet-500 to-purple-600 text-white",
    "bg-linear-to-br from-sky-500 to-blue-600 text-white",
    "bg-linear-to-br from-emerald-500 to-green-600 text-white",
    "bg-linear-to-br from-orange-500 to-amber-600 text-white",
    "bg-linear-to-br from-pink-500 to-rose-600 text-white",
    "bg-linear-to-br from-teal-500 to-cyan-600 text-white",
  ];
  // Hash simples para suportar id numérico ou uuid string
  const n =
    typeof id === "number"
      ? id
      : Array.from(String(id)).reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 0);
  return colors[Math.abs(n) % colors.length] ?? colors[0]!;
}

export default function Team() {
  const { user: currentUser } = useAuth();
  const { data: members, isLoading: membersLoading } = trpc.team.members.useQuery();
  const { data: recentActivity } = trpc.team.recentActivity.useQuery({ limit: 20 });

  return (
    <div className="space-y-8 animate-in">
      {/* Cabeçalho */}
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Equipe</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Membros da equipe e atividade recente.
        </p>
      </div>

      {/* Membros da equipa */}
      <div className="surface-card-flat">
        <div className="flex items-center justify-between px-6 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold text-foreground">Membros</h2>
            <Badge variant="secondary" className="text-xs">{members?.length ?? 0}</Badge>
          </div>
        </div>

        <div className="divide-y divide-border">
          {membersLoading ? (
            Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-6 py-4">
                <div className="h-10 w-10 rounded-full bg-muted animate-pulse" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-32 bg-muted animate-pulse rounded" />
                  <div className="h-3 w-48 bg-muted animate-pulse rounded" />
                </div>
              </div>
            ))
          ) : !members || members.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-muted-foreground">
              Sem membros cadastrados.
            </div>
          ) : (
            members.map((member) => {
              const isCurrentUser = member.id === currentUser?.id;
              const avatarColor = getAvatarColor(member.id);

              return (
                <div key={member.id} className="flex items-center gap-4 px-6 py-4 row-interactive">
                  {/* Avatar */}
                  <div className={`h-10 w-10 rounded-full flex items-center justify-center shrink-0 text-sm font-semibold ${avatarColor}`}>
                    {getInitials(member.name)}
                  </div>

                  {/* Info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-foreground">
                        {member.name ?? "Usuário"}
                      </span>
                      {isCurrentUser && (
                        <Badge variant="secondary" className="text-xs">Eu</Badge>
                      )}
                      {member.role === "admin" && (
                        <span className="flex items-center gap-1 text-xs font-medium text-warning bg-warning/10 rounded-full px-2 py-0.5 ring-1 ring-warning/30">
                          <Crown className="h-3 w-3" /> Admin
                        </span>
                      )}
                    </div>
                    {member.email && (
                      <p className="mt-0.5 text-xs text-muted-foreground truncate">{member.email}</p>
                    )}
                  </div>

                  {/* Status */}
                  <div className="text-right shrink-0">
                    <p className="text-xs text-muted-foreground">Status</p>
                    <p className="text-xs font-medium text-foreground">
                      {member.active ? "Ativo" : "Desativado"}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Atividade recente da equipa */}
      <div className="surface-card-flat">
        <div className="px-6 py-4 border-b border-border">
          <h2 className="text-sm font-semibold text-foreground">Atividade Recente da Equipe</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Últimas interações registradas</p>
        </div>

        <div className="divide-y divide-border">
          {!recentActivity || recentActivity.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-muted-foreground">
              Sem atividade recente.
            </div>
          ) : (
            recentActivity.map((activity) => {
              const member = members?.find((m) => m.id === activity.createdBy);
              const memberColor = member ? getAvatarColor(member.id) : "bg-muted text-muted-foreground";

              return (
                <div key={activity.id} className="flex items-start gap-4 px-6 py-4 row-interactive">
                  {/* Avatar do membro */}
                  <div className={`h-8 w-8 rounded-full flex items-center justify-center shrink-0 text-xs font-semibold ${memberColor}`}>
                    {getInitials(member?.name ?? null)}
                  </div>

                  {/* Conteúdo */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-medium text-foreground">
                        {member?.name ?? "Usuário"}
                      </span>
                      <span className="text-xs text-muted-foreground">registrou uma</span>
                      <span className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${INTERACTION_COLORS[activity.type] ?? "bg-muted text-muted-foreground"}`}>
                        {INTERACTION_ICONS[activity.type]}
                        {INTERACTION_LABELS[activity.type]}
                      </span>
                    </div>
                    {activity.subject && (
                      <p className="mt-0.5 text-sm text-muted-foreground truncate">{activity.subject}</p>
                    )}
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {format(new Date(activity.occurredAt), "d 'de' MMM 'de' yyyy 'às' HH:mm", { locale: ptBR })}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
