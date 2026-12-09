"use client";

import { type ReactNode } from "react";
import { SubmitOverlay } from "@/components/SubmitOverlay";
import { btn } from "@/components/ui";

const LEVELS = ["easy", "medium", "hard"] as const;

/**
 * Per-card Practice button: starts a free practice room against the house bot.
 */
export function PracticeButton({
  game,
  action,
  label = "Practice",
  loadingLabel = "Starting practice…",
  className,
  children,
}: {
  game: string;
  action: (formData: FormData) => void | Promise<void>;
  label?: string;
  loadingLabel?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <SubmitOverlay
      action={action}
      name="game"
      value={game}
      className={className ?? `${btn.amberSm} press w-full justify-center`}
      label={loadingLabel}
      title="Play instantly against the house practice bot"
    >
      {children ?? label}
    </SubmitOverlay>
  );
}

/**
 * In-match bot level control (practice rooms only; rendered inside dark match arena).
 */
export function PracticeDifficultyControl({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (difficulty: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="mr-1 text-[11px] font-semibold text-slate-400">Bot level</span>
      {LEVELS.map((d) => (
        <button
          key={d}
          onClick={() => onChange(d)}
          disabled={disabled}
          className={`press cursor-pointer rounded-lg border px-3 py-1.5 text-xs font-bold capitalize transition-colors disabled:opacity-50 ${
            value === d
              ? "border-[#2EC5FF] bg-[#2EC5FF]/15 text-[#7FE3FF]"
              : "border-[#232E47] bg-[#111726] text-slate-400 hover:border-[#3A4C75] hover:text-white"
          }`}
        >
          {d}
        </button>
      ))}
    </div>
  );
}
