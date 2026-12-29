import { NextRequest, NextResponse } from "next/server";
import {
  getAdminSessionFromRequest,
  getExpectedAdminUsername,
  isAdminConfigured,
  NO_STORE_HEADERS,
} from "@/lib/admin-auth";

export async function GET(request: NextRequest) {
  const session = getAdminSessionFromRequest(request);
  return NextResponse.json(
    {
      authenticated: Boolean(session && session.role === "admin"),
      configured: isAdminConfigured(),
      usernameRequired: Boolean(getExpectedAdminUsername()),
    },
    { headers: NO_STORE_HEADERS }
  );
}
