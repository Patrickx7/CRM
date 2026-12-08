import { useSignedUrl } from "@/lib/uploads";

/**
 * Renderiza uma <img> cujo src é resolvido sob demanda via signed URL.
 * Aceita o mesmo conjunto de props que <img> (className, style, alt, etc.),
 * trocando apenas `src` por `filename` (o path no bucket privado).
 */
export function SignedImg({
  filename,
  alt = "",
  fallback,
  ...rest
}: Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src"> & {
  filename: string | null | undefined;
  fallback?: React.ReactNode;
}) {
  const { url, isLoading } = useSignedUrl(filename);

  if (!filename) return fallback ? <>{fallback}</> : null;
  if (isLoading || !url) {
    return (
      <span
        aria-hidden
        className="block w-full h-full bg-muted animate-pulse"
        style={{ minHeight: "1rem" }}
      />
    );
  }
  return <img src={url} alt={alt} {...rest} />;
}
