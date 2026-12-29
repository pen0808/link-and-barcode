import { redirect } from "next/navigation";
import AdminAnalyticsDashboard from "@/components/admin/AdminAnalyticsDashboard";
import { getAdminAnalytics } from "@/lib/admin-analytics";
import { getServerAdminSession } from "@/lib/admin-auth";
import { resolveAnalyticsWindow } from "@/lib/analytics-dates";
import { describePrismaError, logPrismaServerError } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function AdminAnalyticsPage() {
  const session = await getServerAdminSession();
  if (!session) {
    redirect("/admin/login?next=/admin/analytics");
  }
  if (session.role !== "admin") {
    redirect("/");
  }

  const initialWindow = resolveAnalyticsWindow({ range: "7d" });
  try {
    const initialData = await getAdminAnalytics({ window: initialWindow, page: 1, pageSize: 10 });
    return <AdminAnalyticsDashboard initialData={initialData} initialError="" />;
  } catch (error) {
    // Show an honest, retryable error state (never fabricated zero metrics) and
    // keep the rest of the site unaffected.
    logPrismaServerError("Admin analytics page SSR", error);
    return (
      <AdminAnalyticsDashboard
        initialData={null}
        initialError={describePrismaError(
          error,
          "Could not load admin analytics right now. This may be a temporary database issue — please retry."
        )}
      />
    );
  }
}
