"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCountdown } from "./useCountdown";
import { sfx, unlockSound } from "./sound";
import { GemSvg, GEM_NAMES } from "./pieces";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import {
  findValidSwaps,
  isLegalSwap,
  type CascadeStepInfo,
  type Cell,
  type Coord,
  type Match3Fx,
} from "@/lib/games/match3";

const TILE_A = "#3b4364"; // obsidian arena — jewels read brighter against it
const TILE_B = "#333b59";

const SHARD_DIRS = [
  [-16, -18],
  [16, -16],
  [-14, 14],
  [14, 16],
] as const;

const SPECIAL_NAMES: Record<string, string> = {
  row: "Row Rocket",
  col: "Column Rocket",
  bomb: "TNT",
  ball: "Light Ball",
  prop: "Propeller",
};

type BoardGrid = (Cell | null)[][];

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

function fxTokenOf(fx: Match3Fx | null | undefined): string | number | null {
  if (!fx) return null;
  return typeof fx.seq === "number" ? fx.seq : fx.at;
}

interface FallMove {
  fromR: number;
  fromC: number;
  dist: number;
  durMs: number;
}

/**
 * Match surviving tiles between a clear stage (pre-gravity, nulls at holes) and
 * the following settled stage by stable tile `id`. Fresh ceiling spawns start as
 * a contiguous stack above row 0, so every gem in an affected column glides down
 * together without overlap — timed by column drop distance (reference 0.05s/cell).
 */
function computeFallPlan(prev: BoardGrid | null, cur: BoardGrid, fallPerCellMs: number) {
  const rows = cur.length;
  const cols = cur[0]?.length ?? 0;
  const moves = new Map<string, FallMove>();
  if (!prev || !rows || !cols) return { moves, maxMs: 0 };

  const prevPos = new Map<number, Coord>();
  let hasIds = false;
  for (let r = 0; r < prev.length; r++) {
    for (let c = 0; c < (prev[r]?.length ?? 0); c++) {
      const cell = prev[r][c];
      if (cell && typeof cell.id === "number") {
        prevPos.set(cell.id, [r, c]);
        hasIds = true;
      }
    }
  }
  if (!hasIds) return { moves, maxMs: 0 };

  const spawnCount = new Array<number>(cols).fill(0);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = cur[r][c];
      if (cell && (typeof cell.id !== "number" || !prevPos.has(cell.id))) spawnCount[c]++;
    }
  }

  const colMaxDist = new Array<number>(cols).fill(0);
  const raw: { key: string; col: number; fromR: number; fromC: number; dist: number }[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cell = cur[r][c];
      if (!cell) continue;
      const pp = typeof cell.id === "number" ? prevPos.get(cell.id) : undefined;
      const fromR = pp ? pp[0] : r - spawnCount[c];
      const fromC = pp ? pp[1] : c;
      const dist = Math.abs(r - fromR) + Math.abs(c - fromC);
      if (dist > colMaxDist[c]) colMaxDist[c] = dist;
      raw.push({ key: `${r}-${c}`, col: c, fromR, fromC, dist });
    }
  }

  const colDur = colMaxDist.map((d) => (d > 0 ? Math.min(420, Math.max(85, d * fallPerCellMs)) : 0));
  let maxMs = 0;
  for (const d of colDur) if (d > maxMs) maxMs = d;
  for (const m of raw) {
    if (m.dist <= 0) continue;
    moves.set(m.key, { fromR: m.fromR, fromC: m.fromC, dist: m.dist, durMs: colDur[m.col] });
  }
  return { moves, maxMs };
}

function calloutFor(
  step: CascadeStepInfo | undefined,
  combo: string | null,
  isFirst: boolean
): { title: string; sub: string; tone: "combo" | "cascade" | "big" } | null {
  if (!step) return null;
  const sub = `+${step.gained.toLocaleString()} pts`;
  if (isFirst && combo) return { title: `${combo}!`, sub, tone: "combo" };
  if (step.chain >= 2) {
    return {
      title: `${step.chain >= 4 ? "MEGA " : ""}CASCADE ×${step.chain}`,
      sub: `+1,000 chain · +${step.gained.toLocaleString()}`,
      tone: "cascade",
    };
  }
  if (step.cleared >= 10) {
    return { title: step.cleared >= 18 ? "GEM STORM!" : "BIG BLAST!", sub, tone: "big" };
  }
  return null;
}

interface PlayerView {
  userId?: number | string;
  seat?: number;
  name?: string;
  avatarKey?: string | null;
}

interface Match3ClientState {
  board?: BoardGrid;
  boards?: [BoardGrid, BoardGrid];
  rows?: number;
  cols?: number;
  scores?: [number, number];
  meters?: [number, number];
  mode?: "score" | "target";
  target?: number | null;
  targetColour?: number | null;
  phase?: "regulation" | "overtime";
  phaseDurationMs?: number;
  overtimeSeconds?: number;
  msLeft?: number;
  startedAt?: number;
  deadline?: number;
  result?: unknown;
  fx?: Match3Fx | null;
  swapMs?: number;
  hintDelayMs?: number;
  fallPerCellMs?: number;
  yourSeat?: number;
}

interface Match3BoardView {
  state?: string;
  yourSeat?: number | null;
  isPractice?: boolean;
  players?: PlayerView[];
  gameState?: Match3ClientState | null;
}

interface ActionResponse {
  ok?: boolean;
}

interface PlaybackState {
  startedAt: number | null;
  consumed: string | number | null;
  replay: { fx: Match3Fx; i: number } | null;
}

export function Match3Board({
  view,
  me,
  onAct,
  busy,
}: {
  view: Match3BoardView;
  me: PlayerView | null;
  onAct: (payload: { from: Coord; to: Coord }) => Promise<ActionResponse | null> | void;
  busy: boolean;
}) {
  const gs = view.gameState;
  const reducedMotion = useReducedMotion();

  const spectator = view.yourSeat === null || view.yourSeat === undefined;
  const mySeat: number = spectator ? 0 : Number(view.yourSeat ?? gs?.yourSeat ?? 0);
  const oppSeat = mySeat === 0 ? 1 : 0;
  const board: BoardGrid | null = gs?.board ?? gs?.boards?.[mySeat] ?? null;
  const rows = board?.length ?? gs?.rows ?? 12;
  const cols = board?.[0]?.length ?? gs?.cols ?? 8;
  const finished = view.state === "finished" || !!gs?.result;
  const legacyMode = gs?.mode === "target" || (typeof gs?.target === "number" && gs.target > 0);
  const phase: "regulation" | "overtime" = gs?.phase === "overtime" ? "overtime" : "regulation";
  const swapMs = Math.max(90, Number(gs?.swapMs ?? 180));
  const hintDelayMs = Math.max(500, Number(gs?.hintDelayMs ?? 2000));
  const fallPerCellMs = Math.max(15, Number(gs?.fallPerCellMs ?? 45));

  // Re-bases on a new match AND on the regulation -> overtime transition.
  const clockToken = `${gs?.startedAt ?? 0}:${phase}`;
  const remaining = useCountdown(gs?.msLeft, clockToken);

  const [selected, setSelected] = useState<Coord | null>(null);
  const [bounce, setBounce] = useState<{ a: Coord; b: Coord; id: number } | null>(null);
  const [swapAnim, setSwapAnim] = useState<{ a: Coord; b: Coord; id: number } | null>(null);
  const [playback, setPlayback] = useState<PlaybackState>(() => ({
    startedAt: gs?.startedAt ?? null,
    consumed: fxTokenOf(gs?.fx),
    replay: null,
  }));
  const [hint, setHint] = useState<{ cells: Coord[]; id: number } | null>(null);
  const [idleReset, setIdleReset] = useState(0);
  const [callout, setCallout] = useState<{ id: number; title: string; sub: string; tone: string } | null>(null);
  const [banner, setBanner] = useState<{ id: number; text: string; tone: "ot" | "shuffle" } | null>(null);
  const [shake, setShake] = useState(false);
  const [flashAt, setFlashAt] = useState(0);
  const [floatMy, setFloatMy] = useState<{ id: number; n: number } | null>(null);
  const [floatOpp, setFloatOpp] = useState<{ id: number; n: number } | null>(null);

  const gridRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    r: number;
    c: number;
    startX: number;
    startY: number;
    swiped: boolean;
  } | null>(null);
  const idRef = useRef(1);
  const nextId = () => ++idRef.current;
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const schedule = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timersRef.current.delete(t);
      fn();
    }, ms);
    timersRef.current.add(t);
    return t;
  }, []);
  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const t of timers) clearTimeout(t);
      timers.clear();
    };
  }, []);

  const prevScoresRef = useRef<{ match: number | undefined; scores: [number, number] } | null>(null);
  const prevPhaseRef = useRef<{ match: number | undefined; phase: string } | null>(null);
  const hintIndexRef = useRef(0);

  /* -------------------------------------------- match reset & FX launch  */
  // Guarded render-phase state adjustment (runs before paint, no effect cascade):
  // - A new `startedAt` resets transient UI and skips FX recorded before mount.
  // - A fresh FX token starts replaying as soon as any swap tween has finished.
  const currentFx: Match3Fx | null = gs?.fx ?? null;
  const incomingToken = fxTokenOf(currentFx);
  const matchStartedAt = gs?.startedAt ?? null;
  if (matchStartedAt !== playback.startedAt) {
    setPlayback({ startedAt: matchStartedAt, consumed: incomingToken, replay: null });
    setSelected(null);
    setSwapAnim(null);
    setBounce(null);
    setHint(null);
    setCallout(null);
    setBanner(null);
  } else if (!playback.replay && !swapAnim && incomingToken !== null && incomingToken !== playback.consumed) {
    setPlayback({
      startedAt: matchStartedAt,
      consumed: incomingToken,
      replay: currentFx && currentFx.stages?.length ? { fx: currentFx, i: 0 } : null,
    });
  }
  const replay = playback.replay;

  /* -------------------------------------------------------- score floats */
  const s0 = gs?.scores?.[0] ?? 0;
  const s1 = gs?.scores?.[1] ?? 0;
  useEffect(() => {
    if (!gs) return;
    const prev = prevScoresRef.current;
    const cur: [number, number] = [s0, s1];
    prevScoresRef.current = { match: gs.startedAt, scores: cur };
    if (!prev || prev.match !== gs.startedAt) return;
    const dMy = cur[mySeat] - prev.scores[mySeat];
    const dOpp = cur[oppSeat] - prev.scores[oppSeat];
    if (dMy <= 0 && dOpp <= 0) return;
    if (dOpp > 0) sfx.opponentScore();
    schedule(() => {
      if (dMy > 0) {
        const id = nextId();
        setFloatMy({ id, n: dMy });
        schedule(() => setFloatMy((f) => (f?.id === id ? null : f)), 1000);
      }
      if (dOpp > 0) {
        const id = nextId();
        setFloatOpp({ id, n: dOpp });
        schedule(() => setFloatOpp((f) => (f?.id === id ? null : f)), 1000);
      }
    }, 0);
  }, [gs, s0, s1, mySeat, oppSeat, schedule]);

  /* ----------------------------------------------------- overtime notice */
  const overtimeSeconds = gs?.overtimeSeconds ?? 15;
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = { match: matchStartedAt ?? undefined, phase };
    if (phase !== "overtime" || !prev || prev.match !== (matchStartedAt ?? undefined) || prev.phase === "overtime") {
      return;
    }
    sfx.suddenDeath();
    schedule(() => {
      const id = nextId();
      setBanner({ id, text: `OVERTIME · +${overtimeSeconds}s — BREAK THE TIE!`, tone: "ot" });
      setFlashAt(Date.now());
      schedule(() => setBanner((b) => (b?.id === id ? null : b)), 2600);
    }, 0);
  }, [phase, matchStartedAt, overtimeSeconds, schedule]);

  /* ----------------------------------------------------- fall geometry   */
  const isReshuffleStage =
    !!replay &&
    replay.fx.reshuffled &&
    replay.i === replay.fx.stages.length - 1 &&
    replay.fx.stages.length % 2 === 1;
  const isClearStage = !!replay && !isReshuffleStage && replay.i % 2 === 0;
  const fallPlan = useMemo(() => {
    if (!replay || isClearStage || isReshuffleStage || replay.i === 0 || reducedMotion) {
      return { moves: new Map<string, FallMove>(), maxMs: 0 };
    }
    return computeFallPlan(replay.fx.stages[replay.i - 1], replay.fx.stages[replay.i], fallPerCellMs);
  }, [replay, isClearStage, isReshuffleStage, fallPerCellMs, reducedMotion]);

  /* ------------------------------------------------------ replay pacing  */
  useEffect(() => {
    if (!replay) return;
    const { fx, i } = replay;
    const last = i >= fx.stages.length - 1;
    let hold: number;

    if (isReshuffleStage) {
      sfx.swap();
      schedule(() => {
        const id = nextId();
        setBanner({ id, text: "NO MOVES — BOARD RESHUFFLED", tone: "shuffle" });
        schedule(() => setBanner((b) => (b?.id === id ? null : b)), 2200);
      }, 0);
      hold = reducedMotion ? 60 : 400;
    } else if (isClearStage) {
      const step = fx.steps?.[Math.floor(i / 2)];
      sfx.pop(Math.min(7, Math.max(0, (step?.chain ?? 1) - 1)));
      const heavy =
        !!step &&
        (step.cleared >= 10 ||
          (i === 0 && !!fx.combo) ||
          !!step.blasts?.some((b) => b.kind === "bomb" || b.kind === "ball"));
      if (heavy) sfx.capture();
      const co = calloutFor(step, fx.combo, i === 0);
      if ((heavy && !reducedMotion) || co) {
        schedule(() => {
          if (heavy && !reducedMotion) {
            setShake(true);
            setFlashAt(Date.now());
            schedule(() => setShake(false), 330);
          }
          if (co) {
            const id = nextId();
            setCallout({ id, ...co });
            schedule(() => setCallout((c) => (c?.id === id ? null : c)), 900);
          }
        }, 0);
      }
      hold = reducedMotion ? 45 : step?.blasts?.length ? 250 : 195;
    } else {
      hold = reducedMotion ? 35 : Math.max(70, fallPlan.maxMs + 25);
    }

    const t = setTimeout(() => {
      if (last) setPlayback((p) => ({ ...p, replay: null }));
      else setPlayback((p) => (p.replay ? { ...p, replay: { ...p.replay, i: p.replay.i + 1 } } : p));
    }, hold);
    return () => clearTimeout(t);
  }, [replay, isClearStage, isReshuffleStage, fallPlan.maxMs, reducedMotion, schedule]);

  /* -------------------------------------------------------- idle hints   */
  const interacting = !!replay || !!swapAnim || !!bounce || busy;
  const hintsActive =
    !!board && !finished && !spectator && !interacting && view.state === "playing";
  const visibleHint = hintsActive ? hint : null;

  const pokeIdle = useCallback(() => {
    setHint(null);
    setIdleReset((n) => n + 1);
  }, []);

  // Live polls return a freshly parsed `board` array every ~1s as `msLeft`
  // crosses each second. Sync a ref for the latest tiles and key the 2s timer
  // on actual tile content so clock-only polls never restart the idle delay.
  const boardRef = useRef<BoardGrid | null>(board);
  useEffect(() => {
    boardRef.current = board;
  }, [board]);
  const boardContentKey = board
    ? board
        .map((row) => row.map((cell) => (cell ? `${cell.id ?? ""}:${cell.c}:${cell.s ?? ""}` : "_")).join(","))
        .join("|")
    : "";

  useEffect(() => {
    if (!hintsActive) return;
    let rotate: ReturnType<typeof setInterval> | null = null;
    const showHint = () => {
      const current = boardRef.current;
      if (!current) return;
      const swaps = findValidSwaps(current);
      if (swaps.length === 0) return;
      const pick = swaps[hintIndexRef.current++ % swaps.length];
      setHint({ cells: pick.cells, id: nextId() });
    };
    const first = setTimeout(() => {
      showHint();
      // Like the reference's CheckPotentialMatches loop, keep offering a valid
      // move every cycle until the player touches the board.
      rotate = setInterval(showHint, hintDelayMs);
    }, hintDelayMs);
    return () => {
      clearTimeout(first);
      if (rotate) clearInterval(rotate);
    };
    // `selected`, `idleReset` and real board changes restart the 2s countdown.
  }, [hintsActive, boardContentKey, selected, idleReset, hintDelayMs]);

  /* ------------------------------------------------------------ actions  */
  const attemptSwap = useCallback(
    (a: Coord, b: Coord) => {
      if (!board || finished || spectator || interacting) return;
      setSelected(null);
      setHint(null);
      const id = nextId();
      if (!isLegalSwap(board, a, b)) {
        // Reference FindMatchesAndCollapse: slide into the neighbour, then undo
        // back to origin. Checked locally on our own board (which opponents can
        // never mutate); the server still validates every move we do send.
        setBounce({ a, b, id });
        sfx.swap();
        schedule(() => setBounce((cur) => (cur?.id === id ? null : cur)), reducedMotion ? 40 : swapMs * 2 + 30);
        return;
      }
      setSwapAnim({ a, b, id });
      sfx.swap();
      schedule(() => setSwapAnim((cur) => (cur?.id === id ? null : cur)), reducedMotion ? 30 : swapMs + 20);
      const res = onAct({ from: a, to: b });
      if (res && typeof res.then === "function") {
        void res.then((data) => {
          if (data && data.ok === false) {
            // Server rejected (e.g. clock expired in flight): stop the swap
            // tween immediately so the authoritative board shows cleanly.
            setSwapAnim((cur) => (cur?.id === id ? null : cur));
          }
        });
      }
    },
    [board, finished, spectator, interacting, onAct, reducedMotion, schedule, swapMs]
  );

  const handleTap = useCallback(
    (r: number, c: number) => {
      if (!board?.[r]?.[c] || finished || spectator || interacting) return;
      pokeIdle();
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
        attemptSwap([sr, sc], [r, c]);
        return;
      }
      sfx.select();
      setSelected([r, c]);
    },
    [board, finished, spectator, interacting, selected, pokeIdle, attemptSwap]
  );

  function cellFromPoint(clientX: number, clientY: number): Coord | null {
    const el = gridRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const pad = 4; // matches p-[4px] on the grid container
    const innerW = rect.width - pad * 2;
    const innerH = rect.height - pad * 2;
    if (innerW <= 0 || innerH <= 0) return null;
    const c = Math.floor(((clientX - rect.left - pad) / innerW) * cols);
    const r = Math.floor(((clientY - rect.top - pad) / innerH) * rows);
    if (r < 0 || c < 0 || r >= rows || c >= cols) return null;
    return [r, c];
  }

  function onGridPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    unlockSound();
    pokeIdle();
    if (e.button !== 0 || finished || spectator || interacting) return;
    const cell = cellFromPoint(e.clientX, e.clientY);
    if (!cell || !board?.[cell[0]]?.[cell[1]]) return;
    dragRef.current = {
      pointerId: e.pointerId,
      r: cell[0],
      c: cell[1],
      startX: e.clientX,
      startY: e.clientY,
      swiped: false,
    };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* pointer capture unsupported — tap-tap still works */
    }
  }

  function onGridPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId || d.swiped) return;
    const el = gridRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cellPx = Math.min((rect.width - 8) / cols, (rect.height - 8) / rows);
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    const threshold = Math.max(9, cellPx * 0.26);
    if (Math.abs(dx) < threshold && Math.abs(dy) < threshold) return;
    d.swiped = true;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const dr = horizontal ? 0 : dy > 0 ? 1 : -1;
    const dc = horizontal ? (dx > 0 ? 1 : -1) : 0;
    const nr = d.r + dr;
    const nc = d.c + dc;
    if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) {
      setSelected([d.r, d.c]);
      return;
    }
    attemptSwap([d.r, d.c], [nr, nc]);
  }

  function onGridPointerUp(e: React.PointerEvent<HTMLDivElement>) {
    const d = dragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    if (d.swiped) return;
    const cell = cellFromPoint(e.clientX, e.clientY);
    if (cell && cell[0] === d.r && cell[1] === d.c) handleTap(d.r, d.c);
  }

  function onCellKeyDown(e: React.KeyboardEvent<HTMLButtonElement>, r: number, c: number) {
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
    // When a gem is selected, holding Alt + Arrow swaps it directly; otherwise
    // arrows move focus across the board and Enter/Space selects & swaps.
    if (e.altKey && selected) {
      const nr = selected[0] + delta[0];
      const nc = selected[1] + delta[1];
      if (nr >= 0 && nc >= 0 && nr < rows && nc < cols) attemptSwap(selected, [nr, nc]);
      return;
    }
    const nr = Math.min(rows - 1, Math.max(0, r + delta[0]));
    const nc = Math.min(cols - 1, Math.max(0, c + delta[1]));
    gridRef.current
      ?.querySelector<HTMLButtonElement>(`[data-cell="${nr}-${nc}"]`)
      ?.focus();
  }

  if (!gs || !board) {
    return <p className="py-10 text-center text-sm text-zinc-500">Loading board…</p>;
  }

  const shown: BoardGrid = replay ? replay.fx.stages[replay.i] : board;
  const scores: [number, number] = [s0, s1];
  const meters: [number, number] = [gs.meters?.[0] ?? 0, gs.meters?.[1] ?? 0];
  const myPlayer = view.players?.find((player) => Number(player.seat) === mySeat) ?? me;
  const opponentPlayer = view.players?.find((player) => Number(player.seat) === oppSeat);
  const targetGem = gs.targetColour ?? 0;
  const totalMs = Math.max(1, Number(gs.phaseDurationMs ?? (gs.deadline ?? 0) - (gs.startedAt ?? 0)));
  const lowTime = remaining <= 10000;
  const midTime = remaining <= 20000;
  const activeStep: CascadeStepInfo | undefined =
    replay && isClearStage ? replay.fx.steps?.[Math.floor(replay.i / 2)] : undefined;
  const hintSet = new Set(visibleHint?.cells.map(([r, c]) => `${r}-${c}`) ?? []);
  const specialHostKey =
    activeStep?.specialCreated != null
      ? `${activeStep.specialCreated.at[0]}-${activeStep.specialCreated.at[1]}`
      : null;
  const lead = scores[mySeat] - scores[oppSeat];

  const swapOffsetFor = (r: number, c: number): { sx: number; sy: number } | null => {
    if (!swapAnim || replay) return null;
    const { a, b } = swapAnim;
    if (r === a[0] && c === a[1]) return { sx: (b[1] - a[1]) * 100, sy: (b[0] - a[0]) * 100 };
    if (r === b[0] && c === b[1]) return { sx: (a[1] - b[1]) * 100, sy: (a[0] - b[0]) * 100 };
    return null;
  };
  const bounceOffsetFor = (r: number, c: number): { sx: number; sy: number } | null => {
    if (!bounce || replay) return null;
    const { a, b } = bounce;
    if (r === a[0] && c === a[1]) return { sx: (b[1] - a[1]) * 100, sy: (b[0] - a[0]) * 100 };
    if (r === b[0] && c === b[1]) return { sx: (a[1] - b[1]) * 100, sy: (a[0] - b[0]) * 100 };
    return null;
  };

  return (
    <div className="space-y-3">
      {/* Competitive header — score race (or legacy target meter on pre-upgrade rooms) */}
      <div className="gr-board-shell grid grid-cols-2 gap-2">
        {legacyMode ? (
          <>
            <GoalCard
              label={myPlayer?.name ?? "You"}
              avatarKey={myPlayer?.avatarKey}
              userId={myPlayer?.userId}
              gems={meters[mySeat]}
              target={gs.target ?? 40}
              score={scores[mySeat]}
              gem={targetGem}
              highlight
              float={floatMy}
            />
            <GoalCard
              label={opponentPlayer?.name ?? "Opponent"}
              avatarKey={opponentPlayer?.avatarKey}
              userId={opponentPlayer?.userId}
              gems={meters[oppSeat]}
              target={gs.target ?? 40}
              score={scores[oppSeat]}
              gem={targetGem}
              float={floatOpp}
              flash={!!floatOpp}
            />
          </>
        ) : (
          <>
            <ScoreCard
              label={spectator ? (myPlayer?.name ?? "Player 1") : "You"}
              sublabel={spectator ? undefined : myPlayer?.name}
              avatarKey={myPlayer?.avatarKey}
              userId={myPlayer?.userId}
              score={scores[mySeat]}
              otherScore={scores[oppSeat]}
              highlight={lead > 0}
              isYou={!spectator}
              float={floatMy}
            />
            <ScoreCard
              label={opponentPlayer?.name ?? "Opponent"}
              sublabel={view.isPractice ? "House bot" : undefined}
              avatarKey={opponentPlayer?.avatarKey}
              userId={opponentPlayer?.userId}
              score={scores[oppSeat]}
              otherScore={scores[mySeat]}
              highlight={lead < 0}
              float={floatOpp}
              flash={!!floatOpp}
            />
          </>
        )}
      </div>

      {/* Phase + timer */}
      <div className="gr-board-shell">
        <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider">
          <span className="flex items-center gap-1.5">
            {phase === "overtime" && !finished ? (
              <span className="rounded-full border border-amber-300/60 bg-amber-400/20 px-2 py-0.5 text-amber-200">
                Overtime
              </span>
            ) : (
              <span className="text-zinc-500">Score attack</span>
            )}
            {!finished && !legacyMode && lead !== 0 && (
              <span className={lead > 0 ? "text-emerald-300" : "text-rose-300"}>
                {lead > 0 ? `You lead +${lead.toLocaleString()}` : `Behind ${Math.abs(lead).toLocaleString()}`}
              </span>
            )}
            {!finished && !legacyMode && lead === 0 && <span className="text-zinc-400">Tied</span>}
          </span>
          <span
            className={`font-mono text-xs tabular-nums ${
              lowTime && !finished ? "text-rose-300" : phase === "overtime" ? "text-amber-200" : "text-zinc-300"
            }`}
            aria-label={`${(remaining / 1000).toFixed(1)} seconds remaining`}
          >
            {finished ? "0.0s" : `${(remaining / 1000).toFixed(1)}s`}
          </span>
        </div>
        {!finished && (
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-800" aria-hidden>
            <div
              className={`h-full rounded-full transition-[width] duration-100 ease-linear ${
                phase === "overtime"
                  ? "bg-amber-400"
                  : lowTime
                    ? "bg-rose-500"
                    : midTime
                      ? "bg-amber-400"
                      : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(100, Math.max(0, (remaining / totalMs) * 100))}%` }}
            />
          </div>
        )}
      </div>

      {/* Board */}
      <div className={`gr-board-shell relative ${shake ? "animate-shake" : ""}`}>
        {banner && (
          <div
            key={banner.id}
            role="status"
            className={`pointer-events-none absolute -top-1 left-1/2 z-30 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full border px-3 py-1 text-[10px] font-black uppercase tracking-wider shadow-lg ${
              banner.tone === "ot"
                ? "border-amber-300/70 bg-amber-400 text-zinc-950"
                : "border-sky-300/60 bg-sky-950/95 text-sky-200"
            }`}
          >
            {banner.text}
          </div>
        )}

        {callout && (
          <div
            key={callout.id}
            aria-hidden
            className="animate-callout pointer-events-none absolute left-1/2 top-1/2 z-30 whitespace-nowrap text-center"
          >
            <div
              className={`font-display text-2xl font-black uppercase tracking-wide sm:text-3xl ${
                callout.tone === "combo"
                  ? "text-amber-200"
                  : callout.tone === "cascade"
                    ? "text-emerald-200"
                    : "text-sky-200"
              }`}
              style={{ textShadow: "0 2px 0 rgba(0,0,0,0.85), 0 0 18px rgba(0,0,0,0.9)" }}
            >
              {callout.title}
            </div>
            <div
              className="mt-0.5 font-mono text-xs font-black text-white sm:text-sm"
              style={{ textShadow: "0 1px 4px rgba(0,0,0,0.95)" }}
            >
              {callout.sub}
            </div>
          </div>
        )}

        <div
          className="rounded-[20px] p-[6px] sm:p-[7px]"
          style={{
            background:
              phase === "overtime" && !finished
                ? "linear-gradient(160deg,#fcd34d,#b45309 48%,#451a03)"
                : "linear-gradient(160deg,#94a3b8,#475569 45%,#1e293b)",
            boxShadow:
              "inset 0 2px 3px rgba(255,255,255,0.45), inset 0 -3px 6px rgba(0,0,0,0.35), 0 24px 44px -12px rgba(0,0,0,0.7)",
          }}
        >
          <div
            ref={gridRef}
            role="group"
            aria-label={`Gem Rush board, ${rows} rows by ${cols} columns. Swipe a gem into a neighbour or tap two neighbours to swap.`}
            onPointerDown={onGridPointerDown}
            onPointerMove={onGridPointerMove}
            onPointerUp={onGridPointerUp}
            onPointerCancel={() => {
              dragRef.current = null;
            }}
            className="relative grid w-full select-none overflow-hidden rounded-[14px] p-[4px] touch-none"
            style={{
              gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
              aspectRatio: `${cols} / ${rows}`,
              background: "linear-gradient(180deg,#161c30,#101527)",
              boxShadow: "inset 0 2px 10px rgba(0,0,0,0.35)",
            }}
          >
            {shown.map((row, r) =>
              row.map((cell, c) => {
                const cellKey = `${r}-${c}`;
                const isSel = selected?.[0] === r && selected?.[1] === c && !interacting;
                const isHinted = hintSet.has(cellKey) && !interacting && !finished;
                const burst = isClearStage && !cell;
                const swapOff = swapOffsetFor(r, c);
                const bounceOff = bounceOffsetFor(r, c);
                const fall = !isClearStage && !isReshuffleStage ? fallPlan.moves.get(cellKey) : undefined;
                const isNewSpecial = isClearStage && specialHostKey === cellKey && !!cell?.s;
                const moving = !!(swapOff || bounceOff);

                let motionStyle: React.CSSProperties | undefined;
                if (swapOff && !reducedMotion) {
                  motionStyle = {
                    animation: `tp-swap ${swapMs}ms cubic-bezier(0.25, 0.8, 0.3, 1) both`,
                    "--sx": `${swapOff.sx}%`,
                    "--sy": `${swapOff.sy}%`,
                  } as React.CSSProperties;
                } else if (bounceOff && !reducedMotion) {
                  motionStyle = {
                    animation: `gr-swap-back ${swapMs * 2}ms ease-in-out both`,
                    "--sx": `${bounceOff.sx}%`,
                    "--sy": `${bounceOff.sy}%`,
                  } as React.CSSProperties;
                } else if (fall && !reducedMotion) {
                  motionStyle = {
                    animation: `gr-fall ${fall.durMs}ms cubic-bezier(0.3, 0.05, 0.35, 1) both`,
                    "--fx": `${(fall.fromC - c) * 100}%`,
                    "--fy": `${(fall.fromR - r) * 100}%`,
                  } as React.CSSProperties;
                }

                const gemName = cell ? GEM_NAMES[((cell.c % 6) + 6) % 6] : "Empty";
                const specialName = cell?.s ? SPECIAL_NAMES[cell.s] : null;

                return (
                  <button
                    key={cellKey}
                    type="button"
                    data-cell={cellKey}
                    data-hint={isHinted ? "true" : undefined}
                    onClick={(e) => {
                      // Pointer taps are handled on the grid (for unified swipe +
                      // tap geometry); `detail === 0` is a keyboard activation.
                      if (e.detail === 0) handleTap(r, c);
                    }}
                    onKeyDown={(e) => onCellKeyDown(e, r, c)}
                    disabled={finished || spectator}
                    aria-pressed={isSel}
                    aria-label={`${specialName ? `${specialName} (${gemName})` : gemName} at row ${r + 1}, column ${c + 1}${isSel ? ", selected" : ""}`}
                    className={`press relative grid min-h-0 min-w-0 place-items-center p-[1px] focus-visible:z-20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D5F26E] ${
                      isSel || moving ? "z-10" : ""
                    }`}
                    style={{
                      background: (r + c) % 2 === 0 ? TILE_A : TILE_B,
                      backgroundClip: "content-box",
                      borderRadius: "22%",
                      boxShadow: "inset 0 1px 0 rgba(255,255,255,0.12)",
                    }}
                  >
                    {isSel && (
                      <span className="pointer-events-none absolute inset-[3%] rounded-[20%] ring-[2.5px] ring-white shadow-[0_0_14px_rgba(255,255,255,0.8)]" />
                    )}
                    {isHinted && !isSel && (
                      <span className="pointer-events-none absolute inset-[5%] rounded-[20%] ring-2 ring-[#D5F26E]/90 shadow-[0_0_10px_rgba(213,242,110,0.45)]" />
                    )}
                    {burst && (
                      <>
                        <span
                          className="animate-burst pointer-events-none absolute inset-[8%] rounded-full"
                          style={{
                            background:
                              "radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(255,214,102,0.55) 45%, transparent 72%)",
                          }}
                        />
                        {!reducedMotion &&
                          SHARD_DIRS.map(([dx, dy], k) => (
                            <span
                              key={k}
                              className="animate-shard pointer-events-none absolute left-1/2 top-1/2 h-1.5 w-1.5 rounded-full"
                              style={
                                {
                                  "--dx": `${dx}px`,
                                  "--dy": `${dy}px`,
                                  background: k % 2 === 0 ? "#fff" : "#fcd34d",
                                } as React.CSSProperties
                              }
                            />
                          ))}
                      </>
                    )}
                    {cell && (
                      <span
                        className="pointer-events-none absolute inset-0 grid place-items-center"
                        style={motionStyle}
                      >
                        <GemSvg
                          c={cell.c}
                          special={cell.s ?? null}
                          className={`h-[92%] w-[92%] ${
                            isHinted && !reducedMotion
                              ? "animate-hint"
                              : isReshuffleStage && !reducedMotion
                                ? "animate-reshuffle"
                                : isNewSpecial && !reducedMotion
                                  ? "animate-star"
                                  : cell.s
                                    ? "animate-pulse-soft"
                                    : ""
                          } ${isSel ? "scale-110" : ""}`}
                        />
                      </span>
                    )}
                  </button>
                );
              })
            )}

            {/* Special blast beams on clear stages */}
            {isClearStage && activeStep?.blasts && !reducedMotion && (
              <div className="pointer-events-none absolute inset-[4px] z-20 overflow-hidden rounded-[12px]" aria-hidden>
                {activeStep.blasts.map((b, idx) => {
                  const [br, bc] = b.at;
                  if (b.kind === "row") {
                    return (
                      <span
                        key={idx}
                        className="animate-beam-h absolute left-0 right-0 rounded-full bg-gradient-to-r from-transparent via-white to-transparent"
                        style={{
                          top: `${((br + 0.3) / rows) * 100}%`,
                          height: `${(0.4 / rows) * 100}%`,
                          boxShadow: "0 0 14px 4px rgba(255,255,255,0.75)",
                        }}
                      />
                    );
                  }
                  if (b.kind === "col") {
                    return (
                      <span
                        key={idx}
                        className="animate-beam-v absolute top-0 bottom-0 rounded-full bg-gradient-to-b from-transparent via-white to-transparent"
                        style={{
                          left: `${((bc + 0.3) / cols) * 100}%`,
                          width: `${(0.4 / cols) * 100}%`,
                          boxShadow: "0 0 14px 4px rgba(255,255,255,0.75)",
                        }}
                      />
                    );
                  }
                  return (
                    <span
                      key={idx}
                      className="animate-burst absolute rounded-full"
                      style={{
                        left: `${((bc - (b.kind === "ball" ? cols / 2 : 1.4)) / cols) * 100}%`,
                        top: `${((br - (b.kind === "ball" ? rows / 2 : 1.4)) / rows) * 100}%`,
                        width: `${((b.kind === "ball" ? cols + 1 : 3.8) / cols) * 100}%`,
                        height: `${((b.kind === "ball" ? rows + 1 : 3.8) / rows) * 100}%`,
                        background:
                          b.kind === "prop"
                            ? "radial-gradient(circle, rgba(125,211,252,0.85) 0%, transparent 65%)"
                            : "radial-gradient(circle, rgba(255,240,200,0.9) 0%, rgba(251,146,60,0.45) 45%, transparent 70%)",
                      }}
                    />
                  );
                })}
              </div>
            )}

            {flashAt > 0 && !reducedMotion && (
              <span
                key={flashAt}
                aria-hidden
                className="animate-flash pointer-events-none absolute inset-0 z-20 rounded-[14px]"
                style={{
                  background:
                    "radial-gradient(circle, rgba(255,255,255,0.75) 0%, rgba(251,191,36,0.18) 55%, transparent 82%)",
                }}
              />
            )}
          </div>
        </div>
      </div>

      <div className="gr-board-shell space-y-2">
        <p className="text-center text-xs leading-relaxed text-zinc-400">
          {spectator
            ? "Spectating — live scores update as each player settles a move."
            : finished
              ? "Match complete."
              : legacyMode
                ? `Swipe or tap neighbours to swap. Collect ${gs.target} × ${GEM_NAMES[targetGem % 6]} first to win.`
                : "Swipe a gem into a neighbour (or tap two). Highest score at 0:00 wins · exact tie → one 15s overtime."}
        </p>
        <details className="rounded-xl border border-zinc-800 bg-zinc-950/60 px-3 py-2 text-[11px] leading-relaxed text-zinc-400">
          <summary className="cursor-pointer select-none font-bold text-zinc-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D5F26E]">
            Scoring, specials &amp; combos
          </summary>
          <ul className="mt-2 space-y-1">
            <li>
              <span className="font-semibold text-zinc-200">Scoring:</span> (gems cleared − 2) × 60 pts per
              step, plus <span className="text-emerald-300">+1,000 pts</span> for every cascade step after the first.
            </li>
            <li>
              <span className="font-semibold text-zinc-200">Create on your swap:</span> 4 in a line → Rocket
              (row/column) · L/T → TNT (3×3) · 5 in a line → Light Ball · 2×2 square → Propeller (seeks the
              densest 3×3 colour cluster).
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
  flash,
}: {
  label: string;
  sublabel?: string;
  avatarKey?: string | null;
  userId?: number | string | null;
  score: number;
  otherScore: number;
  highlight?: boolean;
  isYou?: boolean;
  float?: { id: number; n: number } | null;
  flash?: boolean;
}) {
  const denom = Math.max(1, score, otherScore);
  const pct = Math.max(score > 0 ? 6 : 0, Math.min(100, (score / denom) * 100));
  const ahead = score - otherScore;
  return (
    <div
      className={`relative rounded-xl border p-2.5 transition-shadow ${
        highlight ? "border-[#D5F26E]/60 bg-[#D5F26E]/[0.06]" : "border-zinc-800 bg-zinc-900/50"
      } ${flash ? "ring-2 ring-sky-400/50" : ""}`}
    >
      {float && (
        <span
          key={float.id}
          className="animate-float pointer-events-none absolute -top-2 right-2 z-10 rounded-full bg-[#D5F26E] px-2 py-0.5 text-[11px] font-black text-[#171821] shadow-lg"
        >
          +{float.n.toLocaleString()}
        </span>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <PlayerAvatar avatarKey={avatarKey} userId={userId} label={`${label} avatar`} size={24} />
          <span className="min-w-0">
            <span className="block truncate text-[10px] font-black uppercase tracking-wider text-zinc-400">
              {isYou && sublabel ? `You · ${sublabel}` : label}
            </span>
            {isYou && sublabel ? null : sublabel ? (
              <span className="block truncate text-[9px] uppercase tracking-wider text-zinc-600">{sublabel}</span>
            ) : null}
          </span>
        </span>
        {highlight && (
          <span className="shrink-0 rounded bg-[#D5F26E]/15 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#D5F26E]">
            Lead
          </span>
        )}
      </div>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span className="font-mono text-xl font-black tabular-nums text-white sm:text-2xl">
          {score.toLocaleString()}
        </span>
        <span className="font-mono text-[10px] tabular-nums text-zinc-500">
          {ahead === 0 ? "tied" : ahead > 0 ? `+${ahead.toLocaleString()}` : `−${Math.abs(ahead).toLocaleString()}`}
        </span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-zinc-800" aria-hidden>
        <div
          className={`h-full rounded-full transition-[width] duration-300 ${
            isYou ? "bg-[#D5F26E]" : "bg-sky-400"
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

/** Pre-upgrade target-race HUD, kept so rooms created before the score-attack update finish cleanly. */
function GoalCard({
  label,
  avatarKey,
  userId,
  gems,
  target,
  score,
  gem,
  highlight,
  float,
  flash,
}: {
  label: string;
  avatarKey?: string | null;
  userId?: number | string | null;
  gems: number;
  target: number;
  score: number;
  gem: number;
  highlight?: boolean;
  float?: { id: number; n: number } | null;
  flash?: boolean;
}) {
  const pct = Math.min(100, (gems / Math.max(1, target)) * 100);
  return (
    <div
      className={`relative rounded-xl border p-2.5 transition-shadow ${
        highlight ? "border-amber-400/50 bg-amber-400/5" : "border-zinc-800 bg-zinc-900/50"
      } ${flash ? "ring-2 ring-fuchsia-400/60" : ""}`}
    >
      {float && (
        <span
          key={float.id}
          className="animate-float pointer-events-none absolute -top-2 right-2 z-10 rounded-full bg-emerald-400 px-2 py-0.5 text-[11px] font-black text-zinc-950 shadow-lg"
        >
          +{float.n}
        </span>
      )}
      <div className="flex items-center gap-2">
        <span
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
            highlight ? "bg-amber-400/15" : "bg-zinc-800"
          }`}
        >
          <GemSvg c={gem} className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <PlayerAvatar avatarKey={avatarKey} userId={userId} label={`${label} avatar`} size={23} />
              <span className="truncate text-[11px] font-bold uppercase tracking-wider text-zinc-400">{label}</span>
            </span>
            <span className="font-mono text-sm font-bold text-white tabular-nums">
              {gems}
              <span className="text-zinc-500">/{target}</span>
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${
                highlight ? "bg-amber-400" : "bg-fuchsia-500"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="mt-0.5 text-right font-mono text-[10px] text-zinc-500 tabular-nums">
            {score.toLocaleString()} pts
          </p>
        </div>
      </div>
    </div>
  );
}
