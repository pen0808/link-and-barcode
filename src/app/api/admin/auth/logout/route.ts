import { NextRequest, NextResponse } from "next/server";
import { clearAdminSessionCookie, NO_STORE_HEADERS } from "@/lib/admin-auth";

export async function POST(request: NextRequest) {
  const response = NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  return clearAdminSessionCookie(response, request);
}
