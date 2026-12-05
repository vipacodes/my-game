"use client";

import { useEffect, useState } from "react";

/** Compact live/status clock for tournament brackets. */
export function Countdown({ target }: { target: string | null }) {
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!target) return;
    const end = new Date(target).getTime();
    const tick = () => setLeft(end - Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [target]);

  if (!target) return null;

  const ms = left;
  if (ms === null) {
    return <span className="rounded-md bg-[#191923]/90 px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-white">--:--:--</span>;
  }
  if (ms <= 0) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md bg-[#D5F26E] px-2.5 py-1 text-[11px] font-extrabold text-[#171821]">
        <span className="h-1.5 w-1.5 animate-pulse-soft rounded-full bg-[#171821]" />
        Live now
      </span>
    );
  }
  const total = Math.floor(ms / 1000);
  const d = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const core = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#191923]/90 px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums text-[#D5F26E]">
      <svg viewBox="0 0 24 24" className="h-3 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" strokeLinecap="round" />
      </svg>
      {d > 0 ? `${d}d ` : ""}{core}
    </span>
  );
}
