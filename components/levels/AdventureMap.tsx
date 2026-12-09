"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { sfx } from "@/components/games/sound";
import { GemSvg, GemDefs, GEM_NAMES } from "@/components/games/pieces";
import { SceneBackdrop } from "./SceneBackdrop";

/**
 * Gem Rush Adventure — level select map.
 * Server component hands us the initial overview; everything else (start,
 * resume, lives countdown) happens client-side against /api/levels.
 */

interface LevelSummary {
  id: number;
  title: string;
  chapter: number;
  size: number;
  colours: number;
  moves: number;
  goals: any[];
  crateCount: number;
  crateHp: number;
  starScores: number[];
  coinBase: number;
  stars: number;
  bestScore: number;
  unlocked: boolean;
}

interface Overview {
  levels: LevelSummary[];
  economy: { coins: number; lives: number; maxLives: number; nextLifeInMs: number | null } | null;
  active: { levelId: number; view: any; extraUsed: boolean } | null;
  costs: { hammer: number; extraMoves: number; extraMovesAmount: number };
}

interface ChapterUI {
  name: string;
  glow: string;
  glowSoft: string;
  frame: string;
}

const CHAPTERS: Record<number, ChapterUI> = {
  1: { name: "Gem Fields", glow: "#fbbf24", glowSoft: "rgba(251,191,36,0.14)", frame: "linear-gradient(165deg,#eab308,#a16207 48%,#451a03)" },
  2: { name: "Crystal Caverns", glow: "#c084fc", glowSoft: "rgba(192,132,252,0.14)", frame: "linear-gradient(165deg,#8b5cf6,#5b21b6 48%,#2e1065)" },
  3: { name: "Sky Kingdom", glow: "#7dd3fc", glowSoft: "rgba(125,211,252,0.14)", frame: "linear-gradient(165deg,#fde68a,#f59e0b 45%,#92400e)" },
};

function StarIcon({ className = "", filled = true }: { className?: string; filled?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path
        d="M12 2.6 14.9 8.6l6.6.9-4.8 4.6 1.2 6.5L12 17.5l-5.9 3.1 1.2-6.5L2.5 9.5l6.6-.9Z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth={filled ? 0 : 1.6}
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MiniCrate({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <rect x={4} y={4} width={32} height={32} rx={5} fill="#a9743c" stroke="#38260f" strokeWidth={2.5} />
      <path d="M5 15h30M5 25h30" stroke="#7c4f24" strokeWidth={2} />
      <path d="M8 7l24 26" stroke="#8a5a2b" strokeWidth={1.6} opacity={0.8} />
    </svg>
  );
}

function goalChip(g: any) {
  if (g.type === "score")
    return (
      <span className="flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900/80 px-2 py-1 text-[10px] font-bold text-zinc-300">
        <StarIcon className="h-3.5 w-3.5 text-amber-300" /> {g.target.toLocaleString()}
      </span>
    );
  if (g.type === "collect")
    return (
      <span className="flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900/80 px-2 py-1 text-[10px] font-bold text-zinc-300">
        <GemSvg c={g.colour ?? 0} className="h-4 w-4" /> ×{g.target}
      </span>
    );
  return (
    <span className="flex items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900/80 px-2 py-1 text-[10px] font-bold text-zinc-300">
      <MiniCrate className="h-4 w-4" /> ×{g.target}
    </span>
  );
}

export function AdventureMap({ initial, signedIn }: { initial: Overview; signedIn: boolean }) {
  const [data, setData] = useState<Overview>(initial);
  const [lifeTick, setLifeTick] = useState(0);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/levels", { cache: "no-store" });
      const json = await res.json();
      if (json?.ok) setData(json);
    } catch {
      /* keep the last good overview */
    }
  }, []);

  // Refetch when the tab comes back (bfcache-safe, same guard as the game client).
  useEffect(() => {
    const onShow = () => void refresh();
    window.addEventListener("pageshow", onShow);
    window.addEventListener("popstate", onShow);
    return () => {
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("popstate", onShow);
    };
  }, [refresh]);

  // Local 1s tick so the life-regen countdown feels alive between fetches.
  useEffect(() => {
    const t = setInterval(() => setLifeTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  const eco = data.economy;
  const lifeCountdown =
    eco && eco.nextLifeInMs !== null
      ? (() => {
          const ms = Math.max(0, eco.nextLifeInMs! - lifeTick * 1000);
          const m = Math.floor(ms / 60000);
          const s = Math.floor((ms % 60000) / 1000);
          return `${m}:${String(s).padStart(2, "0")}`;
        })()
      : null;

  const byChapter = new Map<number, LevelSummary[]>();
  for (const lv of data.levels) {
    if (!byChapter.has(lv.chapter)) byChapter.set(lv.chapter, []);
    byChapter.get(lv.chapter)!.push(lv);
  }

  return (
    <div className="relative space-y-7">
      <GemDefs />
      <SceneBackdrop chapter="map" />

      {/* Header */}
      <header className="relative overflow-hidden rounded-[8px] border border-zinc-800 bg-zinc-950/70 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-4">
          <span className="relative grid h-12 w-12 shrink-0 place-items-center rounded-[8px]" style={{ background: "linear-gradient(165deg,#eab308,#a16207 55%,#451a03)", boxShadow: "inset 0 2px 2px rgba(255,255,255,0.4), 0 8px 18px -6px rgba(234,179,8,0.5)" }}>
            <GemSvg c={0} className="h-8 w-8" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-data title-carve truncate text-lg font-black text-white sm:text-xl" style={{ "--glow": "rgba(251,191,36,0.5)" } as any}>
              Gem Rush — <span className="animate-shimmer bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-transparent">Adventure</span>
            </h1>
            <p className="text-xs text-zinc-500">
              24 single-player levels · 3 chapters · identical seeded boards · fair leaderboards
            </p>
          </div>
          <div className="flex items-center gap-2">
            {eco ? (
              <>
                <span
                  className="flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1.5 text-[11px] font-bold text-amber-300"
                  title="Coins — spend on hammers and extra moves"
                >
                  <span className="grid h-4 w-4 place-items-center rounded-full bg-gradient-to-b from-amber-200 to-amber-500 text-[8px] text-amber-900">¢</span>
                  {eco.coins}
                </span>
                <span
                  className="flex items-center gap-1.5 rounded-full border border-rose-400/40 bg-rose-400/10 px-3 py-1.5 text-[11px] font-bold text-rose-300"
                  title={lifeCountdown ? `Next life in ${lifeCountdown}` : "Lives full"}
                >
                  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
                    <path d="M12 21s-7.5-4.9-10-9.3C.4 8.7 2 5 5.5 5c2 0 3.4 1.1 4.2 2.4h4.6C15.1 6.1 16.5 5 18.5 5 22 5 23.6 8.7 22 11.7 19.5 16.1 12 21 12 21Z" />
                  </svg>
                  {eco.lives}/{eco.maxLives}
                  {lifeCountdown && <span className="font-mono text-[10px] text-rose-200/70">{lifeCountdown}</span>}
                </span>
              </>
            ) : (
              <Link
                href="/login"
                className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-bold text-emerald-300"
              >
                Sign in to play
              </Link>
            )}
            <Link
              href="/games"
              className="rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-[11px] font-bold text-zinc-300"
            >
              ← Games
            </Link>
          </div>
        </div>

        {data.active && (
          <div className="mt-4 flex flex-wrap items-center gap-3 rounded-[8px] border border-amber-400/30 bg-amber-400/5 px-4 py-3">
            <GemSvg c={(data.active.view?.board?.[0]?.[0]?.c ?? 0) % 6} className="animate-pulse-soft h-8 w-8" />
            <span className="text-sm text-amber-100">
              Level {data.active.levelId} in progress — {data.active.view?.score ?? 0} pts, {data.active.view?.movesLeft ?? 0} moves left.
            </span>
            <Link
              href={`/levels/play/${data.active.levelId}`}
              className="btn3d press ml-auto px-4 py-1.5 text-sm font-black text-zinc-950"
              style={{ background: "linear-gradient(180deg,#fde047,#f59e0b)", borderColor: "#92400e" }}
            >
              Resume
            </Link>
          </div>
        )}
      </header>

      {/* Chapters */}
      {[...byChapter.entries()].map(([chapter, levels]) => {
        const ui = CHAPTERS[chapter] ?? CHAPTERS[1];
        return (
          <section key={chapter}>
            <div className="mb-3 flex items-end justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="h-8 w-1.5 rounded-full" style={{ background: ui.frame }} />
                <div>
                  <h2 className="font-data text-base font-black text-white">
                    Chapter {chapter} — <span style={{ color: ui.glow }}>{ui.name}</span>
                  </h2>
                  <p className="text-[10px] uppercase tracking-widest text-zinc-600">
                    Levels {levels[0].id}–{levels[levels.length - 1].id}
                  </p>
                </div>
              </div>
              <span className="flex items-center gap-1 rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 text-xs font-bold text-amber-300">
                <StarIcon className="h-3.5 w-3.5" /> {levels.reduce((a, l) => a + l.stars, 0)} / {levels.length * 3}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {levels.map((lv) => {
                const locked = !lv.unlocked;
                const card = (
                  <div
                    className={`group relative overflow-hidden rounded-[8px] border bg-zinc-950/70 p-3.5 transition ${
                      locked
                        ? "border-zinc-800/80 opacity-70"
                        : "border-zinc-700/80 hover:-translate-y-1 hover:border-transparent"
                    }`}
                    style={locked ? undefined : { boxShadow: `0 10px 24px -14px ${ui.glow}55` }}
                    onMouseEnter={() => !locked && sfx.tap()}
                  >
                    <span className="absolute inset-x-0 top-0 h-1" style={{ background: ui.frame }} />
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] text-sm font-black text-white"
                        style={{
                          background: lv.stars >= 3 ? ui.frame : "linear-gradient(165deg,#3f3f46,#18181b)",
                          boxShadow: lv.stars > 0 ? `0 0 0 2px ${ui.glow}66, 0 0 14px -2px ${ui.glow}88` : "inset 0 1px 0 rgba(255,255,255,0.12)",
                        }}
                      >
                        {lv.id}
                      </span>
                      <span className="flex gap-0.5 pt-1">
                        {[1, 2, 3].map((s) => (
                          <StarIcon key={s} className={`h-4 w-4 ${s <= lv.stars ? "text-amber-300 drop-shadow-[0_0_4px_rgba(251,191,36,0.8)]" : "text-zinc-700"}`} />
                        ))}
                      </span>
                    </div>
                    <h3 className="mt-2 truncate text-sm font-bold text-white">{lv.title}</h3>
                    <div className="mt-2 flex flex-wrap gap-1.5">{lv.goals.map((g: any, i: number) => <span key={i}>{goalChip(g)}</span>)}</div>
                    <div className="mt-2 flex items-center justify-between text-[10px] text-zinc-500">
                      <span>
                        {lv.moves} moves{lv.crateCount > 0 ? ` · ${lv.crateCount} crates` : ""}
                      </span>
                      <span className="flex items-center gap-1 font-bold text-amber-300/80">
                        <span className="grid h-3 w-3 place-items-center rounded-full bg-gradient-to-b from-amber-200 to-amber-500 text-[6px] text-amber-900">¢</span>
                        {lv.coinBase}+
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] text-zinc-600">
                      {lv.bestScore > 0 ? `Best ${lv.bestScore.toLocaleString()}` : "Not played"}
                    </div>
                    {locked && (
                      <div className="absolute inset-0 grid place-items-center bg-zinc-950/75 backdrop-blur-[2px]">
                        <span className="flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-[11px] font-bold text-zinc-400">
                          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
                            <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3Z" />
                          </svg>
                          Clear level {lv.id - 1}
                        </span>
                      </div>
                    )}
                  </div>
                );
                return locked ? (
                  <div key={lv.id}>{card}</div>
                ) : (
                  <Link key={lv.id} href={signedIn ? `/levels/play/${lv.id}` : "/login"} className="block">
                    {card}
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}

      <p className="text-center text-[11px] text-zinc-600">
        Starting a level costs one life. Wins pay coins + a first-clear bonus; hammers and extra moves cost coins.
      </p>
    </div>
  );
}