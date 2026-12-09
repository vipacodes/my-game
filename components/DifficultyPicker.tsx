"use client";

import { useEffect, useState } from "react";
import { readPrefsCookie, setPreference } from "@/lib/preferencesClient";

const LEVELS = ["easy", "medium", "hard"] as const;
type Level = (typeof LEVELS)[number];

/**
 * Pre-game bot difficulty choice. Persisted in the prefs cookie — practice
 * rooms pick it up at creation (createPracticeAction), so the level is
 * chosen before the game starts, never mid-match.
 */
export function DifficultyPicker({ label = "Practice bot level" }: { label?: string }) {
  const [level, setLevel] = useState<Level>("medium");

  useEffect(() => {
    const saved = readPrefsCookie().difficulty;
    if (saved === "easy" || saved === "medium" || saved === "hard") setLevel(saved);
  }, []);

  function choose(next: Level) {
    setLevel(next);
    setPreference({ difficulty: next });
  }

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      <span className="text-[11px] font-bold uppercase tracking-wider text-[#93A1B3]">{label}</span>
      <div className="inline-flex rounded-[8px] border border-white/15 bg-white/[0.04] p-0.5">
        {LEVELS.map((d) => (
          <button
            key={d}
            type="button"
            aria-pressed={level === d}
            onClick={() => choose(d)}
            className={`min-h-9 cursor-pointer rounded-[6px] px-3 py-1.5 text-xs font-bold capitalize transition-all active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
              level === d ? "bg-[#2EC5FF] text-[#0B0F14]" : "text-[#F5F7FA]/65 hover:text-white"
            }`}
          >
            {d}
          </button>
        ))}
      </div>
    </div>
  );
}
