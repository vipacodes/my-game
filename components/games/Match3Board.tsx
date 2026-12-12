"use client";

import { memo, useCallback, useEffect, useInsertionEffect, useMemo, useRef, useState } from "react";
import { sfx, unlockSound } from "./sound";
import { GemSvg, GemDefs, GEM_NAMES, GEM_COLORS, PRISM_COLORS } from "./pieces";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import {
  boardFingerprint,
  findValidSwaps,
  isLegalSwap,
  predictMatch3Swap,
  FALL_PER_CELL_MS,
  HINT_DELAY_MS,
  POP_LEAD_MS,
  SWAP_ANIMATION_MS,
  type BlastEvent,
  type Cell,
  type Coord,
  type Match3Prediction,
  type Match3PublicView,
} from "@/lib/games/match3";

/* ------------------------------------------------------------------ types */

type BoardGrid = (Cell | null)[][];
type Phase = "regulation" | "overtime";
type Tone = "combo" | "cascade" | "big";
type Fx = NonNullable<Match3PublicView["fx"]>;
type FxStep = Fx["steps"][number];

/** Public shape of the match-3 slice of a room view (mirrors match3View()). */
interface ClientState {
  board?: BoardGrid | null;
  boards?: [BoardGrid, BoardGrid];
  fx?: Fx | null;
  yourSeat?: number;
  rows?: number;
  cols?: number;
  colours?: number;
  scores?: [number, number];
  meters?: [number, number];
  mode?: "score" | "target";
  target?: number | null;
  targetColour?: number | null;
  phase?: Phase;
  phaseStartedAt?: number;
  phaseDurationMs?: number;
  overtimeSeconds?: number;
  overtimeMs?: number;
  msLeft?: number;
  startedAt?: number;
  deadline?: number;
  result?: { winner: number | null; reason: string } | null;
  swapMs?: number;
  hintDelayMs?: number;
  fallPerCellMs?: number;
  popLeadMs?: number;
  randState?: number;
  nextId?: number;
  fxSeq?: number;
}

interface PlayerView {
  userId?: number | string;
  seat?: number;
  name?: string;
  avatarKey?: string | null;
}

interface BoardView {
  state?: string;
  yourSeat?: number | null;
  isPractice?: boolean;
  players?: PlayerView[];
  gameState?: ClientState | null;
}

interface ActionResponse {
  ok?: boolean;
}

/** Server truth at the instant a move was predicted. */
interface Snapshot {
  board: BoardGrid | null;
  scores: [number, number];
  meters: [number, number];
  randState: number | null;
  nextId: number | null;
  fxSeq: number | null;
  seat: number;
  fp: string;
}

/**
 * One move's playback. Built synchronously from pure client prediction the
 * moment the player swipes, so travel, pops, blasts, gravity and the score
 * roll-up all mount in a single React pass and run on CSS timing.
 */
interface Scene {
  key: string;
  seq: number;
  from: Coord;
  to: Coord;
  steps: FxStep[];
  combo: string | null;
  reshuffled: boolean;
  totalGain: number;
  predicted: boolean;
  expectedFp: string;
  fallStarts: Map<string, number>;
  fallDurs: Map<string, number>;
  fallDists: Map<string, number>;
  waveStarts: number[];
  travelMs: number;
  popLeadMs: number;
  clearDur: number;
  waveMs: number;
  blastMs: number;
  endMs: number;
}

interface FloatScore {
  id: number;
  n: number;
}

const SPECIAL_NAMES: Record<string, string> = {
  row: "Row Rocket",
  col: "Column Rocket",
  bomb: "TNT",
  ball: "Light Ball",
  prop: "Propeller",
};

const TILE_A = "rgba(255,255,255,0.07)";
const TILE_B = "rgba(255,255,255,0.018)";
const TONES: Record<Tone, string> = {
  combo: "text-amber-200",
  cascade: "text-emerald-200",
  big: "text-sky-200",
};

const fmt = (n: number) => Math.round(n).toLocaleString();
const colourOf = (c: number | null | undefined) => Math.max(0, Math.min(5, Math.floor(Number(c ?? 0))));

/**
 * Latest value in a ref, written during the commit phase so it is current
 * before any passive effect runs (the idle-hint timer reads it immediately).
 */
function useLatest<T>(value: T) {
  const ref = useRef(value);
  useInsertionEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener?.("change", update);
    return () => mq.removeEventListener?.("change", update);
  }, []);
  return reduced;
}

function fxTokenOf(fx: Fx | null | undefined): number | null {
  if (!fx) return null;
  return typeof fx.seq === "number" ? fx.seq : fx.at;
}

function baseOf(gs: ClientState | null | undefined, seat: number): Snapshot {
  const board = gs?.board ?? gs?.boards?.[seat] ?? null;
  return {
    board,
    scores: [Number(gs?.scores?.[0] ?? 0), Number(gs?.scores?.[1] ?? 0)],
    meters: [Number(gs?.meters?.[0] ?? 0), Number(gs?.meters?.[1] ?? 0)],
    randState: typeof gs?.randState === "number" ? gs.randState : null,
    nextId: typeof gs?.nextId === "number" ? gs.nextId : null,
    fxSeq: typeof gs?.fxSeq === "number" ? gs.fxSeq : fxTokenOf(gs?.fx),
    seat,
    fp: boardFingerprint(board),
  };
}

/**
 * Gravity for every wave in ABSOLUTE time from move start: wave k begins after
 * the earlier clears (travel + pop lead + clear), so the pop and the drop
 * overlap and the board never pauses on empty holes.
 */
function fallGeometry(
  stages: (Cell | null)[][][],
  travelMs: number,
  popLeadMs: number,
  clearDur: number,
  fallPerCellMs: number
) {
  const starts = new Map<string, number>();
  const durs = new Map<string, number>();
  const dists = new Map<string, number>();
  const waves = Math.ceil(stages.length / 2);
  const waveStarts: number[] = [];
  let waveStart = travelMs + popLeadMs + clearDur;
  let maxFall = 0;

  for (let w = 0; w < waves; w++) {
    waveStarts.push(waveStart);
    const from = stages[2 * w];
    const to = stages[2 * w + 1];
    if (!from || !to) break;
    const prevPos = new Map<number, Coord>();
    for (let r = 0; r < from.length; r++)
      for (let c = 0; c < (from[r]?.length ?? 0); c++) {
        const cell = from[r]?.[c];
        if (cell && typeof cell.id === "number") prevPos.set(cell.id, [r, c]);
      }
    const cols = to[0]?.length ?? 0;
    const spawns = new Array<number>(cols).fill(0);
    for (const row of to)
      row.forEach((cell, c) => {
        if (cell && (typeof cell.id !== "number" || !prevPos.has(cell.id))) spawns[c]++;
      });
    let waveMax = 0;
    for (let r = 0; r < to.length; r++)
      for (let c = 0; c < (to[r]?.length ?? 0); c++) {
        const cell = to[r][c];
        if (!cell) continue;
        const prev = typeof cell.id === "number" ? prevPos.get(cell.id) : undefined;
        const dist = prev ? r - prev[0] : spawns[c];
        if (dist <= 0) continue;
        const dur = Math.max(70, Math.round(dist * fallPerCellMs));
        starts.set(`${r}-${c}`, waveStart);
        durs.set(`${r}-${c}`, dur);
        dists.set(`${r}-${c}`, dist);
        if (dur > waveMax) waveMax = dur;
      }
    if (waveMax > maxFall) maxFall = waveMax;
    waveStart += clearDur + waveMax;
  }
  return { starts, durs, dists, maxFall, waveStarts };
}

function makeScene(opts: {
  key: string;
  fx: Fx;
  board: BoardGrid | null;
  predicted: boolean;
  reduced: boolean;
  swapMs: number;
  fallPerCellMs: number;
  popLeadMs: number;
}): Scene {
  const { fx, reduced } = opts;
  const stages = Array.isArray(fx.stages) ? fx.stages : [];
  const travelMs = reduced ? 20 : Math.max(60, opts.swapMs);
  const popLeadMs = reduced ? 0 : opts.popLeadMs;
  // Long cascades compress so a freak chain still settles in ~2s instead of
  // playing itself for 4+ seconds.
  const waves0 = Math.max(1, Math.ceil(stages.length / 2));
  const speed = reduced ? 1 : waves0 > 5 ? Math.max(0.45, 5 / waves0) : 1;
  const clearDur = reduced ? 30 : Math.max(80, Math.round(150 * speed));
  const fallPerCellMs = reduced ? 10 : Math.max(11, Math.round(opts.fallPerCellMs * speed));
  const geo = fallGeometry(stages, travelMs, popLeadMs, clearDur, fallPerCellMs);
  const waves = Math.max(1, Math.ceil(stages.length / 2));
  const waveMs = reduced ? 40 : clearDur + Math.max(80, geo.maxFall);
  const blastMs = reduced ? 30 : 235;
  const lastWaveStart = geo.waveStarts.length ? geo.waveStarts[geo.waveStarts.length - 1] : travelMs;
  const endMs = stages.length ? lastWaveStart + clearDur + geo.maxFall + 60 : reduced ? 30 : 160;
  return {
    key: opts.key,
    seq: typeof fx.seq === "number" ? fx.seq : fx.at,
    from: (fx.swap?.from ?? [0, 0]) as Coord,
    to: (fx.swap?.to ?? [0, 0]) as Coord,
    steps: fx.steps ?? [],
    combo: fx.combo ?? null,
    reshuffled: !!fx.reshuffled,
    totalGain: Number(fx.totalGain ?? 0),
    predicted: opts.predicted,
    expectedFp: boardFingerprint(opts.board),
    fallStarts: geo.starts,
    fallDurs: geo.durs,
    fallDists: geo.dists,
    waveStarts: geo.waveStarts,
    travelMs,
    popLeadMs,
    clearDur,
    waveMs,
    blastMs,
    endMs,
  };
}

/** Narration for real feats only (combos, cascades, huge waves). */
function calloutFor(combo: string | null, step: FxStep | undefined, chain: number) {
  if (!step) return null;
  const sub = `+${fmt(step.gained)}`;
  if (combo && chain === 1) return { title: `${combo}!`, sub, tone: "combo" as Tone };
  if (chain >= 2) {
    const word = chain >= 5 ? "Sugar Rush!" : chain === 4 ? "Divine!" : chain === 3 ? "Tasty!" : "Sweet!";
    return { title: `${word} Cascade ×${chain}`, sub: `+1,000 chain · ${sub}`, tone: "cascade" as Tone };
  }
  if (step.cleared >= 10) return { title: step.cleared >= 18 ? "GEM STORM!" : "BIG BLAST!", sub, tone: "big" as Tone };
  return null;
}

/* ------------------------------------------------------------- tile views */

type CellViewProps = {
  r: number;
  c: number;
  cell: Cell;
  selected: boolean;
  hinted: boolean;
  clickable: boolean;
  travel?: { ms: number; x: number; y: number } | null;
  bounce?: { x: number; y: number } | null;
  fallStart?: number;
  fallDur?: number;
  fallDist?: number;
  onTap: (r: number, c: number) => void;
  onKey: (e: React.KeyboardEvent<HTMLButtonElement>, r: number, c: number) => void;
};

/**
 * Value equality for cells: polls deliver fresh JSON objects every cycle, so
 * identity memo never hits and all 96 SVG tiles re-rendered per poll. Compare
 * by tile values instead (callbacks are stable useCallbacks).
 */
function cellPropsEqual(a: CellViewProps, b: CellViewProps): boolean {
  return (
    a.r === b.r &&
    a.c === b.c &&
    a.selected === b.selected &&
    a.hinted === b.hinted &&
    a.clickable === b.clickable &&
    a.cell?.c === b.cell?.c &&
    a.cell?.s === b.cell?.s &&
    (a.cell as any)?.id === (b.cell as any)?.id &&
    a.fallStart === b.fallStart &&
    a.fallDur === b.fallDur &&
    a.fallDist === b.fallDist &&
    a.travel?.ms === b.travel?.ms &&
    a.travel?.x === b.travel?.x &&
    a.travel?.y === b.travel?.y &&
    a.bounce?.x === b.bounce?.x &&
    a.bounce?.y === b.bounce?.y
  );
}

const CellView = memo(function CellView({
  r,
  c,
  cell,
  selected,
  hinted,
  clickable,
  travel,
  bounce,
  fallStart,
  fallDur,
  fallDist,
  onTap,
  onKey,
}: CellViewProps) {
  const special = cell.s ? SPECIAL_NAMES[cell.s] : null;
  const gemName = GEM_NAMES[colourOf(cell.c)];

  let motion: React.CSSProperties | undefined;
  if (travel) {
    motion = {
      animation: `gr-swap-to ${travel.ms}ms cubic-bezier(0.2,0.9,0.25,1) both`,
      "--from-x": "0%",
      "--from-y": "0%",
      "--to-x": `${travel.x}%`,
      "--to-y": `${travel.y}%`,
      willChange: "transform",
    } as React.CSSProperties;
  } else if (bounce) {
    motion = {
      animation: "gr-swap-back 250ms cubic-bezier(0.4,0,0.2,1) both",
      "--sx": `${bounce.x}%`,
      "--sy": `${bounce.y}%`,
    } as React.CSSProperties;
  } else if (fallDur) {
    motion = {
      animation: `gr-fall ${fallDur}ms cubic-bezier(0.34,0.02,0.68,0.4) ${fallStart ?? 0}ms both`,
      "--fy": `${-100 * Math.max(1, fallDist ?? 1)}%`,
      willChange: "transform",
    } as React.CSSProperties;
  }

  return (
    <button
      type="button"
      data-cell={`${r}-${c}`}
      data-hint={hinted ? "true" : undefined}
      onClick={(e) => {
        if (e.detail === 0) onTap(r, c); // keyboard activation only
      }}
      onKeyDown={(e) => onKey(e, r, c)}
      disabled={!clickable}
      aria-pressed={selected}
      aria-label={`${special ? `${special} (${gemName})` : gemName}, row ${r + 1}, column ${c + 1}${
        selected ? ", selected" : ""
      }`}
      className={`press relative grid min-h-0 min-w-0 place-items-center p-[1.5px] focus-visible:z-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
        selected || travel ? "z-20" : ""
      }`}
      style={{
        background: (r + c) % 2 === 0 ? TILE_A : TILE_B,
        backgroundClip: "content-box",
        borderRadius: "24%",
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.045)",
      }}
    >
      {selected && (
        <span className="pointer-events-none absolute inset-[2%] rounded-[22%] bg-white/10 ring-[2.5px] ring-white shadow-[0_0_16px_rgba(255,255,255,0.85)]" />
      )}
      {hinted && !selected && (
        <span className="pointer-events-none absolute inset-[4%] rounded-[22%] ring-2 ring-[#2EC5FF]/90 shadow-[0_0_12px_rgba(213,242,110,0.5)]" />
      )}
      <span className={`pointer-events-none absolute inset-0 grid place-items-center ${travel ? "z-30" : ""}`} style={motion}>
        <span
          className={`grid h-[94%] w-[94%] place-items-center ${
            special ? "drop-shadow-[0_0_6px_rgba(255,255,255,0.35)]" : ""
          } ${selected ? "scale-110" : ""} ${hinted ? "animate-hint" : ""}`}
          style={
            fallDur
              ? { animation: `gr-land-squash 200ms ease-out ${(fallStart ?? 0) + fallDur}ms both` }
              : undefined
          }
        >
          <GemSvg c={colourOf(cell.c)} special={cell.s} className="h-full w-full" />
        </span>
      </span>
    </button>
  );
}, cellPropsEqual);

/** Colour-matched pop: the real gem flashes, bursts its colour, then pops. */
const STAR_POINTS = Array.from({ length: 24 }, (_, k) => {
  const a = (k * Math.PI) / 12;
  const r = k % 2 === 0 ? 23 : 9.5;
  return `${(24 + r * Math.cos(a)).toFixed(1)},${(24 + r * Math.sin(a)).toFixed(1)}`;
}).join(" ");

const PopView = memo(function PopView({
  cell,
  r,
  c,
  rows,
  cols,
  delay,
  dur,
}: {
  cell: { c: number; s: Cell["s"] };
  r: number;
  c: number;
  rows: number;
  cols: number;
  delay: number;
  dur: number;
}) {
  const pal = GEM_COLORS[colourOf(cell.c)];
  // Deterministic shard burst: six colour chips fly out of the pop centre.
  const shards = Array.from({ length: 6 }, (_, k) => {
    const ang = (((r * 37 + c * 61 + k * 60) % 360) * Math.PI) / 180;
    const dist = 26 + ((r * 13 + c * 7 + k * 11) % 15);
    return {
      dx: Math.round(Math.cos(ang) * dist),
      dy: Math.round(Math.sin(ang) * dist) - 6,
      rot: (k * 47 + r * 3) % 180,
      size: 4 + (k % 2),
      color: k % 2 === 0 ? pal.light : pal.mid,
    };
  });
  return (
    <span
      className="pointer-events-none absolute z-20 p-[2px]"
      style={{
        left: `${(c / cols) * 100}%`,
        top: `${(r / rows) * 100}%`,
        width: `${100 / cols}%`,
        height: `${100 / rows}%`,
      }}
      aria-hidden
    >
      {shards.map((s, k) => (
        <span
          key={k}
          className="absolute left-1/2 top-1/2 rounded-[1.5px]"
          style={
            {
              width: s.size,
              height: s.size,
              background: s.color,
              "--dx": `${s.dx}px`,
              "--dy": `${s.dy}px`,
              "--rot": `${s.rot}deg`,
              animation: `gr-shard ${Math.round(dur * 1.15)}ms cubic-bezier(0.17,0.84,0.44,1) ${delay}ms both`,
            } as React.CSSProperties
          }
        />
      ))}
      <span
        className="relative grid h-full w-full place-items-center"
        style={{ animation: `gr-gem-pop ${dur}ms cubic-bezier(0.3,0.6,0.3,1) ${delay}ms both` }}
      >
        <span
          className="absolute inset-[-12%] rounded-full"
          style={{
            background: `radial-gradient(circle, ${pal.light} 0%, ${pal.mid}cc 40%, transparent 72%)`,
            animation: `gr-pop-ring ${Math.round(dur * 1.2)}ms ease-out ${delay}ms both`,
          }}
        />
        <svg
          viewBox="0 0 48 48"
          className="absolute inset-[-24%]"
          style={{ animation: `gr-pop-ring ${Math.round(dur * 1.25)}ms ease-out ${delay}ms both` }}
          aria-hidden
        >
          <polygon points={STAR_POINTS} fill={pal.light} opacity="0.95" />
        </svg>
        <GemSvg c={colourOf(cell.c)} special={cell.s} className="relative h-[92%] w-[92%]" />
      </span>
    </span>
  );
});

/** Special activation drawn over exactly the cells the server cleared. */
const BlastView = memo(function BlastView({
  blast,
  rows,
  cols,
  dur,
  delay,
}: {
  blast: BlastEvent;
  rows: number;
  cols: number;
  dur: number;
  delay: number;
}) {
  const [br, bc] = blast.at;
  const cellW = 100 / cols;
  const cellH = 100 / rows;
  const pal = GEM_COLORS[colourOf(blast.colour ?? 0)];
  const arcDur = Math.max(140, Math.round(dur * 0.7));

  return (
    <span className="pointer-events-none absolute inset-0 z-20 overflow-hidden" aria-hidden>
      {blast.rows?.map((row) => (
        <span
          key={`r${row}`}
          className="absolute rounded-full"
          style={{
            left: 0,
            right: 0,
            top: `${row * cellH + cellH * 0.24}%`,
            height: `${cellH * 0.52}%`,
            background:
              "linear-gradient(90deg, transparent, rgba(255,255,255,0.95) 18%, rgba(255,222,120,0.98) 50%, rgba(255,255,255,0.95) 82%, transparent)",
            boxShadow: "0 0 18px 6px rgba(255,214,120,0.7)",
            animation: `gr-beam-h ${dur}ms cubic-bezier(0.16,0.8,0.3,1) both`,
          }}
        />
      ))}
      {blast.cols?.map((col) => (
        <span
          key={`c${col}`}
          className="absolute rounded-full"
          style={{
            top: 0,
            bottom: 0,
            left: `${col * cellW + cellW * 0.24}%`,
            width: `${cellW * 0.52}%`,
            background:
              "linear-gradient(180deg, transparent, rgba(255,255,255,0.95) 18%, rgba(255,222,120,0.98) 50%, rgba(255,255,255,0.95) 82%, transparent)",
            boxShadow: "0 0 18px 6px rgba(255,214,120,0.7)",
            animation: `gr-beam-v ${dur}ms cubic-bezier(0.16,0.8,0.3,1) both`,
          }}
        />
      ))}

      {blast.radius && blast.kind !== "ball" && (
        <span
          className="absolute rounded-full"
          style={{
            left: `${(bc - blast.radius) * cellW}%`,
            top: `${(br - blast.radius) * cellH}%`,
            width: `${(blast.radius * 2 + 1) * cellW}%`,
            height: `${(blast.radius * 2 + 1) * cellH}%`,
            background:
              "radial-gradient(circle, rgba(255,247,214,0.95) 0%, rgba(251,146,60,0.55) 45%, transparent 70%)",
            border: "2px solid rgba(255,224,130,0.85)",
            animation: `gr-shock ${dur}ms ease-out ${delay}ms both`,
          }}
        />
      )}

      {blast.kind === "ball" && (
        <>
          <span
            className="absolute inset-0"
            style={{
              background: `radial-gradient(circle at ${bc * cellW + cellW / 2}% ${
                br * cellH + cellH / 2
              }%, ${pal.light}66 0%, transparent 62%)`,
              animation: `gr-shock ${dur}ms ease-out ${delay}ms both`,
            }}
          />
          {blast.targets?.slice(0, 16).map(([tr, tc], k) => {
            const x1 = bc * cellW + cellW / 2;
            const y1 = br * cellH + cellH / 2;
            const x2 = tc * cellW + cellW / 2;
            const y2 = tr * cellH + cellH / 2;
            return (
              <svg
                key={k}
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="absolute inset-0 h-full w-full"
                aria-hidden
              >
                <path
                  d={`M${x1} ${y1} Q${(x1 + x2) / 2 + (k % 2 ? 4 : -4)} ${(y1 + y2) / 2 - 4} ${x2} ${y2}`}
                  fill="none"
                  stroke={PRISM_COLORS[k % PRISM_COLORS.length]}
                  strokeWidth={1.4}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                  style={{
                    strokeDasharray: 200,
                    animation: `gr-zap ${arcDur}ms ease-out ${delay + k * 9}ms both`,
                  }}
                />
              </svg>
            );
          })}
        </>
      )}

      {blast.kind === "prop" && blast.from && (
        <>
          <span
            className="absolute z-30 grid place-items-center"
            style={
              {
                left: `${blast.from[1] * cellW}%`,
                top: `${blast.from[0] * cellH}%`,
                width: `${cellW}%`,
                height: `${cellH}%`,
                "--fly-x": `${(bc - blast.from[1]) * 100}%`,
                "--fly-y": `${(br - blast.from[0]) * 100}%`,
                animation: `gr-fly-prop ${Math.max(150, Math.round(dur * 0.8))}ms cubic-bezier(0.3,0.6,0.2,1) both`,
              } as React.CSSProperties
            }
          >
            <span className="h-[86%] w-[86%] rounded-full border border-sky-200/70 bg-sky-100/25 shadow-[0_0_14px_rgba(125,211,252,0.85)]" />
          </span>
          <span
            className="absolute rounded-full"
            style={{
              left: `${(bc - 1) * cellW}%`,
              top: `${(br - 1) * cellH}%`,
              width: `${3 * cellW}%`,
              height: `${3 * cellH}%`,
              background:
                "radial-gradient(circle, rgba(191,232,255,0.9) 0%, rgba(56,189,248,0.42) 48%, transparent 72%)",
              animation: `gr-shock ${dur}ms ease-out ${delay}ms both`,
            }}
          />
        </>
      )}
    </span>
  );
});

/** Isolated clock: only this tiny node ticks, never the 96-cell board. */
function LiveClock({
  deadline,
  sample,
  initialLeft,
  phase,
  token,
  totalMs,
  finished,
}: {
  deadline: number;
  sample: React.RefObject<{ deadline: number; msLeft: number | null; sampledAt: number }>;
  /** Server-computed remainder: the first paint must match SSR byte-for-byte. */
  initialLeft: number;
  phase: Phase;
  token: string;
  totalMs: number;
  finished: boolean;
}) {
  const [remaining, setRemaining] = useState(() => Math.max(0, initialLeft));
  useEffect(() => {
    const read = () => {
      const s = sample.current;
      const drift = s?.msLeft != null ? s.deadline - s.sampledAt - s.msLeft : 0;
      return Math.max(0, deadline - Date.now() - drift);
    };
    const id = setInterval(() => {
      setRemaining((cur) => {
        const left = read();
        return Math.abs(cur - left) >= 100 || left === 0 ? left : cur;
      });
    }, 100);
    return () => clearInterval(id);
    // Re-armed on a new match / overtime transition via `token`.
  }, [deadline, token, sample]);

  const low = remaining <= 10_000;
  const mid = remaining <= 20_000;
  return (
    <div className="gr-board-shell">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider">
          {phase === "overtime" && !finished ? (
            <span className="rounded-full border border-amber-300/60 bg-amber-400/20 px-2 py-0.5 text-amber-200">
              Overtime
            </span>
          ) : (
            <span className="text-zinc-500">{finished ? "Final score" : "Score attack"}</span>
          )}
        </span>
        <span
          className={`font-mono text-sm font-black tabular-nums ${
            low && !finished ? "text-rose-300" : phase === "overtime" ? "text-amber-200" : "text-zinc-200"
          }`}
          aria-label={`${(remaining / 1000).toFixed(1)} seconds remaining`}
        >
          {finished ? "0.0s" : `${(remaining / 1000).toFixed(1)}s`}
        </span>
      </div>
      {!finished && (
        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-800" aria-hidden>
          <div
            className={`h-full rounded-full ${
              phase === "overtime" ? "bg-amber-400" : low ? "bg-rose-500" : mid ? "bg-amber-400" : "bg-emerald-500"
            }`}
            style={{ width: `${Math.max(0, Math.min(100, (remaining / Math.max(1, totalMs)) * 100))}%` }}
          />
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ board */

export function Match3Board({
  view,
  me,
  onAct,
}: {
  view: BoardView;
  me: PlayerView | null;
  onAct: (payload: { from: Coord; to: Coord }) => Promise<ActionResponse | null> | void;
}) {
  const gs = view.gameState;
  const reducedMotion = useReducedMotion();
  const spectator = view.yourSeat === null || view.yourSeat === undefined;
  const mySeat = spectator ? 0 : Number(view.yourSeat ?? gs?.yourSeat ?? 0);
  const oppSeat = mySeat === 0 ? 1 : 0;
  const serverBoard: BoardGrid | null = gs?.board ?? gs?.boards?.[mySeat] ?? null;
  const rows = serverBoard?.length ?? gs?.rows ?? 12;
  const cols = serverBoard?.[0]?.length ?? gs?.cols ?? 8;
  const finished = view.state === "finished" || !!gs?.result;
  const legacyMode = gs?.mode === "target" || (typeof gs?.target === "number" && gs.target > 0);
  const phase: Phase = gs?.phase === "overtime" ? "overtime" : "regulation";
  const hintDelayMs = Math.max(600, Number(gs?.hintDelayMs ?? HINT_DELAY_MS));
  const snapshot = useMemo(() => baseOf(gs, mySeat), [gs, mySeat]);

  /* --------------------------------------------------------- mutable refs */
  const viewRef = useLatest(view);
  const gsRef = useLatest(gs);
  const reducedRef = useLatest(reducedMotion);
  const onActRef = useLatest(onAct);
  const timingsRef = useLatest({
    swapMs: Math.max(60, Number(gs?.swapMs ?? SWAP_ANIMATION_MS)),
    fallPerCellMs: Math.max(12, Number(gs?.fallPerCellMs ?? FALL_PER_CELL_MS)),
    popLeadMs: Math.max(0, Number(gs?.popLeadMs ?? POP_LEAD_MS)),
  });

  const [scene, setScene] = useState<Scene | null>(null);
  /* Drag + grid refs live above the scene effects that close over them. */
  const gridRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    r: number;
    c: number;
    startX: number;
    startY: number;
    swiped: boolean;
  } | null>(null);
  const dragElRef = useRef<HTMLElement | null>(null);

  /** Stable holder so callbacks can re-arm themselves without TDZ cycles. */
  const selfRef = useRef<{ flush: () => void }>({ flush: () => {} });
  const sceneRef = useRef<Scene | null>(null);
  const actedAtRef = useRef(0);
  const lastTokenRef = useRef<number | null>(snapshot.fxSeq);
  const lastEndRef = useRef(0);
  const queueRef = useRef<{ from: Coord; to: Coord }[]>([]);
  const postingRef = useRef(false);
  const endTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const idRef = useRef(0);
  const nextId = () => ++idRef.current;
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const schedule = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timersRef.current.delete(t);
      fn();
    }, ms);
    timersRef.current.add(t);
  }, []);
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of timers) clearTimeout(t);
      timers.clear();
      if (endTimerRef.current) clearTimeout(endTimerRef.current);
    };
  }, []);

  /* ------------------------------------------------------------ scene I/O */
  const endScene = useCallback(() => {
    if (endTimerRef.current) clearTimeout(endTimerRef.current);
    endTimerRef.current = null;
    sceneRef.current = null;
    setScene(null);
  }, []);

  const flushQueue = useCallback(() => {
    if (postingRef.current) return;
    const next = queueRef.current.shift();
    if (!next) return;
    const cur = gsRef.current;
    const seat = Number(viewRef.current.yourSeat ?? cur?.yourSeat ?? 0);
    const snap = baseOf(cur, Number.isFinite(seat) ? seat : 0);
    if (!snap.board?.[next.from[0]]?.[next.from[1]] || !snap.board?.[next.to[0]]?.[next.to[1]]) return;
    postingRef.current = true;
    actedAtRef.current = Date.now();
    void Promise.resolve(onActRef.current(next)).finally(() => {
      postingRef.current = false;
      if (queueRef.current.length) selfRef.current.flush();
    });
  }, []);
  useEffect(() => {
    selfRef.current.flush = flushQueue;
  }, [flushQueue]);

  const mountScene = useCallback(
    (next: Scene) => {
      if (endTimerRef.current) {
        clearTimeout(endTimerRef.current);
        endTimerRef.current = null;
      }
      sceneRef.current = next;
      setScene(next);
      lastEndRef.current = Date.now() + next.endMs;
      endTimerRef.current = setTimeout(() => {
        endTimerRef.current = null;
        sceneRef.current = null;
        setScene(null);
        // Start any tap that arrived while the board was settling.
        if (queueRef.current.length && !postingRef.current) selfRef.current.flush();
      }, next.endMs);
    },
    []
  );

  const buildScene = useCallback(
    (fx: Fx, board: BoardGrid | null, key: string, predicted: boolean): Scene =>
      makeScene({
        key,
        fx,
        board,
        predicted,
        reduced: reducedRef.current,
        swapMs: timingsRef.current.swapMs,
        fallPerCellMs: timingsRef.current.fallPerCellMs,
        popLeadMs: timingsRef.current.popLeadMs,
      }),
    []
  );

  /* ------------------------------------------- instant optimistic playback */
  const play = useCallback(
    (from: Coord, to: Coord): boolean => {
      const cur = gsRef.current;
      const seat = Number(viewRef.current.yourSeat ?? cur?.yourSeat ?? 0);
      const snap = baseOf(cur, Number.isFinite(seat) ? seat : 0);
      if (!snap.board || snap.randState === null) return false;
      let prediction: Match3Prediction | null = null;
      try {
        prediction = predictMatch3Swap(
          {
            ...(cur as Match3PublicView),
            yourSeat: snap.seat,
            board: snap.board,
            randState: snap.randState,
            nextId: snap.nextId,
          } as Match3PublicView,
          from,
          to,
          Date.now()
        );
      } catch {
        return false;
      }
      const fx = prediction?.fx;
      if (!fx) return false;
      const sc = buildScene(fx, prediction.board, `p-${prediction.fxSeq}-${from[0]}${from[1]}`, true);
      mountScene(sc);
      actedAtRef.current = Date.now();
      return true;
    },
    [buildScene, mountScene]
  );

  /* ------------------------------------------------------ snapshot reconcile */
  // A snapshot is only accepted once it has committed our move (or its replay
  // token advanced). Anything fetched before the action is ignored while the
  // scene runs, which removes the forward/back twitch behind fast swipes.
  useEffect(() => {
    const token = snapshot.fxSeq;
    if (token === lastTokenRef.current) return;
    lastTokenRef.current = token;
    if (!actedAtRef.current) return;
    const fx = gs?.fx ?? null;
    if (!fx || !(fx.stages?.length ?? 0)) return;
    if (Number(fx.seat ?? mySeat) !== mySeat) return;
    if (sceneRef.current && fxTokenOf(fx) === sceneRef.current.seq) return;
    // Prediction should already equal server truth; only replay a mismatch.
    if (sceneRef.current?.predicted && sceneRef.current.expectedFp === snapshot.fp) return;
    if (Date.now() - actedAtRef.current > 5000) return;
    mountScene(buildScene(fx, serverBoard, `s-${fxTokenOf(fx)}`, false));
  }, [snapshot, gs?.fx, gs?.fxSeq, mySeat, serverBoard, mountScene, buildScene]);

  // Safety net: if the authoritative board diverges from a prediction (e.g. the
  // move was refused because the clock expired), snap straight to the truth.
  useEffect(() => {
    const sc = sceneRef.current;
    if (!sc?.predicted || !snapshot.fp) return;
    if (snapshot.fp === sc.expectedFp) return;
    const t = setTimeout(() => {
      if (sceneRef.current === sc && snapshot.fp !== sc.expectedFp && Date.now() > actedAtRef.current + Math.max(700, sc.endMs + 400)) {
        endScene();
      }
    }, 750);
    return () => clearTimeout(t);
  }, [snapshot.fp, endScene]);

  /* -------------------------------------------------------------- scoring */
  const [floatMy, setFloatMy] = useState<FloatScore | null>(null);
  const [floatOpp, setFloatOpp] = useState<FloatScore | null>(null);
  const prevScoresRef = useRef<{ match: number | undefined; scores: [number, number] } | null>(null);
  const lastOppSfxAtRef = useRef(0);
  useEffect(() => {
    const cur: [number, number] = [snapshot.scores[0], snapshot.scores[1]];
    const prev = prevScoresRef.current;
    prevScoresRef.current = { match: gs?.startedAt, scores: cur };
    if (!prev || prev.match !== gs?.startedAt) return;
    const dMy = cur[mySeat] - prev.scores[mySeat];
    const dOpp = cur[oppSeat] - prev.scores[oppSeat];
    if (dOpp > 0) {
      // Throttle: in practice the bot scores on nearly every poll — a sound
      // per move feels like the game is playing itself non-stop. Silent in
      // practice entirely; the scoreboard floater is enough.
      if (dOpp >= 180 && !view.isPractice && Date.now() - lastOppSfxAtRef.current > 2500) {
        lastOppSfxAtRef.current = Date.now();
        sfx.opponentScore();
      }
      setFloatOpp({ id: nextId(), n: dOpp });
      const id = idRef.current;
      schedule(() => setFloatOpp((f) => (f?.id === id ? null : f)), 1100);
    }
    if (dMy > 0) {
      setFloatMy({ id: nextId(), n: dMy });
      const id = idRef.current;
      schedule(() => setFloatMy((f) => (f?.id === id ? null : f)), 1100);
    }
  }, [snapshot.scores, gs?.startedAt, mySeat, oppSeat, schedule]);

  /* ----------------------------------------------------- overtime notice */
  const [banner, setBanner] = useState<{ id: number; text: string } | null>(null);
  const prevPhaseRef = useRef<{ match: number | undefined; phase: string } | null>(null);
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = { match: gs?.startedAt, phase };
    if (phase !== "overtime" || !prev || prev.match !== gs?.startedAt || prev.phase === "overtime") return;
    sfx.suddenDeath();
    const id = nextId();
    setBanner({ id, text: `OVERTIME · +${gs?.overtimeSeconds ?? 15}s — BREAK THE TIE!` });
    schedule(() => setBanner((b) => (b?.id === id ? null : b)), 2600);
  }, [phase, gs?.startedAt, gs?.overtimeSeconds, schedule]);

  // Clock drift sample: refreshed after each poll, read by the tiny clock.
  const clockSampleRef = useRef<{ deadline: number; msLeft: number | null; sampledAt: number }>({
    deadline: 0,
    msLeft: null,
    sampledAt: 0,
  });
  useEffect(() => {
    clockSampleRef.current = {
      deadline: Number(gs?.deadline ?? 0),
      msLeft: typeof gs?.msLeft === "number" ? gs.msLeft : null,
      sampledAt: Date.now(),
    };
  }, [gs?.deadline, gs?.msLeft]);

  /* ----------------------------------------------------------- idle hints */
  const [hint, setHint] = useState<{ cells: Coord[]; id: number } | null>(null);
  const [idleReset, setIdleReset] = useState(0);
  const hintIndexRef = useRef(0);
  const pokeIdle = useCallback(() => {
    setHint(null);
    setIdleReset((n) => n + 1);
  }, []);
  const [selected, setSelected] = useState<Coord | null>(null);
  const selectedRef = useLatest(selected);
  const hintsActive = !!serverBoard && !finished && !spectator && view.state === "playing" && !scene && !selected;
  const boardKey = serverBoard
    ? serverBoard.map((row) => row.map((c) => (c ? `${c.id ?? ""}:${c.c}:${c.s ?? ""}` : "_")).join(",")).join("|")
    : "";

  // Polls hand us a freshly parsed board array every second; reading it from a
  // ref keeps the timer armed for the full 2s instead of restarting per poll.
  const boardRef = useLatest(serverBoard);
  useEffect(() => {
    if (!hintsActive) return;
    let rotate: ReturnType<typeof setInterval> | null = null;
    const showHint = () => {
      const current = boardRef.current;
      if (!current) return;
      const swaps = findValidSwaps(current);
      if (!swaps.length) return;
      const pick = swaps[hintIndexRef.current++ % swaps.length];
      setHint({ cells: pick.cells, id: nextId() });
    };
    const first = setTimeout(() => {
      showHint();
      rotate = setInterval(showHint, hintDelayMs);
    }, hintDelayMs);
    return () => {
      clearTimeout(first);
      if (rotate) clearInterval(rotate);
    };
  }, [hintsActive, boardKey, idleReset, hintDelayMs, boardRef]);
  const hintSet = useMemo(
    () => new Set((hintsActive ? hint?.cells ?? [] : []).map(([r, c]) => `${r}-${c}`)),
    [hint, hintsActive]
  );

  /* -------------------------------------------------------------- actions */
  const [bounce, setBounce] = useState<{ a: Coord; b: Coord; id: number } | null>(null);
  /** Tray impact kick via WAAPI: no reflow, no remount, restartable. */
  const trayRef = useRef<HTMLDivElement | null>(null);
  const kick = useCallback((px: number) => {
    const el = trayRef.current;
    if (!el || px <= 0 || reducedRef.current || typeof el.animate !== "function") return;
    el.animate(
      [
        { transform: "translate3d(0,0,0)" },
        { transform: `translate3d(${-px}px,${px * 0.6}px,0)` },
        { transform: `translate3d(${px}px,${-px * 0.5}px,0)` },
        { transform: `translate3d(${-px * 0.45}px,0,0)` },
        { transform: "translate3d(0,0,0)" },
      ],
      { duration: 230, easing: "cubic-bezier(0.3,0.7,0.3,1)" }
    );
  }, []);

  const submitSwap = useCallback(
    (a: Coord, b: Coord) => {
      if (finished || spectator) return;
      setSelected(null);
      setHint(null);
      unlockSound();
      const cur = gsRef.current;
      const seat = Number(viewRef.current.yourSeat ?? cur?.yourSeat ?? 0);
      const snap = baseOf(cur, Number.isFinite(seat) ? seat : 0);
      if (!snap.board || !isLegalSwap(snap.board, a, b)) {
        sfx.swapBack();
        const id = nextId();
        setBounce({ a, b, id });
        schedule(() => setBounce((cur2) => (cur2?.id === id ? null : cur2)), 280);
        return;
      }
      sfx.swap();
      const started = play(a, b);
      if (!started) sfx.tap();
      // Sound + tray kick for the effects actually in this move.
      const sc = sceneRef.current;
      if (sc) {
        const blasts = sc.steps.flatMap((s2) => s2.blasts ?? []);
        if (blasts.some((x) => x.kind === "row" || x.kind === "col")) sfx.rocket();
        if (blasts.some((x) => x.kind === "bomb")) sfx.bomb();
        if (blasts.some((x) => x.kind === "ball")) sfx.prism();
        if (blasts.some((x) => x.kind === "prop")) sfx.propeller();
        if (sc.steps.some((s2) => s2.specialCreated)) sfx.special();
        if (sc.reshuffled) sfx.shuffle();
        sfx.pop(Math.min(7, Math.max(0, sc.steps.length - 1)));
        const heavy = blasts.find((x) => x.kind === "bomb");
        const medium = blasts.find((x) => x.kind === "ball" || x.kind === "row" || x.kind === "col");
        kick(heavy ? 6 : medium ? 4 : sc.steps.length >= 3 ? 3 : 0);
      }
      queueRef.current.push({ from: a, to: b });
      flushQueue();
    },
    [finished, spectator, play, flushQueue, schedule, kick]
  );

  const handleTap = useCallback(
    (r: number, c: number) => {
      if (!serverBoard?.[r]?.[c] || finished || spectator) return;
      pokeIdle();
      const cur = selectedRef.current;
      if (!cur) {
        sfx.select();
        setSelected([r, c]);
        return;
      }
      if (cur[0] === r && cur[1] === c) {
        sfx.tap();
        setSelected(null);
        return;
      }
      if (Math.abs(cur[0] - r) + Math.abs(cur[1] - c) === 1) {
        submitSwap(cur, [r, c]);
        return;
      }
      sfx.select();
      setSelected([r, c]);
    },
    [serverBoard, finished, spectator, pokeIdle, submitSwap]
  );

  /* Pointer input: swipe (direct manipulation) + tap-tap. */
  const cellFromPoint = useCallback(
    (clientX: number, clientY: number): Coord | null => {
      const el = gridRef.current;
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const innerW = rect.width - 8;
      const innerH = rect.height - 8;
      if (innerW <= 0 || innerH <= 0) return null;
      const c = Math.floor(((clientX - rect.left - 4) / innerW) * cols);
      const r = Math.floor(((clientY - rect.top - 4) / innerH) * rows);
      if (r < 0 || c < 0 || r >= rows || c >= cols) return null;
      return [r, c];
    },
    [rows, cols]
  );

  const clearDragVars = useCallback(() => {
    dragElRef.current?.style.removeProperty("--drag-x");
    dragElRef.current?.style.removeProperty("--drag-y");
    dragElRef.current?.classList.remove("gr-drag-piece");
    gridRef.current?.style.removeProperty("--drag-x");
    gridRef.current?.style.removeProperty("--drag-y");
    gridRef.current?.querySelectorAll<HTMLElement>(".gr-drag-neighbour").forEach((n) => n.classList.remove("gr-drag-neighbour"));
    dragElRef.current = null;
  }, []);

  function onGridPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    unlockSound();
    pokeIdle();
    if (e.button !== 0 || finished || spectator || scene) return;
    const cell = cellFromPoint(e.clientX, e.clientY);
    if (!cell || !serverBoard?.[cell[0]]?.[cell[1]]) return;
    dragRef.current = {
      pointerId: e.pointerId,
      r: cell[0],
      c: cell[1],
      startX: e.clientX,
      startY: e.clientY,
      swiped: false,
    };
    const pressed = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-cell]") ?? null;
    dragElRef.current =
      pressed && pressed.dataset.cell === `${cell[0]}-${cell[1]}`
        ? pressed
        : e.currentTarget.querySelector<HTMLElement>(`[data-cell="${cell[0]}-${cell[1]}"]`);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capture unsupported — tap-tap still works */
    }
  }

  function onGridPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId || d.swiped) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const grid = gridRef.current;
    const el = dragElRef.current;
    const rect = grid?.getBoundingClientRect();
    const cellPx = rect ? Math.min((rect.width - 8) / cols, (rect.height - 8) / rows) : 32;
    if (grid && el) {
      // Direct manipulation: two CSS vars per move, zero React renders.
      el.style.setProperty("--drag-x", `${dx}px`);
      el.style.setProperty("--drag-y", `${dy}px`);
      grid.style.setProperty("--drag-x", `${dx}px`);
      grid.style.setProperty("--drag-y", `${dy}px`);
      el.classList.add("gr-drag-piece");
      const horizontal = Math.abs(dx) >= Math.abs(dy);
      const nr = d.r + (horizontal ? 0 : dy > 0 ? 1 : -1);
      const nc = d.c + (horizontal ? (dx > 0 ? 1 : -1) : 0);
      grid.querySelectorAll<HTMLElement>(".gr-drag-neighbour").forEach((n) => {
        if (n.dataset.cell !== `${nr}-${nc}`) n.classList.remove("gr-drag-neighbour");
      });
      if (nr >= 0 && nc >= 0 && nr < rows && nc < cols) {
        grid.querySelector<HTMLElement>(`[data-cell="${nr}-${nc}"]`)?.classList.add("gr-drag-neighbour");
      }
    }
    // Commit at ~a third of a tile: the gem visibly tracks the finger first,
    // then the swap snap takes over from the exact drag offset (no jump).
    const threshold = Math.max(10, cellPx * 0.34);
    if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;
    d.swiped = true;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const nr = d.r + (horizontal ? 0 : dy > 0 ? 1 : -1);
    const nc = d.c + (horizontal ? (dx > 0 ? 1 : -1) : 0);
    clearDragVars();
    if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) {
      setSelected([d.r, d.c]);
      return;
    }
    submitSwap([d.r, d.c], [nr, nc]);
  }

  function onGridPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    clearDragVars();
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    if (d.swiped) return;
    const cell = cellFromPoint(e.clientX, e.clientY);
    if (cell && cell[0] === d.r && cell[1] === d.c) handleTap(d.r, d.c);
  }

  const onCellKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLButtonElement>, r: number, c: number) => {
      pokeIdle();
      const deltas: Record<string, Coord> = {
        ArrowUp: [-1, 0],
        ArrowDown: [1, 0],
        ArrowLeft: [0, -1],
        ArrowRight: [0, 1],
      };
      const delta = deltas[e.key];
      if (!delta) return;
      e.preventDefault();
      const cur = selectedRef.current;
      if (e.altKey && cur) {
        const nr = cur[0] + delta[0];
        const nc = cur[1] + delta[1];
        if (nr >= 0 && nc >= 0 && nr < rows && nc < cols) submitSwap(cur, [nr, nc]);
        return;
      }
      const nr = Math.min(rows - 1, Math.max(0, r + delta[0]));
      const nc = Math.min(cols - 1, Math.max(0, c + delta[1]));
      gridRef.current?.querySelector<HTMLButtonElement>(`[data-cell="${nr}-${nc}"]`)?.focus();
    },
    [pokeIdle, submitSwap, rows, cols]
  );

  if (!gs || !serverBoard) {
    return <p className="py-10 text-center text-sm text-zinc-500">Loading board…</p>;
  }

  /* --------------------------------------------------------------- render */
  // While a scene runs we paint its settled board (so travel/fall offsets line
  // up with final cells); the moment it ends we hand back to server truth.
  const shown: BoardGrid = serverBoard;
  const players = (seat: number) => view.players?.find((p) => Number(p.seat) === seat);
  const myPlayer = players(mySeat) ?? me;
  const oppPlayer = players(oppSeat);
  const totalMs = Math.max(1, Number(gs.phaseDurationMs ?? 1));
  const bounceFor = (r: number, c: number) => {
    if (!bounce) return null;
    const { a, b } = bounce;
    if (a[0] === r && a[1] === c) return { x: (b[1] - a[1]) * 100, y: (b[0] - a[0]) * 100 };
    if (b[0] === r && b[1] === c) return { x: (a[1] - b[1]) * 100, y: (a[0] - b[0]) * 100 };
    return null;
  };
  const co = scene ? calloutFor(scene.combo, scene.steps[scene.steps.length - 1], scene.steps.length) : null;

  const cells: React.ReactNode[] = [];
  for (let r = 0; r < shown.length; r++) {
    const row = shown[r] ?? [];
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (!cell) continue;
      const key = `${r}-${c}`;
      const isFrom = !!scene && scene.from[0] === r && scene.from[1] === c;
      const isTo = !!scene && scene.to[0] === r && scene.to[1] === c;
      const travel =
        scene && (isFrom || isTo)
          ? {
              ms: scene.travelMs,
              x: ((isFrom ? scene.to : scene.from)[1] - c) * 100,
              y: ((isFrom ? scene.to : scene.from)[0] - r) * 100,
            }
          : null;
      const fallDur = scene?.fallDurs.get(key);
      const fallStart = scene?.fallStarts.get(key);
      const fallDist = scene?.fallDists.get(key);
      cells.push(
        <CellView
          key={key}
          r={r}
          c={c}
          cell={cell}
          selected={!scene && selected?.[0] === r && selected?.[1] === c}
          hinted={hintSet.has(key)}
          clickable={!finished && !spectator}
          travel={travel}
          bounce={bounceFor(r, c)}
          fallStart={fallStart}
          fallDur={fallDur}
          fallDist={fallDist}
          onTap={handleTap}
          onKey={onCellKeyDown}
        />
      );
    }
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <GemDefs />
      <div className="gr-board-shell grid grid-cols-2 gap-2">
        <ScoreCard
          label={spectator ? myPlayer?.name ?? "Player 1" : "You"}
          sublabel={spectator ? undefined : myPlayer?.name}
          avatarKey={myPlayer?.avatarKey}
          userId={myPlayer?.userId}
          score={snapshot.scores[mySeat]}
          otherScore={snapshot.scores[oppSeat]}
          highlight={snapshot.scores[mySeat] > snapshot.scores[oppSeat]}
          isYou={!spectator}
          float={floatMy}
          metres={legacyMode ? snapshot.meters[mySeat] : undefined}
          target={legacyMode ? gs?.target ?? 40 : undefined}
        />
        <ScoreCard
          label={oppPlayer?.name ?? "Opponent"}
          sublabel={view.isPractice ? "House bot" : undefined}
          avatarKey={oppPlayer?.avatarKey}
          userId={oppPlayer?.userId}
          score={snapshot.scores[oppSeat]}
          otherScore={snapshot.scores[mySeat]}
          highlight={snapshot.scores[oppSeat] > snapshot.scores[mySeat]}
          float={floatOpp}
          metres={legacyMode ? snapshot.meters[oppSeat] : undefined}
          target={legacyMode ? gs?.target ?? 40 : undefined}
        />
      </div>

      <LiveClock
        deadline={Number(gs.deadline ?? 0)}
        sample={clockSampleRef}
        initialLeft={Math.max(0, Number(gs.msLeft ?? 0))}
        phase={phase}
        token={`${gs.startedAt}:${phase}`}
        totalMs={totalMs}
        finished={finished}
      />

      <div
        className="gr-board-shell relative"
        style={{
          // Phones and desktop share one rule: use the full column width and let
          // the 8:12 aspect ratio pick the tallest board that still fits the
          // viewport (the tray is the only thing under the compact HUD).
          width: "100%",
        }}
      >
        {banner && (
          <div
            key={banner.id}
            role="status"
            className="pointer-events-none absolute -top-2 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border border-amber-300/70 bg-amber-400 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-zinc-950 shadow-lg"
          >
            {banner.text}
          </div>
        )}

        <div
          className="rounded-[22px] p-[6px] sm:p-[7px]"
          style={{
            background:
              phase === "overtime" && !finished
                ? "linear-gradient(160deg,#fcd34d,#b45309 48%,#451a03)"
                : "linear-gradient(160deg,#56748f,#33506f 55%,#243a52)",
            boxShadow:
              "inset 0 2px 3px rgba(255,255,255,0.35), inset 0 -3px 6px rgba(0,0,0,0.3), 0 24px 44px -12px rgba(0,0,0,0.7)",
          }}
        >
          <div ref={trayRef} style={{ willChange: "transform" }}>
            <div
              ref={gridRef}
              role="group"
              aria-label={`Gem Rush board, ${rows} rows by ${cols} columns. Swipe a gem into a neighbour or tap two neighbours to swap.`}
              onPointerDown={onGridPointerDown}
              onPointerMove={onGridPointerMove}
              onPointerUp={onGridPointerUp}
              onPointerCancel={() => {
                dragRef.current = null;
                clearDragVars();
              }}
              className="relative grid w-full select-none overflow-hidden rounded-[15px] p-[4px] touch-none"
              style={{
                gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
                gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
                aspectRatio: `${cols} / ${rows}`,
                backgroundColor: "#2c4a6b",
                backgroundImage:
                  "radial-gradient(130% 100% at 50% 0%, rgba(255,255,255,0.16), transparent 55%), linear-gradient(180deg,#406d9c,#33597f 60%,#29496b)",
                boxShadow: "inset 0 2px 10px rgba(0,0,0,0.28), 0 0 0 2px rgba(140,190,240,0.30), 0 18px 40px -18px rgba(0,0,0,0.8)",
              }}
            >
              {cells}

              {scene?.steps.map((step, w) =>
                (step.popped ?? []).map(({ at: [pr, pc], c: ptc, s }) =>
                  pr < rows && pc < cols ? (
                    <PopView
                      key={`p-${scene.key}-${w}-${pr}-${pc}`}
                      cell={{ c: ptc, s }}
                      r={pr}
                      c={pc}
                      rows={rows}
                      cols={cols}
                      delay={Math.max(scene.travelMs, (scene.waveStarts[w] ?? scene.travelMs + scene.popLeadMs + w * scene.waveMs) - scene.clearDur)}
                      dur={scene.clearDur}
                    />
                  ) : null
                )
              )}

              {scene?.steps.map((step, w) =>
                (step.blasts ?? []).map((blast, i) => (
                  <BlastView
                    key={`b-${scene.key}-${w}-${i}`}
                    blast={blast}
                    rows={rows}
                    cols={cols}
                    dur={scene.blastMs}
                    delay={Math.max(scene.travelMs, (scene.waveStarts[w] ?? scene.travelMs + w * scene.waveMs) - scene.clearDur)}
                  />
                ))
              )}

              {scene?.steps.map((step, w) => (
                <span
                  key={`g-${scene.key}-${w}`}
                  className="pointer-events-none absolute left-1/2 z-30 whitespace-nowrap font-mono text-sm font-black text-[#2EC5FF]"
                  style={{
                    top: `${32 + w * 5}%`,
                    textShadow: "0 2px 6px rgba(0,0,0,0.95)",
                    animation: `gr-score-pop 640ms ease-out ${Math.max(scene.travelMs, (scene.waveStarts[w] ?? scene.travelMs + scene.popLeadMs + w * scene.waveMs) - scene.clearDur)}ms both`,
                  }}
                  aria-hidden
                >
                  +{fmt(step.gained)}
                </span>
              ))}

              {co && scene && (
                <span
                  key={`c-${scene.key}`}
                  className="pointer-events-none absolute left-1/2 top-1/2 z-30 whitespace-nowrap text-center"
                  style={{
                    animation: `gr-callout 860ms ease-out ${scene.travelMs + scene.steps.length * scene.waveMs}ms both`,
                  }}
                  aria-hidden
                >
                  <span
                    className={`block font-display text-2xl font-black uppercase tracking-wide sm:text-3xl ${TONES[co.tone]}`}
                    style={{ textShadow: "0 2px 0 rgba(0,0,0,0.85), 0 0 18px rgba(0,0,0,0.9)" }}
                  >
                    {co.title}
                  </span>
                  <span
                    className="mt-0.5 block font-mono text-xs font-black text-white sm:text-sm"
                    style={{ textShadow: "0 1px 4px rgba(0,0,0,0.95)" }}
                  >
                    {co.sub}
                  </span>
                </span>
              )}

              {scene?.reshuffled && (
                <span
                  className="pointer-events-none absolute inset-0 z-30 grid place-items-center bg-[#0b1020]/45"
                  style={{ animation: `gr-callout 900ms ease-out ${scene.travelMs}ms both` }}
                  aria-hidden
                >
                  <span className="animate-reshuffle font-display text-lg font-black uppercase tracking-wider text-sky-200 drop-shadow-lg">
                    No moves — reshuffled
                  </span>
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="gr-board-shell space-y-1.5 lg:space-y-2">
        <p className="text-center text-[11px] leading-snug text-zinc-400 sm:text-xs">
          {spectator
            ? "Spectating — live scores update as each player settles a move."
            : finished
              ? "Match complete."
              : legacyMode
                ? `Swipe or tap neighbours to swap. Collect ${gs.target} × ${
                    GEM_NAMES[colourOf(gs.targetColour ?? 0)]
                  } first to win.`
                : "Swipe a gem into a neighbour (or tap two). Highest score at 0:00 wins · exact tie → one 15s overtime."}
        </p>
        <details className="rounded-[8px] border border-zinc-800 bg-zinc-950/60 px-3 py-1.5 text-[11px] leading-relaxed text-zinc-400">
          <summary className="cursor-pointer select-none font-bold text-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]">
            Scoring, specials &amp; combos
          </summary>
          <ul className="mt-2 space-y-1">
            <li>
              <span className="font-semibold text-zinc-200">Scoring:</span> (gems cleared − 2) × 60 pts per step,
              plus <span className="text-emerald-300">+1,000 pts</span> for every cascade step after the first.
            </li>
            <li>
              <span className="font-semibold text-zinc-200">Create on your swap:</span> 4 in a line → Rocket
              (row/column) · L/T → TNT (3×3) · 5 in a line → Light Ball · 2×2 square → Propeller (seeks the densest
              3×3 colour cluster).
            </li>
            <li>
              <span className="font-semibold text-zinc-200">Direct swaps:</span> Light Ball + any gem wipes its
              colour · Light Ball + special turns that whole colour into that special · Light Ball + Light Ball
              clears the board.
            </li>
            <li>
              <span className="font-semibold text-zinc-200">Special + special:</span> Rocket + Rocket = cross ·
              Rocket + TNT = 3×3 rows/columns · TNT + TNT = 5×5 · Propeller carries its partner to the densest
              cluster.
            </li>
            <li className="text-zinc-500">Stuck for 2s? A legal move gently blinks until you touch the board.</li>
          </ul>
        </details>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ score card */

function ScoreCard({
  label,
  sublabel,
  avatarKey,
  userId,
  score,
  otherScore,
  highlight,
  isYou,
  float,
  metres,
  target,
}: {
  label: string;
  sublabel?: string;
  avatarKey?: string | null;
  userId?: number | string | null;
  score: number;
  otherScore: number;
  highlight?: boolean;
  isYou?: boolean;
  float?: FloatScore | null;
  metres?: number;
  target?: number;
}) {
  const denom = Math.max(1, score, otherScore);
  const ahead = score - otherScore;
  return (
    <div
      className={`relative rounded-[8px] border px-2.5 py-2 ${
        highlight ? "border-[#2EC5FF]/60 bg-[#2EC5FF]/[0.06]" : "border-zinc-800 bg-zinc-900/50"
      }`}
    >
      {float && (
        <span
          key={float.id}
          className="animate-float pointer-events-none absolute -top-3 right-1.5 z-10 rounded-full bg-[#2EC5FF] px-2 py-0.5 text-[11px] font-black text-[#171821] shadow-lg"
        >
          +{fmt(float.n)}
        </span>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <PlayerAvatar avatarKey={avatarKey} userId={userId} label={`${label} avatar`} size={22} />
          <span className="min-w-0">
            <span className="block truncate text-[10px] font-black uppercase tracking-wider text-zinc-400">
              {isYou && sublabel ? `You · ${sublabel}` : label}
            </span>
            {isYou && sublabel ? null : sublabel ? (
              <span className="block truncate text-[9px] uppercase tracking-wider text-zinc-600">{sublabel}</span>
            ) : null}
          </span>
        </span>
        <span className="shrink-0 font-mono text-[10px] font-bold tabular-nums text-zinc-500">
          {ahead === 0 ? "tied" : ahead > 0 ? `+${fmt(ahead)}` : `−${fmt(Math.abs(ahead))}`}
        </span>
      </div>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="font-mono text-xl font-black tabular-nums text-white sm:text-2xl">{fmt(score)}</span>
        {typeof metres === "number" && typeof target === "number" && (
          <span className="font-mono text-[10px] font-bold tabular-nums text-zinc-500">
            {metres}/{target}
          </span>
        )}
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-800" aria-hidden>
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${
            typeof metres === "number" ? "bg-amber-400" : isYou ? "bg-[#2EC5FF]" : "bg-sky-400"
          }`}
          style={{
            width: `${
              typeof metres === "number" && typeof target === "number"
                ? Math.min(100, (metres / Math.max(1, target)) * 100)
                : Math.max(score > 0 ? 6 : 0, Math.min(100, (score / denom) * 100))
            }%`,
          }}
        />
      </div>
    </div>
  );
}
