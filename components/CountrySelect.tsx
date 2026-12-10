"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { COUNTRIES, findCountry, countryFlagUrl } from "@/lib/countries";

/**
 * Country dropdown: real countries only, selected from a searchable list
 * with flags. The value submitted is the canonical country name.
 */
export function CountrySelect({ defaultValue = "" }: { defaultValue?: string }) {
  const initial = findCountry(defaultValue)?.name ?? "";
  const [value, setValue] = useState(initial);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [rect, setRect] = useState<{ top: number; left: number; width: number; up: boolean } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter((c) => c.name.toLowerCase().includes(q) || c.code2.toLowerCase() === q || c.code3.toLowerCase() === q);
  }, [query]);

  const place = () => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom;
    const up = spaceBelow < 280 && r.top > 320;
    setRect({
      top: up ? r.top - 6 : r.bottom + 6,
      left: Math.min(r.left, window.innerWidth - Math.min(r.width, 360) - 12),
      width: Math.min(r.width, 360),
      up,
    });
  };

  useEffect(() => {
    if (!open) return;
    place();
    setQuery("");
    const t = window.setTimeout(() => searchRef.current?.focus(), 40);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (btnRef.current?.contains(target)) return;
      const panel = document.getElementById("nuzek-country-panel");
      if (panel?.contains(target)) return;
      setOpen(false);
    };
    const onMove = () => place();
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [open]);

  const url = countryFlagUrl(value);

  return (
    <div>
      <input type="hidden" name="country" value={value} />
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="club-field flex min-h-11 w-full items-center gap-2.5 text-left active:translate-y-px"
      >
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" width={24} height={16} className="shrink-0 rounded-[2px] border border-white/20 object-cover" style={{ width: 24, height: 16 }} />
        ) : (
          <span aria-hidden className="grid h-4 w-6 shrink-0 place-items-center rounded-[2px] border border-dashed border-white/25 text-[9px] text-[#93A1B3]">?</span>
        )}
        <span className={`min-w-0 flex-1 truncate font-semibold ${value ? "text-[#F5F7FA]" : "text-[#93A1B3]"}`}>
          {value || "Select your country"}
        </span>
        <svg viewBox="0 0 24 24" className={`h-4 w-4 shrink-0 text-[#93A1B3] transition-transform ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {open &&
        rect &&
        createPortal(
          <div
            id="nuzek-country-panel"
            role="listbox"
            aria-label="Countries"
            className="fixed z-[120] overflow-hidden rounded-[6px] border border-[#2EC5FF]/30 bg-[#0F141C] shadow-[0_28px_60px_-20px_rgba(0,0,0,0.95)]"
            style={{
              top: rect.up ? undefined : rect.top,
              bottom: rect.up ? window.innerHeight - rect.top : undefined,
              left: rect.left,
              width: rect.width,
            }}
          >
            <div className="flex items-center gap-1.5 border-b border-white/10 p-2">
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && results[0]) {
                    e.preventDefault();
                    setValue(results[0].name);
                    setOpen(false);
                  }
                }}
                placeholder="Search countries…"
                aria-label="Search countries"
                className="club-field min-h-9 py-1.5 text-sm"
              />
              {value && (
                <button
                  type="button"
                  onClick={() => {
                    setValue("");
                    setQuery("");
                  }}
                  className="shrink-0 rounded-[4px] border border-white/15 bg-white/[0.04] px-2 py-1.5 text-[11px] font-bold text-[#93A1B3] transition-colors hover:border-white/30 hover:text-white active:scale-95"
                >
                  Clear
                </button>
              )}
            </div>
            <ul className="max-h-[220px] overflow-y-auto py-1">
              {results.length === 0 && <li className="px-3 py-3 text-sm text-[#93A1B3]">No country matches that search.</li>}
              {results.map((c) => {
                const selected = c.name === value;
                return (
                  <li key={c.code2}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        setValue(c.name);
                        setOpen(false);
                      }}
                      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm transition-colors ${selected ? "bg-[#2EC5FF]/15 text-[#F5F7FA]" : "text-[#C7D0DC] hover:bg-white/[0.06]"}`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`https://flagcdn.com/w40/${c.code2.toLowerCase()}.png`}
                        alt=""
                        width={24}
                        height={16}
                        loading="lazy"
                        className="shrink-0 rounded-[2px] border border-white/15 object-cover"
                        style={{ width: 24, height: 16 }}
                      />
                      <span className="min-w-0 flex-1 truncate">{c.name}</span>
                      <span className="shrink-0 font-data text-[10px] font-bold text-[#93A1B3]">{c.code2}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
}
