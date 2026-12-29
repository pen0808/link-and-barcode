import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Admin Analytics — pencoder",
  description: "Private administrator analytics dashboard for pencoder.",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <>{children}</>;
}
