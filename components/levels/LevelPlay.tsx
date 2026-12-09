"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { sfx } from "@/components/games/sound";
import { GemSvg, GemDefs, GEM_NAMES } from "@/components/games/pieces";
import { SceneBackdrop } from "./SceneBackdrop";
import { PlayerAvatar } from "@/components/PlayerAvatar";

/**
 * Gem Rush Adventure — one level attempt.
 * The server owns everything: swaps, cascades, crates, goals, coins, lives.
 * The client paints the answer and replays the recorded cascade stages with
 * shards, shake and flash on top.
 */

interface Props {
  level: {
    id: number;
    title: string;
    chapter: number;
    size: number;
    colours: number;
    moves: number;
    goals: any[];
    starScores: number[];
    coinBase: number;
    bestScore: number;
    stars: number;
    unlocked: boolean;
  } | null;
  economy0: { coins: number; lives: number; maxLives: number; nextLifeInMs: number | null } | null;
  costs: { hammer: number; extraMoves: number; extraMovesAmount: number };
  attemptView: any | null;
  extraUsed0: boolean;
  signedIn: boolean;
}

interface Theme {
  name: string;
  frame: string;
  boardBg: string;
  tileA: string;
  tileB: string;
  glow: string;
  glowSoft: string;
}

const THEMES: Record<number, Theme> = {
  1: {
    name: "Gem Fields",
    frame: "linear-gradient(165deg,#eab308,#a16207 48%,#451a03)",
    boardBg: "#201607",
    tileA: "#efe7d2",
    tileB: "#ded2b4",
    glow: "#fbbf24",
    glowSoft: "rgba(251,191,36,0.16)",
  },
  2: {
    name: "Crystal Caverns",
    frame: "linear-gradient(165deg,#8b5cf6,#5b21b6 48%,#2e1065)",
    boardBg: "#150a2b",
    tileA: "#e9e3f9",
    tileB: "#d6ccf1",
    glow: "#c084fc",
    glowSoft: "rgba(192,132,252,0.16)",
  },
  3: {
    name: "Sky Kingdom",
    frame: "linear-gradient(165deg,#fde68a,#f59e0b 45%,#92400e)",
    boardBg: "#0a1826",
    tileA: "#e2edf9",
    tileB: "#c9dcf1",
    glow: "#7dd3fc",
    glowSoft: "rgba(125,211,252,0.16)",
  },
};

const SHARD_DIRS = [
  [-16, -18],
  [16, -16],
  [-14, 14],
  [14, 16],
];

const CONFETTI_COLORS = ["#fbbf24", "#34d399", "#38bdf8", "#f472b6", "#c084fc", "#f87171"];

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

/** Reinforced crate: planks, nails, cracks; hp2 adds gold straps + corner plates. */
function CrateSvg({ hp }: { hp: number }) {
  return (
    <svg viewBox="0 0 40 40" className="h-full w-full" aria-hidden>
      <defs>
        <linearGradient id="tpCrateW" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#cf9553" />
          <stop offset="55%" stopColor="#a9743c" />
          <stop offset="100%" stopColor="#75491f" />
        </linearGradient>
      </defs>
      <ellipse cx={20} cy={37} rx={13} ry={2.2} fill="rgba(0,0,0,0.35)" />
      <rect x={3} y={3} width={34} height={34} rx={5} fill="url(#tpCrateW)" stroke="#38260f" strokeWidth={2} />
      <path d="M4 14.5h32M4 25.5h32" stroke="#7c4f24" strokeWidth={1.6} opacity={0.85} />
      <path d="M6 6h9l-4.5 6H6Z" fill="rgba(255,255,255,0.16)" />
      {[
        [6.5, 6.5],
        [33.5, 6.5],
        [6.5, 33.5],
        [33.5, 33.5],
      ].map(([x, y], k) => (
        <circle key={k} cx={x} cy={y} r={1.5} fill="#d7dde6" stroke="#5b6472" strokeWidth={0.7} />
      ))}
      {hp >= 2 && (
        <g>
          <rect x={3} y={9.5} width={34} height={4.6} fill="#fbbf24" stroke="#92400e" strokeWidth={0.9} opacity={0.96} />
          <rect x={3} y={26} width={34} height={4.6} fill="#fbbf24" stroke="#92400e" strokeWidth={0.9} opacity={0.96} />
          <path d="M3 3h8v3H6v3H3ZM37 3h-8v3h5v3h3ZM3 37h8v-3H6v-3H3ZM37 37h-8v-3h5v-3h3Z" fill="#fcd34d" stroke="#92400e" strokeWidth={0.7} />
        </g>
      )}
      {hp <= 1 && (
        <path d="M13 5l4 9-5 8 6 12" stroke="#33200c" strokeWidth={2} fill="none" strokeLinecap="round" />
      )}
      {hp >= 2 && (
        <g stroke="#33200c" strokeWidth={1.6} fill="none" strokeLinecap="round">
          <path d="M11 17l3 4-2 4" />
          <path d="M27 18l-2 4 3 4" />
        </g>
      )}
    </svg>
  );
}

function goalIcon(g: any, className: string) {
  if (g.type === "score") return <StarIcon className={`${className} text-amber-300`} />;
  if (g.type === "collect") return <GemSvg c={g.colour ?? 0} className={className} />;
  return <CrateSvg hp={1} />;
}

function goalText(g: any): string {
  if (g.type === "score") return "Score";
  if (g.type === "collect") return GEM_NAMES[(g.colour ?? 0) % 6];
  return "Crates";
}

export function LevelPlay({ level, economy0, costs, attemptView, extraUsed0, signedIn }: Props) {
  const [view, setView] = useState<any>(attemptView);
  const [eco, setEco] = useState(economy0);
  const [extraUsed, setExtraUsed] = useState(extraUsed0);
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [swapAnim, setSwapAnim] = useState<{ a: [number, number]; b: [number, number]; id: number } | null>(null);
  const [replay, setReplay] = useState<{ stages: any[][][]; i: number } | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hammerMode, setHammerMode] = useState(false);
  const [finish, setFinish] = useState<{ coins: number; firstClear: boolean } | null>(null);
  const [showScores, setShowScores] = useState(false);
  const [scores, setScores] = useState<any[] | null>(null);
  const [lifeTick, setLifeTick] = useState(0);
  const [floaters, setFloaters] = useState<{ id: number; n: number }[]>([]);
  const [shake, setShake] = useState(false);
  const [flashAt, setFlashAt] = useState(0);
  const lastFxAt = useRef(0);
  const prevScore = useRef(0);
  const reqSeq = useRef(0);

  const theme = THEMES[level?.chapter ?? 1] ?? THEMES[1];
  const board: any[][] | null = view?.board ?? null;
  const size = board?.length ?? 0;
  const crates: number[][] | null = view?.crates ?? null;
  const result = view?.result ?? null;
  const finished = !!result;
  const score = view?.score ?? 0;

  /* ------------------------------------------------------------- plumbing */

  const post = useCallback(async (op: string, body: any = {}) => {
    const seq = ++reqSeq.current;
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/levels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ op, ...body }),
      });
      const data = await res.json();
      if (seq !== reqSeq.current) return data; // a newer request superseded this one
      if (!data?.ok) {
        setError(data?.error ?? "Something went wrong.");
        sfx.invalid();
        return null;
      }
      if (data.view) setView(data.view);
      if (data.economy) setEco(data.economy);
      if (typeof data.extraUsed === "boolean") setExtraUsed(data.extraUsed);
      if (data.finish) setFinish(data.finish);
      return data;
    } catch {
      setError("Network error — please try again.");
      sfx.invalid();
      return null;
    } finally {
      setSending(false);
    }
  }, []);

  // Score floaters.
  useEffect(() => {
    const d = score - prevScore.current;
    prevScore.current = score;
    if (d > 0) {
      const id = Date.now();
      setFloaters((f) => [...f.slice(-2), { id, n: d }]);
      const t = setTimeout(() => setFloaters((f) => f.filter((x) => x.id !== id)), 1000);
      return () => clearTimeout(t);
    }
  }, [score]);

  // Cascade replay + juice.
  useLayoutEffect(() => {
    const fx = view?.fx;
    if (!fx || fx.at === lastFxAt.current) return;
    lastFxAt.current = fx.at;
    if (!Array.isArray(fx.stages) || fx.stages.length === 0) return;
    let maxClear = 0;
    for (let s = 1; s < fx.stages.length; s++) {
      const prev = fx.stages[s - 1];
      const cur = fx.stages[s];
      let cleared = 0;
      for (let r = 0; r < cur.length; r++)
        for (let c = 0; c < cur[r].length; c++) if (prev[r][c] && !cur[r][c]) cleared++;
      if (cleared > maxClear) maxClear = cleared;
    }
    if (maxClear >= 8) {
      setShake(true);
      setFlashAt(Date.now());
      setTimeout(() => setShake(false), 340);
    }
    setReplay({ stages: fx.stages, i: 0 });
  }, [view?.fx?.at]);

  useEffect(() => {
    if (!replay) return;
    if (replay.i >= replay.stages.length - 1) {
      const t = setTimeout(() => setReplay(null), 170);
      return () => clearTimeout(t);
    }
    sfx.pop(replay.i % 7);
    const t = setTimeout(() => setReplay((rr) => (rr ? { ...rr, i: rr.i + 1 } : rr)), 175);
    return () => clearTimeout(t);
  }, [replay]);

  // Snap to server truth if the board moved on while a replay was running.
  useEffect(() => {
    if (!replay) return;
    const last = replay.stages[replay.stages.length - 1];
    const cur = view?.board;
    if (cur && last && JSON.stringify(last) !== JSON.stringify(cur)) setReplay(null);
  }, [view?.board]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(() => setError(null), 2600);
    return () => clearTimeout(t);
  }, [error]);

  useEffect(() => {
    const t = setInterval(() => setLifeTick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, []);

  // Win/lose jingle once the replay settles.
  const celebrated = useRef<string | null>(null);
  useEffect(() => {
    if (!result || replay) return;
    const key = `${result.won ? "w" : "l"}:${view?.score ?? 0}`;
    if (celebrated.current === key) return;
    celebrated.current = key;
    if (result.won) sfx.win();
    else sfx.lose();
  }, [result, replay, view?.score]);

  /* --------------------------------------------------------------- actions */

  async function start() {
    if (!level) return;
    setFinish(null);
    setSelected(null);
    setHammerMode(false);
    celebrated.current = null;
    prevScore.current = 0;
    const data = await post("start", { levelId: level.id });
    if (data) sfx.pop(0);
  }

  async function attemptSwap(a: [number, number], b: [number, number]) {
    setSelected(null);
    sfx.swap();
    setSwapAnim({ a, b, id: Date.now() });
    window.setTimeout(() => setSwapAnim(null), 360);
    const data = await post("move", { from: a, to: b });
    if (data?.outcome?.reshuffled) setError("No moves left — board reshuffled!");
  }

  async function doHammer(r: number, c: number) {
    setHammerMode(false);
    const data = await post("hammer", { r, c });
    if (data) sfx.capture();
  }

  async function buyExtraMoves() {
    const data = await post("extra-moves");
    if (data) {
      setFinish(null);
      celebrated.current = null;
      sfx.pop(0);
    }
  }

  async function abandon() {
    await post("abandon");
    window.location.href = "/levels";
  }

  async function loadScores() {
    if (!level) return;
    setShowScores((s) => !s);
    if (scores) return;
    const res = await fetch("/api/levels", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ op: "scores", levelId: level.id }),
    });
    const data = await res.json();
    if (data?.ok) setScores(data.scores ?? []);
  }

  function click(r: number, c: number) {
    if (!view || sending || replay || finished) return;
    const cell = board?.[r]?.[c];
    const crate = (crates?.[r]?.[c] ?? 0) > 0;
    if (hammerMode) {
      if (cell || crate) void doHammer(r, c);
      return;
    }
    if (!cell) {
      sfx.tap();
      return; // crate or hole — nothing to select
    }
    if (!selected) {
      sfx.select();
      setSelected([r, c]);
      return;
    }
    const [sr, sc] = selected;
    if (sr === r && sc === c) {
      sfx.tap();
      setSelected(null);
      return;
    }
    if (Math.abs(sr - r) + Math.abs(sc - c) === 1) {
      void attemptSwap([sr, sc], [r, c]);
      return;
    }
    sfx.select();
    setSelected([r, c]);
  }

  /* ----------------------------------------------------------------- render */

  if (!level) {
    return (
      <div className="rounded-[8px] border border-zinc-800 bg-zinc-900/40 p-8 text-center">
        <p className="text-sm text-zinc-400">Level not found.</p>
        <Link href="/levels" className="mt-4 inline-block rounded-lg border border-zinc-700 px-4 py-2 text-sm text-zinc-200">
          ← Back to the map
        </Link>
      </div>
    );
  }

  const shown: any[][] | null = (replay && replay.stages[replay.i]) || board;
  const prevStage: any[][] | null = replay && replay.i > 0 ? replay.stages[replay.i - 1] : null;
  const stars = view?.stars ?? level.stars;
  const t3 = Math.max(1, level.starScores[2] ?? 1);
  const trackPct = Math.min(100, (score / t3) * 100);
  const canExtra = !extraUsed && !result?.won && (eco?.coins ?? 0) >= costs.extraMoves;
  const lowMoves = view ? view.movesLeft <= 5 : false;
  const lifeCountdown =
    eco && eco.nextLifeInMs !== null
      ? (() => {
          const ms = Math.max(0, eco.nextLifeInMs! - lifeTick * 1000);
          return `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, "0")}`;
        })()
      : null;
  const noLives = !!eco && eco.lives < 1;

  return (
    <div className="relative space-y-4">
      <GemDefs />
      <SceneBackdrop chapter={level.chapter} />

      {/* HUD */}
      <header className="rounded-[8px] border border-zinc-800 bg-zinc-950/70 p-3 sm:p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/levels"
            className="press grid h-9 w-9 place-items-center rounded-[8px] border border-zinc-700 bg-zinc-900 text-sm text-zinc-300"
            aria-label="Back to map"
          >
            ←
          </Link>
          <span
            className="rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider"
            style={{ borderColor: `${theme.glow}66`, color: theme.glow, background: theme.glowSoft }}
          >
            Ch.{level.chapter} · {theme.name}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-data title-carve truncate text-sm font-black text-white sm:text-base" style={{ "--glow": theme.glow } as any}>
              Level {level.id} — {level.title}
            </h1>
            <p className="text-[10px] text-zinc-500">
              Best {level.bestScore.toLocaleString()}
              {level.stars > 0 && <span className="ml-1 text-amber-300">{"★".repeat(level.stars)}</span>}
            </p>
          </div>
          {eco && (
            <div className="flex items-center gap-1.5">
              <span className="flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-1 text-[11px] font-bold text-amber-300">
                <span className="grid h-4 w-4 place-items-center rounded-full bg-gradient-to-b from-amber-200 to-amber-500 text-[8px] text-amber-900">
                  ¢
                </span>
                {eco.coins}
              </span>
              <span
                className="flex items-center gap-1 rounded-full border border-rose-400/40 bg-rose-400/10 px-2.5 py-1 text-[11px] font-bold text-rose-300"
                title={lifeCountdown ? `Next life in ${lifeCountdown}` : "Lives full"}
              >
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden>
                  <path d="M12 21s-7.5-4.9-10-9.3C.4 8.7 2 5 5.5 5c2 0 3.4 1.1 4.2 2.4h4.6C15.1 6.1 16.5 5 18.5 5 22 5 23.6 8.7 22 11.7 19.5 16.1 12 21 12 21Z" />
                </svg>
                {eco.lives}
                {lifeCountdown && <span className="font-mono text-[10px] text-rose-200/70">{lifeCountdown}</span>}
              </span>
            </div>
          )}
        </div>

        {view && (
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            {/* Moves badge */}
            <div
              className={`relative grid h-16 w-16 shrink-0 place-items-center rounded-[8px] text-center ${lowMoves ? "animate-pulse-soft" : ""}`}
              style={{
                background: lowMoves
                  ? "linear-gradient(165deg,#f87171,#b91c1c 55%,#7f1d1d)"
                  : theme.frame,
                boxShadow: `inset 0 2px 2px rgba(255,255,255,0.4), inset 0 -3px 6px rgba(0,0,0,0.4), 0 0 0 2px rgba(0,0,0,0.5), 0 6px 14px -4px ${theme.glow}55`,
              }}
            >
              <div>
                <div className="text-xl font-black leading-none text-white drop-shadow">{view.movesLeft}</div>
                <div className="text-[8px] font-bold uppercase tracking-widest text-white/80">moves</div>
              </div>
            </div>

            {/* Goal chips */}
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              {view.goals?.map((g: any, i: number) => (
                <div
                  key={i}
                  className={`flex items-center gap-2 rounded-[8px] border px-2.5 py-1.5 ${
                    g.done ? "border-emerald-400/60 bg-emerald-400/10" : "border-zinc-700 bg-zinc-900/80"
                  }`}
                >
                  <span
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-zinc-950"
                    style={{ boxShadow: "inset 0 2px 5px rgba(0,0,0,0.7), 0 0 0 2px rgba(255,255,255,0.1)" }}
                  >
                    {goalIcon(g, "h-6 w-6")}
                  </span>
                  <span className="leading-tight">
                    <span className={`block text-[11px] font-bold ${g.done ? "text-emerald-300" : "text-zinc-200"}`}>
                      {g.done ? "✓ " : ""}
                      {(g.current ?? 0).toLocaleString()}/{g.target.toLocaleString()}
                    </span>
                    <span className="block h-1.5 w-14 overflow-hidden rounded-full bg-zinc-800">
                      <span
                        className="block h-full rounded-full transition-[width] duration-300"
                        style={{
                          width: `${Math.min(100, ((g.current ?? 0) / Math.max(1, g.target)) * 100)}%`,
                          background: g.done ? "#34d399" : theme.glow,
                        }}
                      />
                    </span>
                  </span>
                </div>
              ))}
            </div>

            {/* Score */}
            <div className="rounded-[8px] border border-zinc-700 bg-zinc-900/80 px-3 py-1.5 text-right">
              <div className="text-sm font-black text-emerald-300">{score.toLocaleString()}</div>
              <div className="text-[8px] font-bold uppercase tracking-widest text-zinc-500">score</div>
            </div>
          </div>
        )}

        {view && (
          <div className="mt-3 flex items-center gap-2">
            <div className="relative h-3.5 flex-1 overflow-visible rounded-full border border-white/10 bg-zinc-950">
              <div
                className="h-full rounded-full transition-[width] duration-500"
                style={{ width: `${trackPct}%`, background: `linear-gradient(90deg,${theme.glow},#fbbf24)` }}
              />
              {level.starScores.map((t: number, i: number) => {
                const pos = Math.min(97, (t / t3) * 100);
                const lit = score >= t;
                return (
                  <span
                    key={i}
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                    style={{ left: `${pos}%` }}
                  >
                    <StarIcon
                      key={lit ? "lit" : "dim"}
                      className={`h-5 w-5 drop-shadow ${lit ? "animate-star text-amber-300" : "text-zinc-600"}`}
                      filled={lit}
                    />
                  </span>
                );
              })}
            </div>
          </div>
        )}

        {error && (
          <div className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-sm text-rose-300">{error}</div>
        )}
      </header>

      {/* Intro card (no attempt yet) */}
      {!view && (
        <div className="overflow-hidden rounded-[8px] border border-zinc-800 bg-zinc-950/70 text-center">
          <div className="h-1.5 w-full" style={{ background: theme.frame }} />
          <div className="p-6">
            <p className="text-[10px] font-black uppercase tracking-[0.2em]" style={{ color: theme.glow }}>
              Chapter {level.chapter} — {theme.name}
            </p>
            <h2 className="font-data title-carve mt-1 text-2xl font-black text-white" style={{ "--glow": theme.glow } as any}>{level.title}</h2>
            <div className="mt-4 flex justify-center gap-1.5">
              {Array.from({ length: Math.min(6, level.colours) }, (_, i) => (
                <GemSvg key={i} c={i} className="animate-pulse-soft h-9 w-9" />
              ))}
            </div>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {level.goals.map((g: any, i: number) => (
                <span key={i} className="flex items-center gap-2 rounded-[8px] border border-zinc-700 bg-zinc-900/80 px-3 py-1.5 text-xs font-bold text-zinc-200">
                  <span className="h-6 w-6">{goalIcon(g, "h-6 w-6")}</span>
                  {goalText(g)} × {g.target.toLocaleString()}
                </span>
              ))}
              <span className="flex items-center gap-2 rounded-[8px] border border-zinc-700 bg-zinc-900/80 px-3 py-1.5 text-xs font-bold text-zinc-300">
                in {level.moves} moves
              </span>
            </div>
            <p className="mt-3 text-[11px] text-zinc-500">
              Stars at {level.starScores.map((t: number) => t.toLocaleString()).join(" · ")} — reward 🪙 {level.coinBase}+
            </p>
            {!signedIn ? (
              <Link href="/login" className="press mt-5 inline-block rounded-[8px] bg-emerald-400 px-8 py-3 text-sm font-black text-zinc-950">
                Sign in to play
              </Link>
            ) : noLives ? (
              <p className="mt-5 text-sm text-rose-300">No lives left{lifeCountdown ? ` — next one in ${lifeCountdown}` : "."}</p>
            ) : (
              <button
                onClick={() => void start()}
                disabled={sending}
                className="btn3d press mt-5 px-10 py-3 text-sm font-black text-zinc-950 disabled:opacity-50"
                style={{ background: "linear-gradient(180deg,#6ee7b7,#10b981)", borderColor: "#047857", boxShadow: "0 10px 24px -8px rgba(16,185,129,0.7)" }}
              >
                {sending ? "Starting…" : "PLAY — costs 1 ❤️"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Board */}
      {view && shown && (
        <div className={`relative mx-auto w-full max-w-[520px] ${shake ? "animate-shake" : ""}`}>
          {/* score floaters */}
          {floaters.map((f) => (
            <span
              key={f.id}
              className="animate-float pointer-events-none absolute left-1/2 top-2 z-20 -translate-x-1/2 text-lg font-black text-amber-200 drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)]"
            >
              +{f.n.toLocaleString()}
            </span>
          ))}
          <div
            className="relative rounded-[8px] p-[8px]"
            style={{
              background: theme.frame,
              boxShadow:
                "inset 0 2px 3px rgba(255,255,255,0.45), inset 0 -4px 8px rgba(0,0,0,0.45), 0 28px 50px -14px rgba(0,0,0,0.8)",
            }}
          >
            {/* corner jewels */}
            {[
              "left-[6px] top-[6px]",
              "right-[6px] top-[6px]",
              "left-[6px] bottom-[6px]",
              "right-[6px] bottom-[6px]",
            ].map((pos) => (
              <span key={pos} className={`absolute ${pos} h-2.5 w-2.5 rotate-45 rounded-[2px] border border-white/40`} style={{ background: theme.glow }} />
            ))}
            <div
              className={`relative grid aspect-square gap-[3px] overflow-hidden rounded-[18px] p-[6px] ${hammerMode ? "cursor-crosshair" : ""}`}
              style={{
                gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${size}, minmax(0, 1fr))`,
                background: theme.boardBg,
                boxShadow: "inset 0 3px 12px rgba(0,0,0,0.6)",
              }}
            >
              {shown.map((row, r) =>
                row.map((cell, c) => {
                  const hp = crates?.[r]?.[c] ?? 0;
                  const isSel = selected?.[0] === r && selected?.[1] === c;
                  const burst = !!prevStage && !!prevStage[r]?.[c] && !cell;
                  const isA = !!swapAnim && swapAnim.a[0] === r && swapAnim.a[1] === c;
                  const isB = !!swapAnim && swapAnim.b[0] === r && swapAnim.b[1] === c;
                  const sw = isA || isB ? swapAnim : null;
                  const dir = isA ? 1 : -1;
                  return (
                    <button
                      key={`${r}-${c}-${cell?.c ?? "x"}-${hp}`}
                      onClick={() => click(r, c)}
                      disabled={sending || finished || !!replay}
                      aria-label={
                        hp > 0
                          ? `Crate at row ${r + 1}, column ${c + 1}`
                          : cell
                            ? `${GEM_NAMES[cell.c % 6]} at row ${r + 1}, column ${c + 1}`
                            : `Empty at row ${r + 1}, column ${c + 1}`
                      }
                      className={`press relative grid place-items-center ${isSel ? "z-10" : ""}`}
                      style={{
                        background: (r + c) % 2 === 0 ? theme.tileA : theme.tileB,
                        borderRadius: "26%",
                        boxShadow:
                          "inset 0 2px 0 rgba(255,255,255,0.5), inset 0 -3px 6px rgba(0,0,0,0.18), 0 1px 3px rgba(0,0,0,0.4)",
                      }}
                    >
                      {isSel && (
                        <span
                          className="pointer-events-none absolute inset-[3%] rounded-[20%]"
                          style={{ boxShadow: `0 0 0 3px #fff, 0 0 16px 4px ${theme.glow}` }}
                        />
                      )}
                      {burst && (
                        <>
                          <span
                            className="animate-burst pointer-events-none absolute inset-[6%] rounded-full"
                            style={{
                              background: `radial-gradient(circle, rgba(255,255,255,0.95) 0%, ${theme.glow}88 45%, transparent 72%)`,
                            }}
                          />
                          {SHARD_DIRS.map(([dx, dy], k) => (
                            <span
                              key={k}
                              className="animate-shard pointer-events-none absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full"
                              style={
                                {
                                  "--dx": `${dx}px`,
                                  "--dy": `${dy}px`,
                                  background: k % 2 === 0 ? "#fff" : theme.glow,
                                } as any
                              }
                            />
                          ))}
                        </>
                      )}
                      {hp > 0 && !cell && (
                        <span className="grid h-[94%] w-[94%] place-items-center">
                          <CrateSvg hp={hp} />
                        </span>
                      )}
                      {cell && (
                        <span
                          key={sw ? `sw-${sw.id}` : "g"}
                          className="grid h-[99%] w-[99%] place-items-center"
                          style={
                            sw
                              ? ({
                                  animation: "tp-swap 340ms ease",
                                  "--sx": `${(sw.b[1] - sw.a[1]) * dir * 108.7}%`,
                                  "--sy": `${(sw.b[0] - sw.a[0]) * dir * 108.7}%`,
                                } as any)
                              : undefined
                          }
                        >
                          <GemSvg
                            c={cell.c}
                            special={cell.s ?? null}
                            className={`h-full w-full ${cell.s ? "animate-pulse-soft" : "animate-pop"} ${isSel ? "scale-110" : ""}`}
                          />
                        </span>
                      )}
                      {!cell && hp === 0 && (
                        <span className="pointer-events-none absolute inset-[8%] rounded-[20%] bg-black/55" style={{ boxShadow: "inset 0 3px 8px rgba(0,0,0,0.8)" }} />
                      )}
                    </button>
                  );
                })
              )}
              {/* special flash */}
              {flashAt > 0 && (
                <span
                  key={flashAt}
                  className="animate-flash pointer-events-none absolute inset-0 rounded-[18px]"
                  style={{ background: `radial-gradient(circle, rgba(255,255,255,0.85) 0%, ${theme.glowSoft} 55%, transparent 80%)` }}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Booster bar */}
      {view && !finished && (
        <div className="mx-auto flex w-full max-w-[520px] flex-wrap items-center justify-center gap-2">
          <button
            onClick={() => {
              sfx.tap();
              setHammerMode((h) => !h);
            }}
            disabled={sending || (eco?.coins ?? 0) < costs.hammer}
            className={`press flex items-center gap-2 rounded-[8px] border px-4 py-2 text-xs font-bold transition disabled:opacity-40 ${
              hammerMode ? "border-amber-400 bg-amber-400/20 text-amber-200" : "border-zinc-700 bg-zinc-900 text-zinc-200"
            }`}
            style={hammerMode ? undefined : { boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12), 0 4px 10px -4px rgba(0,0,0,0.7)" }}
            title={`Smash one gem or crack a crate — ${costs.hammer} coins`}
          >
            <span className="text-base leading-none">🔨</span> Hammer
            <span className="rounded-full bg-amber-400/15 px-1.5 py-0.5 text-[10px] text-amber-300">{costs.hammer}¢</span>
            {hammerMode && <span className="text-amber-300">tap a tile…</span>}
          </button>
          {view.movesLeft === 0 && !extraUsed && (
            <button
              onClick={() => void buyExtraMoves()}
              disabled={!canExtra || sending}
              className="press flex items-center gap-2 rounded-[8px] border border-emerald-400/50 bg-emerald-400/10 px-4 py-2 text-xs font-bold text-emerald-300 disabled:opacity-40"
              title={`+${costs.extraMovesAmount} moves for ${costs.extraMoves} coins`}
            >
              ＋{costs.extraMovesAmount} moves
              <span className="rounded-full bg-emerald-400/15 px-1.5 py-0.5 text-[10px]">{costs.extraMoves}¢</span>
            </button>
          )}
          <button
            onClick={() => void loadScores()}
            className="press flex items-center gap-2 rounded-[8px] border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-bold text-zinc-200"
          >
            🏆 Top scores
          </button>
          <button
            onClick={() => void abandon()}
            className="press rounded-[8px] border border-zinc-800 bg-zinc-950 px-4 py-2 text-xs font-bold text-zinc-500"
          >
            Abandon
          </button>
        </div>
      )}

      {/* Leaderboard drawer */}
      {showScores && (
        <div className="mx-auto w-full max-w-[520px] rounded-[8px] border border-zinc-800 bg-zinc-950/80 p-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">Top 10 — Level {level.id}</h3>
            <button onClick={() => setShowScores(false)} className="text-xs text-zinc-500">
              close ✕
            </button>
          </div>
          {!scores ? (
            <p className="text-xs text-zinc-500">Loading…</p>
          ) : scores.length === 0 ? (
            <p className="text-xs text-zinc-500">No scores yet — be the first!</p>
          ) : (
            <ol className="space-y-1">
              {scores.map((s, i) => (
                <li key={i} className="flex items-center gap-2 text-xs">
                  <span className="w-5 text-right font-mono text-zinc-500">{i + 1}.</span>
                  <PlayerAvatar avatarKey={s.avatarKey} userId={s.userId} label={`${s.name} avatar`} size={28} />
                  <span className="flex-1 truncate text-zinc-200">{s.name}</span>
                  <span className="text-amber-300">{"★".repeat(s.stars)}</span>
                  <span className="w-16 text-right font-mono text-zinc-300">{s.score.toLocaleString()}</span>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {/* Win overlay */}
      {result?.won && !replay && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-hidden bg-zinc-950/85 p-4">
          {Array.from({ length: 26 }, (_, i) => (
            <span
              key={i}
              className="animate-confetti pointer-events-none absolute top-0 h-2.5 w-1.5 rounded-sm"
              style={
                {
                  left: `${(i * 37) % 100}%`,
                  background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                  "--dur": `${2.2 + (i % 5) * 0.35}s`,
                  "--delay": `${(i % 8) * 0.22}s`,
                } as any
              }
            />
          ))}
          <div className="animate-pop w-full max-w-sm rounded-[8px] border p-6 text-center shadow-2xl" style={{ borderColor: `${theme.glow}66`, background: "linear-gradient(180deg,#18181b,#0c0a09)" }}>
            <p className="text-[10px] font-black uppercase tracking-[0.25em]" style={{ color: theme.glow }}>
              Level complete
            </p>
            <h2 className="font-data title-carve mt-1 text-2xl font-black text-white" style={{ "--glow": theme.glow } as any}>{level.title}</h2>
            <div className="mt-4 flex items-end justify-center gap-3">
              {[1, 2, 3].map((s) => (
                <StarIcon
                  key={s}
                  className={s <= result.stars ? `animate-star text-amber-300 ${s === 2 ? "h-14 w-14" : "h-11 w-11"} drop-shadow-[0_0_10px_rgba(251,191,36,0.7)]` : "h-9 w-9 text-zinc-700"}
                />
              ))}
            </div>
            <p className="mt-3 text-sm text-zinc-300">
              Score {score.toLocaleString()}
              {finish && (
                <>
                  {" · "}
                  <span className="animate-pop inline-flex items-center gap-1 font-black text-amber-300">
                    +{finish.coins}¢
                  </span>
                  {finish.firstClear && <span className="ml-1 text-[11px] font-bold text-emerald-300">first clear bonus!</span>}
                </>
              )}
            </p>
            <div className="mt-5 grid gap-2">
              {level.id < 24 && signedIn && (
                <Link
                  href={`/levels/play/${level.id + 1}`}
                  className="btn3d press px-4 py-2.5 text-sm font-black text-zinc-950"
                  style={{ background: "linear-gradient(180deg,#6ee7b7,#10b981)", borderColor: "#047857", boxShadow: "0 10px 24px -8px rgba(16,185,129,0.7)" }}
                >
                  Next level →
                </Link>
              )}
              <button
                onClick={() => void start()}
                disabled={sending || noLives}
                className="press rounded-[8px] border border-zinc-700 px-4 py-2.5 text-sm font-bold text-zinc-200 disabled:opacity-40"
              >
                Play again (1 ❤️)
              </button>
              <Link href="/levels" className="press rounded-[8px] border border-zinc-800 px-4 py-2.5 text-sm font-semibold text-zinc-400">
                Map
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Lose overlay */}
      {result && !result.won && !replay && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-zinc-950/85 p-4">
          <div className="animate-pop w-full max-w-sm rounded-[8px] border border-rose-500/40 bg-zinc-950 p-6 text-center shadow-2xl">
            <p className="text-[10px] font-black uppercase tracking-[0.25em] text-rose-300">Out of moves</p>
            <h2 className="font-data mt-1 text-xl font-black text-white">So close!</h2>
            <p className="mt-2 text-sm text-zinc-400">Score {score.toLocaleString()} — the goals weren&apos;t met.</p>
            <div className="mt-5 grid gap-2">
              {canExtra && (
                <button
                  onClick={() => void buyExtraMoves()}
                  disabled={sending}
                  className="btn3d press px-4 py-2.5 text-sm font-black text-zinc-950 disabled:opacity-50"
                  style={{ background: "linear-gradient(180deg,#6ee7b7,#10b981)", borderColor: "#047857", boxShadow: "0 10px 24px -8px rgba(16,185,129,0.7)" }}
                >
                  ＋{costs.extraMovesAmount} moves — {costs.extraMoves}¢
                </button>
              )}
              <button
                onClick={() => void start()}
                disabled={sending || noLives}
                className="press rounded-[8px] border border-zinc-700 px-4 py-2.5 text-sm font-bold text-zinc-200 disabled:opacity-40"
              >
                {noLives ? `No lives${lifeCountdown ? ` — ${lifeCountdown}` : ""}` : "Try again (1 ❤️)"}
              </button>
              <Link href="/levels" className="press rounded-[8px] border border-zinc-800 px-4 py-2.5 text-sm font-semibold text-zinc-400">
                Map
              </Link>
            </div>
          </div>
        </div>
      )}

      <p className="text-center text-[11px] text-zinc-600">
        Power-ups work here too: 4 in a line → Rocket · L/T → TNT · 5 → Light Ball · 2×2 square → Propeller. Crates break from
        adjacent clears and blasts.
      </p>
    </div>
  );
}