import { NextRequest, NextResponse } from "next/server";
import { nanoid } from "nanoid";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getBaseUrl, normalizeUrl } from "@/lib/url";

const schema = z.object({
  url: z.string().min(4).max(2048),
  title: z.string().max(120).optional(),
  customCode: z.string().max(40).optional(),
  expiresAt: z.string().datetime().optional().or(z.literal(""))
});

export async function GET() {
  try {
    const links = await prisma.link.findMany({
      include: { _count: { select: { clicks: true } } },
      orderBy: { createdAt: "desc" },
      take: 100
    });
    return NextResponse.json(links.map((link: { id: string; code: string; originalUrl: string; title: string | null; isActive: boolean; expiresAt: Date | null; createdAt: Date; _count: { clicks: number } }) => ({
      id: link.id,
      code: link.code,
      originalUrl: link.originalUrl,
      title: link.title,
      isActive: link.isActive,
      expiresAt: link.expiresAt,
      createdAt: link.createdAt,
      clicks: link._count.clicks,
      shortUrl: `${getBaseUrl()}/${link.code}`
    })));
  } catch (error) {
    console.error("Links GET failed:", error);
    return NextResponse.json({ error: "Could not load links. Check your database connection and run Prisma setup." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = schema.parse(await request.json());
    const originalUrl = normalizeUrl(body.url);
    const code = body.customCode?.trim() || nanoid(7);
    if (!/^[a-zA-Z0-9_-]{3,40}$/.test(code)) {
      return NextResponse.json({ error: "Custom codes must be 3-40 characters and use only letters, numbers, hyphens, or underscores." }, { status: 400 });
    }
    if (["api", "dashboard", "links", "qr", "analytics", "settings", "favicon.ico"].includes(code.toLowerCase())) {
      return NextResponse.json({ error: "That short code is reserved. Choose another one." }, { status: 400 });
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
    return NextResponse.json({ ...link, shortUrl: `${getBaseUrl()}/${link.code}` }, { status: 201 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unable to create link.";
    const conflict = message.toLowerCase().includes("unique constraint");
    return NextResponse.json({ error: conflict ? "That short code is already taken." : message }, { status: conflict ? 409 : 400 });
  }
}
