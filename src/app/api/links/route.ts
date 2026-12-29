import { NextRequest } from "next/server";
import { nanoid } from "nanoid";
import { z } from "zod";
import { corsJson, corsOptions } from "@/lib/cors";
import {
  attachVisitorCookie,
  extractCountry,
  extractDevice,
  recordAnalyticsEvent,
  resolveBrowserVisitor,
} from "@/lib/analytics-events";
import { describePrismaError, prisma, withPrismaRetry } from "@/lib/prisma";
import { getBaseUrl, normalizeUrl } from "@/lib/url";
import {
  attachWorkspaceCookie,
  createWorkspaceToken,
  getOwnerId,
  hashWorkspaceToken,
  readWorkspaceToken,
} from "@/lib/workspace";

export async function OPTIONS() {
  return corsOptions();
}

const schema = z.object({
  url: z.string().min(1).max(10000),
  title: z.string().max(120).optional(),
  customCode: z.string().max(40).optional(),
  expiresAt: z.string().datetime().optional().or(z.literal("")),
});

export async function GET(request: NextRequest) {
  try {
    const ownerId = getOwnerId(request);
    if (!ownerId) return corsJson([]);

    const links = await withPrismaRetry(() =>
      prisma.link.findMany({
        where: { ownerId },
        include: { _count: { select: { clicks: true } } },
        orderBy: { createdAt: "desc" },
        take: 100,
      })
    );
    return corsJson(
      links.map(
        (link: {
          id: string;
          code: string;
          originalUrl: string;
          title: string | null;
          isActive: boolean;
          expiresAt: Date | null;
          createdAt: Date;
          _count: { clicks: number };
        }) => ({
          id: link.id,
          code: link.code,
          originalUrl: link.originalUrl,
          title: link.title,
          isActive: link.isActive,
          expiresAt: link.expiresAt,
          createdAt: link.createdAt,
          clicks: link._count.clicks,
          shortUrl: `${getBaseUrl(request)}/${link.code}`,
        })
      )
    );
  } catch (error) {
    console.error("Links GET failed:", error);
    return corsJson({ error: describePrismaError(error, "Could not load links.") }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = schema.parse(await request.json());
    const originalUrl = normalizeUrl(body.url);
    const code = body.customCode?.trim() || nanoid(7);
    if (!/^[a-zA-Z0-9_-]{3,40}$/.test(code)) {
      return corsJson(
        { error: "Custom codes must be 3-40 characters and use only letters, numbers, hyphens, or underscores." },
        { status: 400 }
      );
    }
    if (["api", "dashboard", "links", "qr", "analytics", "settings", "barcode", "favicon.ico"].includes(code.toLowerCase())) {
      return corsJson({ error: "That short code is reserved. Choose another one." }, { status: 400 });
    }

    const existingToken = readWorkspaceToken(request);
    const token = existingToken ?? createWorkspaceToken();
    const ownerId = hashWorkspaceToken(token);

    const link = await withPrismaRetry(() =>
      prisma.link.create({
        data: {
          ownerId,
          code,
          originalUrl,
          title: body.title?.trim() || null,
          expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
          qrCode: { create: {} },
        },
      })
    );

    const visitor = resolveBrowserVisitor(request);
    await recordAnalyticsEvent({
      eventType: "short_link_created",
      visitorId: visitor.visitorId,
      resourceId: link.id,
      pagePath: "/",
      source: body.customCode?.trim() ? "custom" : "auto",
      device: extractDevice(request),
      country: extractCountry(request),
      dedupeKey: `lc:${link.id}`,
    });

    const response = corsJson({ ...link, shortUrl: `${getBaseUrl(request)}/${link.code}` }, { status: 201 });
    if (!existingToken) attachWorkspaceCookie(response, request, token);
    if (visitor.isNewCookie) attachVisitorCookie(response, request, visitor.rawToken);
    return response;
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return corsJson({ error: "Enter a valid link (up to 10,000 characters)." }, { status: 400 });
    }
    const rawMessage = error instanceof Error ? error.message : "";
    const conflict = rawMessage.toLowerCase().includes("unique constraint");
    if (conflict) return corsJson({ error: "That short code is already taken." }, { status: 409 });
    const serverError = !rawMessage || /database|prisma|connection|timeout|p10|p20/i.test(rawMessage);
    return corsJson({ error: describePrismaError(error, "Unable to create link.") }, { status: serverError ? 500 : 400 });
  }
}
