"use client";

import { useEffect, useState } from "react";

export interface AdminNavLink {
  href: string;
  label: string;
  count?: number;
}

const OVERVIEW: AdminNavLink = { href: "#top", label: "Overview" };

/**
 * Admin section navigation: a sticky toolbar with a hamburger button that
 * opens a drawer listing every control-panel section (with waiting counts).
 */
export function AdminNav({ links, attention }: { links: AdminNavLink[]; attention: number }) {
  const [open, setOpen] = useState(false);
  const allLinks = [OVERVIEW, ...links];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  return (
    <>
      <div className="sticky top-[67px] z-20 flex items-center gap-3 rounded-[10px] border border-white/10 bg-[#0D141D]/95 px-3 py-2 backdrop-blur-md">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-controls="admin-drawer"
          aria-label="Open admin sections menu"
          className="flex min-h-10 items-center gap-2.5 rounded-[8px] border border-white/15 bg-white/[0.04] px-3 text-sm font-bold text-[#F5F7FA] transition-colors hover:border-[#2EC5FF]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5 text-[#2EC5FF]" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
            <path d="M4 7h16M4 12h16M4 17h16" />
          </svg>
          All sections
          {attention > 0 && (
            <span className="min-w-6 rounded-full bg-rose-400 px-1.5 py-0.5 text-center font-data text-[11px] font-black tabular-nums text-[#2a060d]">
              {attention}
            </span>
          )}
        </button>
        <span className="ml-auto hidden text-xs font-bold text-[#93A1B3] sm:inline">
          {attention > 0 ? `${attention} item${attention === 1 ? "" : "s"} waiting for you` : "All clear — nothing waiting"}
        </span>
      </div>

      {open && (
        <>
          <button
            type="button"
            aria-label="Close admin sections menu"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-30 cursor-default bg-black/65 backdrop-blur-[2px]"
          />
          <div
            id="admin-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Admin sections"
            className="club-enter fixed inset-y-0 left-0 z-40 flex w-[300px] max-w-[86vw] flex-col border-r border-white/12 bg-[#0D141D] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3.5">
              <div>
                <p className="font-display text-lg font-extrabold italic leading-none text-[#F5F7FA]">NUZEK</p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#7FE3FF]">Platform Admin</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close menu"
                className="grid h-10 w-10 place-items-center rounded-[8px] border border-white/15 text-[#F5F7FA] transition-colors hover:border-[#2EC5FF]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>

            <nav aria-label="Admin sections" className="flex-1 space-y-1 overflow-y-auto p-3">
              {allLinks.map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="flex items-center justify-between gap-3 rounded-[8px] px-3 py-2.5 text-sm font-bold text-[#F5F7FA]/85 transition-colors hover:bg-white/[0.06] hover:text-[#F5F7FA] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
                >
                  <span>{link.label}</span>
                  {link.count !== undefined && link.count > 0 && (
                    <span className="min-w-6 rounded-full bg-[#2EC5FF] px-1.5 py-0.5 text-center font-data text-[11px] font-black tabular-nums text-[#04222e]">
                      {link.count}
                    </span>
                  )}
                </a>
              ))}
            </nav>

            <p className="border-t border-white/10 px-4 py-3 text-[11px] leading-relaxed text-[#93A1B3]">
              Owner-only control panel. Counts show items waiting for your decision.
            </p>
          </div>
        </>
      )}
    </>
  );
}
