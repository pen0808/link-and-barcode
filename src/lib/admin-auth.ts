import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

export const ADMIN_SESSION_COOKIE = "pencoder_admin";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export const NO_STORE_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store, no-cache, must-revalidate, private",
  Pragma: "no-cache",
};

export type AdminSession = {
  sub: string;
  role: "admin" | string;
  iat: number;
  exp: number;
};

type AttemptBucket = { count: number; resetAt: number };
const loginAttempts = new Map<string, AttemptBucket>();
const MAX_FAILED_ATTEMPTS = 8;
const LOCK_WINDOW_MS = 15 * 60 * 1000;

export function isAdminConfigured() {
  return Boolean((process.env.ADMIN_PASSWORD || "").trim());
}

export function getExpectedAdminUsername() {
  return (process.env.ADMIN_USERNAME || "").trim();
}

function getSigningKey(): Buffer | null {
  const explicit = (process.env.ADMIN_SESSION_SECRET || "").trim();
  if (explicit) {
    return crypto.createHash("sha256").update(`pencoder-admin-explicit:${explicit}`).digest();
  }
  const password = (process.env.ADMIN_PASSWORD || "").trim();
  if (!password) return null;
  const dbHint = (process.env.DATABASE_URL || "").trim();
  return crypto
    .createHmac("sha256", "pencoder-admin-session-v1")
    .update(`${password}\0${dbHint}`)
    .digest();
}

function timingSafeTextEqual(a: string, b: string) {
  const ha = crypto.createHash("sha256").update(a, "utf8").digest();
  const hb = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function verifyAdminCredentials(username: string, password: string) {
  const expectedPassword = (process.env.ADMIN_PASSWORD || "").trim();
  if (!expectedPassword) return false;
  const expectedUsername = getExpectedAdminUsername();
  if (expectedUsername && !timingSafeTextEqual(username.trim(), expectedUsername)) {
    return false;
  }
  return timingSafeTextEqual(password, expectedPassword);
}

export function createAdminSessionToken(role = "admin", sub = "admin") {
  const key = getSigningKey();
  if (!key) throw new Error("Admin authentication is not configured.");
  const now = Math.floor(Date.now() / 1000);
  const payload: AdminSession = {
    sub,
    role,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", key).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyAdminSessionToken(token: string | undefined): AdminSession | null {
  if (!token) return null;
  const key = getSigningKey();
  if (!key) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expectedSig = crypto.createHmac("sha256", key).update(body).digest("base64url");
  const actualBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (actualBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as AdminSession;
    const now = Math.floor(Date.now() / 1000);
    if (!parsed || typeof parsed.role !== "string" || typeof parsed.exp !== "number" || parsed.exp <= now) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function getAdminSessionFromRequest(request: NextRequest): AdminSession | null {
  return verifyAdminSessionToken(request.cookies.get(ADMIN_SESSION_COOKIE)?.value);
}

export async function getServerAdminSession(): Promise<AdminSession | null> {
  const store = await cookies();
  return verifyAdminSessionToken(store.get(ADMIN_SESSION_COOKIE)?.value);
}

export function requireAdminApi(
  request: NextRequest
): { ok: true; session: AdminSession } | { ok: false; response: NextResponse } {
  const session = getAdminSessionFromRequest(request);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Authentication required." }, { status: 401, headers: NO_STORE_HEADERS }),
    };
  }
  if (session.role !== "admin") {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden." }, { status: 403, headers: NO_STORE_HEADERS }),
    };
  }
  return { ok: true, session };
}

export function attachAdminSessionCookie(response: NextResponse, request: NextRequest, token: string) {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || request.nextUrl.protocol.replace(":", "");
  response.cookies.set(ADMIN_SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: proto === "https",
    path: "/",
    maxAge: SESSION_TTL_SECONDS,
  });
  return response;
}

export function clearAdminSessionCookie(response: NextResponse, request: NextRequest) {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || request.nextUrl.protocol.replace(":", "");
  response.cookies.set(ADMIN_SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: proto === "https",
    path: "/",
    maxAge: 0,
  });
  return response;
}

export function getLoginRateLimitKey(request: NextRequest) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "local";
  return crypto.createHash("sha256").update(ip).digest("hex").slice(0, 16);
}

export function isLoginRateLimited(key: string) {
  const entry = loginAttempts.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    loginAttempts.delete(key);
    return false;
  }
  return entry.count >= MAX_FAILED_ATTEMPTS;
}

export function recordFailedLoginAttempt(key: string) {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOCK_WINDOW_MS });
  } else {
    entry.count += 1;
  }
}

export function clearFailedLoginAttempts(key: string) {
  loginAttempts.delete(key);
}
