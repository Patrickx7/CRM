/**
 * Rate limiter in-memory simples: cada chave (ex: userId) tem um contador
 * com janela deslizante de N segundos. Quando excede o limite, rejeita.
 *
 * Limitações conhecidas (aceitáveis pro nosso uso):
 * - Em serverless multi-instância (Vercel) cada instância tem seu Map
 *   independente. O limite efetivo é por instância. Para limite global
 *   verdadeiro precisaria Redis/Upstash — fora do escopo agora.
 * - Estado se perde em cold start. Para abuso real isso é OK porque o
 *   atacante teria que sincronizar com novas instâncias.
 */

type Bucket = { count: number; resetAt: number };

const buckets = new Map<string, Bucket>();

/**
 * Tenta consumir 1 token. Retorna `true` se passou, `false` se estourou
 * o limite. A chave normalmente é o userId, mas pode ser ip+rota também.
 */
export function rateLimit(opts: {
  key: string;
  max: number;
  windowMs: number;
}): { allowed: boolean; remaining: number; resetIn: number } {
  const now = Date.now();
  const bucket = buckets.get(opts.key);

  if (!bucket || bucket.resetAt < now) {
    buckets.set(opts.key, { count: 1, resetAt: now + opts.windowMs });
    return { allowed: true, remaining: opts.max - 1, resetIn: opts.windowMs };
  }

  if (bucket.count >= opts.max) {
    return { allowed: false, remaining: 0, resetIn: bucket.resetAt - now };
  }

  bucket.count += 1;
  return {
    allowed: true,
    remaining: opts.max - bucket.count,
    resetIn: bucket.resetAt - now,
  };
}

// Limpa buckets expirados periodicamente para não vazar memória em
// instâncias longas. Roda a cada 5 min.
if (typeof globalThis !== "undefined" && !(globalThis as { __rateLimitGc?: NodeJS.Timeout }).__rateLimitGc) {
  const gc = setInterval(() => {
    const now = Date.now();
    buckets.forEach((b, key) => {
      if (b.resetAt < now) buckets.delete(key);
    });
  }, 5 * 60 * 1000);
  // Não impede o processo de sair (em Vercel functions essas isolated
  // instances morrem após idle).
  if (typeof gc.unref === "function") gc.unref();
  (globalThis as { __rateLimitGc?: NodeJS.Timeout }).__rateLimitGc = gc;
}
