"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { createClientEventId, trackClientEvent } from "@/lib/track-client";

let lastTrackedPath = "";
let lastTrackedAt = 0;

export default function PageViewTracker() {
  const pathname = usePathname();

  useEffect(() => {
    const normalized = pathname === "/barcode" || pathname === "/barcode/" ? "/barcode" : pathname === "/" ? "/" : null;
    if (!normalized) return;

    const now = Date.now();
    // Deduplicate React Strict Mode double-mounts and immediate duplicate mounts.
    if (lastTrackedPath === normalized && now - lastTrackedAt < 1500) {
      return;
    }
    lastTrackedPath = normalized;
    lastTrackedAt = now;

    trackClientEvent({
      eventType: "page_view",
      pagePath: normalized,
      clientEventId: createClientEventId(),
    });
  }, [pathname]);

  return null;
}
