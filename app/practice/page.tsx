import { GAME_LIST } from "@/lib/games";
import { PracticeButton } from "@/components/games/PracticeButton";
import { createPracticeAction } from "../actions";

export const dynamic = "force-dynamic";

const BLURB: Record<string, string> = {
  chess: "Full 1v1 board against the house bot. Undo and move hints included.",
  match3: "Seeded head-to-head boards — practice cascades and special pieces.",
  quiz: "Both players get the same question. One attempt each; first correct answer scores.",
  pool: "Standard 8-ball with deterministic physics and cue spin.",
  penalty: "Swipe to place your shot or dive against the house goalkeeper.",
};

const TILE_FRAME: Record<string, { ring: string; scale: string }> = {
  chess: { ring: "ring-amber-400/80", scale: "scale-[1.10]" },
  match3: { ring: "ring-indigo-400/80", scale: "scale-[1.04]" },
  quiz: { ring: "ring-sky-400/80", scale: "scale-[1.12]" },
  pool: { ring: "ring-emerald-400/80", scale: "scale-[1.10]" },
  penalty: { ring: "ring-rose-400/80", scale: "scale-[1.18]" },
};

export default function PracticePage() {
  // Catalogue placeholders have no bot to practise against.
  const playable = GAME_LIST.filter((g) => !g.unavailable);
  return (
    <div className="mx-auto w-full max-w-5xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <div className="inline-flex items-center gap-2 rounded-full bg-[#EEEBFA] px-3 py-1 text-xs font-bold text-[#35297D]">
        Free play · Zero ratings
      </div>
      <h1 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
        Practice against the house bot
      </h1>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-slate-600">
        Sharpen up across every open game at your own pace with zero entry credits at stake. Chess
        practice includes move hints and undo.
      </p>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {playable.map((g) => {
          const tile = TILE_FRAME[g.slug] ?? { ring: "ring-slate-300", scale: "scale-105" };
          return (
            <div
              key={g.slug}
              className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-[#FAFBFD] p-5 transition-colors hover:border-[#4B3BA8]/40 hover:bg-white"
            >
              <div className="flex items-center gap-3.5">
                <span className={`relative h-12 w-12 shrink-0 overflow-hidden rounded-2xl bg-slate-100 ring-2 ${tile.ring}`}>
                  <img
                    src={`/games/${g.slug}.jpg`}
                    alt={g.name}
                    className={`h-full w-full object-cover ${tile.scale}`}
                  />
                </span>
                <h2 className="font-display text-base font-extrabold text-slate-900">{g.name}</h2>
              </div>
              <p className="text-xs leading-relaxed text-slate-600">{BLURB[g.slug] ?? ""}</p>
              <div className="mt-auto pt-2">
                <PracticeButton game={g.slug} action={createPracticeAction} label="Start practice" />
              </div>
            </div>
          );
        })}
      </div>

      <p className="mt-6 text-center text-xs text-slate-500">
        Practice rooms never affect credits or player rankings.
      </p>
    </div>
  );
}
