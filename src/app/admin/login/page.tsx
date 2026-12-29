import { redirect } from "next/navigation";
import AdminLoginForm from "@/components/admin/AdminLoginForm";
import { getExpectedAdminUsername, getServerAdminSession, isAdminConfigured } from "@/lib/admin-auth";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const session = await getServerAdminSession();
  if (session && session.role === "admin") {
    redirect("/admin/analytics");
  }

  const sp = await searchParams;
  const nextPath = sp.next && sp.next.startsWith("/admin/") ? sp.next : "/admin/analytics";

  return (
    <AdminLoginForm
      configured={isAdminConfigured()}
      usernameRequired={Boolean(getExpectedAdminUsername())}
      nextPath={nextPath}
    />
  );
}
