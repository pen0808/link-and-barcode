import { PrismaClient } from "@prisma/client";

// Serverless functions are short-lived: cap each instance to one connection and
// disable prepared statements when talking to poolers (Supabase / PgBouncer / Neon).
function serverlessUrl(url: string | undefined) {
  if (!url || !process.env.VERCEL) return url;
  try {
    const parsed = new URL(url);
    if (!parsed.searchParams.has("pgbouncer")) parsed.searchParams.set("pgbouncer", "true");
    if (!parsed.searchParams.has("connection_limit")) parsed.searchParams.set("connection_limit", "1");
    return parsed.toString();
  } catch {
    return url;
  }
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
export const prisma = globalForPrisma.prisma ?? new PrismaClient({
  datasources: { db: { url: serverlessUrl(process.env.DATABASE_URL) } }
});
if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;

const TRANSIENT_ERROR = /can't reach database server|can't connect|connection|timeout|pool_timeout|initialization|econnrefused|etimedout|epipe|p1001|p1002|p1008|p1017|p2024/i;

// Cold starts and pooled Postgres connections can fail once before succeeding.
export async function withPrismaRetry<T>(operation: () => Promise<T>, attempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      if (attempt === attempts - 1 || !TRANSIENT_ERROR.test(message)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
  throw lastError;
}

export function describePrismaError(error: unknown, fallback: string) {
  const message = error instanceof Error ? error.message : "";
  if (!message) return fallback;
  if (/Environment variable not found: DATABASE_URL/.test(message)) {
    return "DATABASE_URL is not set on this deployment. Add it in Vercel → Settings → Environment Variables.";
  }
  if (/can't reach database server|can't connect|econnrefused|etimedout|p1001|p1002|p1008|p2024|pool_timeout/i.test(message)) {
    return "Cannot reach the database server. Check DATABASE_URL and that your Postgres provider allows Vercel connections.";
  }
  if (/does not exist|relation .* does not exist|table .* does not exist/i.test(message)) {
    return "Database tables are missing. Run `npx prisma db push` against your production DATABASE_URL.";
  }
  if (/password authentication failed|invalid password|p1000/i.test(message)) {
    return "Database authentication failed. Check the credentials in DATABASE_URL.";
  }
  const firstLine = message.split("\n").map((line) => line.trim()).find(Boolean) || fallback;
  return `${fallback} ${firstLine.slice(0, 220)}`;
}
