"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe2,
  Link2,
  Loader2,
  MousePointerClick,
  Pause,
  Play,
  Plus,
  QrCode,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import ColorField from "@/components/ColorField";
import WorkspaceShell from "@/components/WorkspaceShell";
import { trackClientEvent } from "@/lib/track-client";
import { normalizeUrl } from "@/lib/url";

type LinkItem = {
  id: string;
  code: string;
  originalUrl: string;
  title: string | null;
  isActive: boolean;
  expiresAt: string | null;
  createdAt: string;
  clicks: number;
  shortUrl: string;
};

type RecentClick = {
  id: string;
  clickedAt: string;
  device: string | null;
  source: string;
  link: { code: string; title: string | null };
};

type Analytics = {
  links: number;
  totalClicks: number;
  recentClicks: RecentClick[];
  chart: { date: string; clicks: number }[];
};

type QrSource = "custom" | "link";
type StatusFilter = "all" | "active" | "paused" | "expired";

function isExpired(expiresAt: string | null) {
  return !!expiresAt && new Date(expiresAt).getTime() <= Date.now();
}

function getLinkStatus(link: LinkItem): "active" | "paused" | "expired" {
  if (isExpired(link.expiresAt)) return "expired";
  return link.isActive ? "active" : "paused";
}

// Only static exports (GitHub Pages) need an explicit backend URL.
// On Vercel / any server deployment the API lives on the same origin.
const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC_EXPORT === "true";
const API_BASE = IS_STATIC_EXPORT ? (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "") : "";
const api = (path: string) => `${API_BASE}${path}`;
const STATIC_WORKSPACE_KEY = "pencoder_ws_token";

function getWorkspaceRequestInit(init: RequestInit = {}): RequestInit {
  const headers = new Headers(init.headers);
  if (IS_STATIC_EXPORT && API_BASE && typeof window !== "undefined") {
    let token = window.localStorage.getItem(STATIC_WORKSPACE_KEY) || "";
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) {
      const bytes = new Uint8Array(32);
      window.crypto.getRandomValues(bytes);
      token = btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
      window.localStorage.setItem(STATIC_WORKSPACE_KEY, token);
    }
    headers.set("X-Workspace-Token", token);
    return { ...init, headers, credentials: "omit" };
  }
  return { ...init, headers, credentials: "same-origin" };
}

async function apiError(response: Response, fallback: string, body = "") {
  const text = body || (await response.text().catch(() => ""));
  try {
    const data = JSON.parse(text);
    if (data && typeof data.error === "string") return data.error;
  } catch {
    // Non-JSON response (e.g. an HTML error page from a proxy or deployment protection).
  }
  const hint =
    response.status === 401 || response.status === 403
      ? " The deployment may be protected or blocked."
      : response.status === 404
        ? ` Check that ${api("/api/links")} is reachable on this host.`
        : response.status >= 500
          ? " Check DATABASE_URL and create the tables with `npx prisma db push`."
          : "";
  return `${fallback} (HTTP ${response.status}).${hint}`;
}

export default function Dashboard() {
  const [links, setLinks] = useState<LinkItem[]>([]);
  const [analytics, setAnalytics] = useState<Analytics>({
    links: 0,
    totalClicks: 0,
    recentClicks: [],
    chart: [],
  });
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [customCode, setCustomCode] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [qrError, setQrError] = useState("");
  const [notice, setNotice] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LinkItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [qrText, setQrText] = useState("");
  const [qrPreviewText, setQrPreviewText] = useState("");
  const [qrSource, setQrSource] = useState<QrSource>("custom");
  const [qrFg, setQrFg] = useState("#111111");
  const [qrBg, setQrBg] = useState("#ffffff");
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [qrSvg, setQrSvg] = useState("");
  const [tab, setTab] = useState<"links" | "analytics">("links");
  const [backendAvailable, setBackendAvailable] = useState(true);
  const [shortDomain, setShortDomain] = useState("yourdomain.com");
  const [minExpiresAt, setMinExpiresAt] = useState("");
  const pendingQrTrackRef = useRef<{ source: QrSource } | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const load = async () => {
      const [linksRes, analyticsRes] = await Promise.all([
        fetch(api("/api/links"), getWorkspaceRequestInit({ cache: "no-store" })),
        fetch(api("/api/analytics"), getWorkspaceRequestInit({ cache: "no-store" })),
      ]);
      const contentType = linksRes.headers.get("content-type") || "";
      if (!linksRes.ok || !contentType.includes("application/json")) {
        // Only a static export can legitimately have no API routes (e.g. GitHub Pages).
        if (IS_STATIC_EXPORT && linksRes.status === 404 && !contentType.includes("application/json")) {
          throw new Error("NO_BACKEND");
        }
        throw new Error(await apiError(linksRes, "Could not load links."));
      }
      const linksJson = await linksRes.json();
      const analyticsJson = await analyticsRes.json().catch(() => ({}));
      return {
        links: Array.isArray(linksJson) ? linksJson : [],
        analytics: {
          links: Number(analyticsJson.links || 0),
          totalClicks: Number(analyticsJson.totalClicks || 0),
          recentClicks: Array.isArray(analyticsJson.recentClicks) ? analyticsJson.recentClicks : [],
          chart: Array.isArray(analyticsJson.chart) ? analyticsJson.chart : [],
        },
      };
    };
    try {
      let data;
      try {
        data = await load();
      } catch (firstError) {
        const msg = firstError instanceof Error ? firstError.message : "";
        // Serverless DB cold starts can fail once; retry transient errors automatically.
        const retryable = !IS_STATIC_EXPORT && msg !== "NO_BACKEND" && !/HTTP (401|403|404)/.test(msg);
        if (!retryable) throw firstError;
        await new Promise((resolve) => window.setTimeout(resolve, 700));
        data = await load();
      }
      setLinks(data.links);
      setAnalytics(data.analytics);
      setBackendAvailable(true);
      setError("");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (IS_STATIC_EXPORT && msg === "NO_BACKEND") {
        setBackendAvailable(false);
        setError("");
      } else {
        setBackendAvailable(true);
        setError(msg || "Could not reach the link service.");
      }
      setLinks([]);
      setAnalytics({ links: 0, totalClicks: 0, recentClicks: [], chart: [] });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setShortDomain(window.location.host);
    setMinExpiresAt(new Date().toISOString().slice(0, 16));
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "analytics") setTab("analytics");
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!deleteTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deleting) setDeleteTarget(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deleteTarget, deleting]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    return links.filter((l) => {
      if (statusFilter !== "all" && getLinkStatus(l) !== statusFilter) return false;
      if (!q) return true;
      return `${l.title || ""} ${l.originalUrl} ${l.code} ${l.shortUrl}`.toLowerCase().includes(q);
    });
  }, [links, query, statusFilter]);

  const selected = useMemo(() => links.find((l) => l.id === selectedId) || null, [links, selectedId]);
  const effectiveQrText = qrPreviewText.trim();
  const hasQr = effectiveQrText.length > 0 && !!qrDataUrl;

  const notify = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  };

  function normalizeQrInput(value: string) {
    const raw = value.trim();
    if (!raw) return "";
    try {
      return normalizeUrl(raw);
    } catch {
      return raw;
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function renderQr() {
      const text = effectiveQrText;
      if (!text) {
        setQrDataUrl("");
        setQrSvg("");
        setQrError("");
        return;
      }
      if (qrFg.toLowerCase() === qrBg.toLowerCase()) {
        setQrDataUrl("");
        setQrSvg("");
        setQrError("Foreground and background colours must be different.");
        return;
      }
      try {
        const opts = { color: { dark: qrFg, light: qrBg }, margin: 2, width: 900, errorCorrectionLevel: "H" as const };
        const [dataUrl, svg] = await Promise.all([
          QRCode.toDataURL(text, { ...opts, type: "image/png" }),
          QRCode.toString(text, { ...opts, type: "svg" }),
        ]);
        if (!cancelled) {
          setQrDataUrl(dataUrl);
          setQrSvg(svg);
          setQrError("");
          if (pendingQrTrackRef.current) {
            const { source } = pendingQrTrackRef.current;
            pendingQrTrackRef.current = null;
            const colorMode =
              qrFg.toLowerCase() === "#111111" && qrBg.toLowerCase() === "#ffffff"
                ? "default-colors"
                : "custom-colors";
            trackClientEvent({
              eventType: "qr_generated",
              pagePath: "/",
              source,
              optionSummary: `${source} | ${colorMode}`,
            });
          }
        }
      } catch {
        if (!cancelled) {
          setQrDataUrl("");
          setQrSvg("");
          setQrError("Could not generate QR code.");
        }
      }
    }
    void renderQr();
    return () => {
      cancelled = true;
    };
  }, [effectiveQrText, qrFg, qrBg]);

  function generateQr(e: React.FormEvent) {
    e.preventDefault();
    setQrError("");
    const value = qrText.trim();
    if (!value) {
      setQrError("Enter text or a URL to generate a QR code.");
      return;
    }
    pendingQrTrackRef.current = { source: "custom" };
    setQrPreviewText(normalizeQrInput(value));
    setQrSource("custom");
    notify("QR code ready.");
  }

  function showLinkQr(link: LinkItem) {
    setSelectedId(link.id);
    pendingQrTrackRef.current = { source: "link" };
    setQrPreviewText(link.shortUrl);
    setQrSource("link");
    setQrError("");
    setTab("links");
    window.setTimeout(() => {
      document.getElementById("qr-studio")?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  }

  function downloadQr(format: "png" | "svg") {
    if (!hasQr) return;
    const name = `pencoder-qr.${format}`;
    const blob = format === "svg" ? new Blob([qrSvg], { type: "image/svg+xml" }) : dataUrlToBlob(qrDataUrl);
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(href);
    const colorMode =
      qrFg.toLowerCase() === "#111111" && qrBg.toLowerCase() === "#ffffff" ? "default-colors" : "custom-colors";
    trackClientEvent({
      eventType: "qr_downloaded",
      pagePath: "/",
      exportFormat: format,
      source: qrSource,
      optionSummary: `${qrSource} | ${colorMode}`,
    });
  }

  function dataUrlToBlob(dataUrl: string) {
    const [meta, data] = dataUrl.split(",");
    const mime = /data:(.*?);/.exec(meta)?.[1] || "image/png";
    const bin = atob(data || "");
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  async function createLink(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    let destination: string;
    try {
      destination = normalizeUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Enter a valid link.");
      return;
    }
    setCreating(true);
    try {
      const response = await fetch(
        api("/api/links"),
        getWorkspaceRequestInit({
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: destination,
            title,
            customCode,
            expiresAt: expiresAt ? new Date(expiresAt).toISOString() : "",
          }),
        })
      );
      const text = await response.text();
      let result: { id?: string; error?: string } = {};
      try {
        result = JSON.parse(text);
      } catch {
        // handled below
      }
      if (!response.ok) throw new Error(result.error || (await apiError(response, "Could not create link.", text)));
      setUrl("");
      setTitle("");
      setCustomCode("");
      setExpiresAt("");
      await refresh();
      setSelectedId(result.id ?? null);
      notify("Your short link is ready.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create link.");
    } finally {
      setCreating(false);
    }
  }

  async function copy(value: string, id?: string) {
    try {
      await navigator.clipboard.writeText(value);
      if (id) {
        setCopiedId(id);
        window.setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1800);
      }
      notify("Copied to clipboard.");
    } catch {
      setError("Could not copy to clipboard. Please copy it manually.");
    }
  }

  async function confirmRemoveLink() {
    if (!deleteTarget) return;
    setDeleting(true);
    setError("");
    try {
      const response = await fetch(api(`/api/links/${deleteTarget.id}`), getWorkspaceRequestInit({ method: "DELETE" }));
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        setError(result.error || (await apiError(response, "Could not delete link.")));
        return;
      }
      if (selectedId === deleteTarget.id) setSelectedId(null);
      setDeleteTarget(null);
      await refresh();
      notify("Link deleted.");
    } finally {
      setDeleting(false);
    }
  }

  async function toggleLink(link: LinkItem) {
    setError("");
    const response = await fetch(
      api(`/api/links/${link.id}`),
      getWorkspaceRequestInit({
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive: !link.isActive }),
      })
    );
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(result.error || (await apiError(response, "Could not update link.")));
      return;
    }
    await refresh();
    notify(link.isActive ? "Link paused." : "Link activated.");
  }

  const jumpToCreate = () => {
    setTab("links");
    window.setTimeout(() => {
      document.getElementById("create-link")?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  };

  const jumpToQr = () => {
    setTab("links");
    window.setTimeout(() => {
      document.getElementById("qr-studio")?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  };

  const maxChart = Math.max(1, ...analytics.chart.map((x) => x.clicks));
  const statusLabel = !backendAvailable
    ? "QR-only mode (no link server)"
    : error
      ? "Link service unavailable"
      : "Link service ready";

  return (
    <WorkspaceShell
      activeSection={tab === "analytics" ? "analytics" : "links"}
      breadcrumb={tab === "links" ? "My links" : "Analytics"}
      title={tab === "links" ? "Link management" : "Performance overview"}
      statusLabel={statusLabel}
      statusTone={backendAvailable && !error ? "ok" : "warn"}
      notice={notice}
      onSelectDashboardTab={(nextTab) => {
        setTab(nextTab);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }}
      onJumpToQr={jumpToQr}
      sidebarCard={
        <div className="rounded-2xl border border-line/70 bg-neutral-50 p-4">
          <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-white shadow-sm">
            <Sparkles size={16} />
          </div>
          <p className="text-sm font-semibold">Make every link count.</p>
          <p className="mt-1 text-xs leading-5 text-neutral-500">
            Create short links, QR codes and track engagement in one place.
          </p>
        </div>
      }
      headerAction={
        <button
          type="button"
          onClick={jumpToCreate}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-xs font-semibold text-white transition hover:bg-neutral-800 sm:px-4"
        >
          <Plus size={15} />
          <span>Create link</span>
        </button>
      }
    >
      {!backendAvailable && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <strong>QR codes work here.</strong> Link shortening needs the app running on a server (like Vercel) with a
          database. On GitHub Pages you can still create and download QR codes, but short links/analytics won&apos;t be
          saved.
        </div>
      )}

      {error && (
        <div className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 sm:flex-row sm:items-center sm:justify-between">
          <span>{error}</span>
          <div className="flex shrink-0 items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-red-100"
            >
              Retry
            </button>
            <button type="button" onClick={() => setError("")} aria-label="Dismiss error" className="p-1">
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* Summary stat cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <Stat label="Total links" value={analytics.links} icon={<Link2 size={17} />} note="Links in workspace" />
        <Stat label="Total clicks" value={analytics.totalClicks} icon={<MousePointerClick size={17} />} note="Tracked visits" />
        <Stat
          label="Active QR links"
          value={links.length}
          icon={<QrCode size={17} />}
          note="Ready for QR & sharing"
          className="col-span-2 sm:col-span-1"
        />
      </div>

      {tab === "analytics" ? (
        <div className="grid gap-6 lg:grid-cols-[1.25fr_.75fr]">
          <div className="rounded-2xl border border-line bg-white p-5 shadow-soft md:p-7">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-neutral-500">
                  <BarChart3 size={14} /> 7-DAY TREND
                </div>
                <h2 className="text-lg font-semibold tracking-tight">Clicks over the last 7 days</h2>
                <p className="mt-1 text-xs text-neutral-400">Daily breakdown of tracked link and QR redirects.</p>
              </div>
              <button
                type="button"
                onClick={() => setTab("links")}
                className="rounded-xl border border-line px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
              >
                Manage links
              </button>
            </div>

            {analytics.chart.length === 0 ? (
              <div className="mt-6 flex h-48 items-center justify-center rounded-xl border border-dashed border-neutral-200 bg-neutral-50 text-xs text-neutral-400">
                No click data yet.
              </div>
            ) : (
              <div className="mt-6 flex h-48 items-end gap-1.5 sm:gap-3">
                {analytics.chart.map((d) => (
                  <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2">
                    <span className="text-[10px] font-semibold tabular-nums text-neutral-500">{d.clicks}</span>
                    <div
                      className="w-full max-w-[44px] rounded-t-md bg-neutral-900 transition-all"
                      style={{
                        height: `${d.clicks === 0 ? 4 : Math.max(10, (d.clicks / maxChart) * 78)}%`,
                        opacity: d.clicks === 0 ? 0.14 : 1,
                      }}
                    />
                    <span className="text-[11px] text-neutral-400">{d.date}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-line bg-white p-5 shadow-soft md:p-7">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-semibold text-neutral-500">
              <Activity size={14} /> RECENT ACTIVITY
            </div>
            <h2 className="text-lg font-semibold tracking-tight">Latest clicks</h2>
            <p className="mt-1 text-xs text-neutral-400">Most recent tracked visits across your links.</p>

            {analytics.recentClicks.length === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-neutral-200 bg-neutral-50 px-4 py-10 text-center text-xs text-neutral-400">
                No visits recorded yet. Share a short link or QR code to see activity here.
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-line">
                {analytics.recentClicks.map((click) => (
                  <li key={click.id} className="flex items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-neutral-900">
                        /{click.link.code}
                        {click.link.title ? (
                          <span className="ml-1.5 font-normal text-neutral-400">· {click.link.title}</span>
                        ) : null}
                      </p>
                      <p className="mt-0.5 text-[11px] text-neutral-400">
                        {click.device || "Unknown device"} · {new Date(click.clickedAt).toLocaleString()}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${
                        click.source === "qr" ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-600"
                      }`}
                    >
                      {click.source}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-5 lg:gap-6 xl:grid-cols-[1.38fr_.92fr]">
            {/* Shorten link card */}
            <div
              id="create-link"
              className="scroll-mt-32 rounded-2xl border border-line bg-white p-4 shadow-soft sm:p-6 md:p-7 lg:scroll-mt-24"
            >
              <div className="mb-5 flex items-start justify-between gap-3 sm:mb-6">
                <div>
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-neutral-500">
                    <Sparkles size={14} /> QUICK CREATE
                  </div>
                  <h2 className="text-xl font-semibold tracking-tight">Shorten any link</h2>
                  <p className="mt-1 text-sm text-neutral-500">
                    Create a clean, shareable link in seconds.{" "}
                    <span className="text-neutral-400">(Needs server hosting like Vercel.)</span>
                  </p>
                </div>
                <div className="hidden rounded-xl bg-neutral-100 p-3 sm:block">
                  <Link2 size={20} />
                </div>
              </div>

              <form onSubmit={createLink} className="space-y-4">
                <div>
                  <label htmlFor="dest-url" className="mb-2 block text-xs font-semibold text-neutral-600">
                    Destination link <span className="text-red-500">*</span>
                  </label>
                  <input
                    id="dest-url"
                    required
                    type="text"
                    inputMode="url"
                    autoComplete="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://wa.me/1234567890 or any link"
                    className="w-full rounded-xl border border-line bg-neutral-50 px-4 py-3 text-base outline-none transition focus:border-neutral-500 focus:bg-white sm:py-3.5 sm:text-sm"
                  />
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="link-title" className="mb-2 block text-xs font-semibold text-neutral-600">
                      Link title <span className="font-normal text-neutral-400">(optional)</span>
                    </label>
                    <input
                      id="link-title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="e.g. Summer campaign"
                      className="w-full rounded-xl border border-line bg-neutral-50 px-4 py-3 text-base outline-none transition focus:border-neutral-500 focus:bg-white sm:text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="custom-code" className="mb-2 block text-xs font-semibold text-neutral-600">
                      Custom back-half <span className="font-normal text-neutral-400">(optional)</span>
                    </label>
                    <div className="flex overflow-hidden rounded-xl border border-line bg-white focus-within:border-neutral-500">
                      <span
                        title={`${shortDomain}/`}
                        className="max-w-[46%] shrink-0 truncate border-r border-line bg-neutral-50 px-3 py-3 text-xs text-neutral-500 sm:max-w-[50%]"
                      >
                        {shortDomain}/
                      </span>
                      <input
                        id="custom-code"
                        value={customCode}
                        onChange={(e) => setCustomCode(e.target.value)}
                        placeholder="my-link"
                        className="min-w-0 flex-1 px-3 py-3 text-base outline-none sm:text-sm"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="expires-at" className="mb-2 block text-xs font-semibold text-neutral-600">
                    Expiration date <span className="font-normal text-neutral-400">(optional)</span>
                  </label>
                  <input
                    id="expires-at"
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    min={minExpiresAt || undefined}
                    className="w-full rounded-xl border border-line bg-neutral-50 px-4 py-3 text-base outline-none transition focus:border-neutral-500 focus:bg-white sm:w-auto sm:min-w-[260px] sm:text-sm"
                  />
                </div>

                <div className="flex flex-col justify-between gap-3 border-t border-line pt-4 sm:flex-row sm:items-center">
                  <p className="flex items-center gap-2 text-xs text-neutral-400">
                    <ShieldCheck size={15} className="shrink-0" /> Your original destination stays editable.
                  </p>
                  <button
                    disabled={creating}
                    className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white transition hover:bg-neutral-800 disabled:opacity-60 sm:w-auto"
                  >
                    {creating ? <Loader2 className="animate-spin" size={16} /> : <Link2 size={16} />}
                    {creating ? "Creating..." : "Create short link"}
                  </button>
                </div>
              </form>
            </div>

            {/* QR Studio card */}
            <div
              id="qr-studio"
              className="scroll-mt-32 rounded-2xl border border-line bg-white p-4 shadow-soft sm:p-6 md:p-7 lg:scroll-mt-24"
            >
              <div className="mb-5 flex items-start justify-between gap-3">
                <div>
                  <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-neutral-500">
                    <QrCode size={14} /> QR CODE STUDIO
                  </div>
                  <h2 className="text-xl font-semibold tracking-tight">Create a QR code</h2>
                  <p className="mt-1 text-sm text-neutral-500">
                    Generate a QR code from any text or URL. Works on its own, even offline-style in your browser.
                  </p>
                </div>
              </div>

              <form onSubmit={generateQr} className="space-y-3">
                <label htmlFor="qr-text" className="block text-xs font-semibold text-neutral-600">
                  Text or URL
                </label>
                <textarea
                  id="qr-text"
                  value={qrText}
                  onChange={(e) => setQrText(e.target.value)}
                  placeholder="https://example.com or any text"
                  rows={3}
                  className="w-full rounded-xl border border-line bg-neutral-50 px-4 py-3 text-base outline-none transition focus:border-neutral-500 focus:bg-white sm:text-sm"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="submit"
                    className="min-h-[40px] flex-1 rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-neutral-800 sm:flex-initial"
                  >
                    Generate QR code
                  </button>
                  {selected && (
                    <button
                      type="button"
                      onClick={() => showLinkQr(selected)}
                      className="min-h-[40px] rounded-xl border border-line px-4 py-2.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50"
                    >
                      Use selected short link
                    </button>
                  )}
                  {(qrText || hasQr) && (
                    <button
                      type="button"
                      onClick={() => {
                        setQrText("");
                        setQrPreviewText("");
                        setQrError("");
                      }}
                      className="min-h-[40px] rounded-xl border border-line px-3.5 py-2.5 text-xs font-semibold text-neutral-500 transition hover:bg-neutral-50"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </form>

              {qrError && <p className="mt-3 text-xs font-medium text-red-700">{qrError}</p>}

              <div className="mt-5 flex min-h-[196px] flex-col items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-4 text-center">
                {hasQr ? (
                  <>
                    <div className="rounded-xl bg-white p-3 shadow-sm ring-1 ring-black/5">
                      <Image
                        src={qrDataUrl}
                        alt="Generated QR code preview"
                        width={144}
                        height={144}
                        unoptimized
                        className="h-36 w-36"
                      />
                    </div>
                    <p className="mt-3 max-w-full break-all text-xs font-semibold text-neutral-800">
                      {effectiveQrText}
                    </p>
                    <p className="mt-1 text-[11px] text-neutral-400">
                      {qrSource === "link" ? "Using a short link" : "Using custom content"}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-white shadow-sm">
                      <QrCode size={27} className="text-neutral-400" />
                    </div>
                    <p className="text-sm font-medium">Your QR preview appears here</p>
                    <p className="mt-1 text-xs text-neutral-400">
                      Enter any text/URL above, or pick a short link from your list.
                    </p>
                  </>
                )}
              </div>

              {hasQr ? (
                <div className="mt-4 space-y-4">
                  <div className="grid grid-cols-2 gap-3">
                    <ColorField label="Foreground" value={qrFg} onChange={setQrFg} />
                    <ColorField label="Background" value={qrBg} onChange={setQrBg} />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => downloadQr("png")}
                      className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-ink px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-neutral-800"
                    >
                      <Download size={14} /> Download PNG
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadQr("svg")}
                      className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50"
                    >
                      <Download size={14} /> Download SVG
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-4 flex items-center gap-2 text-xs text-neutral-400">
                  <Settings2 size={14} className="shrink-0" /> Colours and downloads unlock after you generate a QR code.
                </div>
              )}
            </div>
          </div>

          {/* Your links table & mobile cards */}
          <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
            <div className="flex flex-col gap-4 border-b border-line p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="font-semibold text-neutral-950">Your links</h2>
                <p className="mt-1 text-xs text-neutral-400">Manage destinations, QR codes and performance.</p>
              </div>
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                  {(["all", "active", "paused", "expired"] as const).map((item) => (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setStatusFilter(item)}
                      className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                        statusFilter === item
                          ? "bg-ink text-white"
                          : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200/70"
                      }`}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={15} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Search links..."
                    aria-label="Search links"
                    className="w-full rounded-xl border border-line bg-neutral-50 py-2.5 pl-9 pr-3 text-base outline-none transition focus:border-neutral-500 focus:bg-white sm:w-64 sm:text-xs"
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <div className="flex justify-center py-16">
                <Loader2 className="animate-spin text-neutral-400" />
              </div>
            ) : filtered.length === 0 ? (
              <div className="px-4 py-14 text-center sm:py-16">
                <Globe2 className="mx-auto mb-3 text-neutral-300" size={28} />
                <p className="text-sm font-medium">No links found</p>
                <p className="mt-1 text-xs text-neutral-400">
                  {links.length
                    ? "Try another search or status filter."
                    : backendAvailable
                      ? "Create your first short link above."
                      : "Short links need server hosting (Vercel). QR codes work here."}
                </p>
              </div>
            ) : (
              <>
                {/* Mobile & small tablet card list */}
                <div className="divide-y divide-line md:hidden">
                  {filtered.map((link) => {
                    const status = getLinkStatus(link);
                    const isSelected = selectedId === link.id;
                    const isCopied = copiedId === link.id;
                    return (
                      <div
                        key={link.id}
                        className={`space-y-3 p-4 transition ${isSelected ? "bg-neutral-50" : "bg-white"}`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => setSelectedId(link.id)}
                            className="min-w-0 text-left"
                          >
                            <span className="block truncate text-sm font-semibold text-neutral-950">
                              {shortDomain}/{link.code}
                            </span>
                            <span className="mt-0.5 block truncate text-xs text-neutral-400">
                              {link.title || "Untitled link"}
                            </span>
                          </button>
                          <StatusBadge status={status} />
                        </div>

                        <a
                          href={link.originalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-1.5 text-xs text-neutral-600 hover:text-black"
                        >
                          <span className="min-w-0 flex-1 truncate">{link.originalUrl}</span>
                          <ExternalLink size={12} className="shrink-0" />
                        </a>

                        <div className="flex items-center justify-between text-[11px] text-neutral-400">
                          <span className="font-semibold tabular-nums text-neutral-700">
                            {link.clicks.toLocaleString()} {link.clicks === 1 ? "click" : "clicks"}
                          </span>
                          <span>Created {new Date(link.createdAt).toLocaleDateString()}</span>
                        </div>

                        <div className="grid grid-cols-4 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void copy(link.shortUrl, link.id)}
                            className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-line text-[11px] font-medium text-neutral-700 hover:bg-neutral-50"
                          >
                            {isCopied ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                            <span>{isCopied ? "Copied" : "Copy"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => showLinkQr(link)}
                            className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-line text-[11px] font-medium text-neutral-700 hover:bg-neutral-50"
                          >
                            <QrCode size={13} />
                            <span>QR</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void toggleLink(link)}
                            className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-line text-[11px] font-medium text-neutral-700 hover:bg-neutral-50"
                          >
                            {link.isActive ? <Pause size={13} /> : <Play size={13} />}
                            <span>{link.isActive ? "Pause" : "Resume"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(link)}
                            className="flex min-h-[38px] items-center justify-center gap-1 rounded-lg border border-red-100 text-[11px] font-medium text-red-600 hover:bg-red-50"
                          >
                            <Trash2 size={13} />
                            <span>Delete</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop & tablet table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full min-w-[740px] text-left">
                    <thead className="bg-neutral-50 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">
                      <tr>
                        <th className="px-5 py-3">Short link</th>
                        <th className="px-5 py-3">Destination</th>
                        <th className="px-5 py-3">Clicks</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3">Created</th>
                        <th className="px-5 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {filtered.map((link) => {
                        const status = getLinkStatus(link);
                        const isSelected = selectedId === link.id;
                        const isCopied = copiedId === link.id;
                        return (
                          <tr
                            key={link.id}
                            className={`transition hover:bg-neutral-50/70 ${isSelected ? "bg-neutral-50/90" : ""}`}
                          >
                            <td className="px-5 py-4">
                              <button type="button" onClick={() => setSelectedId(link.id)} className="text-left">
                                <span className="block text-sm font-semibold text-neutral-950">
                                  {shortDomain}/{link.code}
                                </span>
                                <span className="mt-1 block max-w-[200px] truncate text-[11px] text-neutral-400">
                                  {link.title || "Untitled link"}
                                </span>
                              </button>
                            </td>
                            <td className="max-w-[260px] px-5 py-4">
                              <a
                                href={link.originalUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="flex items-center gap-1 text-xs text-neutral-500 hover:text-black"
                              >
                                <span className="max-w-[225px] truncate">{link.originalUrl}</span>
                                <ExternalLink size={12} className="shrink-0" />
                              </a>
                            </td>
                            <td className="px-5 py-4 text-sm font-semibold tabular-nums">
                              {link.clicks.toLocaleString()}
                            </td>
                            <td className="px-5 py-4">
                              <StatusBadge status={status} />
                            </td>
                            <td className="px-5 py-4 text-xs text-neutral-400">
                              {new Date(link.createdAt).toLocaleDateString()}
                            </td>
                            <td className="px-5 py-4">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  type="button"
                                  title="Copy short link"
                                  aria-label="Copy short link"
                                  onClick={() => void copy(link.shortUrl, link.id)}
                                  className="rounded-lg p-2 text-neutral-500 transition hover:bg-neutral-100 hover:text-black"
                                >
                                  {isCopied ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
                                </button>
                                <button
                                  type="button"
                                  title="Make QR code for this short link"
                                  aria-label="Make QR code for this short link"
                                  onClick={() => showLinkQr(link)}
                                  className="rounded-lg p-2 text-neutral-500 transition hover:bg-neutral-100 hover:text-black"
                                >
                                  <QrCode size={15} />
                                </button>
                                <button
                                  type="button"
                                  title={link.isActive ? "Pause link" : "Activate link"}
                                  aria-label={link.isActive ? "Pause link" : "Activate link"}
                                  onClick={() => void toggleLink(link)}
                                  className="rounded-lg p-2 text-neutral-500 transition hover:bg-neutral-100 hover:text-black"
                                >
                                  {link.isActive ? <Pause size={15} /> : <Play size={15} />}
                                </button>
                                <button
                                  type="button"
                                  title="Delete link"
                                  aria-label="Delete link"
                                  onClick={() => setDeleteTarget(link)}
                                  className="rounded-lg p-2 text-neutral-400 transition hover:bg-red-50 hover:text-red-600"
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}

            <div className="flex items-center justify-between border-t border-line px-4 py-3 text-[11px] text-neutral-400 sm:px-5">
              <span>
                Showing {filtered.length} of {links.length} links
              </span>
              <button type="button" onClick={() => void refresh()} className="font-medium text-neutral-600 hover:text-black">
                Refresh data
              </button>
            </div>
          </div>
        </>
      )}

      {/* Accessible delete confirmation dialog */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center p-4 sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
        >
          <div
            className="fixed inset-0 bg-black/35 backdrop-blur-[2px]"
            onClick={() => !deleting && setDeleteTarget(null)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-line bg-white p-5 shadow-2xl sm:p-6">
            <h3 id="delete-dialog-title" className="text-base font-semibold text-neutral-950">
              Delete short link?
            </h3>
            <p className="mt-2 text-sm text-neutral-500">
              Are you sure you want to delete{" "}
              <span className="break-all font-mono text-xs font-semibold text-neutral-800">{deleteTarget.shortUrl}</span>?
              This also removes its click history.
            </p>
            <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className="min-h-[42px] rounded-xl border border-line px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void confirmRemoveLink()}
                className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deleting && <Loader2 size={14} className="animate-spin" />}
                {deleting ? "Deleting..." : "Delete link"}
              </button>
            </div>
          </div>
        </div>
      )}
    </WorkspaceShell>
  );
}

function StatusBadge({ status }: { status: "active" | "paused" | "expired" }) {
  const styles =
    status === "active"
      ? "bg-emerald-50 text-emerald-700"
      : status === "expired"
        ? "bg-amber-50 text-amber-700"
        : "bg-neutral-100 text-neutral-600";
  const label = status === "active" ? "Active" : status === "expired" ? "Expired" : "Paused";
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${styles}`}>{label}</span>;
}

function Stat({
  label,
  value,
  icon,
  note,
  className = "",
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  note: string;
  className?: string;
}) {
  return (
    <div className={`rounded-2xl border border-line bg-white p-4 shadow-soft sm:p-5 ${className}`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-neutral-500">{label}</span>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-neutral-100 sm:h-9 sm:w-9">{icon}</span>
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums sm:mt-4 sm:text-3xl">
        {value.toLocaleString()}
      </p>
      <p className="mt-1 text-[11px] text-neutral-400">{note}</p>
    </div>
  );
}
