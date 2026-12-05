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
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/60 backdrop-blur-sm">
      <div className="w-72 space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-xl">
        <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-slate-200 border-t-[#4B3BA8]" />
        <p className="text-sm font-bold text-slate-900">{label}</p>
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-[#4B3BA8] transition-[width] duration-150 ease-out"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="font-mono text-xs tabular-nums text-slate-500">{pct}%</p>
      </div>
    </div>
  );
}
