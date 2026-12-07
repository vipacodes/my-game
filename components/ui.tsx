import type { ReactNode } from "react";

/** Shared ArenaHub controls: one ink primary, one lime matchpoint, quiet outlines. */
export const btn = {
  primary:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#14171c] bg-[#14171c] px-4 py-2.5 text-sm font-bold text-[#f2efe6] transition-colors hover:bg-[#20242b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6] active:translate-y-px",
  primarySm:
    "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-[#14171c] bg-[#14171c] px-3.5 py-2 text-xs font-bold text-[#f2efe6] transition-colors hover:bg-[#20242b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6] active:translate-y-px",
  matchpoint:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#a9d128] bg-[#c9f04b] px-5 py-2.5 text-sm font-extrabold text-[#14171c] transition-colors hover:bg-[#b2da31] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6] active:translate-y-px",
  coral:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#a9d128] bg-[#c9f04b] px-5 py-2.5 text-sm font-extrabold text-[#14171c] transition-colors hover:bg-[#b2da31] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6] active:translate-y-px",
  ghost:
    "inline-flex cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-[#b8b09c] bg-transparent px-4 py-2.5 text-sm font-semibold text-[#14171c] transition-colors hover:border-[#14171c] hover:bg-[#14171c]/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6]",
  ghostSm:
    "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-[#b8b09c] bg-transparent px-3 py-2 text-xs font-semibold text-[#14171c] transition-colors hover:border-[#14171c] hover:bg-[#14171c]/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6]",
  skySm:
    "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-[#10382b] bg-[#10382b] px-3.5 py-2 text-xs font-bold text-[#f7f4e9] transition-colors hover:bg-[#1a5240] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6] active:translate-y-px",
  amberSm:
    "inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-[#e2cf9f] bg-[#f0dfb8] px-3 py-2 text-xs font-bold text-[#6b4c18] transition-colors hover:bg-[#e9d3a1] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6] active:translate-y-px",
};

const TONE: Record<string, { chip: string; dot: string }> = {
  emerald: { chip: "bg-[#e7f0d9] text-[#2c5a1f] border-[#c3d6a5]", dot: "bg-[#5a8f35]" },
  amber: { chip: "bg-[#f4e8c9] text-[#6b4c18] border-[#e2cf9f]", dot: "bg-[#c2944a]" },
  sky: { chip: "bg-[#dfece4] text-[#1a5240] border-[#b9d2c4]", dot: "bg-[#2b7159]" },
  indigo: { chip: "bg-[#14171c] text-[#c9f04b] border-[#14171c]", dot: "bg-[#c9f04b]" },
  rose: { chip: "bg-[#f4ddd6] text-[#8c3520] border-[#e3bfb4]", dot: "bg-[#c9553a]" },
  zinc: { chip: "bg-[#e9e4d6] text-[#5d5b51] border-[#d6cfbe]", dot: "bg-[#8b887b]" },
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
