import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { prisma, withPrismaRetry } from "@/lib/prisma";
import { getDevice } from "@/lib/url";

export const VISITOR_COOKIE = "pencoder_vid";
const VISITOR_TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,128}$/;

export const ALL_EVENT_TYPES = [
  "page_view",
  "short_link_created",
  "short_link_clicked",
  "qr_generated",
  "qr_downloaded",
  "barcode_generated",
  "barcode_downloaded",
] as const;

export type AnalyticsEventType = (typeof ALL_EVENT_TYPES)[number];

export const CLIENT_TRACKABLE_EVENT_TYPES = [
  "page_view",
  "qr_generated",
  "qr_downloaded",
  "barcode_generated",
  "barcode_downloaded",
] as const;

export type ClientTrackableEventType = (typeof CLIENT_TRACKABLE_EVENT_TYPES)[number];

export function hashVisitorToken(rawToken: string) {
  return crypto.createHash("sha256").update(`vid:${rawToken}`).digest("hex").slice(0, 40);
}

export function readExistingBrowserVisitorId(request: NextRequest): string | null {
  const existing = request.cookies.get(VISITOR_COOKIE)?.value?.trim();
  if (existing && VISITOR_TOKEN_PATTERN.test(existing)) {
    return hashVisitorToken(existing);
  }
  return null;
}

export function resolveBrowserVisitor(request: NextRequest): {
  visitorId: string;
  rawToken: string;
  isNewCookie: boolean;
} {
  const existing = request.cookies.get(VISITOR_COOKIE)?.value?.trim();
  if (existing && VISITOR_TOKEN_PATTERN.test(existing)) {
    return { visitorId: hashVisitorToken(existing), rawToken: existing, isNewCookie: false };
  }
  const rawToken = crypto.randomBytes(24).toString("base64url");
  return { visitorId: hashVisitorToken(rawToken), rawToken, isNewCookie: true };
}

export function attachVisitorCookie(response: NextResponse, request: NextRequest, rawToken: string) {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || request.nextUrl.protocol.replace(":", "");
  response.cookies.set(VISITOR_COOKIE, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: proto === "https",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}

export function extractCountry(request: NextRequest): string | null {
  const raw =
    request.headers.get("x-vercel-ip-country") ||
    request.headers.get("cf-ipcountry") ||
    "";
  const code = raw.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code) || code === "XX" || code === "T1") return null;
  return code;
}

export function extractDevice(request: NextRequest): string | null {
  const ua = (request.headers.get("user-agent") || "").trim();
  if (!ua) return null;
  return getDevice(ua);
}

export function deriveRedirectVisitorId(request: NextRequest): { visitorId: string | null; hasCookie: boolean } {
  const existing = request.cookies.get(VISITOR_COOKIE)?.value?.trim();
  if (existing && VISITOR_TOKEN_PATTERN.test(existing)) {
    return { visitorId: hashVisitorToken(existing), hasCookie: true };
  }
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip")?.trim() ||
    "";
  const ua = (request.headers.get("user-agent") || "").trim();
  if (!ip && !ua) return { visitorId: null, hasCookie: false };
  const salt = process.env.ADMIN_SESSION_SECRET || process.env.DATABASE_URL || "pencoder-anon-salt";
  const visitorId = crypto
    .createHmac("sha256", salt)
    .update(`redir:${ip}|${ua.slice(0, 160)}`)
    .digest("hex")
    .slice(0, 40);
  return { visitorId, hasCookie: false };
}

export type RecordEventInput = {
  eventType: AnalyticsEventType;
  visitorId?: string | null;
  resourceId?: string | null;
  pagePath?: string | null;
  format?: string | null;
  exportFormat?: string | null;
  source?: string | null;
  optionSummary?: string | null;
  device?: string | null;
  country?: string | null;
  dedupeKey?: string | null;
  upsertVisitor?: boolean;
};

export async function recordAnalyticsEvent(input: RecordEventInput) {
  try {
    if (input.visitorId && input.upsertVisitor !== false) {
      const now = new Date();
      await withPrismaRetry(
        () =>
          prisma.visitor.upsert({
            where: { id: input.visitorId! },
            update: { lastSeenAt: now },
            create: { id: input.visitorId!, firstSeenAt: now, lastSeenAt: now },
          }),
        2
      );
    }

    await withPrismaRetry(
      () =>
        prisma.analyticsEvent.create({
          data: {
            eventType: input.eventType,
            visitorId: input.visitorId ?? null,
            resourceId: input.resourceId ?? null,
            pagePath: input.pagePath ?? null,
            format: input.format ?? null,
            exportFormat: input.exportFormat ?? null,
            source: input.source ?? null,
            optionSummary: input.optionSummary ?? null,
            device: input.device ?? null,
            country: input.country ?? null,
            dedupeKey: input.dedupeKey ?? null,
          },
        }),
      2
    );
  } catch (error: unknown) {
    const code = (error as { code?: string } | null)?.code;
    const message = error instanceof Error ? error.message : "";
    if (code === "P2002" || message.toLowerCase().includes("unique constraint")) {
      return; // Deduplicated idempotent event
    }
    console.error("Analytics event recording failed:", error);
  }
}

const trackRateMap = new Map<string, { count: number; resetAt: number }>();
export function isTrackRateLimited(visitorKey: string) {
  const now = Date.now();
  const bucket = trackRateMap.get(visitorKey);
  if (!bucket || now > bucket.resetAt) {
    trackRateMap.set(visitorKey, { count: 1, resetAt: now + 60_000 });
    return false;
  }
  if (bucket.count >= 90) return true;
  bucket.count += 1;
  return false;
}
