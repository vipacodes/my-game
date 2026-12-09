import type { ReactNode } from "react";

/** Shared NUZEK controls: electric-lime primary, cyan join, quiet dark outlines. */
const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0F14]";
const press = "transition-all duration-150 active:translate-y-px active:scale-[0.98] disabled:pointer-events-none disabled:opacity-55";

export const btn = {
  primary:
    `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-[#1FB6F2] bg-[#2EC5FF] px-4 py-2.5 text-sm font-extrabold text-[#0B0F14] hover:bg-[#1FB6F2] ${focusRing} ${press}`,
  primarySm:
    `inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-[#1FB6F2] bg-[#2EC5FF] px-3.5 py-2 text-xs font-extrabold text-[#0B0F14] hover:bg-[#1FB6F2] ${focusRing} ${press}`,
  matchpoint:
    `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-[#1FB6F2] bg-[#2EC5FF] px-5 py-2.5 text-sm font-extrabold text-[#0B0F14] hover:bg-[#1FB6F2] ${focusRing} ${press}`,
  coral:
    `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-[#1FB6F2] bg-[#2EC5FF] px-5 py-2.5 text-sm font-extrabold text-[#0B0F14] hover:bg-[#1FB6F2] ${focusRing} ${press}`,
  ghost:
    `inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-white/20 bg-transparent px-4 py-2.5 text-sm font-semibold text-[#F5F7FA] hover:border-white/60 hover:bg-white/[0.06] ${focusRing} ${press}`,
  ghostSm:
    `inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-white/20 bg-transparent px-3 py-2 text-xs font-semibold text-[#F5F7FA] hover:border-white/60 hover:bg-white/[0.06] ${focusRing} ${press}`,
  skySm:
    `inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-[#39D0FF]/50 bg-[#39D0FF]/15 px-3.5 py-2 text-xs font-bold text-[#7FE3FF] hover:bg-[#39D0FF]/25 ${focusRing} ${press}`,
  amberSm:
    `inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-[8px] border border-amber-200/40 bg-amber-300/10 px-3.5 py-2 text-xs font-bold text-amber-200 hover:bg-amber-300/20 ${focusRing} ${press}`,
};

const TONE: Record<string, { chip: string; dot: string }> = {
  emerald: { chip: "bg-[#2EC5FF]/10 text-[#2EC5FF] border-[#2EC5FF]/40", dot: "bg-[#2EC5FF]" },
  amber: { chip: "bg-amber-300/10 text-amber-200 border-amber-200/30", dot: "bg-amber-300" },
  sky: { chip: "bg-[#39D0FF]/10 text-[#7FE3FF] border-[#39D0FF]/40", dot: "bg-[#39D0FF]" },
  indigo: { chip: "bg-[#18212C] text-[#2EC5FF] border-white/15", dot: "bg-[#2EC5FF]" },
  rose: { chip: "bg-rose-500/10 text-rose-300 border-rose-400/40", dot: "bg-[#FF5C5C]" },
  zinc: { chip: "bg-white/[0.06] text-[#93A1B3] border-white/15", dot: "bg-[#93A1B3]" },
};

export function DotBadge({
  tone = "zinc",
  children,
  className = "",
}: {
  tone?: string;
  children: ReactNode;
  className?: string;
}) {
  const t = TONE[tone] ?? TONE.zinc;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-[6px] border px-2.5 py-[3px] text-[11px] font-semibold ${t.chip} ${className}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.dot}`} />
      {children}
    </span>
  );
}

export const STATUS_META: Record<string, { tone: string; label: string }> = {
  draft: { tone: "zinc", label: "Draft" },
  pending_approval: { tone: "amber", label: "Awaiting approval" },
  rejected: { tone: "rose", label: "Rejected" },
  registration_open: { tone: "amber", label: "Registration open" },
  gathering_players: { tone: "amber", label: "Gathering players" },
  ready: { tone: "indigo", label: "Field locked" },
  in_progress: { tone: "indigo", label: "In progress" },
  awaiting_results: { tone: "amber", label: "Awaiting results" },
  completed: { tone: "emerald", label: "Completed" },
  cancelled: { tone: "rose", label: "Cancelled" },
};

export function StatusBadge({ state }: { state: string }) {
  const m = STATUS_META[state] ?? STATUS_META.draft;
  return <DotBadge tone={m.tone}>{m.label}</DotBadge>;
}
