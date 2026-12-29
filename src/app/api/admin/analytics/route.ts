import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_HEADERS, requireAdminApi } from "@/lib/admin-auth";
import { getAdminAnalytics } from "@/lib/admin-analytics";
import { resolveAnalyticsWindow } from "@/lib/analytics-dates";
import { describePrismaError, logPrismaServerError } from "@/lib/prisma";

export async function GET(request: NextRequest) {
  const auth = requireAdminApi(request);
  if (!auth.ok) return auth.response;

  const sp = request.nextUrl.searchParams;
  let window;
  try {
    window = resolveAnalyticsWindow({
      range: sp.get("range"),
      from: sp.get("from"),
      to: sp.get("to"),
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Invalid date filter." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const page = Number(sp.get("page") || "1");
  const pageSize = Number(sp.get("pageSize") || "10");
  if (!Number.isFinite(page) || page < 1 || !Number.isFinite(pageSize) || pageSize < 1 || pageSize > 50) {
    return NextResponse.json({ error: "Invalid pagination parameters." }, { status: 400, headers: NO_STORE_HEADERS });
  }

  try {
    const data = await getAdminAnalytics({ window, page, pageSize });
    return NextResponse.json(data, { headers: NO_STORE_HEADERS });
  } catch (error) {
    logPrismaServerError("Admin analytics API GET", error);
    return NextResponse.json(
      { error: describePrismaError(error, "Could not load admin analytics.") },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
