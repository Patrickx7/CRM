// ─────────────────────────────────────────────────────────────────────────────
// Hooks de leads (lê e escreve via tRPC → Supabase Postgres).
// Substitui o antigo store em localStorage. Mantém os nomes de hooks para
// minimizar mudança nas páginas.
// ─────────────────────────────────────────────────────────────────────────────

import { trpc } from "./trpc";
import type { Lead } from "@shared/types";

export type { Lead };
export type LeadStatus = "novo" | "contactado" | "qualificado" | "ganho" | "perdido";

export type LeadInput = {
  name: string;
  lastName?: string;
  badgeName?: string;
  position?: string;
  email?: string;
  phone?: string;
  company?: string;
  address?: string;
  addressNumber?: string;
  addressComplement?: string;
  neighborhood?: string;
  zipCode?: string;
  city?: string;
  state?: string;
  country?: string;
  category?: string;
  status?: LeadStatus;
  source?: string;
  notes?: string;
  assignedTo?: string;
};

// ─── Reads ───────────────────────────────────────────────────────────────────

export function useLeadsList(opts: {
  search?: string;
  archived?: boolean;
  status?: LeadStatus;
  category?: string;
} = {}) {
  const q = trpc.leads.list.useQuery({ archived: false, ...opts });
  return { data: q.data, isLoading: q.isLoading, refetch: q.refetch };
}

export function useLeadById(id: number | null | undefined) {
  return trpc.leads.get.useQuery({ id: id! }, { enabled: id != null });
}

export function useLeadCategories() {
  return trpc.leads.categories.useQuery();
}

// ─── Mutations ───────────────────────────────────────────────────────────────

export function useLeadCreate() {
  const utils = trpc.useUtils();
  return trpc.leads.create.useMutation({
    onSuccess: () => {
      utils.leads.list.invalidate();
      utils.leads.categories.invalidate();
    },
  });
}

export function useLeadUpdate() {
  const utils = trpc.useUtils();
  return trpc.leads.update.useMutation({
    onSuccess: (_d, vars) => {
      utils.leads.list.invalidate();
      utils.leads.categories.invalidate();
      if (vars.id) utils.leads.get.invalidate({ id: vars.id });
    },
  });
}

export function useLeadArchive() {
  const utils = trpc.useUtils();
  return trpc.leads.archive.useMutation({
    onSuccess: () => utils.leads.list.invalidate(),
  });
}

export function useLeadBulkImport() {
  const utils = trpc.useUtils();
  return trpc.leads.importBulk.useMutation({
    onSuccess: () => {
      utils.leads.list.invalidate();
      utils.leads.categories.invalidate();
    },
  });
}
