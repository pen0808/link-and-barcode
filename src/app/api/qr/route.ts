import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";

function isHexColor(value: string) {
  return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(value);
}

export async function GET(request: NextRequest) {
  try {
    const text = (request.nextUrl.searchParams.get("text") || "").trim();
    const fg = request.nextUrl.searchParams.get("fg") || "#111111";
    const bg = request.nextUrl.searchParams.get("bg") || "#ffffff";
    const format = (request.nextUrl.searchParams.get("format") || "png").toLowerCase();

    if (!text) {
      return NextResponse.json({ error: "Provide text or a URL to generate a QR code." }, { status: 400 });
    }
    if (text.length > 2048) {
      return NextResponse.json({ error: "QR content is too long. Use 2048 characters or fewer." }, { status: 400 });
    }
    if (!isHexColor(fg) || !isHexColor(bg)) {
      return NextResponse.json({ error: "QR colors must be valid hex values like #111111." }, { status: 400 });
    }
    if (!["png", "svg"].includes(format)) {
      return NextResponse.json({ error: "QR format must be png or svg." }, { status: 400 });
    }
    if (fg.toLowerCase() === bg.toLowerCase()) {
      return NextResponse.json({ error: "Foreground and background colors must be different." }, { status: 400 });
    }

    const options = { color: { dark: fg, light: bg }, margin: 2, width: 900, errorCorrectionLevel: "H" as const };
    const download = request.nextUrl.searchParams.get("download") === "1";
    const disposition = download ? "attachment" : "inline";

    if (format === "svg") {
      const svg = await QRCode.toString(text, { ...options, type: "svg" });
      return new NextResponse(svg, {
        headers: {
          "Content-Type": "image/svg+xml",
          "Content-Disposition": `${disposition}; filename="linkforge-qr.svg"`,
          "Cache-Control": "no-store"
        }
      });
    }

    const png = await QRCode.toBuffer(text, { ...options, type: "png" });
    return new NextResponse(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        "Content-Disposition": `${disposition}; filename="linkforge-qr.png"`,
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    console.error("Standalone QR generation failed:", error);
    return NextResponse.json({ error: "Could not generate QR code." }, { status: 500 });
  }
}
