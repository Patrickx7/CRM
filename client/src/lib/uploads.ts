import { trpc } from "@/lib/trpc";
import { getAccessToken } from "@/lib/authStore";
import { supabase } from "@/lib/supabase";

export const ALLOWED_UPLOAD_MIME = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  // Word (.doc / .docx)
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

export type AllowedMime = (typeof ALLOWED_UPLOAD_MIME)[number];

export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/** Valor do atributo `accept` dos inputs de arquivo (imagem, PDF e Word). */
export const UPLOAD_ACCEPT =
  "image/*,application/pdf,.pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const UPLOAD_EXTENSIONS = [".pdf", ".doc", ".docx", ".png", ".jpg", ".jpeg", ".webp", ".gif"];

const EXT_TO_MIME: Record<string, AllowedMime> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

/**
 * Deduz o MIME pela extensão quando o navegador não preenche `file.type`
 * (comum em .doc/.docx). Retorna "" se não reconhecer.
 */
function inferMimeFromName(name: string): string {
  const lower = name.toLowerCase();
  const ext = UPLOAD_EXTENSIONS.find((e) => lower.endsWith(e));
  return ext ? EXT_TO_MIME[ext] : "";
}

/** Pré-checagem de UX (antes do upload): imagem, PDF ou Word. */
export function isAllowedUpload(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  if ((ALLOWED_UPLOAD_MIME as readonly string[]).includes(file.type)) return true;
  const name = file.name.toLowerCase();
  return UPLOAD_EXTENSIONS.some((ext) => name.endsWith(ext));
}

/** Classifica o anexo para exibição (imagem inline vs. link de download). */
export function attachmentType(file: File): "image" | "pdf" | "file" {
  if (file.type.startsWith("image/")) return "image";
  if (file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf"))
    return "pdf";
  return "file";
}

/**
 * Sobe um arquivo para o bucket privado. Retorna o `filename` armazenado.
 * A URL para exibir/baixar é resolvida sob demanda via `useSignedUrl`.
 *
 * Fluxo em 2 passos: (1) pede ao servidor uma signed UPLOAD URL (payload
 * minúsculo) e (2) envia o arquivo DIRETO ao Supabase Storage. Os bytes não
 * passam pela função serverless da Vercel, que limita o corpo a ~4,5 MB
 * (413 FUNCTION_PAYLOAD_TOO_LARGE) — por isso PDFs maiores falhavam antes.
 */
export async function uploadFile(file: File): Promise<{ filename: string }> {
  // Alguns navegadores não preenchem file.type para .doc/.docx — inferimos
  // pela extensão para não recusar um Word válido.
  const contentType = file.type || inferMimeFromName(file.name);
  if (!(ALLOWED_UPLOAD_MIME as readonly string[]).includes(contentType)) {
    throw new Error(
      "Tipo de arquivo não permitido (use imagem, PDF ou Word).",
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Arquivo acima do limite de 20 MB.");
  }

  const token = await getAccessToken();
  if (!token) throw new Error("Sessão expirada — faça login novamente.");

  // 1) Servidor autoriza e devolve destino + token de upload de uso único.
  const resp = await fetch("/api/upload-url", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ contentType }),
  });
  if (!resp.ok) {
    const detail = await resp.text().catch(() => "");
    throw new Error(`Falha no upload (${resp.status}) ${detail}`);
  }
  const { filename, token: uploadToken } = (await resp.json()) as {
    filename: string;
    token: string;
  };

  // 2) Browser → Supabase Storage direto (sem passar pela Vercel).
  const { error } = await supabase.storage
    .from("uploads")
    .uploadToSignedUrl(filename, uploadToken, file, { contentType });
  if (error) {
    throw new Error(`Falha no upload: ${error.message}`);
  }
  return { filename };
}

/**
 * Resolve uma signed URL para um filename do bucket. Cacheado pelo React Query
 * por 4 minutos (signed URLs duram 5, então sobra 1 minuto de margem).
 * Aceita null/undefined/"" e devolve `undefined` — usar para componentes que
 * podem não ter anexo ainda.
 */
export function useSignedUrl(filename: string | null | undefined): {
  url: string | undefined;
  isLoading: boolean;
} {
  const enabled = !!filename && filename.length > 0;
  const query = trpc.attachments.getSignedUrl.useQuery(
    { filename: filename ?? "" },
    {
      enabled,
      staleTime: 4 * 60 * 1000,
      gcTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
    },
  );
  return {
    url: enabled ? query.data?.url : undefined,
    isLoading: enabled && query.isLoading,
  };
}
