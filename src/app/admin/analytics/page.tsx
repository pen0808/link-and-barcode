import { redirect } from "next/navigation";
import AdminAnalyticsDashboard from "@/components/admin/AdminAnalyticsDashboard";
import { getAdminAnalytics } from "@/lib/admin-analytics";
import { getServerAdminSession } from "@/lib/admin-auth";
import { resolveAnalyticsWindow } from "@/lib/analytics-dates";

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
  const initialData = await getAdminAnalytics({ window: initialWindow, page: 1, pageSize: 10 });

  return <AdminAnalyticsDashboard initialData={initialData} />;
}
