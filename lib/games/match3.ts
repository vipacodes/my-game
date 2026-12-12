import { GameModule, PlayerInfo, Seat, rng } from "./types";

/**
 * GEM RUSH — 1v1 server-authoritative match-3 score attack.
 *
 * Mechanics guided by dgkanatsios/MatchThreeGame (Unity), adapted for ranked play:
 *   - Board: 12 rows × 8 columns (Constants.Rows = 12, Constants.Columns = 8).
 *   - Scoring: (cleared − 2) × 60 per cascade step (Match3Score = 60), plus a flat
 *     +1,000 bonus on every chain step after the first (SubsequentMatchScore = 1000).
 *   - Win condition: highest score when the clock expires. An exact tie at 0:00
 *     triggers ONE 15-second overtime; still tied after OT = draw (entry refunded).
 *   - Swap feel: snappy SWAP_ANIMATION_MS snap (out-and-back on invalid swaps),
 *     pop overlapped with distance-scaled gravity like the reference's same-frame
 *     remove + collapse, instant client prediction via `predictMatch3Swap`, and a
 *     2-second idle hint pulse (WaitBeforePotentialMatchesCheck = 2s) in every mode.
 *   - Specials (GEM RUSH four-piece suite, spawned on the player's swap step at the
 *     swapped/preferred match cell, and never on a step that already detonated a
 *     special — the reference's `addBonus` rule):
 *       4 in a line  → Rocket (row or column, following the match's orientation)
 *       L / T shape  → TNT (3×3 blast)
 *       5 in a line  → Light Ball (clears a whole colour)
 *       2×2 square   → Propeller (flies to the densest 3×3 same-colour cluster)
 *   - Direct special swaps (deterministic, server-resolved):
 *       Light Ball + gem       → wipes every gem of that gem's colour
 *       Light Ball + special   → converts every gem of that colour into that special & fires all
 *       Light Ball + Light Ball→ clears the entire board
 *       Rocket + Rocket        → row + column cross at the drop cell
 *       Rocket + TNT           → 3 rows + 3 columns cross at the drop cell
 *       TNT + TNT              → 5×5 blast at the drop cell
 *       Propeller + Rocket     → 3×3 + full row/column cross at the densest cluster
 *       Propeller + TNT        → 5×5 blast at the densest cluster
 *       Propeller + Propeller  → 3×3 blasts at the two densest distinct clusters
 *
 * Fairness & persistence:
 *   - Both seats receive the identical seeded opening board, guaranteed run-free
 *     and with at least one legal swap.
 *   - Each seat has its own serializable mulberry32 refill stream and tile-ID counter,
 *     so the whole state survives JSON round-trips and reconnects.
 *   - After every settled move, deadlocked boards reshuffle deterministically.
 *   - Legacy in-flight rooms (8×8, `config.targetCount > 0`) keep their original
 *     dimensions and target-gem finish rule until they settle.
 */

export type Special = null | "row" | "col" | "bomb" | "ball" | "prop";
export type Coord = [number, number];

export interface Cell {
  c: number; // colour index (0..colours-1)
  s: Special;
  /** Stable per-board tile id for exact swap/fall animation tracking. Optional for legacy saves. */
  id?: number;
}

export interface Match3Config {
  /** Board rows (default 12). */
  rows?: number;
  /** Board columns (default 8). */
  cols?: number;
  /** Legacy square edge — honoured only when rows/cols are omitted. */
  size?: number;
  colours: number;
  seconds: number;
  /** One overtime period on a regulation tie (default 15; 0 disables OT). */
  overtimeSeconds?: number;
  /** Legacy target-race settings (pre-upgrade rooms only). */
  targetCount?: number | null;
  targetColour?: number | null;
}

export interface BlastEvent {
  /** Impact centre (for Propeller / Sky combos this is the TARGET cluster). */
  at: Coord;
  kind: Special;
  /** Launch cell when the effect travels (Propeller -> cluster, combos from drop cell). */
  from?: Coord;
  /** Chebyshev blast radius: 1 = 3×3, 2 = 5×5. */
  radius?: number;
  /** Full rows swept by this blast (1 for a Rocket, 3 for Mega Cross / Prism Rockets). */
  rows?: number[];
  /** Full columns swept by this blast. */
  cols?: number[];
  /** Target colour for Light Ball wipes / Prism conversions. */
  colour?: number;
  /** Cells struck by Light Ball arcs (capped for compact wire payloads). */
  targets?: Coord[];
}

export interface PoppedGem {
  at: Coord;
  c: number;
  s: Special;
}

export interface CascadeStepInfo {
  chain: number; // 1-based
  cleared: number;
  gained: number;
  cascadeBonus: number;
  blasts: BlastEvent[];
  specialCreated: { at: Coord; kind: Special } | null;
  /** Gems removed on this step (before nulling), so clients pop the real gems in colour. */
  popped?: PoppedGem[];
}

export interface Match3Fx {
  seat: Seat;
  /** Monotonic per-match id — never collides when two moves share a millisecond. */
  seq: number;
  at: number;
  stages: (Cell | null)[][][];
  steps: CascadeStepInfo[];
  totalGain: number;
  maxChain: number;
  combo: string | null;
  reshuffled: boolean;
  /** The swap that started this replay (dragged gem lands at `to`). */
  swap?: { from: Coord; to: Coord };
}

export interface Match3State {
  config: Match3Config;
  seed: number;
  targetColour: number;
  boards: [Cell[][], Cell[][]];
  meters: [number, number];
  scores: [number, number];
  startedAt: number;
  deadline: number;
  phase?: "regulation" | "overtime";
  phaseStartedAt?: number;
  overtimeMs?: number;
  lastMove: { seat: Seat; from: Coord; to: Coord; at: number } | null;
  fx: Match3Fx | null;
  /** Per-seat latest cascade replay so an opponent's move never overwrites your animation. */
  seatFx?: [Match3Fx | null, Match3Fx | null];
  event?: "overtime" | null;
  result: { winner: Seat | null; reason: string } | null;
  randStates: [number, number];
  nextIds?: [number, number];
  fxSeq?: number;
}

export const MATCH3_SCORE = 60;
export const CASCADE_BONUS = 1000;
/** Snappy swap snap (reference uses 0.2s; client prediction removes network wait). */
export const SWAP_ANIMATION_MS = 135;
/** Reference: Constants.WaitBeforePotentialMatchesCheck = 2f. */
export const HINT_DELAY_MS = 2000;
/**
 * Gravity speed per cell of drop. The reference destroys matched candies in the
 * same frame and runs its 0.3s explosion concurrently with a 0.05s/cell collapse;
 * we overlap the pop with gravity (tiny anticipation lead) at 34ms/cell so waves
 * land in ~150–280ms instead of pausing on empty holes first.
 */
export const FALL_PER_CELL_MS = 26;
/** Short pop anticipation before falling gems start moving (explosion continues concurrently). */
export const POP_LEAD_MS = 50;
/** Server views only ship replay stages while fresh, so steady-state polls stay tiny. */
export const FX_STAGE_TTL_MS = 12_000;

const DEFAULT_ROWS = 12;
const DEFAULT_COLS = 8;

const DEFAULT_CONFIG: Match3Config = {
  rows: DEFAULT_ROWS,
  cols: DEFAULT_COLS,
  colours: 6,
  seconds: 90,
  overtimeSeconds: 15,
  targetCount: null,
  targetColour: null,
};

const clampInt = (v: unknown, min: number, max: number, fallback: number): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};

const keyOf = (r: number, c: number) => `${r},${c}`;
const parseKey = (k: string): Coord => {
  const comma = k.indexOf(",");
  return [Number(k.slice(0, comma)), Number(k.slice(comma + 1))];
};
const fmt = (n: number) => n.toLocaleString("en-US");

/** One step of mulberry32 that returns both the next state and a float in [0,1). */
export function rngStep(s: number): { next: number; value: number } {
  const a = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { next: a, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

export function boardDims(board: (Cell | null)[][]): { rows: number; cols: number } {
  return { rows: board.length, cols: board[0]?.length ?? 0 };
}

export function isLegacyTarget(state: Match3State): boolean {
  return typeof state.config?.targetCount === "number" && state.config.targetCount > 0;
}

export function createsRun(g: Cell[][], row: Cell[], r: number, c: number, colour: number): boolean {
  const left2 = c >= 2 && row[c - 1]?.c === colour && row[c - 2]?.c === colour;
  const up2 = r >= 2 && g[r - 1]?.[c]?.c === colour && g[r - 2]?.[c]?.c === colour;
  return left2 || up2;
}

function drawRunFreeBoard(rows: number, cols: number, colours: number, rand: () => number): Cell[][] {
  const g: Cell[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: Cell[] = [];
    for (let c = 0; c < cols; c++) {
      let colour = 0;
      let guard = 0;
      do {
        colour = Math.floor(rand() * colours);
        guard++;
      } while (guard < 60 && createsRun(g, row, r, c, colour));
      if (createsRun(g, row, r, c, colour)) {
        for (let alt = 0; alt < colours; alt++) {
          if (!createsRun(g, row, r, c, alt)) {
            colour = alt;
            break;
          }
        }
      }
      row.push({ c: colour, s: null });
    }
    g.push(row);
  }
  return g;
}

/**
 * Deterministic run-free board with a guaranteed opening move for any grid
 * ≥3×3 and ≥3 colours: `(r + 2c) % 3` has distinct horizontal AND vertical
 * triples, and repainting (0,1)=1 / (0,2)=0 leaves every line run-free while
 * making the swap [0,1]↔[1,1] complete `0-0-0` across row 0.
 */
function constructivePlayableColours(rows: number, cols: number): number[][] {
  const grid: number[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: number[] = [];
    for (let c = 0; c < cols; c++) row.push((r + 2 * c) % 3);
    grid.push(row);
  }
  grid[0][0] = 0;
  grid[0][1] = 1;
  grid[0][2] = 0;
  grid[1][1] = 0;
  return grid;
}

/**
 * Build a run-free `rows × cols` board that is guaranteed to have at least one
 * legal swap. `cols` defaults to `rows` so existing square-board callers
 * (including the solo level engine) keep their exact signature.
 */
export function generateBoard(
  rows: number,
  colours: number,
  rand: () => number,
  cols = rows,
  requireMove = false
): Cell[][] {
  let board = drawRunFreeBoard(rows, cols, colours, rand);
  if (!requireMove) return board;
  for (let attempt = 0; attempt < 64 && !findPotentialSwap(board); attempt++) {
    board = drawRunFreeBoard(rows, cols, colours, rand);
  }
  if (!findPotentialSwap(board) && rows >= 3 && cols >= 3 && colours >= 3) {
    board = constructivePlayableColours(rows, cols).map((row) => row.map((c) => ({ c, s: null })));
  }
  return board;
}

export function cloneBoard(b: Cell[][]): Cell[][] {
  return b.map((row) => row.map((cell) => ({ ...cell })));
}

export interface MatchGroup {
  cells: Coord[];
  horizontal: boolean;
}

/** All horizontal and vertical runs of 3 or more (rectangular-board safe). */
export function findRuns(board: (Cell | null)[][]): MatchGroup[] {
  const { rows, cols } = boardDims(board);
  const groups: MatchGroup[] = [];
  const col = (r: number, c: number) => board[r]?.[c]?.c ?? -1;
  for (let r = 0; r < rows; r++) {
    let runStart = 0;
    for (let c = 1; c <= cols; c++) {
      const same = c < cols && col(r, c) >= 0 && col(r, c) === col(r, runStart);
      if (!same) {
        const len = c - runStart;
        if (len >= 3 && col(r, runStart) >= 0) {
          const cells: Coord[] = [];
          for (let k = runStart; k < c; k++) cells.push([r, k]);
          groups.push({ cells, horizontal: true });
        }
        runStart = c;
      }
    }
  }
  for (let c = 0; c < cols; c++) {
    let runStart = 0;
    for (let r = 1; r <= rows; r++) {
      const same = r < rows && col(r, c) >= 0 && col(r, c) === col(runStart, c);
      if (!same) {
        const len = r - runStart;
        if (len >= 3 && col(runStart, c) >= 0) {
          const cells: Coord[] = [];
          for (let k = runStart; k < r; k++) cells.push([k, c]);
          groups.push({ cells, horizontal: false });
        }
        runStart = r;
      }
    }
  }
  return groups;
}

/** A 2x2 block of one colour containing any of the given cells (Propeller seed). */
export function findSquareAt(
  board: (Cell | null)[][],
  cells: Coord[]
): { host: Coord; anchor: Coord } | null {
  const { rows, cols } = boardDims(board);
  const col = (r: number, c: number) => board[r]?.[c]?.c ?? -1;
  for (const [r, c] of cells) {
    for (const [ar, ac] of [[r - 1, c - 1], [r - 1, c], [r, c - 1], [r, c]] as const) {
      if (ar < 0 || ac < 0 || ar + 1 >= rows || ac + 1 >= cols) continue;
      const colour = col(ar, ac);
      if (colour < 0) continue;
      if (col(ar, ac + 1) === colour && col(ar + 1, ac) === colour && col(ar + 1, ac + 1) === colour) {
        return { host: [r, c], anchor: [ar, ac] };
      }
    }
  }
  return null;
}

export function preferCell(cells: Coord[], swapAt: Coord | null): Coord {
  if (swapAt) {
    const hit = cells.find(([r, c]) => r === swapAt[0] && c === swapAt[1]);
    if (hit) return hit;
  }
  return cells[Math.floor(cells.length / 2)];
}

/** Decide which special tile (if any) a swap earns, and where it lands. */
export function specialFor(
  groups: MatchGroup[],
  board: (Cell | null)[][],
  swapAt: Coord | null,
  squareAt: { host: Coord; anchor: Coord } | null
): { at: Coord; kind: Special } | null {
  void board;
  // 5+ in a line outranks every other shape.
  let longest: MatchGroup | null = null;
  for (const g of groups) if (!longest || g.cells.length > longest.cells.length) longest = g;
  if (longest && longest.cells.length >= 5) {
    return { at: preferCell(longest.cells, swapAt), kind: "ball" };
  }
  // Swap-completed 2x2 square -> Propeller.
  if (squareAt) return { at: squareAt.host, kind: "prop" };
  // L / T intersection -> TNT (prefer an intersection on the swapped cell).
  const seen = new Map<string, number>();
  for (const g of groups) {
    for (const [r, c] of g.cells) seen.set(keyOf(r, c), (seen.get(keyOf(r, c)) ?? 0) + 1);
  }
  let crossing: Coord | null = null;
  for (const [key, count] of seen) {
    if (count >= 2) {
      const at = parseKey(key);
      if (swapAt && at[0] === swapAt[0] && at[1] === swapAt[1]) return { at, kind: "bomb" };
      if (!crossing) crossing = at;
    }
  }
  if (crossing) return { at: crossing, kind: "bomb" };
  if (longest && longest.cells.length === 4) {
    return { at: preferCell(longest.cells, swapAt), kind: longest.horizontal ? "row" : "col" };
  }
  return null;
}

/** True when swapping these two tiles activates them directly without needing a line match. */
export function isDirectSpecialPair(a: Cell | null | undefined, b: Cell | null | undefined): boolean {
  if (!a || !b) return false;
  if (a.s === "ball" || b.s === "ball") return true;
  return a.s !== null && b.s !== null;
}

export interface ValidSwap {
  from: Coord;
  to: Coord;
  /** Gems involved in the resulting match (or the two specials), used for idle hint pulsing. */
  cells: Coord[];
  kind: "match" | "special";
}

function touchesEither(cells: Coord[], a: Coord, b: Coord): boolean {
  return cells.some(
    ([r, c]) => (r === a[0] && c === a[1]) || (r === b[0] && c === b[1])
  );
}

/**
 * Enumerate legal swaps on a settled board (reference `Utilities.GetPotentialMatches`,
 * extended with 2×2 squares and direct special swaps). Pass `firstOnly` for an
 * early-exit solvability check.
 */
export function findValidSwaps(board: (Cell | null)[][], firstOnly = false): ValidSwap[] {
  const { rows, cols } = boardDims(board);
  const out: ValidSwap[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]] as const) {
        const r2 = r + dr;
        const c2 = c + dc;
        if (r2 >= rows || c2 >= cols) continue;
        const a = board[r][c];
        const b = board[r2][c2];
        if (!a || !b) continue;
        const from: Coord = [r, c];
        const to: Coord = [r2, c2];
        if (isDirectSpecialPair(a, b)) {
          out.push({ from, to, cells: [from, to], kind: "special" });
          if (firstOnly) return out;
          continue;
        }
        if (a.c === b.c) continue;
        board[r][c] = b;
        board[r2][c2] = a;
        const hitCells: Coord[] = [];
        const seen = new Set<string>();
        for (const g of findRuns(board)) {
          if (!touchesEither(g.cells, from, to)) continue;
          for (const [gr, gc] of g.cells) {
            const k = keyOf(gr, gc);
            if (!seen.has(k)) {
              seen.add(k);
              hitCells.push([gr, gc]);
            }
          }
        }
        if (hitCells.length === 0) {
          const sq = findSquareAt(board, [from, to]);
          if (sq) {
            const [ar, ac] = sq.anchor;
            hitCells.push([ar, ac], [ar, ac + 1], [ar + 1, ac], [ar + 1, ac + 1]);
          }
        }
        board[r][c] = a;
        board[r2][c2] = b;
        if (hitCells.length > 0) {
          out.push({ from, to, cells: hitCells, kind: "match" });
          if (firstOnly) return out;
        }
      }
    }
  }
  return out;
}

export function findPotentialSwap(board: (Cell | null)[][]): ValidSwap | null {
  return findValidSwaps(board, true)[0] ?? null;
}

/** Fast boolean legality check — used by the server AND by the client for instant swap-back animation. */
export function isLegalSwap(board: (Cell | null)[][], from: Coord, to: Coord): boolean {
  const { rows, cols } = boardDims(board);
  const ok = (p: Coord) =>
    Array.isArray(p) &&
    Number.isInteger(p[0]) &&
    Number.isInteger(p[1]) &&
    p[0] >= 0 &&
    p[1] >= 0 &&
    p[0] < rows &&
    p[1] < cols;
  if (!ok(from) || !ok(to)) return false;
  if (Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]) !== 1) return false;
  const a = board[from[0]][from[1]];
  const b = board[to[0]][to[1]];
  if (!a || !b) return false;
  if (isDirectSpecialPair(a, b)) return true;
  if (a.c === b.c) return false;
  board[from[0]][from[1]] = b;
  board[to[0]][to[1]] = a;
  const legal =
    findRuns(board).some((g) => touchesEither(g.cells, from, to)) ||
    findSquareAt(board, [from, to]) !== null;
  board[from[0]][from[1]] = a;
  board[to[0]][to[1]] = b;
  return legal;
}

/**
 * Densest 3×3 same-colour cluster centre. Deterministic: highest single-colour
 * count wins, ties break in row-major order. `avoid` excludes centres whose 3×3
 * window would overlap an already-chosen blast (used by Propeller + Propeller).
 */
export function densestClusterCenter(board: (Cell | null)[][], avoid: Coord[] = []): Coord {
  const { rows, cols } = boardDims(board);
  let best: Coord = [rows >> 1, cols >> 1];
  let bestScore = -1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (avoid.some(([ar, ac]) => Math.abs(ar - r) < 3 && Math.abs(ac - c) < 3)) continue;
      const counts = new Map<number, number>();
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const cell = board[r + dr]?.[c + dc];
          if (cell) counts.set(cell.c, (counts.get(cell.c) ?? 0) + 1);
        }
      }
      let score = 0;
      for (const n of counts.values()) if (n > score) score = n;
      if (score > bestScore) {
        bestScore = score;
        best = [r, c];
      }
    }
  }
  return best;
}

function addArea(cleared: Set<string>, rows: number, cols: number, r0: number, c0: number, r1: number, c1: number) {
  for (let r = Math.max(0, r0); r <= Math.min(rows - 1, r1); r++) {
    for (let c = Math.max(0, c0); c <= Math.min(cols - 1, c1); c++) cleared.add(keyOf(r, c));
  }
}

/** Up to 24 cells of `colour` for Light Ball lightning arcs (clear logic uses all cells). */
function colourArcTargets(board: (Cell | null)[][], colour: number): Coord[] {
  const { rows, cols } = boardDims(board);
  const out: Coord[] = [];
  for (let r = 0; r < rows && out.length < 24; r++) {
    for (let c = 0; c < cols && out.length < 24; c++) {
      if (board[r]?.[c]?.c === colour) out.push([r, c]);
    }
  }
  return out;
}

const inRange = (lo: number, hi: number, size: number): number[] => {
  const out: number[] = [];
  for (let i = Math.max(0, lo); i <= Math.min(size - 1, hi); i++) out.push(i);
  return out;
};

/** Activate special tiles caught in `cleared`, chaining blasts. Returns true if any special fired. */
function activateSpecials(board: (Cell | null)[][], cleared: Set<string>, blasts: BlastEvent[]): boolean {
  const { rows, cols } = boardDims(board);
  const queue = [...cleared];
  const queued = new Set(queue);
  const done = new Set<string>();
  let fired = false;
  while (queue.length) {
    const key = queue.shift()!;
    if (done.has(key)) continue;
    done.add(key);
    const [r, c] = parseKey(key);
    const cell = board[r]?.[c];
    if (!cell || !cell.s) continue;
    fired = true;
    const kind = cell.s;
    const extra: Coord[] = [];
    if (kind === "row") {
      blasts.push({ at: [r, c], kind, rows: [r] });
      for (let k = 0; k < cols; k++) extra.push([r, k]);
    } else if (kind === "col") {
      blasts.push({ at: [r, c], kind, cols: [c] });
      for (let k = 0; k < rows; k++) extra.push([k, c]);
    } else if (kind === "bomb") {
      blasts.push({ at: [r, c], kind, radius: 1 });
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) extra.push([r + dr, c + dc]);
    } else if (kind === "ball") {
      blasts.push({ at: [r, c], kind, colour: cell.c, targets: colourArcTargets(board, cell.c) });
      for (let rr = 0; rr < rows; rr++)
        for (let cc = 0; cc < cols; cc++)
          if (board[rr]?.[cc]?.c === cell.c) extra.push([rr, cc]);
    } else if (kind === "prop") {
      const target = densestClusterCenter(board);
      const [br, bc] = target;
      blasts.push({ at: target, from: [r, c], kind, radius: 1 });
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) extra.push([br + dr, bc + dc]);
    }
    for (const [er, ec] of extra) {
      if (er < 0 || ec < 0 || er >= rows || ec >= cols) continue;
      const k = keyOf(er, ec);
      cleared.add(k);
      if (!queued.has(k)) {
        queued.add(k);
        queue.push(k);
      }
    }
  }
  return fired;
}

/**
 * Resolve a direct special+special / Light Ball+gem swap AFTER the two tiles have
 * traded places: the dragged tile sits at `to`, its partner at `from`.
 * Consumes the swapped specials' own flags so `activateSpecials` only chains
 * *other* specials caught in the blast (except Light Ball + special, where the
 * converted colour intentionally fires).
 */
function applyDirectCombo(
  board: (Cell | null)[][],
  from: Coord,
  to: Coord,
  cleared: Set<string>,
  blasts: BlastEvent[]
): string | null {
  const dragged = board[to[0]]?.[to[1]];
  const partner = board[from[0]]?.[from[1]];
  if (!isDirectSpecialPair(dragged, partner) || !dragged || !partner) return null;
  const { rows, cols } = boardDims(board);
  const [cr, cc] = to;

  const consumeBoth = () => {
    dragged.s = null;
    partner.s = null;
    cleared.add(keyOf(from[0], from[1]));
    cleared.add(keyOf(to[0], to[1]));
  };

  // Light Ball involved -----------------------------------------------------
  const ballAtTo = dragged.s === "ball";
  if (dragged.s === "ball" || partner.s === "ball") {
    const ballCell = ballAtTo ? dragged : partner;
    const otherCell = ballAtTo ? partner : dragged;
    const ballPos = ballAtTo ? to : from;
    const otherPos = ballAtTo ? from : to;
    if (otherCell.s === "ball") {
      consumeBoth();
      addArea(cleared, rows, cols, 0, 0, rows - 1, cols - 1);
      blasts.push({ at: to, kind: "ball", radius: Math.max(rows, cols) });
      return "TOTAL WIPEOUT";
    }
    const colour = otherCell.c;
    const arcTargets = colourArcTargets(board, colour);
    if (otherCell.s) {
      // Light Ball + special: remove the ball, turn every gem of that colour
      // into the paired special, then let activateSpecials fire all of them.
      const kind = otherCell.s;
      board[ballPos[0]][ballPos[1]] = null;
      ballCell.s = null;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cell = board[r][c];
          if (cell && cell.c === colour) {
            if (!cell.s) cell.s = kind;
            cleared.add(keyOf(r, c));
          }
        }
      }
      cleared.add(keyOf(otherPos[0], otherPos[1]));
      blasts.push({ at: otherPos, kind, colour, targets: arcTargets, radius: kind === "bomb" ? 1 : undefined });
      return kind === "bomb" ? "PRISM TNT" : kind === "prop" ? "PRISM FLEET" : "PRISM ROCKETS";
    }
    // Light Ball + normal gem: wipe that colour.
    ballCell.s = null;
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++)
        if (board[r][c]?.c === colour) cleared.add(keyOf(r, c));
    cleared.add(keyOf(ballPos[0], ballPos[1]));
    cleared.add(keyOf(otherPos[0], otherPos[1]));
    blasts.push({ at: ballPos, from: otherPos, kind: "ball", colour, targets: arcTargets });
    return "COLOUR WIPE";
  }

  const isRocket = (s: Special) => s === "row" || s === "col";
  const sA = dragged.s;
  const sB = partner.s;

  if (isRocket(sA) && isRocket(sB)) {
    consumeBoth();
    addArea(cleared, rows, cols, cr, 0, cr, cols - 1);
    addArea(cleared, rows, cols, 0, cc, rows - 1, cc);
    blasts.push({ at: to, kind: "row", rows: [cr] }, { at: to, kind: "col", cols: [cc] });
    return "CROSS BLAST";
  }
  if ((isRocket(sA) && sB === "bomb") || (sA === "bomb" && isRocket(sB))) {
    consumeBoth();
    const hitRows = inRange(cr - 1, cr + 1, rows);
    const hitCols = inRange(cc - 1, cc + 1, cols);
    for (const r of hitRows) addArea(cleared, rows, cols, r, 0, r, cols - 1);
    for (const c of hitCols) addArea(cleared, rows, cols, 0, c, rows - 1, c);
    blasts.push({ at: to, kind: "bomb", radius: 1, rows: hitRows, cols: hitCols });
    return "MEGA CROSS";
  }
  if (sA === "bomb" && sB === "bomb") {
    consumeBoth();
    addArea(cleared, rows, cols, cr - 2, cc - 2, cr + 2, cc + 2);
    blasts.push({ at: to, kind: "bomb", radius: 2 });
    return "MEGA TNT";
  }
  if ((sA === "prop" && isRocket(sB)) || (isRocket(sA) && sB === "prop")) {
    consumeBoth();
    const target = densestClusterCenter(board);
    const [tr, tc] = target;
    addArea(cleared, rows, cols, tr, 0, tr, cols - 1);
    addArea(cleared, rows, cols, 0, tc, rows - 1, tc);
    blasts.push(
      { at: target, from: to, kind: "prop", radius: 1 },
      { at: target, kind: "row", rows: [tr] },
      { at: target, kind: "col", cols: [tc] }
    );
    return "SKY CROSS";
  }
  if ((sA === "prop" && sB === "bomb") || (sA === "bomb" && sB === "prop")) {
    consumeBoth();
    const target = densestClusterCenter(board);
    const [tr, tc] = target;
    addArea(cleared, rows, cols, tr - 2, tc - 2, tr + 2, tc + 2);
    blasts.push({ at: target, from: to, kind: "prop", radius: 1 }, { at: target, kind: "bomb", radius: 2 });
    return "SKY NUKE";
  }
  if (sA === "prop" && sB === "prop") {
    consumeBoth();
    const t1 = densestClusterCenter(board);
    const t2 = densestClusterCenter(board, [t1]);
    addArea(cleared, rows, cols, t1[0] - 1, t1[1] - 1, t1[0] + 1, t1[1] + 1);
    addArea(cleared, rows, cols, t2[0] - 1, t2[1] - 1, t2[0] + 1, t2[1] + 1);
    blasts.push({ at: t1, from: to, kind: "prop", radius: 1 }, { at: t2, from: to, kind: "prop", radius: 1 });
    return "DOUBLE STRIKE";
  }
  return null;
}

/** Deterministic in-place reshuffle of gem colours (tile ids & specials stay on their cells). */
export function reshuffleBoard(board: Cell[][], rand: () => number, colours: number): void {
  const { rows, cols } = boardDims(board);
  const cells: Cell[] = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) if (board[r][c]) cells.push(board[r][c]);

  // Preserve the exact colour multiset whenever a run-free ordering exists:
  // deal from a shuffled bag in reading order, pulling forward the first colour
  // that does not complete a left/up run. IDs and specials stay on their cells.
  const originalBag = cells.map((cell) => cell.c);
  for (let attempt = 0; attempt < 120; attempt++) {
    const pool = originalBag.slice();
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    let placed = true;
    for (let i = 0; i < cells.length; i++) {
      const r = Math.floor(i / cols);
      const c = i % cols;
      const blocked = (k: number) =>
        (c >= 2 && cells[i - 1].c === k && cells[i - 2].c === k) ||
        (r >= 2 && board[r - 1][c]?.c === k && board[r - 2][c]?.c === k);
      let pick = -1;
      for (let k = i; k < pool.length; k++) {
        if (!blocked(pool[k])) {
          pick = k;
          break;
        }
      }
      if (pick < 0) {
        placed = false;
        break;
      }
      [pool[i], pool[pick]] = [pool[pick], pool[i]];
      cells[i].c = pool[i];
    }
    if (placed && findRuns(board).length === 0 && findPotentialSwap(board)) return;
  }
  // Pathological colour distribution fallback: redraw colours on the existing tiles.
  for (let attempt = 0; attempt < 200; attempt++) {
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cell = board[r][c];
        if (!cell) continue;
        let colour = 0;
        let guard = 0;
        const blocked = (k: number) =>
          (c >= 2 && board[r][c - 1]?.c === k && board[r][c - 2]?.c === k) ||
          (r >= 2 && board[r - 1][c]?.c === k && board[r - 2][c]?.c === k);
        do {
          colour = Math.floor(rand() * colours);
          guard++;
        } while (guard < 40 && blocked(colour));
        if (blocked(colour)) {
          for (let alt = 0; alt < colours; alt++) {
            if (!blocked(alt)) {
              colour = alt;
              break;
            }
          }
        }
        cell.c = colour;
      }
    }
    if (findRuns(board).length === 0 && findPotentialSwap(board)) return;
  }
  if (rows >= 3 && cols >= 3 && colours >= 3) {
    const guaranteed = constructivePlayableColours(rows, cols);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) if (board[r][c]) board[r][c].c = guaranteed[r][c];
  }
}

/** Hydrate fields introduced after launch so persisted/legacy room JSON stays valid. */
function normalizeState(state: Match3State): void {
  state.meters ??= [0, 0];
  state.scores ??= [0, 0];
  state.phase ??= "regulation";
  state.overtimeMs ??= clampInt(state.config?.overtimeSeconds ?? 15, 0, 120, 15) * 1000;
  if (state.phase === "overtime") {
    const expectedStart = state.deadline - state.overtimeMs;
    if (
      state.phaseStartedAt == null ||
      Math.abs(state.deadline - state.phaseStartedAt - state.overtimeMs) > 1000
    ) {
      state.phaseStartedAt = expectedStart;
    }
  } else {
    state.phaseStartedAt ??= state.startedAt;
  }
  state.randStates ??= [(state.seed ^ 0x5f356495) | 0, (state.seed ^ 0x27d4eb2d) | 0];
  state.fxSeq ??= 0;
  state.event ??= null;
  if (!state.seatFx) {
    state.seatFx = [
      state.fx?.seat === 0 ? state.fx : null,
      state.fx?.seat === 1 ? state.fx : null,
    ];
  }
  if (!state.nextIds) state.nextIds = [1, 1];
  for (const seat of [0, 1] as const) {
    let maxId = state.nextIds[seat] - 1;
    for (const row of state.boards[seat]) {
      for (const cell of row) {
        if (cell && typeof cell.id === "number" && cell.id > maxId) maxId = cell.id;
      }
    }
    let next = maxId + 1;
    for (const row of state.boards[seat]) {
      for (const cell of row) {
        if (cell && typeof cell.id !== "number") cell.id = next++;
      }
    }
    state.nextIds[seat] = next;
  }
}

interface CascadeResult {
  steps: CascadeStepInfo[];
  stages: (Cell | null)[][][];
  totalGain: number;
  maxChain: number;
  combo: string | null;
  reshuffled: boolean;
}

/** Resolve every cascade from the current board, mutating `state.boards[seat]`. */
function resolveCascades(
  state: Match3State,
  seat: Seat,
  swap: { from: Coord; to: Coord } | null,
  squareAt: { host: Coord; anchor: Coord } | null
): CascadeResult {
  const board: (Cell | null)[][] = state.boards[seat];
  const { rows, cols } = boardDims(board);
  const colours = state.config.colours;
  const rand = () => {
    const { next, value } = rngStep(state.randStates[seat]);
    state.randStates[seat] = next;
    return value;
  };
  const nextId = () => state.nextIds![seat]++;
  const snapshot = (withNulls: boolean): (Cell | null)[][] =>
    board.map((row) =>
      row.map((cell) => (cell ? { ...cell } : withNulls ? null : ({ c: 0, s: null } as Cell)))
    );

  let chain = 0;
  let totalGain = 0;
  let combo: string | null = null;
  const byColour = new Array(colours).fill(0);
  const stages: (Cell | null)[][][] = [];
  const steps: CascadeStepInfo[] = [];

  for (let iter = 0; iter < 60; iter++) {
    const cleared = new Set<string>();
    const blasts: BlastEvent[] = [];
    let special: { at: Coord; kind: Special } | null = null;

    if (iter === 0 && swap && isDirectSpecialPair(board[swap.to[0]]?.[swap.to[1]], board[swap.from[0]]?.[swap.from[1]])) {
      combo = applyDirectCombo(board, swap.from, swap.to, cleared, blasts);
      if (!combo) break;
      activateSpecials(board, cleared, blasts);
    } else {
      const runs = findRuns(board);
      const square = iter === 0 ? squareAt : null;
      if (runs.length === 0 && !square) break;
      for (const g of runs) for (const [r, c] of g.cells) cleared.add(keyOf(r, c));
      if (square) {
        const [ar, ac] = square.anchor;
        cleared.add(keyOf(ar, ac));
        cleared.add(keyOf(ar, ac + 1));
        cleared.add(keyOf(ar + 1, ac));
        cleared.add(keyOf(ar + 1, ac + 1));
      }
      const firedSpecial = activateSpecials(board, cleared, blasts);
      // Reference `addBonus` rule: only the player's own swap step can create a
      // bonus, and never when that clear already detonated an existing special.
      if (iter === 0 && !firedSpecial) {
        special = specialFor(runs, board, swap?.to ?? null, square);
      }
    }

    chain++;
    const [hostR, hostC] = special ? special.at : [-1, -1];
    const hostCell = special ? board[hostR]?.[hostC] : null;
    const popped: PoppedGem[] = [];
    for (const key of cleared) {
      const [r, c] = parseKey(key);
      const cell = board[r]?.[c];
      if (!cell) continue;
      if (special && r === hostR && c === hostC) continue; // survives as the new special
      popped.push({ at: [r, c], c: cell.c, s: cell.s });
      if (cell.c >= 0 && cell.c < colours) byColour[cell.c] += 1;
      board[r][c] = null;
    }
    if (special) {
      board[hostR][hostC] = { c: hostCell?.c ?? 0, s: special.kind, id: hostCell?.id ?? nextId() };
    }

    const clearedCount = cleared.size;
    const cascadeBonus = chain >= 2 ? CASCADE_BONUS : 0;
    const gained = Math.max(0, clearedCount - 2) * MATCH3_SCORE + cascadeBonus;
    totalGain += gained;
    steps.push({ chain, cleared: clearedCount, gained, cascadeBonus, blasts, specialCreated: special, popped });

    // Stage A of this chain step: matched gems are gone (nulls) — client bursts them.
    if (stages.length < 40) stages.push(snapshot(true));

    // Gravity + ceiling refill (new tiles get fresh ids so the client drops them from above row 0).
    for (let c = 0; c < cols; c++) {
      const column: Cell[] = [];
      for (let r = rows - 1; r >= 0; r--) {
        const cell = board[r][c];
        if (cell) column.push(cell);
      }
      for (let r = rows - 1, k = 0; r >= 0; r--, k++) {
        board[r][c] =
          k < column.length
            ? column[k]
            : { c: Math.floor(rand() * colours), s: null, id: nextId() };
      }
    }
    // Stage B: gravity + refill settled.
    if (stages.length < 40) stages.push(snapshot(false));
  }

  state.scores[seat] += totalGain;
  if (state.targetColour >= 0 && state.targetColour < byColour.length) {
    state.meters[seat] += byColour[state.targetColour];
  }

  // Deadlock guard: never leave a player staring at an unplayable board.
  let reshuffled = false;
  if (!state.result && !findPotentialSwap(board as Cell[][])) {
    reshuffleBoard(board as Cell[][], rand, colours);
    reshuffled = true;
    stages.push(snapshot(false));
  }

  return { steps, stages, totalGain, maxChain: chain, combo, reshuffled };
}

function finish(state: Match3State, now: number): void {
  if (state.result) return;
  const timeUp = now >= state.deadline;

  if (isLegacyTarget(state)) {
    const m0 = state.meters[0];
    const m1 = state.meters[1];
    const target = state.config.targetCount!;
    if (m0 >= target && m1 >= target) {
      state.result =
        m0 === m1
          ? state.scores[0] === state.scores[1]
            ? { winner: null, reason: "Both finished level - draw" }
            : { winner: state.scores[0] > state.scores[1] ? 0 : 1, reason: "Tie broken on score" }
          : { winner: m0 > m1 ? 0 : 1, reason: `Objective met - ${Math.max(m0, m1)}/${target}` };
      return;
    }
    if (m0 >= target) {
      state.result = { winner: 0, reason: `Filled the objective ${m0}/${target}` };
      return;
    }
    if (m1 >= target) {
      state.result = { winner: 1, reason: `Filled the objective ${m1}/${target}` };
      return;
    }
    if (timeUp) {
      state.result =
        m0 === m1
          ? state.scores[0] === state.scores[1]
            ? { winner: null, reason: `Time up, level at ${m0} - draw` }
            : { winner: state.scores[0] > state.scores[1] ? 0 : 1, reason: `Time up - score tiebreak ${Math.max(...state.scores)}-${Math.min(...state.scores)}` }
          : { winner: m0 > m1 ? 0 : 1, reason: `Time up - ${Math.max(m0, m1)}/${target}` };
    }
    return;
  }

  if (!timeUp) return;
  const [s0, s1] = state.scores;
  const phase = state.phase ?? "regulation";
  if (s0 !== s1) {
    const hi = Math.max(s0, s1);
    const lo = Math.min(s0, s1);
    state.result = {
      winner: s0 > s1 ? 0 : 1,
      reason: `${phase === "overtime" ? "Overtime" : "Time up"} — ${fmt(hi)}–${fmt(lo)} pts`,
    };
    return;
  }

  const otMs = state.overtimeMs ?? 15000;
  if (phase === "regulation" && otMs > 0) {
    const otStart = state.deadline;
    state.phase = "overtime";
    state.phaseStartedAt = otStart;
    state.deadline = otStart + otMs;
    state.event = "overtime";
    if (now < state.deadline) return;
    // Poll arrived after regulation AND overtime both elapsed: settle below.
  }
  state.result = {
    winner: null,
    reason: `Dead heat at ${fmt(s0)} pts${otMs > 0 ? " after overtime" : ""} — draw`,
  };
}

export const match3: GameModule<Match3Config, Match3State> = {
  slug: "match3",
  name: "Gem Rush",
  tagline: "8×12 score attack — cascades & combos",
  maxPlayers: 2,
  defaults: DEFAULT_CONFIG,

  init(seed: number, config: Match3Config): Match3State {
    const raw = { ...DEFAULT_CONFIG, ...(config ?? {}) };
    const rows = clampInt(config?.rows ?? config?.size ?? DEFAULT_ROWS, 4, 16, DEFAULT_ROWS);
    const cols = clampInt(config?.cols ?? config?.size ?? DEFAULT_COLS, 4, 12, DEFAULT_COLS);
    const colours = clampInt(raw.colours, 3, 6, 6);
    const seconds = clampInt(raw.seconds, 10, 600, 90);
    const overtimeSeconds = clampInt(raw.overtimeSeconds ?? 15, 0, 120, 15);
    const legacyTarget =
      typeof config?.targetCount === "number" && config.targetCount > 0
        ? clampInt(config.targetCount, 1, 10000, 40)
        : null;
    const cfg: Match3Config = {
      rows,
      cols,
      colours,
      seconds,
      overtimeSeconds,
      targetCount: legacyTarget,
      targetColour: legacyTarget !== null ? (config?.targetColour ?? null) : null,
    };
    const r0 = rng(seed);
    const targetColour =
      cfg.targetColour != null
        ? clampInt(cfg.targetColour, 0, colours - 1, 0)
        : Math.floor(r0() * colours);

    const opening = generateBoard(rows, colours, rng(seed), cols, true);
    const nextIds: [number, number] = [1, 1];
    const withIds = (): Cell[][] =>
      opening.map((row) => row.map((cell) => ({ ...cell, id: nextIds[0]++ })));
    const board0 = withIds();
    nextIds[1] = nextIds[0];
    nextIds[0] = 1;
    const board1 = withIds();

    const now = Date.now();
    return {
      config: cfg,
      seed,
      targetColour,
      boards: [board0, board1],
      meters: [0, 0],
      scores: [0, 0],
      startedAt: now,
      deadline: now + seconds * 1000,
      phase: "regulation",
      phaseStartedAt: now,
      overtimeMs: overtimeSeconds * 1000,
      lastMove: null,
      fx: null,
      seatFx: [null, null],
      event: null,
      result: null,
      randStates: [(seed ^ 0x5f356495) | 0, (seed ^ 0x27d4eb2d) | 0],
      nextIds,
      fxSeq: 0,
    };
  },

  action(state: Match3State, seat: Seat, actor: PlayerInfo, payload: unknown, nowMs = Date.now()): void {
    normalizeState(state);
    if (state.result) throw new Error("This match is already finished.");
    const body = (payload ?? null) as { type?: unknown; from?: unknown; to?: unknown } | null;
    if (body?.type === "resign") {
      state.result = { winner: seat === 0 ? 1 : 0, reason: `${actor.name} resigned` };
      return;
    }
    if (nowMs >= state.deadline) {
      finish(state, nowMs);
      if (state.result) throw new Error("Time is up.");
    }

    const a = body?.from;
    const b = body?.to;
    if (!Array.isArray(a) || !Array.isArray(b)) throw new Error("Malformed swap.");
    const from: Coord = [Number(a[0]), Number(a[1])];
    const to: Coord = [Number(b[0]), Number(b[1])];
    const board = state.boards[seat];
    const { rows, cols } = boardDims(board);
    const inBounds = (p: Coord) =>
      Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[0] >= 0 && p[1] >= 0 && p[0] < rows && p[1] < cols;
    if (!inBounds(from) || !inBounds(to)) throw new Error("Swap is off the board.");
    if (Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]) !== 1) {
      throw new Error("You can only swap with a neighbour.");
    }

    const tmp = board[from[0]][from[1]];
    board[from[0]][from[1]] = board[to[0]][to[1]];
    board[to[0]][to[1]] = tmp;

    const direct = isDirectSpecialPair(board[to[0]][to[1]], board[from[0]][from[1]]);
    let square: { host: Coord; anchor: Coord } | null = null;
    if (!direct) {
      const runs = findRuns(board).filter((g) => touchesEither(g.cells, from, to));
      square =
        board[from[0]][from[1]].c !== board[to[0]][to[1]].c ? findSquareAt(board, [from, to]) : null;
      if (runs.length === 0 && !square) {
        const back = board[from[0]][from[1]];
        board[from[0]][from[1]] = board[to[0]][to[1]];
        board[to[0]][to[1]] = back;
        throw new Error("That swap makes no match.");
      }
    }

    state.event = null;
    const res = resolveCascades(state, seat, { from, to }, square);
    state.lastMove = { seat, from, to, at: nowMs };
    if (res.stages.length > 0) {
      const fx: Match3Fx = {
        seat,
        seq: ++state.fxSeq!,
        at: nowMs,
        stages: res.stages,
        steps: res.steps,
        totalGain: res.totalGain,
        maxChain: res.maxChain,
        combo: res.combo,
        reshuffled: res.reshuffled,
      };
      fx.swap = { from: [from[0], from[1]], to: [to[0], to[1]] };
      state.fx = fx;
      state.seatFx![seat] = fx;
    }
    finish(state, nowMs);
  },

  tick(state: Match3State, nowMs: number): void {
    normalizeState(state);
    if (state.result) return;
    finish(state, nowMs);
  },

  isFinished(state: Match3State): boolean {
    return !!state.result;
  },

  result(state: Match3State) {
    return state.result ?? { winner: null, reason: "In progress" };
  },

  summary(state: Match3State): string {
    return state.result?.reason ?? "Score attack in progress";
  },

  view: match3View,
};

export function match3View(state: Match3State, seat: Seat, nowMs: number) {
  normalizeState(state);
  const { rows, cols } = boardDims(state.boards[seat]);
  const legacy = isLegacyTarget(state);
  const phase = state.phase ?? "regulation";
  const phaseStartedAt = phase === "overtime" ? state.phaseStartedAt ?? state.startedAt : state.startedAt;
  const rawFx = state.seatFx?.[seat] ?? (state.fx?.seat === seat ? state.fx : null);
  // Ship full replay boards only while fresh: steady-state polls carry just the
  // token/score summary instead of re-sending up to 40 board snapshots forever,
  // and a client reconnecting much later lands straight on the settled board.
  const myFx: Match3Fx | null =
    rawFx && nowMs - rawFx.at > FX_STAGE_TTL_MS ? { ...rawFx, stages: [] } : rawFx;
  return {
    mode: legacy ? ("target" as const) : ("score" as const),
    rows,
    cols,
    colours: state.config.colours,
    board: state.boards[seat],
    opponentBoard: null, // opponent's exact board & RNG stay hidden; only their score is public
    meters: state.meters,
    scores: state.scores,
    target: legacy ? state.config.targetCount : null,
    targetColour: legacy ? state.targetColour : null,
    phase,
    phaseStartedAt,
    phaseDurationMs: Math.max(1, state.deadline - phaseStartedAt),
    overtimeSeconds: Math.round((state.overtimeMs ?? 15000) / 1000),
    overtimeMs: state.overtimeMs ?? 15000,
    msLeft: Math.max(0, state.deadline - nowMs),
    startedAt: state.startedAt,
    deadline: state.deadline,
    lastMove: state.lastMove,
    fx: myFx,
    event: state.event ?? null,
    result: state.result,
    swapMs: SWAP_ANIMATION_MS,
    hintDelayMs: HINT_DELAY_MS,
    fallPerCellMs: FALL_PER_CELL_MS,
    popLeadMs: POP_LEAD_MS,
    yourSeat: seat,
    /** Requesting seat's own deterministic refill cursor for bit-exact instant client prediction. */
    randState: state.randStates[seat],
    nextId: state.nextIds?.[seat] ?? 1,
    fxSeq: state.fxSeq ?? 0,
  };
}

export type Match3PublicView = ReturnType<typeof match3View>;

/**
 * Compact content identity for one board (ids + colour + special). Used to
 * reconcile an optimistic client replay with its authoritative server commit
 * without serializing whole cascade replays.
 */
export function boardFingerprint(board: (Cell | null)[][] | null | undefined): string {
  if (!board) return "";
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let r = 0; r < board.length; r++) {
    const row = board[r] ?? [];
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      const code = !cell
        ? 0
        : ((cell.id ?? 0) * 64 + ((cell.c + 8) & 63)) * 8 +
          (cell.s === "row" ? 1 : cell.s === "col" ? 2 : cell.s === "bomb" ? 3 : cell.s === "ball" ? 4 : cell.s === "prop" ? 5 : 0);
      h1 = Math.imul(h1 ^ code, 0x01000193);
      h2 = Math.imul(h2 + code + r * 31 + c, 0x85ebca6b) ^ (h2 >>> 13);
    }
  }
  return `${board.length}x${rowLen(board)}:${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}`;
}

const rowLen = (b: (Cell | null)[][]) => b[0]?.length ?? 0;

export interface Match3Prediction {
  fx: Match3Fx | null;
  board: Cell[][];
  scores: [number, number];
  meters: [number, number];
  randState: number;
  nextId: number;
  fxSeq: number;
  phase: "regulation" | "overtime";
  phaseStartedAt: number;
  deadline: number;
  result: Match3State["result"];
}

/**
 * Run the exact authoritative engine on a copy of one seat's public view so the
 * board swaps, pops, cascades and scores immediately on device while the POST
 * commits in the background. Because refill RNG + tile IDs come from the same
 * per-seat cursor, normal predictions are bit-identical to the server's result.
 * The server still validates and recomputes every move under a row lock.
 */
export function predictMatch3Swap(
  view: Match3PublicView,
  from: Coord,
  to: Coord,
  nowMs: number
): Match3Prediction {
  // Spectator views carry no seat and deliberately withhold the refill cursor,
  // so they cannot replay the hidden opponent board: prediction is player-only.
  const seat: Seat = view.yourSeat === 1 ? 1 : 0;
  if (view.yourSeat === null || typeof view.randState !== "number") {
    throw new Error("Prediction is only available to a seated player.");
  }
  const rows = view.rows;
  const cols = view.cols;
  const blank = (): Cell[][] =>
    Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ c: 0, s: null })));
  const boards: [Cell[][], Cell[][]] = seat === 0 ? [cloneBoard(view.board), blank()] : [blank(), cloneBoard(view.board)];
  const randStates: [number, number] = [1, 1];
  randStates[seat] = view.randState ?? 1;
  const nextIds: [number, number] = [1, 1];
  nextIds[seat] = view.nextId ?? 1;
  const startedAt = view.startedAt ?? nowMs;
  const state: Match3State = {
    config: {
      rows,
      cols,
      colours: view.colours ?? 6,
      seconds: Math.max(1, Math.round((view.phaseDurationMs ?? 90_000) / 1000)),
      overtimeSeconds: view.overtimeSeconds ?? 15,
      targetCount: view.target ?? null,
      targetColour: view.targetColour ?? null,
    },
    seed: 0,
    targetColour: view.targetColour ?? -1,
    boards,
    meters: [view.meters?.[0] ?? 0, view.meters?.[1] ?? 0],
    scores: [view.scores?.[0] ?? 0, view.scores?.[1] ?? 0],
    startedAt,
    deadline: view.deadline ?? nowMs + 90_000,
    phase: view.phase ?? "regulation",
    phaseStartedAt: view.phaseStartedAt ?? startedAt,
    overtimeMs: view.overtimeMs ?? (view.overtimeSeconds ?? 15) * 1000,
    lastMove: null,
    fx: null,
    seatFx: [null, null],
    event: null,
    result: null,
    randStates,
    nextIds,
    fxSeq: view.fxSeq ?? view.fx?.seq ?? 0,
  };
  match3.action(state, seat, { userId: -1, name: "preview", seat }, { from, to }, nowMs);
  return {
    fx: state.seatFx![seat],
    board: state.boards[seat],
    scores: state.scores,
    meters: state.meters,
    randState: state.randStates[seat],
    nextId: state.nextIds![seat],
    fxSeq: state.fxSeq!,
    phase: state.phase ?? "regulation",
    phaseStartedAt: state.phaseStartedAt ?? startedAt,
    deadline: state.deadline,
    result: state.result,
  };
}
