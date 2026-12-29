import { NextRequest } from "next/server";
import { z } from "zod";
import { BARCODE_FORMAT_MAP, type BarcodeFormatId } from "@/components/barcode/barcode-config";
import { corsJson, corsOptions } from "@/lib/cors";
import {
  attachVisitorCookie,
  CLIENT_TRACKABLE_EVENT_TYPES,
  extractCountry,
  extractDevice,
  isTrackRateLimited,
  recordAnalyticsEvent,
  resolveBrowserVisitor,
} from "@/lib/analytics-events";

export async function OPTIONS() {
  return corsOptions();
}

const trackSchema = z.object({
  eventType: z.enum(CLIENT_TRACKABLE_EVENT_TYPES),
  pagePath: z.enum(["/", "/barcode"]).optional(),
  format: z.string().max(40).optional(),
  exportFormat: z.enum(["png", "svg"]).optional(),
  source: z.enum(["custom", "link"]).optional(),
  optionSummary: z.string().max(80).optional(),
  clientEventId: z
    .string()
    .regex(/^[A-Za-z0-9_-]{8,80}$/)
    .optional(),
});

export async function POST(request: NextRequest) {
  try {
    const raw = await request.json().catch(() => null);
    const parsed = trackSchema.safeParse(raw);
    if (!parsed.success) {
      return corsJson({ error: "Invalid analytics event payload." }, { status: 400 });
    }

    const payload = parsed.data;
    if (
      (payload.eventType === "barcode_generated" || payload.eventType === "barcode_downloaded") &&
      (!payload.format || !(payload.format in BARCODE_FORMAT_MAP))
    ) {
      return corsJson({ error: "Unsupported barcode format." }, { status: 400 });
    }

    if (
      (payload.eventType === "qr_downloaded" || payload.eventType === "barcode_downloaded") &&
      !payload.exportFormat
    ) {
      return corsJson({ error: "Export format is required for download events." }, { status: 400 });
    }

    const visitor = resolveBrowserVisitor(request);
    if (isTrackRateLimited(visitor.visitorId)) {
      return corsJson({ error: "Too many analytics events." }, { status: 429 });
    }

    const safeOption = payload.optionSummary?.replace(/[^a-zA-Z0-9_\- |,:]/g, "").slice(0, 80) || null;
    const dedupeKey = payload.clientEventId
      ? `${payload.eventType}:${visitor.visitorId}:${payload.clientEventId}`
      : null;

    await recordAnalyticsEvent({
      eventType: payload.eventType,
      visitorId: visitor.visitorId,
      pagePath: payload.pagePath ?? null,
      format:
        payload.format && payload.format in BARCODE_FORMAT_MAP
          ? (payload.format as BarcodeFormatId)
          : null,
      exportFormat: payload.exportFormat ?? null,
      source: payload.source ?? null,
      optionSummary: safeOption,
      device: extractDevice(request),
      country: extractCountry(request),
      dedupeKey,
    });

    const response = corsJson({ ok: true });
    if (visitor.isNewCookie) {
      attachVisitorCookie(response, request, visitor.rawToken);
    }
    return response;
  } catch (error) {
    console.error("Track endpoint error:", error);
    return corsJson({ error: "Failed to record analytics event." }, { status: 500 });
  }
}
