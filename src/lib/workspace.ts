import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const WORKSPACE_COOKIE = "pencoder_ws";
export const WORKSPACE_HEADER = "x-workspace-token";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export function createWorkspaceToken() {
  return crypto.randomBytes(32).toString("base64url");
}

export function hashWorkspaceToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function readWorkspaceToken(request: NextRequest): string | null {
  const cookieToken = request.cookies.get(WORKSPACE_COOKIE)?.value?.trim();
  if (cookieToken && TOKEN_PATTERN.test(cookieToken)) return cookieToken;

  const headerToken = request.headers.get(WORKSPACE_HEADER)?.trim();
  if (headerToken && TOKEN_PATTERN.test(headerToken)) return headerToken;

  return null;
}

export function getOwnerId(request: NextRequest): string | null {
  const token = readWorkspaceToken(request);
  return token ? hashWorkspaceToken(token) : null;
}

export function attachWorkspaceCookie(response: NextResponse, request: NextRequest, token: string) {
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const proto = forwardedProto || request.nextUrl.protocol.replace(":", "");
  response.cookies.set(WORKSPACE_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: proto === "https",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return response;
}

export function buildSevenDayChart(daily: Array<{ clickedAt: Date }>) {
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const key = date.toISOString().slice(0, 10);
    return {
      date: date.toLocaleDateString("en-US", { weekday: "short" }),
      clicks: daily.filter((c) => c.clickedAt.toISOString().slice(0, 10) === key).length,
    };
  });
}
