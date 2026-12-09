"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { Achievement } from "@/lib/achievements";

function AchIcon({ id, big = false }: { id: string; big?: boolean }) {
  const cls = big ? "h-16 w-16" : "h-11 w-11";
  const common = { viewBox: "0 0 24 24", className: cls, fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (id) {
    case "first-victory":
    case "ten-wins":
    case "twentyfive-wins":
    case "fifty-wins":
      return (<svg {...common}><path d="M12 3l1.8 3.7 4.1.6-3 2.9.7 4.1L12 12.4l-3.6 1.9.7-4.1-3-2.9 4.1-.6Z" /></svg>);
    case "fifty-matches":
      return (<svg {...common}><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2" /></svg>);
    case "all-rounder":
      return (<svg {...common}><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.8-2.8 2.9-4 5.5-4s4.7 1.2 5.5 4M16 5.5a3.2 3.2 0 0 1 0 5.9" /></svg>);
    case "rising-star":
    case "pro-gamer":
      return (<svg {...common}><path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" /><path d="M4 5h4M4 5a4 4 0 0 0 4 4M20 5h-4M20 5a4 4 0 0 1-4 4M12 13v3M8.5 20h7M10 16h4v4h-4z" /></svg>);
    case "centurion":
      return (<svg {...common}><path d="M7 3h10l4 6-9 12L3 9l4-6Z" /><path d="M3 9h18M12 21 8.5 9l1.8-6h3.4L15.5 9Z" /></svg>);
    case "marathon":
      return (<svg {...common}><path d="M12 3c3 3.5 6 6.6 6 10a6 6 0 1 1-12 0c0-3.4 3-6.5 6-10Z" /><path d="M9.5 13.5a2.5 2.5 0 0 0 2 2.5" /></svg>);
    default:
      return (<svg {...common}><circle cx="12" cy="12" r="9" /></svg>);
  }
}

function fmtDate(iso?: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

/** Clickable achievement badge grid with a detail sheet (progress + unlock date). */
export function AchievementGrid({ achievements }: { achievements: Achievement[] }) {
  const [selected, setSelected] = useState<Achievement | null>(null);

  useEffect(() => {
    if (!selected) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSelected(null);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [selected]);

  return (
    <>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-5">
        {achievements.map((a) => (
          <li key={a.id}>
            <button
              type="button"
              onClick={() => setSelected(a)}
              aria-label={`${a.label} — ${a.earned ? "earned" : "locked"}. View details`}
              className={`relative flex min-h-[132px] w-full cursor-pointer flex-col items-center justify-center gap-1.5 overflow-hidden rounded-[8px] border px-2 py-3.5 text-center transition-all active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
                a.earned
                  ? "border-[#F5C542]/40 bg-[#F5C542]/[0.06] shadow-[0_0_18px_rgba(245,197,66,0.12)] hover:border-[#F5C542]/70"
                  : "border-white/[0.08] bg-white/[0.02] opacity-60 hover:opacity-90"
              }`}
            >
              {a.earned && <span aria-hidden className="ach-shine pointer-events-none absolute inset-y-0 w-1/3" />}
              <span className={a.earned ? "ach-alive text-[#F5C542]" : "text-[#93A1B3]"}><AchIcon id={a.id} /></span>
              <span className="text-xs font-bold leading-tight text-[#F5F7FA]">{a.label}</span>
              <span className="text-[10px] leading-snug text-[#93A1B3]">{a.requirement}</span>
              <span className={`mt-0.5 rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${a.earned ? "bg-[#F5C542] text-[#0B0F14]" : "border border-white/15 text-[#93A1B3]"}`}>
                {a.earned ? "Earned" : "Locked"}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {selected &&
        createPortal(
          <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={`${selected.label} details`}>
            <button type="button" aria-label="Close" onClick={() => setSelected(null)} className="absolute inset-0 cursor-default bg-black/75 backdrop-blur-sm" />
            <div className="animate-pop relative w-full max-w-sm rounded-t-[16px] border border-white/15 bg-[#121821] p-5 pb-7 shadow-[0_32px_80px_-24px_rgba(0,0,0,0.9)] sm:rounded-[8px] sm:pb-5">
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close achievement details"
                className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-[8px] border border-white/20 bg-white/[0.05] text-lg font-bold text-white transition-all hover:bg-white/10 active:scale-95"
              >
                ×
              </button>
              <div className="flex flex-col items-center text-center">
                <span className={selected.earned ? "ach-alive text-[#F5C542]" : "text-[#93A1B3]"}><AchIcon id={selected.id} big /></span>
                <h3 className="mt-2 font-display text-[26px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">{selected.label}</h3>
                <p className="mt-1.5 text-sm text-[#93A1B3]">{selected.requirement}</p>
                <div className="mt-4 w-full">
                  <div className="flex items-center justify-between text-xs font-bold tabular-nums text-[#93A1B3]">
                    <span>Progress</span>
                    <span className="text-[#F5F7FA]">
                      {selected.progress.current.toLocaleString()} / {selected.progress.target.toLocaleString()} {selected.progress.unit}
                    </span>
                  </div>
                  <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={`${selected.label} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(selected.progress.ratio * 100)}>
                    <div className={`h-full rounded-full ${selected.earned ? "bg-[#F5C542]" : "bg-[#2EC5FF]"}`} style={{ width: `${Math.round(selected.progress.ratio * 100)}%` }} />
                  </div>
                </div>
                <p className="mt-3 text-sm font-semibold">
                  {selected.earned ? (
                    <span className="text-[#F5C542]">Unlocked{fmtDate(selected.earnedAt) ? ` · ${fmtDate(selected.earnedAt)}` : ""}</span>
                  ) : (
                    <span className="text-[#93A1B3]">Not unlocked yet — keep playing verified matches.</span>
                  )}
                </p>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
