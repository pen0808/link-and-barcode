const SCHEME_PATTERN = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;
// Schemes that can execute script in the browser must never be used as redirect targets.
const UNSAFE_SCHEMES = new Set(["javascript", "data", "vbscript"]);

function looksLikeHost(value: string) {
  return value.includes(".") || value.toLowerCase() === "localhost" || value.startsWith("[");
}

export function normalizeUrl(input: string) {
  const raw = input.trim();
  if (!raw) throw new Error("Enter a link to shorten.");

  const schemeMatch = SCHEME_PATTERN.exec(raw);
  // "example.com:8080" or "localhost:3000" is a host with a port, not a URI scheme.
  const hasScheme = !!schemeMatch && !looksLikeHost(schemeMatch[1]);

  if (!hasScheme && !looksLikeHost(raw.split(/[/?#]/)[0].split(":")[0])) {
    throw new Error("Enter a valid link (e.g. https://wa.me/1234567890).");
  }

  let url: URL;
  try {
    url = new URL(hasScheme ? raw : `https://${raw}`);
  } catch {
    throw new Error("Enter a valid link.");
  }

  if (UNSAFE_SCHEMES.has(url.protocol.slice(0, -1).toLowerCase())) {
    throw new Error("That link type is not supported.");
  }
  if ((url.protocol === "http:" || url.protocol === "https:") && !url.hostname) {
    throw new Error("Enter a valid website address.");
  }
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
