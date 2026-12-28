"use client";

import { RotateCcw } from "lucide-react";
import ColorField from "@/components/ColorField";
import type { BarcodeFormatId, BarcodeSettings } from "./barcode-config";

interface Props {
  formatId: BarcodeFormatId;
  settings: BarcodeSettings;
  contrast: number;
  onChange: (next: BarcodeSettings) => void;
  onReset: () => void;
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  unit = "px",
  hint,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  hint?: string;
  onChange: (value: number) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-2">
        <label className="text-xs font-medium text-neutral-600">{label}</label>
        <span className="text-[11px] font-semibold tabular-nums text-neutral-500">
          {value}
          {unit}
        </span>
      </div>
      <div className="py-1.5">
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          onChange={(e) => onChange(Number(e.target.value))}
          className="h-2 w-full cursor-pointer appearance-none rounded-full bg-neutral-200 accent-ink"
        />
      </div>
      {hint && <p className="mt-0.5 text-[10px] text-neutral-400">{hint}</p>}
    </div>
  );
}

function SwitchRow({
  label,
  description,
  checked,
  onToggle,
  className = "",
}: {
  label: string;
  description: string;
  checked: boolean;
  onToggle: (next: boolean) => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onToggle(!checked)}
      className={`flex min-h-[44px] w-full items-center justify-between gap-4 text-left ${className}`}
    >
      <span>
        <span className="block text-xs font-medium text-neutral-700">{label}</span>
        <span className="block text-[10px] text-neutral-400">{description}</span>
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
          checked ? "bg-ink" : "bg-neutral-200"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${
            checked ? "translate-x-6" : "translate-x-1"
          }`}
        />
      </span>
    </button>
  );
}

export default function BarcodeCustomization({ formatId, settings, contrast, onChange, onReset }: Props) {
  const supportsTextAlign = formatId !== "EAN13" && formatId !== "EAN8" && formatId !== "UPC" && formatId !== "UPCE";
  const set = <K extends keyof BarcodeSettings>(key: K, value: BarcodeSettings[K]) =>
    onChange({ ...settings, [key]: value });

  return (
    <div className="rounded-2xl border border-line bg-white p-4 shadow-soft sm:p-6 md:p-7">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Customization</h2>
          <p className="mt-1 text-xs text-neutral-500">Adjust dimensions, colours and label styling.</p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-line px-3 py-2 text-xs font-semibold text-neutral-600 transition hover:bg-neutral-50"
        >
          <RotateCcw size={13} /> Reset
        </button>
      </div>

      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <RangeField
          label="Bar thickness"
          value={settings.moduleWidth}
          min={1}
          max={5}
          step={0.5}
          hint="Width of the narrowest bar (module)"
          onChange={(v) => set("moduleWidth", v)}
        />
        <RangeField label="Bar height" value={settings.height} min={20} max={160} step={5} onChange={(v) => set("height", v)} />
        <RangeField
          label="Output width"
          value={settings.outputWidth}
          min={250}
          max={900}
          step={10}
          hint="Scaled proportionally — never stretched"
          onChange={(v) => set("outputWidth", v)}
        />
        <RangeField
          label="Quiet zone (margin)"
          value={settings.margin}
          min={4}
          max={25}
          step={1}
          hint="Minimum 4 modules for reliable scanning"
          onChange={(v) => set("margin", v)}
        />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 border-t border-line pt-5 sm:grid-cols-2">
        <ColorField label="Foreground" value={settings.foreground} onChange={(v) => set("foreground", v)} />
        <ColorField label="Background" value={settings.background} onChange={(v) => set("background", v)} />
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className={contrast >= 4.5 ? "text-emerald-700" : contrast >= 3 ? "text-amber-700" : "text-red-700"}>
          Contrast {contrast.toFixed(1)}:1 —{" "}
          {contrast >= 4.5
            ? "excellent for scanning"
            : contrast >= 3
              ? "usable, but darker bars scan better"
              : "too low to scan reliably"}
        </span>
        <span className="text-neutral-400">WCAG contrast ratio</span>
      </div>

      <div className="mt-5 space-y-4 border-t border-line pt-5">
        <SwitchRow
          label="Show human-readable value"
          description="Print the encoded data beneath the bars where supported"
          checked={settings.displayValue}
          onToggle={(next) => set("displayValue", next)}
        />

        {settings.displayValue && (
          <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <RangeField label="Font size" value={settings.fontSize} min={8} max={24} step={1} onChange={(v) => set("fontSize", v)} />
            <RangeField label="Text spacing" value={settings.textMargin} min={0} max={12} step={1} onChange={(v) => set("textMargin", v)} />
            {supportsTextAlign && (
              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium text-neutral-600">Text alignment</label>
                <div className="grid grid-cols-3 gap-2">
                  {(["left", "center", "right"] as const).map((align) => (
                    <button
                      key={align}
                      type="button"
                      onClick={() => set("textAlign", align)}
                      aria-pressed={settings.textAlign === align}
                      className={`min-h-[38px] rounded-xl border px-3 py-2 text-xs font-medium capitalize transition ${
                        settings.textAlign === align
                          ? "border-ink bg-ink text-white"
                          : "border-line text-neutral-600 hover:bg-neutral-50"
                      }`}
                    >
                      {align}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {formatId === "CODE39" && (
          <SwitchRow
            label="Add MOD 43 check character"
            description="Appends a computed self-check character to the CODE39 data"
            checked={settings.mod43}
            onToggle={(next) => set("mod43", next)}
            className="border-t border-line pt-4"
          />
        )}
      </div>
    </div>
  );
}
