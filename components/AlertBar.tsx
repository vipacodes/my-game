"use client";

import { useEffect, useState, type ReactNode } from "react";

export type AlertTone = "success" | "error" | "warning" | "info" | "reward";

const TONES: Record<
  AlertTone,
  { bar: string; border: string; bg: string; badge: string; glyph: ReactNode; actionColor: string }
> = {
  success: {
    bar: "#22c55e",
    border: "rgba(34,197,94,0.45)",
    bg: "linear-gradient(90deg, rgba(34,197,94,0.30), rgba(34,197,94,0.10) 48%, rgba(11,15,20,0.55))",
    badge: "bg-[#22c55e] text-white",
    actionColor: "#4ade80",
    glyph: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="m4.5 12.5 5 5 10-11" />
      </svg>
    ),
  },
  error: {
    bar: "#f43f5e",
    border: "rgba(244,63,94,0.45)",
    bg: "linear-gradient(90deg, rgba(244,63,94,0.28), rgba(244,63,94,0.10) 48%, rgba(11,15,20,0.55))",
    badge: "bg-[#f43f5e] text-white",
    actionColor: "#fb7185",
    glyph: <span className="text-xl font-black leading-none">!</span>,
  },
  warning: {
    bar: "#f59e0b",
    border: "rgba(245,158,11,0.45)",
    bg: "linear-gradient(90deg, rgba(245,158,11,0.28), rgba(245,158,11,0.10) 48%, rgba(11,15,20,0.55))",
    badge: "bg-[#f59e0b] text-[#201503]",
    actionColor: "#fbbf24",
    glyph: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
        <path d="M12 3 2.5 20h19L12 3Zm0 6.2c.6 0 1 .4 1 1v3.6c0 .6-.4 1-1 1s-1-.4-1-1v-3.6c0-.6.4-1 1-1Zm0 7.4a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Z" />
      </svg>
    ),
  },
  info: {
    bar: "#2EC5FF",
    border: "rgba(46,197,255,0.45)",
    bg: "linear-gradient(90deg, rgba(46,197,255,0.26), rgba(46,197,255,0.10) 48%, rgba(11,15,20,0.55))",
    badge: "bg-[#2EC5FF] text-[#062635]",
    actionColor: "#2EC5FF",
    glyph: <span className="text-xl font-black leading-none">i</span>,
  },
  reward: {
    bar: "#a855f7",
    border: "rgba(168,85,247,0.5)",
    bg: "linear-gradient(90deg, rgba(168,85,247,0.30), rgba(168,85,247,0.10) 48%, rgba(11,15,20,0.55))",
    badge: "bg-[#a855f7] text-white",
    actionColor: "#c084fc",
    glyph: (
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <rect x="3.5" y="8" width="17" height="4" rx="1" />
        <path d="M5.5 12v8h13v-8M12 8v12M12 8s-4.5.2-4.5-2C7.5 4.3 9 3.5 10.5 4.2 12 4.9 12 8 12 8Zm0 0s4.5.2 4.5-2c0-1.7-1.5-2.5-3-1.8C12 4.9 12 8 12 8Z" />
      </svg>
    ),
  },
};

/**
 * NUZEK alert bar: tinted glass panel, glowing left accent, solid circular
 * icon badge, diagonal sheen, dismiss ×. Replaces the old plain rectangles.
 */
export function AlertBar({
  tone,
  title,
  sub,
  actionLabel,
  actionHref,
}: {
  tone: AlertTone;
  title: ReactNode;
  sub?: ReactNode;
  actionLabel?: string;
  actionHref?: string;
}) {
  const [visible, setVisible] = useState(true);
  // Popups auto-dismiss after 3 seconds (× still closes instantly).
  useEffect(() => {
    const t = window.setTimeout(() => setVisible(false), 3000);
    return () => window.clearTimeout(t);
  }, []);
  if (!visible) return null;
  const t = TONES[tone];
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className="animate-pop relative flex items-center gap-3 overflow-hidden rounded-[14px] border px-4 py-3"
      style={{ borderColor: t.border, background: t.bg }}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-[5px]" style={{ background: t.bar, boxShadow: `0 0 14px ${t.bar}` }} />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 w-1/2"
        style={{
          backgroundImage: "repeating-linear-gradient(115deg, transparent 0, transparent 10px, rgba(255,255,255,0.07) 10px, rgba(255,255,255,0.07) 17px)",
          WebkitMaskImage: "linear-gradient(90deg, transparent, black 65%)",
          maskImage: "linear-gradient(90deg, transparent, black 65%)",
        }}
      />
      <span className={`relative grid h-9 w-9 shrink-0 place-items-center rounded-full ${t.badge}`}>{t.glyph}</span>
      <span className="relative min-w-0 flex-1">
        <span className="block text-[15px] font-bold leading-snug text-white">{title}</span>
        {sub && <span className="mt-0.5 block text-[13px] font-medium leading-snug text-white/60">{sub}</span>}
      </span>
      {actionLabel && actionHref && (
        <a href={actionHref} className="press relative shrink-0 text-sm font-bold hover:underline" style={{ color: t.actionColor }}>
          {actionLabel} ›
        </a>
      )}
      <button
        type="button"
        onClick={() => setVisible(false)}
        aria-label="Dismiss"
        className="press relative grid h-8 w-8 shrink-0 place-items-center rounded-full text-lg leading-none text-white/70 transition-all hover:bg-white/10 hover:text-white active:scale-95"
      >
        ×
      </button>
    </div>
  );
}
