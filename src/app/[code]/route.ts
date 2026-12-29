import { NextRequest, NextResponse } from "next/server";
import {
  deriveRedirectVisitorId,
  extractCountry,
  extractDevice,
  recordAnalyticsEvent,
} from "@/lib/analytics-events";
import { prisma, withPrismaRetry } from "@/lib/prisma";
import { getDevice } from "@/lib/url";

type Context = { params: Promise<{ code: string }> };

export async function GET(request: NextRequest, { params }: Context) {
  const { code } = await params;
  const link = await withPrismaRetry(() => prisma.link.findUnique({ where: { code } }));

  if (!link || !link.isActive || (link.expiresAt && link.expiresAt <= new Date())) {
    return new NextResponse("This pencoder link is unavailable or has expired.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }

  // Record the click, but never block the redirect if analytics writes fail.
  try {
    const userAgent = request.headers.get("user-agent") || "";
    const source = request.nextUrl.searchParams.get("src") === "qr" ? "qr" : "link";
    const country = extractCountry(request);
    const device = extractDevice(request) || getDevice(userAgent);
    const click = await withPrismaRetry(() => prisma.click.create({
      data: {
        linkId: link.id,
        referrer: request.headers.get("referer"),
        userAgent: userAgent.slice(0, 500),
        device,
        country,
        source
      }
    }), 2);

    const visitor = deriveRedirectVisitorId(request);
    await recordAnalyticsEvent({
      eventType: "short_link_clicked",
      visitorId: visitor.visitorId,
      resourceId: link.id,
      pagePath: `/${link.code}`,
      source,
      device,
      country,
      dedupeKey: `clk:${click.id}`,
      upsertVisitor: visitor.hasCookie,
    });
  } catch (error) {
    console.error("Click tracking failed:", error);
  }

  return NextResponse.redirect(link.originalUrl, 302);
}
