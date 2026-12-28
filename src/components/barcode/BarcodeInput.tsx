"use client";

import { AlertCircle, CheckCircle2, Info } from "lucide-react";
import type { BarcodeFormatConfig } from "./barcode-config";
import type { BarcodeValidation } from "./barcode-validation";

interface Props {
  format: BarcodeFormatConfig;
  value: string;
  validation: BarcodeValidation;
  onChange: (value: string) => void;
}

export default function BarcodeInput({ format, value, validation, onChange }: Props) {
  const showError = value.trim().length > 0 && !validation.valid;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-line bg-neutral-50 p-3.5 sm:p-4">
        <p className="text-xs font-semibold text-neutral-800">{format.label}</p>
        <p className="mt-1 text-xs leading-5 text-neutral-500">{format.description}</p>
        <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-4 text-neutral-500"><Info size={13} className="mt-0.5 shrink-0" /><span>{format.requirements}</span></p>
      </div>

      <div>
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <label htmlFor="barcode-data" className="text-xs font-semibold text-neutral-600">Barcode data <span className="text-red-500">*</span></label>
          <span className="text-[11px] text-neutral-400">{value.trim().length} / {format.maxLength}</span>
        </div>
        <input
          id="barcode-data"
          type="text"
          inputMode={format.inputMode}
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={format.placeholder}
          aria-invalid={showError}
          aria-describedby="barcode-validation-message"
          className={`w-full rounded-xl border bg-neutral-50 px-4 py-3 font-mono text-base outline-none transition focus:bg-white sm:py-3.5 sm:text-sm ${
            showError ? "border-red-300 focus:border-red-500" : "border-line focus:border-neutral-500"
          }`}
        />
        <p className="mt-1.5 text-[11px] text-neutral-400">Example: <span className="font-mono text-neutral-600">{format.example}</span></p>
      </div>

      <div id="barcode-validation-message" aria-live="polite" className="min-h-[18px]">
        {showError && !validation.valid && (
          <p className="flex items-start gap-1.5 text-xs text-red-700"><AlertCircle size={14} className="mt-0.5 shrink-0" />{validation.error}</p>
        )}
        {validation.valid && value.trim() && (
          <p className="flex items-start gap-1.5 text-xs text-emerald-700"><CheckCircle2 size={14} className="mt-0.5 shrink-0" />Ready to generate{validation.notes.length ? " — check the notes in the preview." : "."}</p>
        )}
      </div>
    </div>
  );
}
