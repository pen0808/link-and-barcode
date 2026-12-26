import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { getBaseUrl } from "@/lib/url";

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

function isHexColor(value: string) {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value);
}

export async function GET(request: NextRequest, { params }: Context) {
  try {
    const { id } = await params;
    const link = await prisma.link.findUnique({ where: { id }, include: { qrCode: true } });
    if (!link) return json({ error: "Link not found." }, { status: 404 });

    const fg = request.nextUrl.searchParams.get("fg") || link.qrCode?.foreground || "#111111";
    const bg = request.nextUrl.searchParams.get("bg") || link.qrCode?.background || "#ffffff";
    const format = (request.nextUrl.searchParams.get("format") || "png").toLowerCase();

    if (!isHexColor(fg) || !isHexColor(bg)) {
      return json({ error: "QR colors must be valid hex values like #111111." }, { status: 400 });
    }
    if (!["png", "svg"].includes(format)) {
      return json({ error: "QR format must be png or svg." }, { status: 400 });
    }
    if (fg.toLowerCase() === bg.toLowerCase()) {
      return json({ error: "Foreground and background colors must be different." }, { status: 400 });
    }

    const target = `${getBaseUrl(request)}/${link.code}?src=qr`;
    const options = { color: { dark: fg, light: bg }, margin: 2, width: 900, errorCorrectionLevel: "H" as const };

    if (format === "svg") {
      const svg = await QRCode.toString(target, { ...options, type: "svg" });
      return new NextResponse(svg, {
        headers: {
          ...corsHeaders,
          "Content-Type": "image/svg+xml",
          "Content-Disposition": `attachment; filename="linkforge-${link.code}.svg"`,
          "Cache-Control": "no-store"
        }
      });
    }

    const png = await QRCode.toBuffer(target, { ...options, type: "png" });
    return new NextResponse(new Uint8Array(png), {
      headers: {
        ...corsHeaders,
        "Content-Type": "image/png",
        "Content-Disposition": `attachment; filename="linkforge-${link.code}.png"`,
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    console.error("QR generation failed:", error);
    return json({ error: "Could not generate QR code." }, { status: 500 });
  }
}
