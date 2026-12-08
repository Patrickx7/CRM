// ─────────────────────────────────────────────────────────────────────────────
// Hooks de etapas do pipeline (lê e escreve via tRPC → Supabase Postgres).
// ─────────────────────────────────────────────────────────────────────────────

import { trpc } from "./trpc";
import type { PipelineStage } from "@shared/types";

export type { PipelineStage };

// ─── Reads ───────────────────────────────────────────────────────────────────

export function usePipelineStages() {
  const q = trpc.pipeline.stages.useQuery();
  return { data: q.data, isLoading: q.isLoading, isError: q.isError, refetch: q.refetch };
}

// ─── Mutations ───────────────────────────────────────────────────────────────

export function useStageCreate() {
  const utils = trpc.useUtils();
  return trpc.pipeline.createStage.useMutation({
    onSuccess: () => utils.pipeline.stages.invalidate(),
  });
}

export function useStageUpdate() {
  const utils = trpc.useUtils();
  return trpc.pipeline.updateStage.useMutation({
    onSuccess: () => utils.pipeline.stages.invalidate(),
  });
}

export function useStageDelete() {
  const utils = trpc.useUtils();
  return trpc.pipeline.deleteStage.useMutation({
    onSuccess: () => utils.pipeline.stages.invalidate(),
  });
}
