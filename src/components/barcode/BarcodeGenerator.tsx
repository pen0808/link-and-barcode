"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Barcode, Check, Link2, QrCode, ShieldCheck, X } from "lucide-react";
import {
  BARCODE_FORMATS,
  BARCODE_FORMAT_MAP,
  DEFAULT_SETTINGS,
  type BarcodeFormatId,
  type BarcodeSettings
} from "./barcode-config";
import { validateBarcodeInput } from "./barcode-validation";
import { contrastRatio, copyToClipboard, downloadBlob, fileSlug, isValidHexColor, serializeSvg, svgDimensions, svgToPngBlob } from "./barcode-utils";
import BarcodeFormatSelector from "./BarcodeFormatSelector";
import BarcodeInput from "./BarcodeInput";
import BarcodePreview from "./BarcodePreview";
import BarcodeCustomization from "./BarcodeCustomization";
import BarcodeDownload from "./BarcodeDownload";
import Logo from "@/components/logo";

type JsBarcodeFn = (svg: SVGSVGElement, text: string, options: Record<string, unknown>) => void;

async function loadJsBarcode(): Promise<JsBarcodeFn> {
  const mod = await import("jsbarcode");
  const fn = (mod as { default?: JsBarcodeFn }).default ?? (mod as unknown as JsBarcodeFn);
  return fn;
}

export default function BarcodeGenerator() {
  const [formatId, setFormatId] = useState<BarcodeFormatId>("CODE128");
  const [data, setData] = useState("");
  const [settings, setSettings] = useState<BarcodeSettings>(DEFAULT_SETTINGS);
  const [renderError, setRenderError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);
  const noticeTimer = useRef<number | null>(null);

  const format = BARCODE_FORMAT_MAP[formatId];
  const validation = useMemo(
    () => validateBarcodeInput(formatId, data, { mod43: settings.mod43 }),
    [formatId, data, settings.mod43]
  );
  const colorsValid = isValidHexColor(settings.foreground) && isValidHexColor(settings.background);
  const contrast = colorsValid ? contrastRatio(settings.foreground, settings.background) : 0;
  const contrastOk = contrast >= 3;
  const contrastError = contrastOk
    ? ""
    : "Foreground and background colours need at least 3:1 contrast for reliable scanning.";
  const activeError = contrastError || renderError;
  const hasBarcode = validation.valid && !activeError && !busy;

  const notify = useCallback((message: string) => {
    setNotice(message);
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    noticeTimer.current = window.setTimeout(() => setNotice(""), 2600);
  }, []);

  useEffect(() => () => {
    if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
  }, []);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    if (!validation.valid || !contrastOk) {
      svg.replaceChildren();
      setRenderError("");
      setBusy(false);
      return;
    }

    let cancelled = false;
    setBusy(true);
    (async () => {
      try {
        const JsBarcode = await loadJsBarcode();
        if (cancelled || svgRef.current !== svg) return;
        svg.replaceChildren();
        JsBarcode(svg, validation.value, {
          format: format.jsBarcodeFormat,
          width: settings.moduleWidth,
          height: settings.height,
          displayValue: settings.displayValue,
          font: "Arial, Helvetica, sans-serif",
          fontOptions: "",
          fontSize: settings.fontSize,
          textAlign: settings.textAlign,
          textMargin: settings.textMargin,
          lineColor: settings.foreground,
          background: settings.background,
          margin: settings.margin,
          ...(formatId === "codabar" || (formatId === "UPCE" && validation.displayText !== validation.value)
            ? { text: validation.displayText }
            : {})
        });
        if (!svg.getAttribute("viewBox")) throw new Error("The barcode renderer did not produce a valid image.");
        if (!cancelled) { setRenderError(""); setActionError(""); }
      } catch (err) {
        if (!cancelled) {
          svg.replaceChildren();
          setRenderError(err instanceof Error ? err.message : "Could not generate this barcode. Check the input and format rules.");
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => { cancelled = true; };
  }, [validation, format.jsBarcodeFormat, formatId, settings, contrastOk]);

  function exportDimensions() {
    const svg = svgRef.current;
    if (!svg) return null;
    const natural = svgDimensions(svg);
    const scale = settings.outputWidth / natural.width;
    const height = Math.max(1, Math.round(natural.height * scale));
    return { width: Math.round(settings.outputWidth), height };
  }

  function downloadSvg() {
    const svg = svgRef.current;
    const size = exportDimensions();
    if (!svg || !size || !validation.valid) {
      setActionError("Generate a valid barcode before downloading.");
      return;
    }
    try {
      const markup = serializeSvg(svg, size.width, size.height);
      downloadBlob(new Blob([markup], { type: "image/svg+xml;charset=utf-8" }),
        `pencoder-${format.id.toLowerCase()}-${fileSlug(validation.displayText)}.svg`);
      setActionError("");
      notify("SVG downloaded.");
    } catch {
      setActionError("Could not export the SVG. Please try again.");
    }
  }

  async function downloadPng() {
    const svg = svgRef.current;
    const size = exportDimensions();
    if (!svg || !size || !validation.valid) {
      setActionError("Generate a valid barcode before downloading.");
      return;
    }
    setBusy(true);
    try {
      const pngWidth = size.width * 3;
      const pngHeight = size.height * 3;
      const markup = serializeSvg(svg, pngWidth, pngHeight);
      const blob = await svgToPngBlob(markup, pngWidth, pngHeight, settings.background);
      downloadBlob(blob, `pencoder-${format.id.toLowerCase()}-${fileSlug(validation.displayText)}.png`);
      setActionError("");
      notify("High-resolution PNG downloaded.");
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Could not export the PNG. Please try SVG instead.");
    } finally {
      setBusy(false);
    }
  }

  async function copyData() {
    const value = validation.valid ? validation.displayText : data.trim();
    if (!value) return;
    try {
      await copyToClipboard(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
      notify("Barcode data copied.");
    } catch {
      setActionError("Could not copy to clipboard. Please copy the data manually.");
    }
  }

  function resetSettings() {
    setSettings(DEFAULT_SETTINGS);
    setActionError("");
    notify("Settings reset to defaults.");
  }

  return <main className="min-h-screen">
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-[244px] border-r border-line bg-white px-5 py-6 lg:flex lg:flex-col">
      <Link href="/" aria-label="pencoder home" className="mb-12 flex items-center text-xl font-bold tracking-tight"><Logo/></Link>
      <p className="mb-3 px-3 text-[10px] font-semibold uppercase tracking-[.16em] text-neutral-400">Workspace</p>
      <nav className="space-y-1">
        <Link href="/" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-neutral-500 hover:bg-neutral-50"><Link2 size={17}/> My links</Link>
        <Link href="/#qr-studio" className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium text-neutral-500 hover:bg-neutral-50"><QrCode size={17}/> QR codes</Link>
        <Link href="/barcode" aria-current="page" className="flex w-full items-center gap-3 rounded-xl bg-neutral-100 px-3 py-3 text-sm font-medium text-black"><Barcode size={17}/> Barcode generator</Link>
      </nav>
      <div className="mt-auto rounded-2xl bg-neutral-50 p-4">
        <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-white shadow-sm"><ShieldCheck size={16}/></div>
        <p className="text-sm font-semibold">Private by design.</p>
        <p className="mt-1 text-xs leading-5 text-neutral-500">Barcode data stays in your browser — nothing is uploaded or stored.</p>
      </div>
      <div className="mt-5 flex items-center gap-3 border-t border-line pt-5"><div className="grid h-9 w-9 place-items-center rounded-full bg-neutral-200 text-xs font-bold">PC</div><div><p className="text-xs font-semibold">pencoder workspace</p><p className="text-[11px] text-neutral-400">Local workspace</p></div></div>
    </aside>

    <section className="lg:pl-[244px]">
      <header className="sticky top-0 z-10 flex h-[72px] items-center justify-between border-b border-line bg-white/90 px-5 backdrop-blur md:px-9">
        <div><p className="text-xs text-neutral-400">Workspace / <span className="text-neutral-700">Barcode generator</span></p><h1 className="mt-1 text-lg font-semibold">Barcode studio</h1></div>
        <div className="flex items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-xs text-neutral-500 sm:flex"><span className="h-1.5 w-1.5 rounded-full bg-emerald-500"/> Runs in your browser</span>
          <Link href="/" className="flex items-center gap-2 rounded-xl border border-line px-4 py-2.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"><ArrowLeft size={15}/> Back to links</Link>
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] space-y-7 p-5 md:p-9">
        {actionError && <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><span>{actionError}</span><button onClick={() => setActionError("")} aria-label="Dismiss error"><X size={16}/></button></div>}
        {notice && <div className="fixed right-5 top-20 z-50 flex items-center gap-2 rounded-xl bg-ink px-4 py-3 text-sm text-white shadow-xl"><Check size={16}/>{notice}</div>}

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-line bg-white p-5 shadow-soft"><div className="flex items-center justify-between"><span className="text-xs font-medium text-neutral-500">Formats supported</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-neutral-100"><Barcode size={18}/></span></div><p className="mt-4 text-3xl font-semibold tracking-tight tabular-nums">{BARCODE_FORMATS.length}</p><p className="mt-1 text-[11px] text-neutral-400">Linear symbologies with validation</p></div>
          <div className="rounded-2xl border border-line bg-white p-5 shadow-soft"><div className="flex items-center justify-between"><span className="text-xs font-medium text-neutral-500">Processing</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-neutral-100"><ShieldCheck size={18}/></span></div><p className="mt-4 text-lg font-semibold tracking-tight">100% client-side</p><p className="mt-1 text-[11px] text-neutral-400">No uploads, API keys or database writes</p></div>
          <div className="rounded-2xl border border-line bg-white p-5 shadow-soft"><div className="flex items-center justify-between"><span className="text-xs font-medium text-neutral-500">Exports</span><span className="grid h-9 w-9 place-items-center rounded-xl bg-neutral-100"><QrCode size={18}/></span></div><p className="mt-4 text-lg font-semibold tracking-tight">PNG &amp; SVG</p><p className="mt-1 text-[11px] text-neutral-400">High-resolution, print-ready output</p></div>
        </div>

        <div className="grid gap-6 xl:grid-cols-[1.15fr_.85fr]">
          <div className="space-y-6">
            <div className="rounded-2xl border border-line bg-white p-5 shadow-soft md:p-7">
              <div className="mb-5"><div className="mb-2 flex items-center gap-2 text-xs font-semibold text-neutral-500"><Barcode size={14}/> BARCODE BUILDER</div><h2 className="text-xl font-semibold tracking-tight">Create a barcode</h2><p className="mt-1 text-sm text-neutral-500">Choose a format, enter your data and preview it live.</p></div>
              <div className="space-y-5">
                <BarcodeFormatSelector value={formatId} onChange={setFormatId} />
                <BarcodeInput format={format} value={data} validation={validation} onChange={setData} />
              </div>
            </div>
            <BarcodeCustomization formatId={formatId} settings={settings} contrast={contrast} onChange={setSettings} onReset={resetSettings} />
          </div>

          <div className="space-y-6">
            <BarcodePreview svgRef={svgRef} format={format} validation={validation} renderError={activeError} outputWidth={settings.outputWidth} />
            <BarcodeDownload
              canGenerate={hasBarcode}
              hasBarcode={hasBarcode}
              hasData={validation.valid}
              busy={busy}
              onGenerate={() => {
                if (hasBarcode) notify(`${format.label} barcode is ready.`);
                else setActionError(activeError || "Enter valid barcode data first.");
              }}
              onDownloadPng={() => void downloadPng()}
              onDownloadSvg={downloadSvg}
              onCopy={() => void copyData()}
              copied={copied}
            />
          </div>
        </div>

        <footer className="flex flex-col justify-between gap-2 pb-5 text-[11px] text-neutral-400 sm:flex-row"><span>&copy; {new Date().getFullYear()} pencoder. Make every link count.</span><span>Short links &middot; QR codes &middot; Barcodes &middot; Analytics</span></footer>
      </div>
    </section>
  </main>;
}
