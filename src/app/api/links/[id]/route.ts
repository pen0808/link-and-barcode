import { NextRequest } from "next/server";
import { corsJson, corsOptions } from "@/lib/cors";
import { describePrismaError, prisma, withPrismaRetry } from "@/lib/prisma";
import { normalizeUrl } from "@/lib/url";
import { getOwnerId } from "@/lib/workspace";

type Context = { params: Promise<{ id: string }> };

export async function OPTIONS() {
  return corsOptions();
}

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const ownerId = getOwnerId(request);
    if (!ownerId) return corsJson({ error: "Link not found." }, { status: 404 });

    const { id } = await params;
    const body = await request.json();
    const data: { originalUrl?: string; title?: string | null; isActive?: boolean; expiresAt?: Date | null } = {};

    if (typeof body.url === "string") data.originalUrl = normalizeUrl(body.url);
    if (typeof body.title === "string") data.title = body.title.trim() || null;
    if (typeof body.isActive === "boolean") data.isActive = body.isActive;
    if (typeof body.expiresAt === "string") {
      if (body.expiresAt) {
        const parsed = new Date(body.expiresAt);
        if (Number.isNaN(parsed.getTime())) return corsJson({ error: "Invalid expiration date." }, { status: 400 });
        data.expiresAt = parsed;
      } else {
        data.expiresAt = null;
      }
    }
    if (Object.keys(data).length === 0) {
      return corsJson({ error: "No valid fields to update." }, { status: 400 });
    }

    const updated = await withPrismaRetry(() => prisma.link.updateMany({ where: { id, ownerId }, data }));
    if (updated.count === 0) return corsJson({ error: "Link not found." }, { status: 404 });

    const link = await withPrismaRetry(() => prisma.link.findFirst({ where: { id, ownerId } }));
    return corsJson(link);
  } catch (error) {
    const rawMessage = error instanceof Error ? error.message : "";
    const serverError = !rawMessage || /database|prisma|connection|timeout|p10|p20/i.test(rawMessage);
    return corsJson(
      { error: describePrismaError(error, "Update failed.") },
      { status: serverError ? 500 : 400 }
    );
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  try {
    const ownerId = getOwnerId(request);
    if (!ownerId) return corsJson({ error: "Link not found." }, { status: 404 });

    const { id } = await params;
    const deleted = await withPrismaRetry(() => prisma.link.deleteMany({ where: { id, ownerId } }));
    if (deleted.count === 0) return corsJson({ error: "Link not found." }, { status: 404 });

    return corsJson({ success: true });
  } catch (error) {
    return corsJson({ error: describePrismaError(error, "Delete failed.") }, { status: 500 });
  }
}
