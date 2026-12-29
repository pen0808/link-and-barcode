import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  attachAdminSessionCookie,
  clearFailedLoginAttempts,
  createAdminSessionToken,
  getLoginRateLimitKey,
  isAdminConfigured,
  isLoginRateLimited,
  NO_STORE_HEADERS,
  recordFailedLoginAttempt,
  verifyAdminCredentials,
} from "@/lib/admin-auth";

const loginSchema = z.object({
  username: z.string().max(120).optional().default(""),
  password: z.string().min(1).max(256),
});

export async function POST(request: NextRequest) {
  if (!isAdminConfigured()) {
    return NextResponse.json(
      { error: "Admin analytics is not configured. Set ADMIN_PASSWORD in your environment variables." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  const limitKey = getLoginRateLimitKey(request);
  if (isLoginRateLimited(limitKey)) {
    return NextResponse.json(
      { error: "Too many failed sign-in attempts. Wait 15 minutes and try again." },
      { status: 429, headers: NO_STORE_HEADERS }
    );
  }

  const raw = await request.json().catch(() => null);
  const parsed = loginSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter your administrator credentials." }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const ok = verifyAdminCredentials(parsed.data.username, parsed.data.password);
  if (!ok) {
    recordFailedLoginAttempt(limitKey);
    return NextResponse.json({ error: "Invalid administrator credentials." }, { status: 401, headers: NO_STORE_HEADERS });
  }

  clearFailedLoginAttempts(limitKey);
  const token = createAdminSessionToken("admin", parsed.data.username.trim() || "admin");
  const response = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  return attachAdminSessionCookie(response, request, token);
}
