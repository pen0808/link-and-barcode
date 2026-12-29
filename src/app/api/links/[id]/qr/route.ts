import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import {
  extractCountry,
  extractDevice,
  readExistingBrowserVisitorId,
  recordAnalyticsEvent,
} from "@/lib/analytics-events";
import { corsHeaders, corsJson, corsOptions } from "@/lib/cors";
import { prisma, withPrismaRetry } from "@/lib/prisma";
import { getBaseUrl } from "@/lib/url";
import { getOwnerId } from "@/lib/workspace";

type Context = { params: Promise<{ id: string }> };

export async function OPTIONS() {
  return corsOptions();
}

function isHexColor(value: string) {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value);
}

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const ownerId = getOwnerId(request);
    if (!ownerId) return corsJson({ error: "Link not found." }, { status: 404 });

    const { id } = await params;
    const link = await withPrismaRetry(() =>
      prisma.link.findFirst({ where: { id, ownerId }, include: { qrCode: true } })
    );
    if (!link) return corsJson({ error: "Link not found." }, { status: 404 });

    const fg = request.nextUrl.searchParams.get("fg") || link.qrCode?.foreground || "#111111";
    const bg = request.nextUrl.searchParams.get("bg") || link.qrCode?.background || "#ffffff";
    const format = (request.nextUrl.searchParams.get("format") || "png").toLowerCase();

    if (!isHexColor(fg) || !isHexColor(bg)) {
      return corsJson({ error: "QR colors must be valid hex values like #111111." }, { status: 400 });
    }
    if (!["png", "svg"].includes(format)) {
      return corsJson({ error: "QR format must be png or svg." }, { status: 400 });
    }
    if (fg.toLowerCase() === bg.toLowerCase()) {
      return corsJson({ error: "Foreground and background colors must be different." }, { status: 400 });
    }

    const target = `${getBaseUrl(request)}/${link.code}?src=qr`;
    const options = { color: { dark: fg, light: bg }, margin: 2, width: 900, errorCorrectionLevel: "H" as const };
    const optionSummary =
      fg.toLowerCase() === "#111111" && bg.toLowerCase() === "#ffffff" ? "short-link | default-colors" : "short-link | custom-colors";
    const visitorId = readExistingBrowserVisitorId(request);

    if (format === "svg") {
      const svg = await QRCode.toString(target, { ...options, type: "svg" });
      await recordAnalyticsEvent({
        eventType: "qr_downloaded",
        visitorId,
        resourceId: link.id,
        exportFormat: "svg",
        source: "link",
        optionSummary,
        device: extractDevice(request),
        country: extractCountry(request),
        upsertVisitor: Boolean(visitorId),
      });
      return new NextResponse(svg, {
        headers: {
          ...corsHeaders,
          "Content-Type": "image/svg+xml",
          "Content-Disposition": `attachment; filename="pencoder-${link.code}.svg"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const png = await QRCode.toBuffer(target, { ...options, type: "png" });
    await recordAnalyticsEvent({
      eventType: "qr_downloaded",
      visitorId,
      resourceId: link.id,
      exportFormat: "png",
      source: "link",
      optionSummary,
      device: extractDevice(request),
      country: extractCountry(request),
      upsertVisitor: Boolean(visitorId),
    });
    return new NextResponse(new Uint8Array(png), {
      headers: {
        ...corsHeaders,
        "Content-Type": "image/png",
        "Content-Disposition": `attachment; filename="pencoder-${link.code}.png"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("QR generation failed:", error);
    return corsJson({ error: "Could not generate QR code." }, { status: 500 });
  }
}
