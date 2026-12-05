import { GameModule, PlayerInfo, Seat, rng } from "./types";

/**
 * Match-3 race - two players, ONE shared opening board, first to fill the
 * objective meter wins. Server-authoritative: the client only ever says
 * "swap A with B"; the server validates, resolves cascades, and owns both meters.
 *
 * Fairness model (honest):
 *   - The OPENING board is generated from the match seed, so both seats start on
 *     an identical, equally-solvable board.
 *   - Refills after a swap use a per-seat RNG stream. Because the two players
 *     make different moves, their boards diverge from that point - this is
 *     inherent to the genre (the same is true of the commercial titles) and is
 *     not a fairness flaw: the opening, the objective and the rules are identical.
 *
 * Scope is deliberately the "engaging core" only: swap -> match -> cascade ->
 * meter, with the genre power-up suite. No home decoration, no story, no
 * long-term meta.
 *
 * Power-ups (created by the shape of the match, activated when caught in a
 * later clear — specials caught in blasts chain, which is the combo system):
 *   - Rocket    4 in a line   -> clears the whole row (horizontal match) or
 *                                column (vertical match).
 *   - TNT       L/T shape     -> 3x3 explosion around the intersection.
 *   - Light Ball 5 in a line  -> clears every gem of its colour on the board.
 *   - Propeller 2x2 square    -> swaps that complete a 2x2 block of one colour
 *                                spawn it; on activation it swoops onto the
 *                                densest cluster of the objective colour and
 *                                blasts a 3x3 there.
 */

export type Special = null | "row" | "col" | "bomb" | "ball" | "prop";

export interface Cell {
  c: number; // colour index
  s: Special;
}

export interface Match3Config {
  size: number; // board edge (8)
  colours: number; // 6
  targetCount: number; // objective: gems of the target colour to clear
  targetColour: number | null; // null = derive from seed
  seconds: number; // round length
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
  lastMove: { seat: Seat; from: [number, number]; to: [number, number]; at: number } | null;
  /** Stages of the most recent cascade (clear -> gravity, per chain step),
   *  recorded for client-side replay animations. Pure presentation data. */
  fx: { seat: Seat; stages: Cell[][][]; at: number } | null;
  result: { winner: Seat | null; reason: string } | null;
  /**
   * Serializable PRNG state, one stream per seat. Stored as numbers (not
   * closures) so the whole match state can be persisted to the database and
   * restored on reconnect or server restart.
   */
  randStates: [number, number];
}

/** One step of mulberry32 that returns both the next state and a float in [0,1). */
export function rngStep(s: number): { next: number; value: number } {
  const a = (s + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return { next: a, value: ((t ^ (t >>> 14)) >>> 0) / 4294967296 };
}

const DEFAULT_CONFIG: Match3Config = {
  size: 8,
  colours: 6,
  targetCount: 40,
  targetColour: null,
  seconds: 90,
};

export function generateBoard(size: number, colours: number, rand: () => number): Cell[][] {
  const g: Cell[][] = [];
  for (let r = 0; r < size; r++) {
    const row: Cell[] = [];
    for (let c = 0; c < size; c++) {
      let colour = 0;
      // Reject any colour that would create an immediate 3-in-a-row.
      let guard = 0;
      do {
        colour = Math.floor(rand() * colours);
        guard++;
      } while (guard < 50 && createsRun(g, row, r, c, colour));
      row.push({ c: colour, s: null });
    }
    g.push(row);
  }
  return g;
}

export function createsRun(g: Cell[][], row: Cell[], r: number, c: number, colour: number): boolean {
  const left2 = c >= 2 && row[c - 1]?.c === colour && row[c - 2]?.c === colour;
  const up2 = r >= 2 && g[r - 1]?.[c]?.c === colour && g[r - 2]?.[c]?.c === colour;
  return left2 || up2;
}

export function cloneBoard(b: Cell[][]): Cell[][] {
  return b.map((row) => row.map((cell) => ({ ...cell })));
}

export interface MatchGroup {
  cells: [number, number][];
  horizontal: boolean;
}

/** All horizontal and vertical runs of 3 or more. */
export function findRuns(board: (Cell | null)[][]): MatchGroup[] {
  const size = board.length;
  const groups: MatchGroup[] = [];
  const col = (r: number, c: number) => board[r]?.[c]?.c ?? -1;
  for (let r = 0; r < size; r++) {
    let runStart = 0;
    for (let c = 1; c <= size; c++) {
      const same = c < size && col(r, c) === col(r, runStart) && col(r, c) >= 0;
      if (!same) {
        const len = c - runStart;
        if (len >= 3 && col(r, runStart) >= 0) {
          const cells: [number, number][] = [];
          for (let k = runStart; k < c; k++) cells.push([r, k]);
          groups.push({ cells, horizontal: true });
        }
        runStart = c;
      }
    }
  }
  for (let c = 0; c < size; c++) {
    let runStart = 0;
    for (let r = 1; r <= size; r++) {
      const same = r < size && col(r, c) === col(runStart, c) && col(r, c) >= 0;
      if (!same) {
        const len = r - runStart;
        if (len >= 3 && col(runStart, c) >= 0) {
          const cells: [number, number][] = [];
          for (let k = runStart; k < r; k++) cells.push([k, c]);
          groups.push({ cells, horizontal: false });
        }
        runStart = r;
      }
    }
  }
  return groups;
}

/**
 * A 2x2 block of one colour containing any of the given cells (Propeller seed).
 * `host` is the swapped cell that powers the new special; `anchor` is the
 * block's top-left corner.
 */
export function findSquareAt(
  board: (Cell | null)[][],
  cells: [number, number][]
): { host: [number, number]; anchor: [number, number] } | null {
  const size = board.length;
  const col = (r: number, c: number) => board[r]?.[c]?.c ?? -1;
  for (const [r, c] of cells) {
    // The block must contain (r,c): try all four 2x2 windows that include it.
    for (const [ar, ac] of [[r - 1, c - 1], [r - 1, c], [r, c - 1], [r, c]] as const) {
      if (ar < 0 || ac < 0 || ar + 1 >= size || ac + 1 >= size) continue;
      const colour = col(ar, ac);
      if (colour < 0) continue;
      if (col(ar, ac + 1) === colour && col(ar + 1, ac) === colour && col(ar + 1, ac + 1) === colour) {
        return { host: [r, c], anchor: [ar, ac] };
      }
    }
  }
  return null;
}

/** Decide which special tile (if any) a cascade step earns, and where it lands. */
export function specialFor(
  groups: MatchGroup[],
  board: (Cell | null)[][],
  swapAt: [number, number] | null,
  squareAt: { host: [number, number]; anchor: [number, number] } | null
): { at: [number, number]; kind: Special } | null {
  // 2x2 square (swap-completed) -> Propeller, highest tier of this step.
  if (squareAt) return { at: squareAt.host, kind: "prop" };
  // L / T intersection -> TNT
  const seen = new Map<string, number>();
  for (const g of groups) {
    for (const [r, c] of g.cells) seen.set(`${r},${c}`, (seen.get(`${r},${c}`) ?? 0) + 1);
  }
  for (const [key, count] of seen) {
    if (count >= 2) {
      const [r, c] = key.split(",").map(Number);
      return { at: [r, c], kind: "bomb" };
    }
  }
  // Longest run decides the tier
  let best: MatchGroup | null = null;
  for (const g of groups) if (!best || g.cells.length > best.cells.length) best = g;
  if (!best) return null;
  const len = best.cells.length;
  if (len >= 5) return { at: preferCell(best.cells, swapAt), kind: "ball" };
  // Rocket flies the way the match lay: horizontal 4 -> row blast, vertical -> column.
  if (len === 4) return { at: preferCell(best.cells, swapAt), kind: best.horizontal ? "row" : "col" };
  return null;
}

export function preferCell(cells: [number, number][], swapAt: [number, number] | null): [number, number] {
  if (swapAt) {
    const hit = cells.find(([r, c]) => r === swapAt[0] && c === swapAt[1]);
    if (hit) return hit;
  }
  return cells[Math.floor(cells.length / 2)];
}

/** Activate any special tiles caught in the clear, cascading. Mutates `cleared`. */
function activateSpecials(
  board: Cell[][],
  cleared: Set<string>,
  targetColour: number,
  onClear: (r: number, c: number, cell: Cell) => void
): void {
  const size = board.length;
  const queue = [...cleared];
  const done = new Set<string>();
  while (queue.length) {
    const key = queue.shift()!;
    if (done.has(key)) continue;
    done.add(key);
    const [r, c] = key.split(",").map(Number);
    const cell = board[r]?.[c];
    if (!cell || !cell.s) continue;
    const extra: [number, number][] = [];
    if (cell.s === "row") for (let k = 0; k < size; k++) extra.push([r, k]);
    if (cell.s === "col") for (let k = 0; k < size; k++) extra.push([k, c]);
    if (cell.s === "bomb") {
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) extra.push([r + dr, c + dc]);
    }
    if (cell.s === "ball") {
      // Light Ball: every gem of the ball's colour leaves the board.
      for (let rr = 0; rr < size; rr++)
        for (let cc = 0; cc < size; cc++)
          if (board[rr]?.[cc]?.c === cell.c) extra.push([rr, cc]);
    }
    if (cell.s === "prop") {
      // Propeller: swoops onto the densest 3x3 cluster of the objective colour
      // (deterministic - lowest index wins ties - so replays and audits match).
      let bestR = -1;
      let bestC = -1;
      let bestScore = -1;
      for (let rr = 0; rr < size; rr++) {
        for (let cc = 0; cc < size; cc++) {
          let score = 0;
          for (let dr = -1; dr <= 1; dr++)
            for (let dc = -1; dc <= 1; dc++) {
              const v = board[rr + dr]?.[cc + dc]?.c;
              if (v === targetColour) score++;
            }
          if (score > bestScore) {
            bestScore = score;
            bestR = rr;
            bestC = cc;
          }
        }
      }
      if (bestScore <= 0) {
        bestR = size >> 1;
        bestC = size >> 1;
      }
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) extra.push([bestR + dr, bestC + dc]);
    }
    for (const [er, ec] of extra) {
      if (er < 0 || ec < 0 || er >= size || ec >= size) continue;
      const k = `${er},${ec}`;
      if (!cleared.has(k)) {
        cleared.add(k);
        queue.push(k);
      }
    }
  }
  void onClear;
  void targetColour;
}

/** Resolve every cascade from the current board. Returns gems cleared per colour. */
function resolveCascades(
  state: Match3State,
  seat: Seat,
  swapAt: [number, number] | null,
  squareAt: { host: [number, number]; anchor: [number, number] } | null
): { cleared: number; score: number; byColour: number[]; stages: Cell[][][] } {
  const board = state.boards[seat];
  const rand = () => {
    const { next, value } = rngStep(state.randStates[seat]);
    state.randStates[seat] = next;
    return value;
  };
  const size = board.length;
  let chain = 0;
  let totalCleared = 0;
  let score = 0;
  const byColour = new Array(state.config.colours).fill(0);
  const stages: Cell[][][] = [];
  const snapshot = (withNulls: boolean): Cell[][] =>
    board.map((row) => row.map((cell) => (cell ? { ...cell } : withNulls ? null : ({ c: 0, s: null } as any))));

  for (let iter = 0; iter < 40; iter++) {
    const runs = findRuns(board);
    // A square-only swap (no 3-in-a-line) still resolves on the first step.
    const square = iter === 0 ? squareAt : null;
    if (runs.length === 0 && !square) break;
    chain++;

    const cleared = new Set<string>();
    for (const g of runs) for (const [r, c] of g.cells) cleared.add(`${r},${c}`);
    if (square) {
      const [ar, ac] = square.anchor;
      for (const [rr, cc] of [[ar, ac], [ar, ac + 1], [ar + 1, ac], [ar + 1, ac + 1]] as const) {
        cleared.add(`${rr},${cc}`);
      }
    }
    activateSpecials(board, cleared, state.targetColour, () => {});

    const special = specialFor(runs, board, chain === 1 ? swapAt : null, chain === 1 ? square : null);

    for (const key of cleared) {
      const [r, c] = key.split(",").map(Number);
      const cell = board[r][c];
      if (!cell) continue;
      if (special && special.at[0] === r && special.at[1] === c) continue; // survives as a special
      byColour[cell.c] += 1;
      totalCleared += 1;
      board[r][c] = null as any;
    }
    if (special) {
      board[special.at[0]][special.at[1]] = { c: board[special.at[0]][special.at[1]]?.c ?? 0, s: special.kind };
    }

    // Stage 1 of this chain step: the matched gems are gone (nulls) - the
    // client draws a burst on exactly these cells.
    if (stages.length < 24) stages.push(snapshot(true));

    score += cleared.size * 10 * chain;

    // Gravity
    for (let c = 0; c < size; c++) {
      const column: Cell[] = [];
      for (let r = size - 1; r >= 0; r--) if (board[r][c]) column.push(board[r][c]);
      for (let r = size - 1, k = 0; r >= 0; r--, k++) {
        board[r][c] = k < column.length ? column[k] : { c: Math.floor(rand() * state.config.colours), s: null };
      }
    }
    // Stage 2: gravity + refill have settled.
    if (stages.length < 24) stages.push(snapshot(false));
  }

  state.scores[seat] += score;
  state.meters[seat] += byColour[state.targetColour];
  return { cleared: totalCleared, score, byColour, stages };
}

function finish(state: Match3State, now: number): void {
  if (state.result) return;
  const timeUp = now >= state.deadline;
  const m0 = state.meters[0];
  const m1 = state.meters[1];
  const target = state.config.targetCount;
  if (m0 >= target && m1 >= target) {
    // Both filled - highest meter wins, score breaks the tie.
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
}

export const match3: GameModule<Match3Config, Match3State> = {
  slug: "match3",
  name: "Gem Rush",
  tagline: "Match gems, fill the objective first",
  maxPlayers: 2,
  defaults: DEFAULT_CONFIG,

  init(seed: number, config: Match3Config): Match3State {
    const cfg = { ...DEFAULT_CONFIG, ...config };
    const r0 = rng(seed);
    const targetColour = cfg.targetColour ?? Math.floor(r0() * cfg.colours);
    // Identical opening board for both seats - same seed, same generator.
    const opening = generateBoard(cfg.size, cfg.colours, rng(seed));
    const now = Date.now();
    return {
      config: cfg,
      seed,
      targetColour,
      boards: [cloneBoard(opening), cloneBoard(opening)],
      meters: [0, 0],
      scores: [0, 0],
      startedAt: now,
      deadline: now + cfg.seconds * 1000,
      lastMove: null,
      fx: null,
      result: null,
      randStates: [seed ^ 0x5f356495, seed ^ 0x27d4eb2d],
    };
  },

  action(state: Match3State, seat: Seat, actor: PlayerInfo, payload: any, nowMs = Date.now()): void {
    if (state.result) throw new Error("This match is already finished.");
    if (nowMs >= state.deadline) {
      finish(state, nowMs);
      if (state.result) throw new Error("Time is up.");
    }
    const a = payload?.from;
    const b = payload?.to;
    if (!Array.isArray(a) || !Array.isArray(b)) throw new Error("Malformed swap.");
    const [r1, c1] = a.map(Number);
    const [r2, c2] = b.map(Number);
    const size = state.config.size;
    const ok = (r: number, c: number) => Number.isInteger(r) && Number.isInteger(c) && r >= 0 && c >= 0 && r < size && c < size;
    if (!ok(r1, c1) || !ok(r2, c2)) throw new Error("Swap is off the board.");
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) throw new Error("You can only swap with a neighbour.");

    const board = state.boards[seat];
    const tmp = board[r1][c1];
    board[r1][c1] = board[r2][c2];
    board[r2][c2] = tmp;

    const runs = findRuns(board);
    // A swap is valid when it completes a 3-in-a-line OR a 2x2 square (Propeller).
    // The colour guard matters: squares can already sit on the board (the
    // generator only forbids 3-in-a-lines), so a same-colour no-op swap must
    // never count as completing one - the swapped gems must differ for the
    // square to genuinely be new.
    const square =
      board[r1][c1].c !== board[r2][c2].c ? findSquareAt(board, [[r1, c1], [r2, c2]]) : null;
    if (runs.length === 0 && !square) {
      // Invalid swap - put it back. The server decides, not the client.
      const back = board[r1][c1];
      board[r1][c1] = board[r2][c2];
      board[r2][c2] = back;
      throw new Error("That swap makes no match.");
    }

    const res = resolveCascades(state, seat, [r2, c2], square);
    state.lastMove = { seat, from: [r1, c1], to: [r2, c2], at: nowMs };
    if (res.stages.length > 0) state.fx = { seat, stages: res.stages, at: nowMs };
    finish(state, nowMs);
  },

  tick(state: Match3State, nowMs: number): void {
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
    return state.result?.reason ?? "Race in progress";
  },

  view: match3View,
};

export function match3View(state: Match3State, seat: Seat, nowMs: number) {
  return {
    board: state.boards[seat],
    opponentBoard: null, // opponent's exact board is hidden - only the meter is public
    meters: state.meters,
    scores: state.scores,
    target: state.config.targetCount,
    targetColour: state.targetColour,
    msLeft: Math.max(0, state.deadline - nowMs),
    startedAt: state.startedAt,
    deadline: state.deadline,
    lastMove: state.lastMove,
    fx: state.fx,
    yourSeat: seat,
  };
}
