import { PrismaClient } from "@prisma/client";

function isServerlessRuntime() {
  return Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
}

/**
 * Normalize pooler parameters without ever forcing connection_limit=1.
 * - Port 6543 (Supabase Transaction Pooler) requires pgbouncer=true so Prisma
 *   disables prepared statements that PgBouncer transaction mode cannot pool.
 * - Port 5432 (Supabase Session Pooler) and direct connections support prepared
 *   statements, so pgbouncer=true is NOT injected unless already in the URL.
 * - On serverless/production runtimes, default to a small bounded pool (3) and a
 *   20s pool wait when the URL does not specify them. Bounded pools per warm
 *   instance keep concurrent Vercel functions well within Supabase max_connections.
 */
export function resolveDatabaseUrl(url: string | undefined) {
  if (!url) return url;
  try {
    const parsed = new URL(url);
    if (parsed.port === "6543" && !parsed.searchParams.has("pgbouncer")) {
      parsed.searchParams.set("pgbouncer", "true");
    }
    if (isServerlessRuntime() || process.env.NODE_ENV === "production") {
      if (!parsed.searchParams.has("connection_limit")) {
        parsed.searchParams.set("connection_limit", "3");
      }
      if (!parsed.searchParams.has("pool_timeout")) {
        parsed.searchParams.set("pool_timeout", "20");
      }
    }
    return parsed.toString();
  } catch {
    return url;
  }
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: { db: { url: resolveDatabaseUrl(process.env.DATABASE_URL) } },
  });

// Cache on globalThis in every environment: prevents Next.js dev hot-reload
// duplicates and ensures separately bundled server modules in the same warm
// serverless instance share one PrismaClient (and therefore one pool).
globalForPrisma.prisma = prisma;

// Only genuine connection-level failures that a fresh pooled connection can
// recover from. P2024 (pool exhaustion) is deliberately excluded: retrying a
// failed batch when the pool is saturated multiplies concurrent queries.
const RETRYABLE_PRISMA_CODES = new Set(["P1001", "P1002", "P1008", "P1017"]);
const RETRYABLE_CONNECTION_MESSAGE =
  /can't reach database server|server has closed the connection|econnreset|econnrefused|etimedout|epipe|connection reset by peer/i;

function isRetryableConnectionError(error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  if (code === "P2024") return false;
  if (code && RETRYABLE_PRISMA_CODES.has(code)) return true;
  if (code) return false;
  const message = error instanceof Error ? error.message : "";
  return RETRYABLE_CONNECTION_MESSAGE.test(message);
}

/**
 * Retry a single idempotent operation on transient connection drops only.
 * Never wrap large Promise.all batches or non-idempotent multi-step workflows.
 */
export async function withPrismaRetry<T>(operation: () => Promise<T>, attempts = 3): Promise<T> {
  const maxAttempts = Math.max(1, Math.floor(attempts));
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts - 1 || !isRetryableConnectionError(error)) throw error;
      const delayMs = 200 * 2 ** attempt + Math.floor(Math.random() * 100);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

export function describePrismaError(error: unknown, fallback: string) {
  const code = (error as { code?: string } | null)?.code;
  const message = error instanceof Error ? error.message : "";
  if (!message && !code) return fallback;
  if (/Environment variable not found: DATABASE_URL/.test(message)) {
    return "DATABASE_URL is not set on this deployment. Add it in Vercel → Settings → Environment Variables.";
  }
  if (code === "P2024" || /connection pool timeout|fetching a new connection from the connection pool/i.test(message)) {
    return "Database connection pool is temporarily busy. Please retry in a few moments.";
  }
  if (code === "P1000" || /password authentication failed|invalid password/i.test(message)) {
    return "Database authentication failed. Check the credentials in DATABASE_URL.";
  }
  if (code === "P1001" || code === "P1002" || code === "P1008" || code === "P1017" || /can't reach database server|econnrefused|etimedout/i.test(message)) {
    return "Cannot reach the database server. Check DATABASE_URL and that your Postgres provider allows Vercel connections.";
  }
  if (code === "P2021" || /relation .* does not exist|table .* does not exist/i.test(message)) {
    return "Database tables are missing. Run `npx prisma db push` against your production DATABASE_URL.";
  }
  return fallback;
}

function redactSecrets(text: string) {
  return text
    .replace(/(postgres(?:ql)?:\/\/[^\s:@/]+:)[^@\s/]+(@)/gi, "$1***$2")
    .replace(/(postgres(?:ql)?:\/\/)\S+/gi, "$1***redacted***");
}

/**
 * Log concise, credential-free diagnostics for server logs (code, error class,
 * and the human-readable cause without file paths, query snippets, or URLs).
 */
export function logPrismaServerError(context: string, error: unknown) {
  const code = (error as { code?: string } | null)?.code;
  const name = error instanceof Error ? error.name : typeof error;
  const rawMessage = error instanceof Error ? error.message : String(error);
  const meaningfulLines = rawMessage
    .split("\n")
    .map((line) => line.trim())
    .filter(
      (line) =>
        line &&
        !line.startsWith("Invalid `") &&
        !line.startsWith("→") &&
        !/^\d+\s/.test(line) &&
        !line.includes("node_modules") &&
        !/^[A-Za-z]:\\/.test(line) &&
        !line.startsWith("/var/task/")
    );
  const detail = redactSecrets(meaningfulLines.slice(0, 3).join(" | ") || rawMessage).slice(0, 400);
  console.error(`[prisma] ${context} failed`, { name, code: code || null, detail });
}
