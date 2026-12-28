"use client";

import { useEffect, useState } from "react";
import { isValidHexColor, normalizeHexColor } from "@/components/barcode/barcode-utils";

interface ColorFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

export default function ColorField({ label, value, onChange }: ColorFieldProps) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  function handleText(next: string) {
    setDraft(next);
    const candidate = next.trim();
    if (isValidHexColor(candidate) || /^#[0-9a-fA-F]{3}$/.test(candidate)) {
      onChange(normalizeHexColor(candidate));
    }
  }

  const invalid = !isValidHexColor(draft.trim()) && !/^#[0-9a-fA-F]{3}$/.test(draft.trim());

  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-neutral-600">{label}</label>
      <div className="flex min-h-[42px] items-center gap-2.5 rounded-xl border border-line bg-neutral-50 px-2 py-1.5 transition focus-within:border-neutral-500 focus-within:bg-white">
        <input
          type="color"
          value={value}
          aria-label={`${label} colour picker`}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
          className="h-7 w-8 shrink-0 cursor-pointer rounded-md border-0 bg-transparent p-0"
        />
        <input
          type="text"
          value={draft}
          aria-label={`${label} hex value`}
          onChange={(e) => handleText(e.target.value)}
          onBlur={() => setDraft(value)}
          spellCheck={false}
          maxLength={7}
          className="min-w-0 flex-1 bg-transparent font-mono text-base uppercase outline-none sm:text-xs"
        />
      </div>
      {invalid && <p className="mt-1 text-[10px] text-red-600">Use a hex colour such as #111111.</p>}
    </div>
  );
}
