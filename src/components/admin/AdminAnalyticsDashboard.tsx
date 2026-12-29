"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Barcode,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  Eye,
  Globe2,
  Link2,
  Loader2,
  LogOut,
  Monitor,
  MousePointerClick,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Users,
} from "lucide-react";
import Logo from "@/components/logo";
import type { AdminAnalyticsResponse } from "@/lib/admin-analytics";
import type { AnalyticsRange } from "@/lib/analytics-dates";

type ExportDataset = "all" | "traffic" | "links" | "qr" | "barcodes" | "downloads";

const RANGE_OPTIONS: Array<{ id: AnalyticsRange; label: string }> = [
  { id: "today", label: "Today" },
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "90d", label: "Last 90 days" },
  { id: "this_year", label: "This year" },
  { id: "custom", label: "Custom" },
];

const EXPORT_OPTIONS: Array<{ id: ExportDataset; label: string }> = [
  { id: "all", label: "All Summary Report" },
  { id: "traffic", label: "Traffic & Audience" },
  { id: "links", label: "Link Performance" },
  { id: "qr", label: "QR Code Usage" },
  { id: "barcodes", label: "Barcode Formats" },
  { id: "downloads", label: "Downloads" },
];

export default function AdminAnalyticsDashboard({
  initialData,
  initialError = "",
}: {
  initialData: AdminAnalyticsResponse | null;
  initialError?: string;
}) {
  const router = useRouter();
  const [data, setData] = useState<AdminAnalyticsResponse | null>(initialData);
  const [range, setRange] = useState<AnalyticsRange>(initialData?.meta.range ?? "7d");
  const [customFrom, setCustomFrom] = useState(initialData?.meta.fromDay ?? "");
  const [customTo, setCustomTo] = useState(initialData?.meta.toDay ?? "");
  const [appliedFrom, setAppliedFrom] = useState(initialData?.meta.fromDay ?? "");
  const [appliedTo, setAppliedTo] = useState(initialData?.meta.toDay ?? "");
  const [page, setPage] = useState(initialData?.links.pagination.page ?? 1);
  const [linkTab, setLinkTab] = useState<"top" | "recent">("top");
  const [exportDataset, setExportDataset] = useState<ExportDataset>("all");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(initialError);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const fetchAnalytics = useCallback(
    async (opts: { nextRange: AnalyticsRange; from?: string; to?: string; nextPage: number }) => {
      setLoading(true);
      setError("");
      try {
        const params = new URLSearchParams({
          range: opts.nextRange,
          page: String(opts.nextPage),
          pageSize: "10",
        });
        if (opts.nextRange === "custom" && opts.from && opts.to) {
          params.set("from", opts.from);
          params.set("to", opts.to);
        }
        const res = await fetch(`/api/admin/analytics?${params.toString()}`, {
          cache: "no-store",
          credentials: "same-origin",
        });
        if (res.status === 401) {
          router.replace("/admin/login?next=/admin/analytics");
          return;
        }
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(typeof body.error === "string" ? body.error : "Could not load analytics.");
          return;
        }
        setData(body as AdminAnalyticsResponse);
      } catch {
        setError("Could not reach analytics service.");
      } finally {
        setLoading(false);
      }
    },
    [router]
  );

  function selectRange(next: AnalyticsRange) {
    setRange(next);
    setPage(1);
    if (next !== "custom") {
      void fetchAnalytics({ nextRange: next, nextPage: 1 });
    }
  }

  function applyCustomRange(e: React.FormEvent) {
    e.preventDefault();
    if (!customFrom || !customTo) {
      setError("Choose both start and end dates.");
      return;
    }
    if (customFrom > customTo) {
      setError("Start date must be on or before end date.");
      return;
    }
    setAppliedFrom(customFrom);
    setAppliedTo(customTo);
    setRange("custom");
    setPage(1);
    void fetchAnalytics({ nextRange: "custom", from: customFrom, to: customTo, nextPage: 1 });
  }

  function changePage(nextPage: number) {
    setPage(nextPage);
    void fetchAnalytics({
      nextRange: range,
      from: range === "custom" ? appliedFrom : undefined,
      to: range === "custom" ? appliedTo : undefined,
      nextPage,
    });
  }

  async function exportCsv() {
    if (!data) return;
    setExporting(true);
    setError("");
    try {
      const params = new URLSearchParams({
        range,
        dataset: exportDataset,
      });
      if (range === "custom") {
        params.set("from", appliedFrom);
        params.set("to", appliedTo);
      }
      const res = await fetch(`/api/admin/analytics/export?${params.toString()}`, {
        cache: "no-store",
        credentials: "same-origin",
      });
      if (res.status === 401) {
        router.replace("/admin/login?next=/admin/analytics");
        return;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(typeof body.error === "string" ? body.error : "CSV export failed.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `pencoder-analytics-${exportDataset}-${data.meta.fromDay}-to-${data.meta.toDay}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setError("Failed to download CSV report.");
    } finally {
      setExporting(false);
    }
  }

  async function signOut() {
    await fetch("/api/admin/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
    router.replace("/admin/login");
    router.refresh();
  }

  const totalDeviceVisitors = useMemo(
    () => data?.audience.devices.reduce((acc, d) => acc + d.visitors, 0) ?? 0,
    [data?.audience.devices]
  );

  if (!data) {
    return (
      <main className="min-h-screen bg-[#fafafa] text-neutral-900">
        <header className="border-b border-line bg-white">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 md:px-9">
            <div className="flex items-center gap-3">
              <Link href="/" className="inline-flex items-center text-lg font-bold tracking-tight">
                <Logo />
              </Link>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-neutral-50 px-2.5 py-1 text-[11px] font-semibold text-neutral-700">
                <ShieldCheck size={12} /> Admin Analytics
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
              >
                <ExternalLink size={13} />
                <span>Workspace</span>
              </Link>
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-neutral-800"
              >
                <LogOut size={13} />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </header>

        <div className="mx-auto max-w-[1440px] p-4 sm:p-6 md:p-9">
          <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-white p-6 text-center shadow-soft sm:p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
              <RefreshCw size={20} className={loading ? "animate-spin" : ""} />
            </div>
            <h1 className="mt-4 text-xl font-semibold text-neutral-950">Analytics temporarily unavailable</h1>
            <p className="mt-2 text-sm text-red-700">
              {error || "Could not load admin analytics right now. Please retry in a moment."}
            </p>
            <p className="mt-3 text-xs text-neutral-500">
              Placeholder or zero metrics are never displayed when the database cannot be reached. Your short links and
              public tools continue to work normally.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() =>
                  void fetchAnalytics({
                    nextRange: range,
                    from: range === "custom" ? appliedFrom : undefined,
                    to: range === "custom" ? appliedTo : undefined,
                    nextPage: 1,
                  })
                }
                disabled={loading}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-60"
              >
                {loading ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
                {loading ? "Retrying…" : "Retry loading analytics"}
              </button>
              <button
                type="button"
                onClick={() => router.refresh()}
                disabled={loading}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-line bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-60"
              >
                Reload page
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  const totalToolPeriod =
    data.tools.urlShortener.period + data.tools.qrGenerator.period + data.tools.barcodeGenerator.period;
  const totalNewReturning =
    data.audience.newVsReturning.newVisitors + data.audience.newVsReturning.returningVisitors;

  const displayedLinks = linkTab === "top" ? data.links.topLinks : data.links.recentLinks;

  return (
    <main className="min-h-screen bg-[#fafafa] text-neutral-900">
      {/* Top sticky admin header */}
      <header className="sticky top-0 z-20 border-b border-line bg-white">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 md:px-9">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center text-lg font-bold tracking-tight">
              <Logo />
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-neutral-50 px-2.5 py-1 text-[11px] font-semibold text-neutral-700">
              <ShieldCheck size={12} /> Admin Analytics
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-line bg-white px-3 py-1.5 text-[11px] text-neutral-500 sm:inline-flex">
              <Calendar size={12} /> {data.meta.timezone} (WAT)
            </span>
            <button
              type="button"
              onClick={() =>
                void fetchAnalytics({
                  nextRange: range,
                  from: range === "custom" ? appliedFrom : undefined,
                  to: range === "custom" ? appliedTo : undefined,
                  nextPage: page,
                })
              }
              disabled={loading}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-60"
            >
              <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <Link
              href="/"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              <ExternalLink size={13} />
              <span>Workspace</span>
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-neutral-800"
            >
              <LogOut size={13} />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] space-y-6 p-4 sm:p-6 md:p-9">
        {/* Title, date filters & CSV export bar */}
        <section className="rounded-2xl border border-line bg-white p-4 shadow-soft sm:p-6">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-neutral-400">
                Internal Platform Telemetry
              </p>
              <h1 className="mt-1 text-2xl font-semibold tracking-tight text-neutral-950">
                PENCode Analytics Dashboard
              </h1>
              <p className="mt-1 text-xs text-neutral-500">
                Showing <strong className="text-neutral-800">{data.meta.label}</strong> ({data.meta.fromDay} to{" "}
                {data.meta.toDay}, {data.meta.timezone}) alongside all-time totals.
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                value={exportDataset}
                onChange={(e) => setExportDataset(e.target.value as ExportDataset)}
                aria-label="Select CSV export dataset"
                className="min-h-[40px] rounded-xl border border-line bg-neutral-50 px-3 py-2 text-xs font-medium text-neutral-700 outline-none focus:border-neutral-500"
              >
                {EXPORT_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void exportCsv()}
                disabled={exporting}
                className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-60"
              >
                {exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => selectRange(opt.id)}
                className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  range === opt.id
                    ? "bg-ink text-white"
                    : "border border-line bg-white text-neutral-600 hover:bg-neutral-50"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {range === "custom" && (
            <form onSubmit={applyCustomRange} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
              <div>
                <label htmlFor="from-day" className="mb-1 block text-[11px] font-semibold text-neutral-600">
                  From (Lagos date)
                </label>
                <input
                  id="from-day"
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-line bg-neutral-50 px-3 py-2 text-xs outline-none focus:border-neutral-500"
                />
              </div>
              <div>
                <label htmlFor="to-day" className="mb-1 block text-[11px] font-semibold text-neutral-600">
                  To (Lagos date)
                </label>
                <input
                  id="to-day"
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-line bg-neutral-50 px-3 py-2 text-xs outline-none focus:border-neutral-500"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="min-h-[40px] rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-60"
              >
                Apply range
              </button>
            </form>
          )}
        </section>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>
        )}

        {/* Section 1: Overview Statistics (7 cards) */}
        <section aria-labelledby="section-overview">
          <div className="mb-3 flex items-baseline justify-between gap-2">
            <h2 id="section-overview" className="text-sm font-semibold uppercase tracking-wider text-neutral-500">
              1. Overview statistics
            </h2>
            <span className="text-[11px] text-neutral-400">Selected period vs. previous equivalent period</span>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-7">
            <OverviewCard
              label="Total visitors"
              metric={data.overview.uniqueVisitors}
              icon={<Users size={16} />}
            />
            <OverviewCard
              label="Page views"
              metric={data.overview.pageViews}
              icon={<Eye size={16} />}
            />
            <OverviewCard
              label="Total clicks"
              metric={data.overview.clicks}
              icon={<MousePointerClick size={16} />}
            />
            <OverviewCard
              label="Links created"
              metric={data.overview.linksCreated}
              icon={<Link2 size={16} />}
            />
            <OverviewCard
              label="QR generated"
              metric={data.overview.qrGenerated}
              icon={<QrCode size={16} />}
            />
            <OverviewCard
              label="Barcodes generated"
              metric={data.overview.barcodeGenerated}
              icon={<Barcode size={16} />}
            />
            <OverviewCard
              label="Total downloads"
              metric={data.overview.downloads}
              icon={<Download size={16} />}
              className="col-span-2 sm:col-span-1"
            />
          </div>
        </section>

        {/* Section 2: Traffic Analytics */}
        <section aria-labelledby="section-traffic" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="section-traffic" className="text-sm font-semibold uppercase tracking-wider text-neutral-500">
              2. Traffic analytics
            </h2>
            <div className="flex flex-wrap gap-3 text-xs text-neutral-600">
              <span>
                Daily visitors: <strong className="tabular-nums">{data.trafficSummary.dailyVisitors}</strong>
              </span>
              <span>
                Weekly (7d): <strong className="tabular-nums">{data.trafficSummary.weeklyVisitors}</strong>
              </span>
              <span>
                Monthly (30d): <strong className="tabular-nums">{data.trafficSummary.monthlyVisitors}</strong>
              </span>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <ChartCard
              title="Visitors & page views over time"
              subtitle={`Unique visitors vs. total page views (${data.meta.granularity} buckets, WAT)`}
            >
              {mounted ? (
                <ResponsiveContainer width="100%" height={260} minWidth={0}>
                  <LineChart data={data.series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="#e8e8e8" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 12, borderColor: "#e8e8e8", fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="pageViews" name="Page views" stroke="#111111" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="visitors" name="Unique visitors" stroke="#737373" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[260px]" />
              )}
            </ChartCard>

            <ChartCard
              title="Short link clicks over time"
              subtitle={`Daily: ${data.trafficSummary.dailyClicks} · 7d: ${data.trafficSummary.weeklyClicks} · 30d: ${data.trafficSummary.monthlyClicks} · Unique link visitors: ${data.trafficSummary.uniqueLinkVisitors}`}
            >
              {mounted ? (
                <ResponsiveContainer width="100%" height={260} minWidth={0}>
                  <BarChart data={data.series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="#e8e8e8" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 12, borderColor: "#e8e8e8", fontSize: 12 }} />
                    <Bar dataKey="clicks" name="Link clicks" fill="#111111" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[260px]" />
              )}
            </ChartCard>
          </div>
        </section>

        {/* Section 3: Tool Performance */}
        <section aria-labelledby="section-tools" className="space-y-4">
          <h2 id="section-tools" className="text-sm font-semibold uppercase tracking-wider text-neutral-500">
            3. Tool performance
          </h2>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-500">URL Shortener</span>
                <Link2 size={16} className="text-neutral-700" />
              </div>
              <p className="mt-3 text-2xl font-semibold tabular-nums">{data.tools.urlShortener.period.toLocaleString()}</p>
              <p className="mt-1 text-xs text-neutral-500">
                {totalToolPeriod > 0 ? Math.round((data.tools.urlShortener.period / totalToolPeriod) * 100) : 0}% of tool creations ·{" "}
                {data.tools.urlShortener.clicks.toLocaleString()} clicks in period
              </p>
              <p className="mt-2 border-t border-line pt-2 text-[11px] text-neutral-400">
                All-time links: {data.tools.urlShortener.allTime.toLocaleString()}
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-500">QR Code Generator</span>
                <QrCode size={16} className="text-neutral-700" />
              </div>
              <p className="mt-3 text-2xl font-semibold tabular-nums">{data.tools.qrGenerator.period.toLocaleString()}</p>
              <p className="mt-1 text-xs text-neutral-500">
                {totalToolPeriod > 0 ? Math.round((data.tools.qrGenerator.period / totalToolPeriod) * 100) : 0}% of tool creations ·{" "}
                {data.tools.qrGenerator.downloads.toLocaleString()} downloads
              </p>
              <p className="mt-2 border-t border-line pt-2 text-[11px] text-neutral-400">
                All-time generated: {data.tools.qrGenerator.allTime.toLocaleString()} · Verified PENCode QR scans (period):{" "}
                {data.tools.qrGenerator.verifiedScans.toLocaleString()}
              </p>
            </div>

            <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-500">Barcode Generator</span>
                <Barcode size={16} className="text-neutral-700" />
              </div>
              <p className="mt-3 text-2xl font-semibold tabular-nums">{data.tools.barcodeGenerator.period.toLocaleString()}</p>
              <p className="mt-1 text-xs text-neutral-500">
                {totalToolPeriod > 0 ? Math.round((data.tools.barcodeGenerator.period / totalToolPeriod) * 100) : 0}% of tool creations ·{" "}
                {data.tools.barcodeGenerator.downloads.toLocaleString()} downloads
              </p>
              <p className="mt-2 border-t border-line pt-2 text-[11px] text-neutral-400">
                All-time generated: {data.tools.barcodeGenerator.allTime.toLocaleString()} · Physical scans not tracked
              </p>
            </div>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <ChartCard
              title="Tool creations over time"
              subtitle="Short links created vs. QR codes generated vs. barcodes generated"
            >
              {mounted ? (
                <ResponsiveContainer width="100%" height={260} minWidth={0}>
                  <BarChart data={data.series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="#e8e8e8" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 12, borderColor: "#e8e8e8", fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="linksCreated" name="Short links" fill="#111111" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="qrGenerated" name="QR codes" fill="#525252" radius={[3, 3, 0, 0]} />
                    <Bar dataKey="barcodeGenerated" name="Barcodes" fill="#a3a3a3" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[260px]" />
              )}
            </ChartCard>

            <div className="grid gap-5 sm:grid-cols-2">
              <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
                <h3 className="text-sm font-semibold text-neutral-900">QR options &amp; scans</h3>
                <p className="mt-1 text-[11px] text-neutral-400">
                  Only QR codes pointing to tracked PENCode short links measure scans (?src=qr).
                </p>
                <div className="mt-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <span className="text-neutral-600">Verified QR scans (period)</span>
                    <span className="font-semibold tabular-nums">{data.tools.qrGenerator.verifiedScans}</span>
                  </div>
                  <div className="flex items-center justify-between border-b border-line pb-2">
                    <span className="text-neutral-600">Verified QR scans (all time)</span>
                    <span className="font-semibold tabular-nums">{data.trafficSummary.allTimeQrScans}</span>
                  </div>
                  {data.tools.qrGenerator.sources.length === 0 ? (
                    <p className="pt-2 text-[11px] text-neutral-400">No QR generations in this period.</p>
                  ) : (
                    data.tools.qrGenerator.sources.map((s) => (
                      <div key={s.source} className="flex items-center justify-between">
                        <span className="capitalize text-neutral-600">Source: {s.source}</span>
                        <span className="font-semibold tabular-nums">{s.count}</span>
                      </div>
                    ))
                  )}
                  {data.tools.qrGenerator.options.map((opt) => (
                    <div key={opt.option} className="flex items-center justify-between">
                      <span className="truncate text-neutral-500">{opt.option}</span>
                      <span className="font-semibold tabular-nums">{opt.count}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
                <h3 className="text-sm font-semibold text-neutral-900">Most-used barcode formats</h3>
                <p className="mt-1 text-[11px] text-neutral-400">All 18 symbologies tracked individually.</p>
                {data.tools.barcodeGenerator.formats.length === 0 ? (
                  <p className="mt-6 text-xs text-neutral-400">No barcode generation events in this period.</p>
                ) : (
                  <div className="mt-4 max-h-56 space-y-2.5 overflow-y-auto pr-1 text-xs">
                    {data.tools.barcodeGenerator.formats.map((f) => (
                      <div key={f.formatId} className="flex items-center justify-between gap-2 border-b border-line/60 pb-2 last:border-0">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-neutral-900">{f.label}</p>
                          <p className="text-[10px] text-neutral-400">{f.category}</p>
                        </div>
                        <div className="shrink-0 text-right tabular-nums">
                          <p className="font-semibold text-neutral-900">{f.generated} gen</p>
                          <p className="text-[10px] text-neutral-400">{f.downloaded} dl</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Link Performance */}
        <section aria-labelledby="section-links" className="space-y-4">
          <h2 id="section-links" className="text-sm font-semibold uppercase tracking-wider text-neutral-500">
            4. Link performance
          </h2>

          <div className="grid gap-5 lg:grid-cols-[1.45fr_.75fr]">
            <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
              <div className="flex flex-col justify-between gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:p-5">
                <div>
                  <h3 className="text-base font-semibold text-neutral-950">
                    {linkTab === "top" ? "Most-clicked shortened links" : "Recently created links"}
                  </h3>
                  <p className="mt-0.5 text-xs text-neutral-400">
                    Period clicks reflect {data.meta.label}; total clicks reflect all-time redirects.
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLinkTab("top")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      linkTab === "top" ? "bg-ink text-white" : "bg-neutral-100 text-neutral-600"
                    }`}
                  >
                    Most clicked
                  </button>
                  <button
                    type="button"
                    onClick={() => setLinkTab("recent")}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                      linkTab === "recent" ? "bg-ink text-white" : "bg-neutral-100 text-neutral-600"
                    }`}
                  >
                    Recently created
                  </button>
                </div>
              </div>

              {displayedLinks.length === 0 ? (
                <div className="px-5 py-12 text-center text-xs text-neutral-400">No shortened links recorded yet.</div>
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="divide-y divide-line md:hidden">
                    {displayedLinks.map((l) => (
                      <div key={l.id} className="space-y-1.5 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-xs font-semibold text-neutral-900">/{l.code}</span>
                          <span className="text-xs font-semibold tabular-nums text-neutral-900">
                            {l.periodClicks} period · {l.totalClicks} total
                          </span>
                        </div>
                        <p className="truncate text-xs text-neutral-500">{l.originalUrl}</p>
                        <p className="text-[11px] text-neutral-400">
                          Unique visitors: {l.uniqueVisitors} · Created {new Date(l.createdAt).toLocaleDateString()}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Desktop table */}
                  <div className="hidden overflow-x-auto md:block">
                    <table className="w-full min-w-[640px] text-left">
                      <thead className="bg-neutral-50 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                        <tr>
                          <th className="px-5 py-3">Code</th>
                          <th className="px-5 py-3">Destination</th>
                          <th className="px-5 py-3 text-right">Period clicks</th>
                          <th className="px-5 py-3 text-right">All-time</th>
                          <th className="px-5 py-3 text-right">Unique visitors</th>
                          <th className="px-5 py-3 text-right">Created</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line text-xs">
                        {displayedLinks.map((l) => (
                          <tr key={l.id} className="hover:bg-neutral-50/70">
                            <td className="px-5 py-3.5">
                              <span className="font-mono font-semibold text-neutral-900">/{l.code}</span>
                              {l.title && <span className="block max-w-[160px] truncate text-[11px] text-neutral-400">{l.title}</span>}
                            </td>
                            <td className="max-w-[240px] px-5 py-3.5">
                              <span className="block truncate text-neutral-600" title={l.originalUrl}>
                                {l.originalUrl}
                              </span>
                            </td>
                            <td className="px-5 py-3.5 text-right font-semibold tabular-nums">{l.periodClicks}</td>
                            <td className="px-5 py-3.5 text-right tabular-nums text-neutral-600">{l.totalClicks}</td>
                            <td className="px-5 py-3.5 text-right tabular-nums text-neutral-600">{l.uniqueVisitors}</td>
                            <td className="px-5 py-3.5 text-right text-neutral-400">
                              {new Date(l.createdAt).toLocaleDateString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}

              <div className="flex items-center justify-between border-t border-line px-4 py-3 text-xs text-neutral-500 sm:px-5">
                <span>
                  Page {data.links.pagination.page} of {data.links.pagination.totalPages} ({data.links.pagination.totalCount}{" "}
                  total links)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={data.links.pagination.page <= 1 || loading}
                    onClick={() => changePage(data.links.pagination.page - 1)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line hover:bg-neutral-50 disabled:opacity-40"
                    aria-label="Previous page"
                  >
                    <ChevronLeft size={14} />
                  </button>
                  <button
                    type="button"
                    disabled={data.links.pagination.page >= data.links.pagination.totalPages || loading}
                    onClick={() => changePage(data.links.pagination.page + 1)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line hover:bg-neutral-50 disabled:opacity-40"
                    aria-label="Next page"
                  >
                    <ChevronRight size={14} />
                  </button>
                </div>
              </div>
            </div>

            <ChartCard title="Link creation & click trend" subtitle="New links created vs. link clicks">
              {mounted ? (
                <ResponsiveContainer width="100%" height={280} minWidth={0}>
                  <LineChart data={data.series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="#e8e8e8" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 12, borderColor: "#e8e8e8", fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="clicks" name="Clicks" stroke="#111111" strokeWidth={2} dot={false} />
                    <Line type="monotone" dataKey="linksCreated" name="Links created" stroke="#737373" strokeWidth={2} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[280px]" />
              )}
            </ChartCard>
          </div>
        </section>

        {/* Section 5: Audience Analytics */}
        <section aria-labelledby="section-audience" className="space-y-4">
          <h2 id="section-audience" className="text-sm font-semibold uppercase tracking-wider text-neutral-500">
            5. Audience analytics
          </h2>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {/* Device categories */}
            <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Device categories</h3>
                <Monitor size={15} className="text-neutral-500" />
              </div>
              <div className="space-y-3">
                {data.audience.devices.map((d) => {
                  const pct = totalDeviceVisitors > 0 ? Math.round((d.visitors / totalDeviceVisitors) * 100) : 0;
                  return (
                    <div key={d.device}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-medium text-neutral-700">{d.device}</span>
                        <span className="tabular-nums text-neutral-500">
                          {d.visitors} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
                        <div className="h-full bg-ink" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* New vs Returning */}
            <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-semibold">New vs. returning</h3>
                <Users size={15} className="text-neutral-500" />
              </div>
              <div className="space-y-4">
                {[
                  { label: "New visitors", count: data.audience.newVsReturning.newVisitors, color: "bg-ink" },
                  { label: "Returning visitors", count: data.audience.newVsReturning.returningVisitors, color: "bg-neutral-400" },
                ].map((item) => {
                  const pct = totalNewReturning > 0 ? Math.round((item.count / totalNewReturning) * 100) : 0;
                  return (
                    <div key={item.label}>
                      <div className="mb-1 flex items-center justify-between text-xs">
                        <span className="font-medium text-neutral-700">{item.label}</span>
                        <span className="tabular-nums text-neutral-500">
                          {item.count} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
                        <div className={`h-full ${item.color}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
              <p className="mt-4 text-[11px] text-neutral-400">
                Visitors first seen within this window are counted as new; previously seen visitors are returning.
              </p>
            </div>

            {/* Most visited pages */}
            <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Most visited pages</h3>
                <BarChart3 size={15} className="text-neutral-500" />
              </div>
              {data.audience.topPages.length === 0 ? (
                <p className="text-xs text-neutral-400">No page views recorded in this period.</p>
              ) : (
                <div className="space-y-2.5 text-xs">
                  {data.audience.topPages.map((p) => (
                    <div key={p.path} className="flex items-center justify-between border-b border-line/60 pb-2 last:border-0">
                      <span className="font-mono font-semibold text-neutral-800">{p.path}</span>
                      <span className="tabular-nums text-neutral-500">
                        {p.views} views · {p.uniqueVisitors} uniq
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Visitor countries */}
            <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-semibold">Visitor countries</h3>
                <Globe2 size={15} className="text-neutral-500" />
              </div>
              {data.audience.countries.length === 0 ? (
                <p className="text-xs leading-5 text-neutral-400">
                  No geographic headers available for this period (country codes require Vercel/CDN edge headers and are
                  never fabricated locally).
                </p>
              ) : (
                <div className="max-h-48 space-y-2 overflow-y-auto text-xs">
                  {data.audience.countries.map((c) => (
                    <div key={c.country} className="flex items-center justify-between border-b border-line/60 pb-2 last:border-0">
                      <span className="font-semibold text-neutral-800">{c.country}</span>
                      <span className="tabular-nums text-neutral-500">{c.visitors} visitors</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Section 6: Download Analytics */}
        <section aria-labelledby="section-downloads" className="space-y-4 pb-4">
          <h2 id="section-downloads" className="text-sm font-semibold uppercase tracking-wider text-neutral-500">
            6. Download analytics
          </h2>

          <div className="grid gap-5 lg:grid-cols-[.8fr_1.4fr]">
            <div className="space-y-3">
              <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
                <p className="text-xs font-medium text-neutral-500">Total downloads (period)</p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">{data.downloads.total.toLocaleString()}</p>
                <p className="mt-1 text-[11px] text-neutral-400">
                  All-time downloads: {data.downloads.allTimeTotal.toLocaleString()}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-line bg-white p-4 shadow-soft">
                  <p className="text-xs font-medium text-neutral-500">QR downloads</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums">{data.downloads.qr.toLocaleString()}</p>
                  <p className="mt-1 text-[11px] text-neutral-400">
                    PNG {data.downloads.qrFormats.png} · SVG {data.downloads.qrFormats.svg}
                  </p>
                  <p className="mt-1 text-[10px] text-neutral-400">All-time: {data.downloads.allTimeQr}</p>
                </div>
                <div className="rounded-2xl border border-line bg-white p-4 shadow-soft">
                  <p className="text-xs font-medium text-neutral-500">Barcode downloads</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums">{data.downloads.barcode.toLocaleString()}</p>
                  <p className="mt-1 text-[11px] text-neutral-400">
                    PNG {data.downloads.barcodeFormats.png} · SVG {data.downloads.barcodeFormats.svg}
                  </p>
                  <p className="mt-1 text-[10px] text-neutral-400">All-time: {data.downloads.allTimeBarcode}</p>
                </div>
              </div>
            </div>

            <ChartCard title="Download activity over time" subtitle="Successful QR and barcode file exports">
              {mounted ? (
                <ResponsiveContainer width="100%" height={240} minWidth={0}>
                  <BarChart data={data.series} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                    <CartesianGrid stroke="#e8e8e8" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                    <Tooltip contentStyle={{ borderRadius: 12, borderColor: "#e8e8e8", fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="qrDownloads" name="QR downloads" stackId="dl" fill="#111111" />
                    <Bar dataKey="barcodeDownloads" name="Barcode downloads" stackId="dl" fill="#737373" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-[240px]" />
              )}
            </ChartCard>
          </div>
        </section>
      </div>
    </main>
  );
}

function OverviewCard({
  label,
  metric,
  icon,
  className = "",
}: {
  label: string;
  metric: { period: number; previous: number; changePct: number | null; allTime: number };
  icon: React.ReactNode;
  className?: string;
}) {
  const positive = metric.changePct !== null && metric.changePct > 0;
  const negative = metric.changePct !== null && metric.changePct < 0;

  return (
    <div className={`rounded-2xl border border-line bg-white p-4 shadow-soft ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-neutral-500">{label}</span>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-neutral-100 text-neutral-800">
          {icon}
        </span>
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums text-neutral-950">
        {metric.period.toLocaleString()}
      </p>
      <div className="mt-1.5 flex items-center justify-between gap-1 text-[11px]">
        {metric.changePct === null ? (
          <span className="text-neutral-400">Prev: {metric.previous}</span>
        ) : (
          <span
            className={`inline-flex items-center gap-0.5 font-semibold ${
              positive ? "text-emerald-700" : negative ? "text-red-600" : "text-neutral-500"
            }`}
          >
            {positive ? <ArrowUpRight size={12} /> : negative ? <ArrowDownRight size={12} /> : null}
            {metric.changePct > 0 ? `+${metric.changePct}%` : `${metric.changePct}%`}
          </span>
        )}
        <span className="truncate text-neutral-400">All-time: {metric.allTime.toLocaleString()}</span>
      </div>
    </div>
  );
}

function ChartCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-white p-5 shadow-soft">
      <div className="mb-4">
        <h3 className="text-sm font-semibold text-neutral-950">{title}</h3>
        <p className="mt-0.5 text-xs text-neutral-400">{subtitle}</p>
      </div>
      {children}
    </div>
  );
}
