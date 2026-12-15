import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { normalizeUrl } from "@/lib/url";

type Context = { params: Promise<{ id: string }> };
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

export async function PATCH(request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const body = await request.json();
    const data: { originalUrl?: string; title?: string | null; isActive?: boolean; expiresAt?: Date | null } = {};

    if (typeof body.url === "string") data.originalUrl = normalizeUrl(body.url);
    if (typeof body.title === "string") data.title = body.title.trim() || null;
    if (typeof body.isActive === "boolean") data.isActive = body.isActive;
    if (typeof body.expiresAt === "string") data.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    if (Object.keys(data).length === 0) {
      return json({ error: "No valid fields to update." }, { status: 400 });
    }

    const link = await prisma.link.update({ where: { id }, data });
    return json(link);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Update failed.";
    const notFound = message.toLowerCase().includes("record to update not found");
    return json({ error: notFound ? "Link not found." : message }, { status: notFound ? 404 : 400 });
  }
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    await prisma.link.delete({ where: { id } });
    return json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Delete failed.";
    const notFound = message.toLowerCase().includes("record to delete does not exist");
    return json({ error: notFound ? "Link not found." : message }, { status: notFound ? 404 : 500 });
  }
}
