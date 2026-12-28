"use client";

import { AlertCircle, Barcode, CheckCircle2, Info } from "lucide-react";
import type { BarcodeFormatConfig } from "./barcode-config";
import type { BarcodeValidation } from "./barcode-validation";

interface Props {
  svgRef: React.RefObject<SVGSVGElement | null>;
  format: BarcodeFormatConfig;
  validation: BarcodeValidation;
  renderError: string;
  outputWidth: number;
}

export default function BarcodePreview({ svgRef, format, validation, renderError, outputWidth }: Props) {
  const ready = validation.valid && !renderError;

  return (
    <div className="rounded-2xl border border-line bg-white p-5 shadow-soft md:p-7">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-neutral-500"><Barcode size={14} /> LIVE PREVIEW</div>
          <h2 className="text-xl font-semibold tracking-tight">Barcode preview</h2>
          <p className="mt-1 text-sm text-neutral-500">{format.label} · updates as you type</p>
        </div>
        {ready && <span className="hidden items-center gap-1.5 rounded-full border border-line px-3 py-1.5 text-[11px] text-neutral-500 sm:flex"><CheckCircle2 size={13} className="text-emerald-600" /> Valid input</span>}
      </div>

      <div className="flex min-h-[220px] flex-col items-center justify-center overflow-x-auto rounded-xl border border-dashed border-neutral-300 bg-neutral-50 p-5 text-center">
        {validation.valid ? (
          renderError ? (
            <div className="max-w-sm text-red-700"><AlertCircle size={22} className="mx-auto mb-2" /><p className="text-sm font-medium">{renderError}</p></div>
          ) : (
            <div className="flex w-full flex-col items-center">
              <div className="w-full overflow-x-auto">
                <svg
                  ref={svgRef}
                  role="img"
                  aria-label={`${format.label} barcode for ${validation.displayText}`}
                  style={{ width: `${outputWidth}px`, maxWidth: "100%", height: "auto", display: "block", margin: "0 auto" }}
                />
              </div>
              <p className="mt-3 max-w-full break-all text-xs font-semibold text-neutral-700">{validation.displayText}</p>
              <p className="mt-1 text-[11px] text-neutral-400">{format.label} · {outputWidth} px wide</p>
            </div>
          )
        ) : (
          <div className="max-w-sm">
            <div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-white shadow-sm"><Barcode size={27} className="text-neutral-400" /></div>
            <p className="text-sm font-medium">Your barcode preview appears here</p>
            <p className="mt-1 text-xs text-neutral-400">Enter valid {format.label} data to generate a scannable barcode.</p>
          </div>
        )}
      </div>

      {validation.valid && validation.notes.length > 0 && (
        <div className="mt-4 space-y-2 rounded-xl border border-line bg-neutral-50 p-3.5">
          {validation.notes.map((note) => (
            <p key={note} className="flex items-start gap-2 text-[11px] text-neutral-600"><Info size={13} className="mt-0.5 shrink-0 text-neutral-500" />{note}</p>
          ))}
        </div>
      )}

      {format.retailCode && (
        <p className="mt-4 text-[11px] leading-5 text-neutral-400">
          Note: a valid {format.label} checksum confirms the format is mathematically correct, not that this number is an officially registered product identifier.
        </p>
      )}
    </div>
  );
}
