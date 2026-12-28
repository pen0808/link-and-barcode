"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { BARCODE_FORMATS, BARCODE_FORMAT_MAP, type BarcodeFormatId, type BarcodeCategory } from "./barcode-config";

const CATEGORY_ORDER: BarcodeCategory[] = ["CODE128", "Retail & GS1", "Industrial", "MSI", "Specialist"];

interface Props {
  value: BarcodeFormatId;
  onChange: (id: BarcodeFormatId) => void;
}

export default function BarcodeFormatSelector({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return BARCODE_FORMATS;
    return BARCODE_FORMATS.filter((f) =>
      `${f.label} ${f.category} ${f.id} ${f.description}`.toLowerCase().includes(q)
    );
  }, [query]);

  useEffect(() => {
    setActiveIndex(Math.max(0, filtered.findIndex((f) => f.id === value)));
  }, [filtered, value]);

  useEffect(() => {
    if (open) optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [open]);

  function choose(id: BarcodeFormatId) {
    onChange(id);
    setOpen(false);
    setQuery("");
    triggerRef.current?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((i) => (filtered.length ? (i - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === "Home") {
      e.preventDefault();
      setActiveIndex(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setActiveIndex(Math.max(0, filtered.length - 1));
    } else if (e.key === "Enter" && filtered[activeIndex]) {
      e.preventDefault();
      choose(filtered[activeIndex].id);
    }
  }

  const selected = BARCODE_FORMAT_MAP[value];
  const groups = CATEGORY_ORDER.map((category) => ({
    category,
    items: filtered.filter((f) => f.category === category)
  })).filter((g) => g.items.length > 0);

  return (
    <div ref={rootRef} className="relative">
      <label id="barcode-format-label" className="mb-2 block text-xs font-semibold text-neutral-600">
        Barcode format <span className="text-red-500">*</span>
      </label>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby="barcode-format-label"
        onClick={() => { setOpen((v) => !v); setQuery(""); }}
        className="flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-neutral-50 px-4 py-3 text-left text-sm outline-none transition focus:border-neutral-500 focus:bg-white"
      >
        <span className="min-w-0">
          <span className="block font-semibold">{selected.label}</span>
          <span className="block truncate text-[11px] text-neutral-400">{selected.category}</span>
        </span>
        <ChevronDown size={16} className={`shrink-0 text-neutral-400 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 top-full z-30 mt-2 overflow-hidden rounded-2xl border border-line bg-white shadow-xl" onKeyDown={onKeyDown}>
          <div className="flex items-center gap-2 border-b border-line px-3 py-2.5">
            <Search size={15} className="shrink-0 text-neutral-400" />
            <input
              ref={searchRef}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls="barcode-format-listbox"
              aria-label="Search barcode formats"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search 18 formats..."
              className="min-w-0 flex-1 text-base outline-none placeholder:text-neutral-400 sm:text-sm"
            />
          </div>
          <div id="barcode-format-listbox" role="listbox" aria-labelledby="barcode-format-label" className="max-h-[55vh] overflow-y-auto p-2 sm:max-h-72">
            {groups.length === 0 ? (
              <p className="px-3 py-6 text-center text-xs text-neutral-400">No formats match &ldquo;{query}&rdquo;.</p>
            ) : groups.map((group) => (
              <div key={group.category} className="mb-1 last:mb-0">
                <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-neutral-400">{group.category}</p>
                {group.items.map((format) => {
                  const index = filtered.findIndex((f) => f.id === format.id);
                  const active = index === activeIndex;
                  const isSelected = format.id === value;
                  return (
                    <button
                      key={format.id}
                      ref={(el) => { optionRefs.current[index] = el; }}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => choose(format.id)}
                      className={`flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition ${active ? "bg-neutral-100" : "hover:bg-neutral-50"}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-semibold text-neutral-900">{format.label}</span>
                        <span className="mt-0.5 block text-[11px] leading-4 text-neutral-500">{format.description}</span>
                      </span>
                      {isSelected && <Check size={15} className="mt-0.5 shrink-0 text-ink" />}
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
