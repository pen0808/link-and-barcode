import { NextResponse } from "next/server";

export const corsHeaders: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Workspace-Token",
};

export function corsJson(body: unknown, init?: ResponseInit) {
  const res = NextResponse.json(body, init);
  for (const [k, v] of Object.entries(corsHeaders)) res.headers.set(k, v);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export function corsOptions() {
  return new NextResponse(null, { status: 204, headers: corsHeaders });
}

export function withCors(res: NextResponse) {
  for (const [k, v] of Object.entries(corsHeaders)) res.headers.set(k, v);
  return res;
}
