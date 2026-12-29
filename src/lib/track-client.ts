"use client";

const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC_EXPORT === "true";
const API_BASE = IS_STATIC_EXPORT ? (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "") : "";
const TRACK_URL = `${API_BASE}/api/analytics/track`;

export type ClientEventPayload = {
  eventType: "page_view" | "qr_generated" | "qr_downloaded" | "barcode_generated" | "barcode_downloaded";
  pagePath?: "/" | "/barcode";
  format?: string;
  exportFormat?: "png" | "svg";
  source?: "custom" | "link";
  optionSummary?: string;
  clientEventId?: string;
};

export function createClientEventId() {
  if (typeof window !== "undefined" && window.crypto?.randomUUID) {
    return window.crypto.randomUUID();
  }
  return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

export function trackClientEvent(payload: ClientEventPayload) {
  if (typeof window === "undefined") return;
  if (IS_STATIC_EXPORT && !API_BASE) return;
  const body = JSON.stringify({
    ...payload,
    clientEventId: payload.clientEventId || createClientEventId(),
  });
  try {
    void fetch(TRACK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      credentials: IS_STATIC_EXPORT ? "omit" : "same-origin",
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Analytics must never interrupt user workflows.
  }
}
