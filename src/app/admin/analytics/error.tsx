"use client";

import Link from "next/link";
import { AlertTriangle, ExternalLink, RefreshCw, ShieldCheck } from "lucide-react";
import Logo from "@/components/logo";

export default function AdminAnalyticsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="min-h-screen bg-[#fafafa] text-neutral-900">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-[1440px] items-center gap-3 px-4 py-3 sm:px-6 md:px-9">
          <Link href="/" className="inline-flex items-center text-lg font-bold tracking-tight">
            <Logo />
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-neutral-50 px-2.5 py-1 text-[11px] font-semibold text-neutral-700">
            <ShieldCheck size={12} /> Admin Analytics
          </span>
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] p-4 sm:p-6 md:p-9">
        <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-white p-6 text-center shadow-soft sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
            <AlertTriangle size={22} />
          </div>
          <h1 className="mt-4 text-xl font-semibold text-neutral-950">Analytics dashboard hit a temporary error</h1>
          <p className="mt-2 text-sm text-neutral-600">
            No analytics figures are shown while the data cannot be loaded. Your short links, redirects, QR tools, and
            barcode tools are unaffected.
          </p>
          {error.digest ? (
            <p className="mt-2 font-mono text-[11px] text-neutral-400">Reference: {error.digest}</p>
          ) : null}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => reset()}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800"
            >
              <RefreshCw size={14} /> Try again
            </button>
            <Link
              href="/"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-line bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              <ExternalLink size={14} /> Go to homepage
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
