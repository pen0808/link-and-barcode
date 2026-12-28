"use client";

import { Check, Copy, Download, Loader2, Wand2 } from "lucide-react";

interface Props {
  canGenerate: boolean;
  hasBarcode: boolean;
  hasData: boolean;
  busy: boolean;
  onGenerate: () => void;
  onDownloadPng: () => void;
  onDownloadSvg: () => void;
  onCopy: () => void;
  copied: boolean;
}

export default function BarcodeDownload({ canGenerate, hasBarcode, hasData, busy, onGenerate, onDownloadPng, onDownloadSvg, onCopy, copied }: Props) {
  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-soft sm:p-6 md:p-7">
      <h2 className="text-lg font-semibold tracking-tight">Actions</h2>
      <p className="mt-1 text-xs text-neutral-500">Generate, copy and export print-ready files entirely in your browser.</p>
      <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button type="button" onClick={onGenerate} disabled={!canGenerate || busy}
          className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />} Generate barcode
        </button>
        <button type="button" onClick={onCopy} disabled={!hasData}
          className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-line px-4 py-3 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40">
          {copied ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />} {copied ? "Copied" : "Copy barcode data"}
        </button>
        <button type="button" onClick={onDownloadPng} disabled={!hasBarcode || busy}
          className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-ink px-4 py-3 text-xs font-semibold text-white transition hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40">
          <Download size={15} /> Download PNG
        </button>
        <button type="button" onClick={onDownloadSvg} disabled={!hasBarcode || busy}
          className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-line px-4 py-3 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-40">
          <Download size={15} /> Download SVG
        </button>
      </div>
      <p className="mt-4 text-[11px] leading-5 text-neutral-400">
        PNG is exported at 3× resolution for sharp printing; SVG is a scalable vector file that preserves exact bar dimensions.
      </p>
    </div>
  );
}
