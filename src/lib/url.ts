export function normalizeUrl(input: string) {
  const raw = input.trim();
  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  const url = new URL(withProtocol);
  if (!["http:", "https:"].includes(url.protocol)) throw new Error("Only HTTP and HTTPS URLs are supported.");
  if (!url.hostname.includes(".") && url.hostname !== "localhost") throw new Error("Enter a valid website address.");
  return url.toString();
}

function isLocalUrl(value: string) {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(value);
}

type RequestOriginHint = {
  headers: Pick<Headers, "get">;
  nextUrl?: { origin: string };
};

export function getBaseUrl(request?: RequestOriginHint) {
  const configured = (process.env.NEXT_PUBLIC_APP_URL || "").trim().replace(/\/$/, "");
  if (configured && !isLocalUrl(configured)) return configured;

  const forwardedHost = request?.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request?.headers.get("host")?.trim();
  if (host) {
    const forwardedProto = request?.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
    const proto = forwardedProto || (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
    return `${proto}://${host}`;
  }

  if (request?.nextUrl?.origin && request.nextUrl.origin !== "null") {
    return request.nextUrl.origin.replace(/\/$/, "");
  }

  const vercelHost = (process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "").trim();
  if (vercelHost) return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;

  return configured || "http://localhost:3000";
}

export function getDevice(userAgent = "") {
  if (/tablet|ipad/i.test(userAgent)) return "Tablet";
  if (/mobile|android|iphone/i.test(userAgent)) return "Mobile";
  return "Desktop";
}
