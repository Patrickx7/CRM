import { nanoid } from "nanoid";
import { getSupabaseAdmin } from "./_core/supabase.js";

export const UPLOAD_BUCKET = "uploads";

const MIME_TO_EXT: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "application/pdf": ".pdf",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
};

export const ALLOWED_UPLOAD_MIME = Object.keys(MIME_TO_EXT);
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

function extFor(contentType: string): string {
  return MIME_TO_EXT[contentType] ?? "";
}

/**
 * Assinaturas (magic bytes) dos formatos que aceitamos. .doc e .docx são
 * contêineres (OLE2 e ZIP) — a assinatura confirma o contêiner, não o
 * conteúdo interno, o que já basta para barrar troca grosseira de tipo.
 */
const MIME_SIGNATURES: Record<string, number[][]> = {
  "image/png": [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  "image/jpeg": [[0xff, 0xd8, 0xff]],
  "image/gif": [
    [0x47, 0x49, 0x46, 0x38, 0x37, 0x61],
    [0x47, 0x49, 0x46, 0x38, 0x39, 0x61],
  ],
  "application/pdf": [[0x25, 0x50, 0x44, 0x46]], // %PDF
  "application/msword": [[0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]], // OLE2
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [
    [0x50, 0x4b, 0x03, 0x04], // ZIP
  ],
};

/**
 * O conteúdo confere com o MIME que o cliente declarou? WEBP é tratado à
 * parte: "RIFF" nos bytes 0-3 e "WEBP" nos bytes 8-11.
 */
export function matchesDeclaredType(buffer: Buffer, contentType: string): boolean {
  if (contentType === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP"
    );
  }
  const signatures = MIME_SIGNATURES[contentType];
  // Tipo sem assinatura conhecida: não bloqueia (a allowlist de MIME já filtrou).
  if (!signatures) return true;
  return signatures.some(
    (sig) =>
      buffer.length >= sig.length && sig.every((byte, i) => buffer[i] === byte),
  );
}

/**
 * Sobe um arquivo para o bucket privado `uploads` do Supabase Storage.
 * Retorna apenas o `filename` (path dentro do bucket). A URL é resolvida
 * sob demanda via `attachments.getSignedUrl` (tRPC), que gera uma signed
 * URL de curta duração para cada visualização.
 */
export async function saveUpload(
  buffer: Buffer,
  contentType: string,
): Promise<{ filename: string }> {
  const ext = extFor(contentType);
  const filename = `${nanoid()}${ext}`;
  const supa = getSupabaseAdmin();
  const { error } = await supa.storage
    .from(UPLOAD_BUCKET)
    .upload(filename, buffer, {
      contentType,
      upsert: false,
    });
  if (error) {
    throw new Error(`Upload falhou: ${error.message}`);
  }
  return { filename };
}

/**
 * Cria uma signed UPLOAD URL: o navegador envia o arquivo DIRETO ao Supabase
 * Storage com este token, sem passar pela função serverless (que tem limite
 * de ~4,5 MB de payload na Vercel — causa do erro 413 FUNCTION_PAYLOAD_TOO_LARGE).
 */
export async function createSignedUpload(
  contentType: string,
): Promise<{ filename: string; token: string }> {
  const ext = extFor(contentType);
  const filename = `${nanoid()}${ext}`;
  const supa = getSupabaseAdmin();
  const { data, error } = await supa.storage
    .from(UPLOAD_BUCKET)
    .createSignedUploadUrl(filename);
  if (error || !data?.token) {
    throw new Error(`Falha ao criar URL de upload: ${error?.message ?? "sem dados"}`);
  }
  return { filename, token: data.token };
}

/** Gera uma signed URL temporária para baixar/exibir o arquivo. */
export async function getSignedUploadUrl(
  filename: string,
  expiresInSeconds: number = 60 * 5,
): Promise<{ url: string; expiresAt: Date }> {
  const supa = getSupabaseAdmin();
  const { data, error } = await supa.storage
    .from(UPLOAD_BUCKET)
    .createSignedUrl(filename, expiresInSeconds);
  if (error || !data?.signedUrl) {
    throw new Error(`Falha ao assinar URL: ${error?.message ?? "sem dados"}`);
  }
  return {
    url: data.signedUrl,
    expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
  };
}
