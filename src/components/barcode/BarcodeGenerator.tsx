"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Barcode, QrCode, ShieldCheck, X } from "lucide-react";
import {
  BARCODE_FORMATS,
  BARCODE_FORMAT_MAP,
  DEFAULT_SETTINGS,
  type BarcodeFormatId,
  type BarcodeSettings,
} from "./barcode-config";
import { validateBarcodeInput } from "./barcode-validation";
import {
  contrastRatio,
  copyToClipboard,
  downloadBlob,
  fileSlug,
  isValidHexColor,
  serializeSvg,
  svgDimensions,
  svgToPngBlob,
} from "./barcode-utils";
import BarcodeFormatSelector from "./BarcodeFormatSelector";
import BarcodeInput from "./BarcodeInput";
import BarcodePreview from "./BarcodePreview";
import BarcodeCustomization from "./BarcodeCustomization";
import BarcodeDownload from "./BarcodeDownload";
import WorkspaceShell from "@/components/WorkspaceShell";
import { trackClientEvent } from "@/lib/track-client";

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
  const lastRecordedBarcodeRef = useRef<string>("");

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

  useEffect(
    () => () => {
      if (noticeTimer.current !== null) window.clearTimeout(noticeTimer.current);
    },
    []
  );

  const recordBarcodeGenerated = useCallback(() => {
    if (!validation.valid || activeError) return;
    const key = `${formatId}:${validation.value}`;
    if (lastRecordedBarcodeRef.current === key) return;
    lastRecordedBarcodeRef.current = key;
    const colorMode =
      settings.foreground.toLowerCase() === "#111111" && settings.background.toLowerCase() === "#ffffff"
        ? "default-colors"
        : "custom-colors";
    trackClientEvent({
      eventType: "barcode_generated",
      pagePath: "/barcode",
      format: formatId,
      optionSummary: settings.mod43 && formatId === "CODE39" ? `${colorMode} | mod43` : colorMode,
    });
  }, [validation, activeError, formatId, settings.foreground, settings.background, settings.mod43]);

  useEffect(() => {
    if (!hasBarcode || !validation.valid) return;
    const timer = window.setTimeout(() => {
      recordBarcodeGenerated();
    }, 750);
    return () => window.clearTimeout(timer);
  }, [hasBarcode, validation.valid, recordBarcodeGenerated]);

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
            : {}),
        });
        if (!svg.getAttribute("viewBox")) throw new Error("The barcode renderer did not produce a valid image.");
        if (!cancelled) {
          setRenderError("");
          setActionError("");
        }
      } catch (err) {
        if (!cancelled) {
          svg.replaceChildren();
          setRenderError(
            err instanceof Error ? err.message : "Could not generate this barcode. Check the input and format rules."
          );
        }
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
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
      downloadBlob(
        new Blob([markup], { type: "image/svg+xml;charset=utf-8" }),
        `pencoder-${format.id.toLowerCase()}-${fileSlug(validation.displayText)}.svg`
      );
      recordBarcodeGenerated();
      trackClientEvent({
        eventType: "barcode_downloaded",
        pagePath: "/barcode",
        format: formatId,
        exportFormat: "svg",
      });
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
      recordBarcodeGenerated();
      trackClientEvent({
        eventType: "barcode_downloaded",
        pagePath: "/barcode",
        format: formatId,
        exportFormat: "png",
      });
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

  return (
    <WorkspaceShell
      activeSection="barcode"
      breadcrumb="Barcode generator"
      title="Barcode studio"
      statusLabel="Runs in your browser"
      statusTone="ok"
      notice={notice}
      sidebarCard={
        <div className="rounded-2xl border border-line/70 bg-neutral-50 p-4">
          <div className="mb-2 flex h-8 w-8 items-center justify-center rounded-lg bg-white shadow-sm">
            <ShieldCheck size={16} />
          </div>
          <p className="text-sm font-semibold">Private by design.</p>
          <p className="mt-1 text-xs leading-5 text-neutral-500">
            Barcode data stays in your browser — nothing is uploaded or stored.
          </p>
        </div>
      }
      headerAction={
        <Link
          href="/"
          className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-line bg-white px-3.5 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 sm:px-4"
        >
          <ArrowLeft size={15} />
          <span>Back to links</span>
        </Link>
      }
    >
      {actionError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError("")} aria-label="Dismiss error" className="p-1">
            <X size={16} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
        <div className="rounded-2xl border border-line bg-white p-4 shadow-soft sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-neutral-500">Formats</span>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-neutral-100 sm:h-9 sm:w-9">
              <Barcode size={17} />
            </span>
          </div>
          <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums sm:mt-4 sm:text-3xl">
            {BARCODE_FORMATS.length}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400">Validated symbologies</p>
        </div>

        <div className="rounded-2xl border border-line bg-white p-4 shadow-soft sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-neutral-500">Processing</span>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-neutral-100 sm:h-9 sm:w-9">
              <ShieldCheck size={17} />
            </span>
          </div>
          <p className="mt-3 text-base font-semibold tracking-tight sm:mt-4 sm:text-lg">100% client-side</p>
          <p className="mt-1 text-[11px] text-neutral-400">Zero uploads or storage</p>
        </div>

        <div className="col-span-2 rounded-2xl border border-line bg-white p-4 shadow-soft sm:col-span-1 sm:p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-neutral-500">Exports</span>
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-neutral-100 sm:h-9 sm:w-9">
              <QrCode size={17} />
            </span>
          </div>
          <p className="mt-3 text-base font-semibold tracking-tight sm:mt-4 sm:text-lg">PNG &amp; SVG</p>
          <p className="mt-1 text-[11px] text-neutral-400">High-res print-ready files</p>
        </div>
      </div>

      {/* Mobile/tablet order: Builder -> Preview & Actions -> Customization. Desktop: left Builder + Customization, right sticky Preview & Actions. */}
      <div className="grid gap-5 lg:grid-cols-[1.12fr_.88fr] lg:items-start lg:gap-6">
        <div className="rounded-2xl border border-line bg-white p-4 shadow-soft sm:p-6 md:p-7 lg:col-start-1 lg:row-start-1">
          <div className="mb-5">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-neutral-500">
              <Barcode size={14} /> BARCODE BUILDER
            </div>
            <h2 className="text-xl font-semibold tracking-tight">Create a barcode</h2>
            <p className="mt-1 text-sm text-neutral-500">Choose a format, enter your data and preview it live.</p>
          </div>
          <div className="space-y-5">
            <BarcodeFormatSelector value={formatId} onChange={setFormatId} />
            <BarcodeInput format={format} value={data} validation={validation} onChange={setData} />
          </div>
        </div>

        <div className="space-y-5 lg:sticky lg:top-[96px] lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:space-y-6">
          <BarcodePreview
            svgRef={svgRef}
            format={format}
            validation={validation}
            renderError={activeError}
            outputWidth={settings.outputWidth}
          />
          <BarcodeDownload
            canGenerate={hasBarcode}
            hasBarcode={hasBarcode}
            hasData={validation.valid}
            busy={busy}
            onGenerate={() => {
              if (hasBarcode) {
                recordBarcodeGenerated();
                notify(`${format.label} barcode is ready.`);
              } else setActionError(activeError || "Enter valid barcode data first.");
            }}
            onDownloadPng={() => void downloadPng()}
            onDownloadSvg={downloadSvg}
            onCopy={() => void copyData()}
            copied={copied}
          />
        </div>

        <div className="lg:col-start-1 lg:row-start-2">
          <BarcodeCustomization
            formatId={formatId}
            settings={settings}
            contrast={contrast}
            onChange={setSettings}
            onReset={resetSettings}
          />
        </div>
      </div>
    </WorkspaceShell>
  );
}
