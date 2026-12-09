"use client";

import { useEffect, useState } from "react";

/**
 * Full-screen progress overlay shown while a server round-trip is in flight
 * (creating/joining/starting a match, board actions).
 */
export function LoadingOverlay({ label = "Loading…" }: { label?: string }) {
  const [pct, setPct] = useState(4);

  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const step = (t: number) => {
      const el = t - t0;
      const p = Math.min(92, 100 * (1 - Math.exp(-el / 650)));
      setPct(Math.max(4, Math.round(p)));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#14171c]/55 backdrop-blur-sm">
      <div className="w-72 space-y-4 rounded-[8px] border border-white/10 bg-[#121821] p-6 text-center shadow-xl">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-[#e2dccd] border-t-[#10382b]" />
        <p className="text-sm font-bold text-[#F5F7FA]">{label}</p>
        <div className="h-1.5 overflow-hidden rounded-full bg-[#121821]">
          <div
            className="h-full rounded-full bg-[#18212C] transition-[width] duration-150 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="font-data text-xs tabular-nums text-[#93A1B3]">{pct}%</p>
      </div>
    </div>
  );
}
