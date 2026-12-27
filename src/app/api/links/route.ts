import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getBaseUrl, normalizeUrl } from "@/lib/url";

const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
function json(body: unknown, init?: ResponseInit) {
  const res = NextResponse.json(body, init);
  for (const [k, v] of Object.entries(corsHeaders)) res.headers.set(k, v);
  return res;
}
export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

const schema = z.object({
  url: z.string().min(1).max(10000),
  title: z.string().max(120).optional(),
  customCode: z.string().max(40).optional(),
  expiresAt: z.string().datetime().optional().or(z.literal(""))
});

export async function GET(request: NextRequest) {
  try {
    const links = await prisma.link.findMany({
      include: { _count: { select: { clicks: true } } },
      orderBy: { createdAt: "desc" },
      take: 100
    });
    return json(links.map((link: { id: string; code: string; originalUrl: string; title: string | null; isActive: boolean; expiresAt: Date | null; createdAt: Date; _count: { clicks: number } }) => ({
      id: link.id,
      code: link.code,
      originalUrl: link.originalUrl,
      title: link.title,
      isActive: link.isActive,
      expiresAt: link.expiresAt,
      createdAt: link.createdAt,
      clicks: link._count.clicks,
      shortUrl: `${getBaseUrl(request)}/${link.code}`
    })));
  } catch (error) {
    console.error("Links GET failed:", error);
    return json({ error: "Could not load links. Check your database connection and run Prisma setup." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = schema.parse(await request.json());
    const originalUrl = normalizeUrl(body.url);
    const code = body.customCode?.trim() || nanoid(7);
    if (!/^[a-zA-Z0-9_-]{3,40}$/.test(code)) {
      return json({ error: "Custom codes must be 3-40 characters and use only letters, numbers, hyphens, or underscores." }, { status: 400 });
    }
    if (["api", "dashboard", "links", "qr", "analytics", "settings", "favicon.ico"].includes(code.toLowerCase())) {
      return json({ error: "That short code is reserved. Choose another one." }, { status: 400 });
    }
    const link = await prisma.link.create({
      data: {
        code,
        originalUrl,
        title: body.title?.trim() || null,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
        qrCode: { create: {} }
      }
    });
    return json({ ...link, shortUrl: `${getBaseUrl(request)}/${link.code}` }, { status: 201 });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return json({ error: "Enter a valid link (up to 10,000 characters)." }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : "Unable to create link.";
    const conflict = message.toLowerCase().includes("unique constraint");
    return json({ error: conflict ? "That short code is already taken." : message }, { status: conflict ? 409 : 400 });
  }
}
