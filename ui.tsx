import type { ReactNode } from "react";

/** Shared ArenaHub controls: clear actions, restrained surfaces, strong focus states. */
export const btn = {
  primary:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#4B3BA8] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#3B2E8C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B3BA8] focus-visible:ring-offset-2 active:translate-y-px",
  primarySm:
    "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#4B3BA8] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#3B2E8C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B3BA8] focus-visible:ring-offset-2 active:translate-y-px",
  matchpoint:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#D5F26E] px-5 py-2.5 text-sm font-extrabold text-[#171821] transition-colors hover:bg-[#C2E65A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821] focus-visible:ring-offset-2 active:translate-y-px",
  coral:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg bg-[#D5F26E] px-5 py-2.5 text-sm font-extrabold text-[#171821] transition-colors hover:bg-[#C2E65A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821] focus-visible:ring-offset-2 active:translate-y-px",
  ghost:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#D8DAE2] bg-white px-4 py-2.5 text-sm font-semibold text-[#323440] transition-colors hover:border-[#AEB2C0] hover:bg-[#F8F8FA] hover:text-[#171821] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B3BA8] focus-visible:ring-offset-2",
  ghostSm:
    "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#D8DAE2] bg-white px-3 py-2 text-xs font-semibold text-[#323440] transition-colors hover:border-[#AEB2C0] hover:bg-[#F8F8FA] hover:text-[#171821] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B3BA8] focus-visible:ring-offset-2",
  skySm:
    "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#4B3BA8] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#3B2E8C] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B3BA8] focus-visible:ring-offset-2 active:translate-y-px",
  amberSm:
    "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#EEEBFA] px-3 py-2 text-xs font-bold text-[#35297D] transition-colors hover:bg-[#E1DDF5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4B3BA8] focus-visible:ring-offset-2 active:translate-y-px",
};

const TONE: Record<string, { chip: string; dot: string }> = {
  emerald: { chip: "bg-emerald-50 text-emerald-700 border-emerald-200", dot: "bg-emerald-500" },
  amber: { chip: "bg-amber-50 text-amber-800 border-amber-200", dot: "bg-amber-500" },
  sky: { chip: "bg-sky-50 text-sky-700 border-sky-200", dot: "bg-sky-500" },
  indigo: { chip: "bg-[#EEEBFA] text-[#35297D] border-[#DAD4F6]", dot: "bg-[#4B3BA8]" },
  rose: { chip: "bg-rose-50 text-rose-700 border-rose-200", dot: "bg-rose-500" },
  zinc: { chip: "bg-slate-100 text-slate-600 border-slate-200", dot: "bg-slate-400" },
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
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-[3px] text-[11px] font-semibold ${t.chip} ${className}`}>
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.dot}`} />
      {children}
    </span>
  );
}

export const STATUS_META: Record<string, { tone: string; label: string }> = {
  draft: { tone: "zinc", label: "Draft" },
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
