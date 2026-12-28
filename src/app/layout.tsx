import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "pencode — Short links, QR codes & barcodes",
  description: "Create short links, dynamic QR codes, validated barcodes and track engagement with pencode."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
