import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getDevice } from "@/lib/url";

type Context = { params: Promise<{ code: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  const { code } = await params;
  const link = await prisma.link.findUnique({ where: { code } });

  if (!link || !link.isActive || (link.expiresAt && link.expiresAt <= new Date())) {
    return new NextResponse("This LinkForge link is unavailable or has expired.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  // Record the click, but never block the redirect if analytics writes fail.
  try {
    const userAgent = request.headers.get("user-agent") || "";
    const source = request.nextUrl.searchParams.get("src") === "qr" ? "qr" : "link";
    await prisma.click.create({
      data: {
        linkId: link.id,
        referrer: request.headers.get("referer"),
        userAgent: userAgent.slice(0, 500),
        device: getDevice(userAgent),
        source
      }
    });
  } catch (error) {
    console.error("Click tracking failed:", error);
  }

  return NextResponse.redirect(link.originalUrl, 302);
}
