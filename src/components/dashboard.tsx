"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3, Barcode, Check, ChevronDown, Copy, ExternalLink, Globe2, Link2, Loader2, MoreHorizontal, MousePointerClick, Plus, QrCode, Search, Settings2, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";
import QRCode from "qrcode";
import Logo from "@/components/logo";
import { normalizeUrl } from "@/lib/url";

type LinkItem = {
  id: string; code: string; originalUrl: string; title: string | null; isActive: boolean;
  expiresAt: string | null; createdAt: string; clicks: number; shortUrl: string;
};
type Analytics = { links: number; totalClicks: number; chart: { date: string; clicks: number }[] };
type QrSource = "custom" | "link";

function isExpired(expiresAt: string | null) {
  return !!expiresAt && new Date(expiresAt).getTime() <= Date.now();
}

// Only static exports (GitHub Pages) need an explicit backend URL.
// On Vercel / any server deployment the API lives on the same origin.
const IS_STATIC_EXPORT = process.env.NEXT_PUBLIC_STATIC_EXPORT === "true";
const API_BASE = IS_STATIC_EXPORT ? (process.env.NEXT_PUBLIC_API_BASE_URL || "").replace(/\/$/, "") : "";
const api = (path: string) => `${API_BASE}${path}`;

async function apiError(response: Response, fallback: string, body = "") {
  const text = body || await response.text().catch(() => "");
  try {
    const data = JSON.parse(text);
    if (data && typeof data.error === "string") return data.error;
  } catch {
    // Non-JSON response (e.g. an HTML error page from a proxy or deployment protection).
  }
  const hint = response.status === 401 || response.status === 403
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
  const [analytics, setAnalytics] = useState<Analytics>({ links: 0, totalClicks: 0, chart: [] });
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [customCode, setCustomCode] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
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

  const refresh = useCallback(async () => {
    setLoading(true);
    const load = async () => {
      const [linksRes, analyticsRes] = await Promise.all([fetch(api("/api/links"), { cache: "no-store" }), fetch(api("/api/analytics"), { cache: "no-store" })]);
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
          chart: Array.isArray(analyticsJson.chart) ? analyticsJson.chart : []
        }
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
      // Static host without a backend: keep QR-only mode and suppress the scary error.
      if (IS_STATIC_EXPORT && msg === "NO_BACKEND") {
        setBackendAvailable(false);
        setError("");
      } else {
        // On a server deployment the backend exists but failed - show the real cause
        // instead of the misleading "QR-only / GitHub Pages" banner.
        setBackendAvailable(true);
        setError(msg || "Could not reach the link service.");
      }
      setLinks([]);
      setAnalytics({ links: 0, totalClicks: 0, chart: [] });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setShortDomain(window.location.host);
    setMinExpiresAt(new Date().toISOString().slice(0, 16));
    void refresh();
  }, [refresh]);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return links;
    return links.filter((l) => `${l.title || ""} ${l.originalUrl} ${l.code} ${l.shortUrl}`.toLowerCase().includes(q));
  }, [links, query]);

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
      if (!text) { setQrDataUrl(""); setQrSvg(""); return; }
      if (qrFg.toLowerCase() === qrBg.toLowerCase()) {
        setQrDataUrl(""); setQrSvg("");
        setError("Foreground and background colors must be different.");
        return;
      }
      try {
        const opts = { color: { dark: qrFg, light: qrBg }, margin: 2, width: 900, errorCorrectionLevel: "H" as const };
        const [url, svg] = await Promise.all([
          QRCode.toDataURL(text, { ...opts, type: "image/png" }),
          QRCode.toString(text, { ...opts, type: "svg" })
        ]);
        if (!cancelled) { setQrDataUrl(url); setQrSvg(svg); }
      } catch {
        if (!cancelled) { setQrDataUrl(""); setQrSvg(""); setError("Could not generate QR code."); }
      }
    }
    void renderQr();
    return () => { cancelled = true; };
  }, [effectiveQrText, qrFg, qrBg]);

  function generateQr(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const value = qrText.trim();
    if (!value) {
      setError("Enter text or a URL to generate a QR code.");
      return;
    }
    setQrPreviewText(normalizeQrInput(value));
    setQrSource("custom");
    notify("QR code ready.");
  }

  function showLinkQr(link: LinkItem) {
    setSelectedId(link.id);
    setQrPreviewText(link.shortUrl);
    setQrSource("link");
    setError("");
    document.getElementById("qr-studio")?.scrollIntoView({ behavior: "smooth" });
  }

  function downloadQr(format: "png" | "svg") {
    const name = `pencoder-qr.${format}`;
    const blob = format === "svg"
      ? new Blob([qrSvg], { type: "image/svg+xml" })
      : dataUrlToBlob(qrDataUrl);
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(href);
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
      const response = await fetch(api("/api/links"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: destination, title, customCode, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : "" })
      });
      const text = await response.text();
      let result: { id?: string; error?: string } = {};
      try { result = JSON.parse(text); } catch { /* handled below */ }
      if (!response.ok) throw new Error(result.error || await apiError(response, "Could not create link.", text));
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

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      notify("Copied to clipboard.");
    } catch {
      setError("Could not copy to clipboard. Please copy it manually.");
    }
  }

  async function removeLink(link: LinkItem) {
    if (!confirm(`Delete ${link.shortUrl}? This also deletes its click history.`)) return;
    setError("");
    const response = await fetch(api(`/api/links/${link.id}`), { method: "DELETE" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(result.error || await apiError(response, "Could not delete link."));
      return;
    }
    if (selectedId === link.id) setSelectedId(null);
    await refresh();
    notify("Link deleted.");
  }

  async function toggleLink(link: LinkItem) {
    setError("");
    const response = await fetch(api(`/api/links/${link.id}`), {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !link.isActive })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      setError(result.error || await apiError(response, "Could not update link."));
      return;
    }
    await refresh();
    notify(link.isActive ? "Link paused." : "Link activated.");
  }

  const maxChart = Math.max(1, ...analytics.chart.map((x) => x.clicks));
  return <main className="min-h-screen">
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-[244px] border-r border-line bg-white px-5 py-6 lg:flex lg:flex-col">
      <a href="./" aria-label="pencoder home" className="mb-12 flex items-center text-xl font-bold tracking-tight"><Logo/></a>
      <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">Workspace</p>
      <nav className="space-y-1">
        <button onClick={() => setTab("links")} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${tab === "links" ? "bg-neutral-100 text-black" : "text-neutral-500 hover:bg-neutral-50"}`}><Link2 size={17}/> My links</button>
        <button onClick={() => setTab("analytics")} className={`flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium ${tab === "analytics" ? "bg-neutral-100 text-black" : "text-neutral-500 hover:bg-neutral-50"}`}><BarChart3 size={17}/> Analytics</button>
        <Link href="/barcode" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-neutral-500 hover:bg-neutral-50"><Barcode size={17}/> Barcode generator</Link>
      </nav>
      <div className="mt-auto rounded-2xl bg-neutral-50 p-4">
        <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-white shadow-sm"><Sparkles size={16}/></div>
        <p className="text-sm font-semibold">Make every link count.</p>
        <p className="mt-1 text-xs leading-5 text-neutral-500">Create short links and track engagement in one place.</p>
      </div>
      <div className="mt-5 flex items-center gap-3 border-t border-line pt-5"><div className="grid h-9 w-9 place-items-center rounded-full bg-neutral-200 text-xs font-bold">PC</div><div><p className="text-xs font-semibold">pencoder workspace</p><p className="text-[11px] text-neutral-400">Local workspace</p></div><MoreHorizontal className="ml-auto text-neutral-400" size={18}/></div>
    </aside>

    <section className="lg:pl-[244px]">
      <header className="sticky top-0 z-10 flex h-[72px] items-center justify-between border-b border-line bg-white/90 px-5 backdrop-blur md:px-9">
        <div><p className="text-xs text-neutral-400">Workspace / <span className="text-neutral-700">{tab === "links" ? "My links" : "Analytics"}</span></p><h1 className="mt-1 text-lg font-semibold">{tab === "links" ? "Link management" : "Performance overview"}</h1></div>
        <div className="flex items-center gap-2"><span className="hidden items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-neutral-500 sm:flex"><span className={`h-1.5 w-1.5 rounded-full ${backendAvailable && !error ? "bg-emerald-500" : "bg-amber-500"}`}/> {!backendAvailable ? "QR-only mode (no link server)" : error ? "Link service unavailable" : "Link service ready"}</span><Link href="/barcode" className="flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 lg:hidden"><Barcode size={15}/> Barcodes</Link><button onClick={() => document.getElementById("create-link")?.scrollIntoView({ behavior: "smooth" })} className="flex items-center gap-2 rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800"><Plus size={15}/> Create link</button></div>
      </header>

      <div className="mx-auto max-w-[1440px] space-y-7 p-5 md:p-9">
        {!backendAvailable && <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"><strong>QR codes work here.</strong> Link shortening needs the app running on a server (like Vercel) with a database. On GitHub Pages you can still create and download QR codes, but short links/analytics won&apos;t be saved.</div>}
        {error && <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><span>{error}</span><div className="flex shrink-0 items-center gap-2"><button onClick={() => void refresh()} className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold hover:bg-red-100">Retry</button><button onClick={() => setError("")} aria-label="Dismiss error"><X size={16}/></button></div></div>}
        {notice && <div className="fixed right-5 top-20 z-50 flex items-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-xl"><Check size={16}/>{notice}</div>}

        <div className="grid gap-4 sm:grid-cols-3">
          <Stat label="Total links" value={analytics.links} icon={<Link2 size={18}/>} note="Links created in workspace"/>
          <Stat label="Total clicks" value={analytics.totalClicks} icon={<MousePointerClick size={18}/>} note="Tracked link visits"/>
          <Stat label="QR codes" value={links.length} icon={<QrCode size={18}/>} note="Create for any text or link"/>
        </div>

        <div id="create-link" className="grid gap-6 xl:grid-cols-[1.45fr_.85fr]">
          <div className="rounded-2xl border border-line bg-white p-5 shadow-soft md:p-7">
            <div className="mb-6 flex items-start justify-between"><div><div className="mb-2 flex items-center gap-2 text-xs font-semibold text-neutral-500"><Sparkles size={14}/> QUICK CREATE</div><h2 className="text-xl font-semibold tracking-tight">Shorten any link</h2><p className="mt-1 text-sm text-neutral-500">Create a clean, shareable link in seconds. <span className="text-neutral-400">(Needs server hosting like Vercel.)</span></p></div><div className="hidden rounded-xl bg-neutral-100 p-3 sm:block"><Link2 size={20}/></div></div>
            <form onSubmit={createLink} className="space-y-4">
              <div><label className="mb-2 block text-xs font-semibold text-neutral-600">Destination link <span className="text-red-500">*</span></label><input required type="text" inputMode="url" autoComplete="url" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://wa.me/1234567890 or any link" className="w-full rounded-xl border border-line bg-neutral-50 px-4 py-3.5 text-sm outline-none transition focus:border-neutral-500 focus:bg-white"/></div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div><label className="mb-2 block text-xs font-semibold text-neutral-600">Link title <span className="font-normal text-neutral-400">(optional)</span></label><input value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Summer campaign" className="w-full rounded-xl border border-line px-4 py-3 text-sm outline-none focus:border-neutral-500"/></div>
                <div><label className="mb-2 block text-xs font-semibold text-neutral-600">Custom back-half <span className="font-normal text-neutral-400">(optional)</span></label><div className="flex overflow-hidden rounded-xl border border-line"><span className="bg-neutral-50 px-3 py-3 text-xs text-neutral-400">{shortDomain}/</span><input value={customCode} onChange={e => setCustomCode(e.target.value)} placeholder="my-link" className="min-w-0 flex-1 px-2 py-3 text-sm outline-none"/></div></div>
              </div>
              <div><label className="mb-2 block text-xs font-semibold text-neutral-600">Expiration date <span className="font-normal text-neutral-400">(optional)</span></label><input type="datetime-local" value={expiresAt} onChange={e => setExpiresAt(e.target.value)} min={minExpiresAt || undefined} className="rounded-xl border border-line px-4 py-3 text-sm outline-none focus:border-neutral-500"/></div>
              <div className="flex flex-col justify-between gap-3 border-t border-line pt-4 sm:flex-row sm:items-center"><p className="flex items-center gap-2 text-xs text-neutral-400"><ShieldCheck size={15}/> Your original destination stays editable.</p><button disabled={creating} className="flex items-center justify-center gap-2 rounded-xl bg-ink px-6 py-3 text-sm font-semibold text-white hover:bg-neutral-800 disabled:opacity-60">{creating ? <Loader2 className="animate-spin" size={16}/> : <Link2 size={16}/>} {creating ? "Creating..." : "Create short link"}</button></div>
            </form>
          </div>

          <div id="qr-studio" className="rounded-2xl border border-line bg-white p-5 shadow-soft md:p-7">
            <div className="mb-5 flex items-center justify-between"><div><div className="mb-2 flex items-center gap-2 text-xs font-semibold text-neutral-500"><QrCode size={14}/> QR CODE STUDIO</div><h2 className="text-xl font-semibold tracking-tight">Create a QR code</h2><p className="mt-1 text-sm text-neutral-500">Generate a QR code from any text or URL. Works on its own, even on GitHub Pages.</p></div></div>
            <form onSubmit={generateQr} className="space-y-3">
              <label className="block text-xs font-semibold text-neutral-600">Text or URL</label>
              <textarea value={qrText} onChange={e => setQrText(e.target.value)} placeholder="https://example.com or any text" rows={3} className="w-full rounded-xl border border-line bg-neutral-50 px-4 py-3 text-sm outline-none transition focus:border-neutral-500 focus:bg-white"/>
              <div className="flex flex-wrap gap-2">
                <button type="submit" className="rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800">Generate QR code</button>
                {selected && <button type="button" onClick={() => showLinkQr(selected)} className="rounded-xl border border-line px-4 py-2.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50">Use selected short link</button>}
              </div>
            </form>
            <div className="mt-5 flex min-h-[188px] flex-col items-center justify-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-4 text-center">
              {hasQr ? <><Image src={qrDataUrl} alt="Generated QR code preview" width={144} height={144} unoptimized className="h-36 w-36 mix-blend-multiply"/><p className="mt-2 max-w-full truncate text-xs font-semibold">{effectiveQrText}</p><p className="mt-1 text-[11px] text-neutral-400">{qrSource === "link" ? "Using a short link" : "Using custom content"}</p></> : <><div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-white shadow-sm"><QrCode size={27}/></div><p className="text-sm font-medium">Your QR preview appears here</p><p className="mt-1 text-xs text-neutral-400">Enter any text/URL above, or pick a short link from your list.</p></>}
            </div>
            {hasQr && <div className="mt-4 space-y-3"><div className="flex items-center justify-between"><label className="text-xs text-neutral-500">Foreground</label><input type="color" value={qrFg} onChange={e => setQrFg(e.target.value)} className="h-7 w-10 cursor-pointer border-0 bg-transparent"/></div><div className="flex items-center justify-between"><label className="text-xs text-neutral-500">Background</label><input type="color" value={qrBg} onChange={e => setQrBg(e.target.value)} className="h-7 w-10 cursor-pointer border-0 bg-transparent"/></div><div className="grid grid-cols-2 gap-2"><button onClick={() => downloadQr("png")} className="rounded-lg bg-ink px-3 py-2.5 text-center text-xs font-semibold text-white">Download PNG</button><button onClick={() => downloadQr("svg")} className="rounded-lg border border-line px-3 py-2.5 text-center text-xs font-semibold">Download SVG</button></div></div>}
            {!hasQr && <div className="mt-4 flex items-center gap-2 text-xs text-neutral-400"><Settings2 size={14}/> Colors and downloads unlock after you generate a QR code.</div>}
          </div>
        </div>

        {tab === "analytics" && <div className="rounded-2xl border border-line bg-white p-6 shadow-soft"><h2 className="font-semibold">Clicks over the last 7 days</h2><p className="mt-1 text-xs text-neutral-400">A simple daily view of tracked redirects.</p><div className="mt-6 flex h-48 items-end gap-3">{analytics.chart.map((d) => <div key={d.date} className="flex h-full flex-1 flex-col items-center justify-end gap-2"><div className="w-full rounded-t-md bg-neutral-900" style={{ height: `${d.clicks === 0 ? 4 : Math.max(8, (d.clicks / maxChart) * 100)}%`, opacity: d.clicks === 0 ? 0.15 : 1 }}/><span className="text-[11px] text-neutral-400">{d.date}</span><span className="text-[10px] tabular-nums text-neutral-500">{d.clicks}</span></div>)}</div></div>}

        <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-soft">
          <div className="flex flex-col justify-between gap-4 border-b border-line p-5 sm:flex-row sm:items-center"><div><h2 className="font-semibold">Your links</h2><p className="mt-1 text-xs text-neutral-400">Manage destinations, QR codes and performance.</p></div><div className="relative"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" size={15}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search links..." className="w-full rounded-lg border border-line py-2.5 pl-9 pr-3 text-xs outline-none focus:border-neutral-500 sm:w-64"/></div></div>
          {loading ? <div className="flex justify-center py-16"><Loader2 className="animate-spin text-neutral-400"/></div> : filtered.length === 0 ? <div className="py-16 text-center"><Globe2 className="mx-auto mb-3 text-neutral-300" size={28}/><p className="text-sm font-medium">No links found</p><p className="mt-1 text-xs text-neutral-400">{links.length ? "Try another search." : backendAvailable ? "Create your first short link above." : "Short links need server hosting (Vercel). QR codes work here."}</p></div> :
            <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead className="bg-neutral-50 text-[10px] font-semibold uppercase tracking-wider text-neutral-400"><tr><th className="px-5 py-3">Short link</th><th className="px-5 py-3">Destination</th><th className="px-5 py-3">Clicks</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Created</th><th className="px-5 py-3">Actions</th></tr></thead><tbody className="divide-y divide-line">{filtered.map((link) => {
              const expired = isExpired(link.expiresAt);
              const active = link.isActive && !expired;
              return <tr key={link.id} className="hover:bg-neutral-50/70"><td className="px-5 py-4"><button onClick={() => setSelectedId(link.id)} className="text-left"><span className="block text-sm font-semibold">{shortDomain}/{link.code}</span><span className="mt-1 block max-w-[180px] truncate text-[11px] text-neutral-400">{link.title || "Untitled link"}</span></button></td><td className="max-w-[260px] px-5 py-4"><a href={link.originalUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-xs text-neutral-500 hover:text-black"><span className="max-w-[225px] truncate">{link.originalUrl}</span><ExternalLink size={12}/></a></td><td className="px-5 py-4 text-sm font-semibold tabular-nums">{link.clicks.toLocaleString()}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-[10px] font-semibold ${active ? "bg-emerald-50 text-emerald-700" : expired ? "bg-amber-50 text-amber-700" : "bg-neutral-100 text-neutral-500"}`}>{expired ? "Expired" : link.isActive ? "Active" : "Paused"}</span></td><td className="px-5 py-4 text-xs text-neutral-400">{new Date(link.createdAt).toLocaleDateString()}</td><td className="px-5 py-4"><div className="flex items-center gap-1"><button title="Copy short link" onClick={() => copy(link.shortUrl)} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 hover:text-black"><Copy size={15}/></button><button title="Make QR code for this short link" onClick={() => showLinkQr(link)} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 hover:text-black"><QrCode size={15}/></button><button title={link.isActive ? "Pause link" : "Activate link"} onClick={() => toggleLink(link)} className="rounded-lg p-2 text-neutral-500 hover:bg-neutral-100 hover:text-black"><ChevronDown size={15}/></button><button title="Delete link" onClick={() => removeLink(link)} className="rounded-lg p-2 text-neutral-400 hover:bg-red-50 hover:text-red-600"><Trash2 size={15}/></button></div></td></tr>;
            })}</tbody></table></div>}
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[11px] text-neutral-400"><span>Showing {filtered.length} of {links.length} links</span><button onClick={() => void refresh()} className="font-medium text-neutral-600 hover:text-black">Refresh data</button></div>
        </div>
        <footer className="flex flex-col justify-between gap-2 pb-5 text-[11px] text-neutral-400 sm:flex-row"><span>&copy; {new Date().getFullYear()} pencoder. Make every link count.</span><span>Short links &middot; Dynamic QR codes &middot; Analytics</span></footer>
      </div>
    </section>
  </main>;
}

function Stat({ label, value, icon, note }: { label: string; value: number; icon: React.ReactNode; note: string }) {
  return <div className="rounded-2xl border border-line bg-white p-5 shadow-soft"><div className="flex items-center justify-between"><span className="text-xs font-medium text-neutral-500">{label}</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-neutral-100">{icon}</span></div><p className="mt-4 text-3xl font-semibold tracking-tight tabular-nums">{value.toLocaleString()}</p><p className="mt-1 text-[11px] text-neutral-400">{note}</p></div>;
}
