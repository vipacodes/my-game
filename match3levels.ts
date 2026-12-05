import {
  Cell,
  rngStep,
  generateBoard,
  findRuns,
  findSquareAt,
  specialFor,
} from "./match3";
import { rng } from "./types";

/**
 * Gem Rush ADVENTURE — single-player level engine.
 *
 * Ports the roadmap from uploads/Match3-AI-Context.md onto the platform's
 * server-authoritative model (design rule 4 of the brief: "run MoveResolver
 * on a backend... pre-generate board seeds per level so all players on one
 * level get identical boards (fair leaderboards)"):
 *
 *   - Determinism: every board comes from the level's seed. Same level ⇒ same
 *     opening board and same refill stream for every player, so score
 *     leaderboards are fair. The seeded Rng is the ONLY randomness (rule 2).
 *   - Cascade scoring: 10 × (cascade depth + 1) per cleared tile (rule: key
 *     behaviours), plus the full power-up suite (Rocket / TNT / Light Ball /
 *     Propeller + combos) shared with the race engine.
 *   - Level goals: score target, collect-N-of-a-colour, clear-the-crates.
 *   - Obstacles: crates block gravity, never match, and break when hit by an
 *     adjacent clear or any blast. Destroying one re-opens its cell, so holes
 *     under crates heal when the crate falls.
 *   - Deadlock handling: after every settled move, if no productive swap
 *     exists the board reshuffles (gem colours only) until match-free and
 *     solvable — exactly the brief's TryFindValidMove rule.
 *
 * The 2-player race (lib/games/match3.ts) is untouched; this module reuses
 * its pure helpers (findRuns, specialFor, ...) without duplicating them.
 */

export type GoalType = "score" | "collect" | "crates";

export interface Goal {
  type: GoalType;
  target: number;
  /** collect goals only: the colour index to gather. */
  colour?: number;
}

export interface LevelDef {
  id: number;
  title: string;
  chapter: number;
  seed: number;
  size: number; // board edge (7 or 8)
  colours: number; // distinct gem colours (4-6)
  moves: number; // move budget for the attempt
  goals: Goal[];
  /** Explicit crate layout, [row, col] pairs — authored in the migration. */
  crateCells: [number, number][];
  crateHp: number; // 0 = no crates; 1 or 2 hits to break
  starScores: [number, number, number];
  coinBase: number; // coins for a win, before star/first-clear bonuses
}

export interface LevelResult {
  won: boolean;
  stars: number;
  reason: string;
}

export interface LevelState {
  def: LevelDef;
  /** null = crate cell or hole (gems only ever sit on open cells). */
  board: (Cell | null)[][];
  /** crate hit points per cell; 0 = open. */
  crates: number[][];
  movesLeft: number;
  score: number;
  /** gems cleared per colour index. */
  collected: number[];
  cratesTotal: number;
  cratesLeft: number;
  /** serializable PRNG state (refills, reshuffles) — survives JSON persist. */
  randState: number;
  /** cascade stages of the most recent action, for client replay animation. */
  fx: { stages: (Cell | null)[][][]; at: number } | null;
  /** set when the deadlock reshuffle fired, cleared on the next action. */
  event: string | null;
  result: LevelResult | null;
}

export interface LevelMoveOutcome {
  error?: string;
  /** true when the move consumed budget (an invalid swap does not). */
  consumed?: boolean;
  reshuffled?: boolean;
  result?: LevelResult | null;
}

const MAX_SEED_RETRIES = 64;

/* ------------------------------------------------------------------ setup */

function emptyGrid<T>(size: number, fill: T): T[][] {
  return Array.from({ length: size }, () => new Array<T>(size).fill(fill));
}

/**
 * Build the opening state for a level. The board is derived purely from the
 * level seed (with a deterministic retry if the draw happens to be dead), so
 * every player faces the identical puzzle.
 */
export function createAttempt(def: LevelDef): LevelState {
  const size = def.size;
  for (let attempt = 0; attempt < MAX_SEED_RETRIES; attempt++) {
    const candidate = generateBoard(size, def.colours, rng(def.seed + attempt));
    // Crates never create runs (they only remove gems), but a dead board is
    // possible — re-seed deterministically until a productive swap exists.
    const st: LevelState = {
      def,
      board: candidate,
      crates: emptyGrid(size, 0),
      movesLeft: def.moves,
      score: 0,
      collected: new Array(def.colours).fill(0),
      cratesTotal: 0,
      cratesLeft: 0,
      randState: (def.seed + attempt) ^ 0x9e3779b9,
      fx: null,
      event: null,
      result: null,
    };
    placeCrates(st);
    if (hasValidMove(st)) return st;
  }
  // Practically unreachable; throw loudly rather than ship a dead level.
  throw new Error(`Level ${def.id}: no solvable board found in ${MAX_SEED_RETRIES} seeds.`);
}

function placeCrates(st: LevelState): void {
  const { def } = st;
  if (def.crateHp <= 0 || !def.crateCells?.length) return;
  const size = def.size;
  for (const [r, c] of def.crateCells) {
    if (!Number.isInteger(r) || !Number.isInteger(c)) continue;
    if (r < 0 || c < 0 || r >= size || c >= size) continue;
    st.crates[r][c] = def.crateHp;
    st.board[r][c] = null;
    st.cratesTotal++;
    st.cratesLeft++;
  }
}

/* ------------------------------------------------- validity and deadlock */

/** Any productive swap? (a match, or a swap-completed 2x2 square) */
export function hasValidMove(st: LevelState): boolean {
  const size = st.def.size;
  const gem = (r: number, c: number) => st.board[r]?.[c] ?? null;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]] as const) {
        const r2 = r + dr;
        const c2 = c + dc;
        if (r2 >= size || c2 >= size) continue;
        const a = gem(r, c);
        const b = gem(r2, c2);
        if (!a || !b || a.c === b.c) continue;
        st.board[r][c] = b;
        st.board[r2][c2] = a;
        const ok =
          findRuns(st.board).length > 0 ||
          !!findSquareAt(st.board, [[r, c], [r2, c2]]);
        st.board[r][c] = a;
        st.board[r2][c2] = b;
        if (ok) return true;
      }
    }
  }
  return false;
}

/** Deadlock reshuffle: gem colours only, ids/positions of crates untouched. */
function reshuffle(st: LevelState): void {
  const size = st.def.size;
  const rand = () => {
    const { next, value } = rngStep(st.randState);
    st.randState = next;
    return value;
  };
  for (let attempt = 0; attempt < 200; attempt++) {
    const cells: [number, number][] = [];
    const colours: number[] = [];
    for (let r = 0; r < size; r++)
      for (let c = 0; c < size; c++) {
        const cell = st.board[r][c];
        if (cell) {
          cells.push([r, c]);
          colours.push(cell.c);
        }
      }
    // Fisher-Yates on the colour bag.
    for (let i = colours.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [colours[i], colours[j]] = [colours[j], colours[i]];
    }
    cells.forEach(([r, c], i) => {
      st.board[r][c] = { ...(st.board[r][c] as Cell), c: colours[i] };
    });
    if (findRuns(st.board).length === 0 && hasValidMove(st)) {
      st.event = "reshuffled";
      return;
    }
  }
  st.event = "reshuffled";
}

/* ------------------------------------------------------------- gravity */

/**
 * Segment gravity: gems fall to the bottom of their segment (crates block),
 * and only the TOP segment of a column receives fresh gems. Cells trapped
 * under a crate stay empty until the crate breaks — then the column merges
 * and the hole heals.
 */
function applyGravity(st: LevelState): void {
  const size = st.def.size;
  const rand = () => {
    const { next, value } = rngStep(st.randState);
    st.randState = next;
    return value;
  };
  for (let c = 0; c < size; c++) {
    let bottom = size - 1;
    while (bottom >= 0) {
      if (st.crates[bottom][c] > 0) {
        bottom--;
        continue;
      }
      let top = bottom;
      while (top >= 0 && st.crates[top][c] === 0) top--;
      top++;
      // Compact the segment's gems toward its bottom.
      const gems: Cell[] = [];
      for (let r = bottom; r >= top; r--) {
        const cell = st.board[r][c];
        if (cell) gems.push(cell);
      }
      let r = bottom;
      for (const g of gems) st.board[r--][c] = g;
      // Refill the top segment; lower segments keep their holes.
      const isTop = top === 0;
      for (; r >= top; r--) {
        st.board[r][c] = isTop
          ? { c: Math.floor(rand() * st.def.colours), s: null }
          : null;
      }
      bottom = top - 1;
    }
  }
}

/* ------------------------------------------------------------- crates */

function damageCrate(st: LevelState, r: number, c: number): void {
  if (r < 0 || c < 0 || r >= st.def.size || c >= st.def.size) return;
  if (st.crates[r][c] <= 0) return;
  st.crates[r][c]--;
  if (st.crates[r][c] === 0) {
    st.crates[r][c] = 0;
    st.board[r][c] = null; // opens the cell; gravity heals it
    st.cratesLeft--;
  }
}

/** Crates touched by a blast cell or by a cleared gem's side take a hit. */
function damageAroundCleared(st: LevelState, cleared: Set<string>): void {
  const hit = new Set<string>();
  for (const key of cleared) {
    const [r, c] = key.split(",").map(Number);
    if (st.crates[r]?.[c] > 0) {
      hit.add(key); // blast landed on the crate itself
      continue;
    }
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const nr = r + dr;
      const nc = c + dc;
      if (st.crates[nr]?.[nc] > 0) hit.add(`${nr},${nc}`);
    }
  }
  for (const key of hit) {
    const [r, c] = key.split(",").map(Number);
    damageCrate(st, r, c);
  }
}

/**
 * Special activation with crate awareness: same blast shapes as the race
 * engine, but blast cells that sit on a crate damage it instead of clearing
 * a gem. Returns the expanded clear set.
 */
function activateSpecials(
  st: LevelState,
  cleared: Set<string>,
  damagedByBlast: Set<string>
): void {
  const size = st.def.size;
  const queue = [...cleared];
  const done = new Set<string>();
  while (queue.length) {
    const key = queue.shift()!;
    if (done.has(key)) continue;
    done.add(key);
    const [r, c] = key.split(",").map(Number);
    const cell = st.board[r]?.[c];
    if (!cell || !cell.s) continue; // crates have no gems, so no specials there
    const extra: [number, number][] = [];
    if (cell.s === "row") for (let k = 0; k < size; k++) extra.push([r, k]);
    if (cell.s === "col") for (let k = 0; k < size; k++) extra.push([k, c]);
    if (cell.s === "bomb") {
      for (let dr = -1; dr <= 1; dr++)
        for (let dc = -1; dc <= 1; dc++) extra.push([r + dr, c + dc]);
    }
    if (cell.s === "ball") {
      for (let rr = 0; rr < size; rr++)
        for (let cc = 0; cc < size; cc++)
          if (st.board[rr]?.[cc]?.c === cell.c) extra.push([rr, cc]);
    }
    if (cell.s === "prop") {
      // Hunt the densest 3x3 cluster of the first collect target (or board middle).
      let collectColour = st.def.goals.find((g) => g.type === "collect")?.colour ?? -1;
      if (collectColour < 0) collectColour = st.def.colours >> 1;
      let bestR = -1;
      let bestC = -1;
      let bestScore = -1;
      for (let rr = 0; rr < size; rr++) {
        for (let cc = 0; cc < size; cc++) {
          let score = 0;
          for (let dr = -1; dr <= 1; dr++)
            for (let dc = -1; dc <= 1; dc++) {
              const v = st.board[rr + dr]?.[cc + dc]?.c;
              if (v === collectColour) score++;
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
      if (st.crates[er]?.[ec] > 0) {
        damagedByBlast.add(k);
        continue;
      }
      if (!cleared.has(k)) {
        cleared.add(k);
        queue.push(k);
      }
    }
  }
}

/* ------------------------------------------------------------ resolution */

function goalsMet(st: LevelState): { met: boolean; progress: GoalProgress[] } {
  const progress: GoalProgress[] = st.def.goals.map((g) => {
    if (g.type === "score") return { ...g, current: Math.min(st.score, g.target), done: st.score >= g.target };
    if (g.type === "collect") {
      const have = st.collected[g.colour ?? 0] ?? 0;
      return { ...g, current: Math.min(have, g.target), done: have >= g.target };
    }
    const broken = st.cratesTotal - st.cratesLeft;
    return { ...g, current: Math.min(broken, g.target), done: broken >= g.target };
  });
  return { met: progress.length > 0 && progress.every((p) => p.done), progress };
}

export interface GoalProgress extends Goal {
  current: number;
  done: boolean;
}

export function starsFor(score: number, def: LevelDef): number {
  let stars = 0;
  for (const t of def.starScores) if (score >= t) stars++;
  return stars;
}

function settle(st: LevelState): void {
  const { met } = goalsMet(st);
  if (met) {
    const stars = Math.max(1, starsFor(st.score, st.def));
    st.result = { won: true, stars, reason: `Level complete — ${stars} star${stars > 1 ? "s" : ""}` };
    return;
  }
  if (st.movesLeft <= 0) {
    st.result = { won: false, stars: 0, reason: "Out of moves" };
  }
}

function snapshot(st: LevelState, withNulls: boolean): (Cell | null)[][] {
  return st.board.map((row) =>
    row.map((cell) => (cell ? { ...cell } : withNulls ? null : ({ c: 0, s: null } as any)))
  );
}

/** One cascade chain from the current board (shared by moves and hammers). */
function resolveCascades(st: LevelState, swapAt: [number, number] | null, squareAt: { host: [number, number]; anchor: [number, number] } | null): void {
  let chain = 0;
  const stages: (Cell | null)[][][] = [];
  for (let iter = 0; iter < 60; iter++) {
    const runs = findRuns(st.board);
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

    const special = specialFor(runs, st.board, chain === 1 ? swapAt : null, chain === 1 ? square : null);
    const damagedByBlast = new Set<string>();
    activateSpecials(st, cleared, damagedByBlast);
    damageAroundCleared(st, cleared);
    for (const key of damagedByBlast) {
      const [r, c] = key.split(",").map(Number);
      damageCrate(st, r, c);
    }

    let clearedGems = 0;
    for (const key of cleared) {
      const [r, c] = key.split(",").map(Number);
      const cell = st.board[r][c];
      if (!cell) continue; // crate cell or already emptied
      if (special && special.at[0] === r && special.at[1] === c) continue; // survives as a special
      st.collected[cell.c] = (st.collected[cell.c] ?? 0) + 1;
      clearedGems++;
      st.board[r][c] = null;
    }
    if (special) {
      const host = st.board[special.at[0]][special.at[1]];
      st.board[special.at[0]][special.at[1]] = { c: host?.c ?? 0, s: special.kind };
    }

    // Brief scoring rule: 10 × (cascadeIndex + 1) per tile.
    st.score += clearedGems * 10 * chain;

    if (stages.length < 30) stages.push(snapshot(st, true));
    applyGravity(st);
    if (stages.length < 30) stages.push(snapshot(st, false));
  }
  if (stages.length) st.fx = { stages, at: Date.now() };

  if (!st.result && !hasValidMove(st)) reshuffle(st);
  settle(st);
}

/* ------------------------------------------------------------- actions */

export function tryMove(st: LevelState, from: [number, number], to: [number, number], _now = Date.now()): LevelMoveOutcome {
  if (st.result) return { error: "This attempt is already finished." };
  if (st.movesLeft <= 0) return { error: "Out of moves." };
  const size = st.def.size;
  const ok = (p: [number, number]) =>
    Number.isInteger(p[0]) && Number.isInteger(p[1]) && p[0] >= 0 && p[1] >= 0 && p[0] < size && p[1] < size;
  if (!ok(from) || !ok(to)) return { error: "Swap is off the board." };
  if (Math.abs(from[0] - to[0]) + Math.abs(from[1] - to[1]) !== 1) {
    return { error: "You can only swap with a neighbour." };
  }
  const [r1, c1] = from;
  const [r2, c2] = to;
  const a = st.board[r1][c1];
  const b = st.board[r2][c2];
  if (!a || !b) return { error: "Crates cannot be swapped." };
  if (a.c === b.c) return { error: "Swap two different gems." };

  st.board[r1][c1] = b;
  st.board[r2][c2] = a;
  const runs = findRuns(st.board);
  const square = findSquareAt(st.board, [[r1, c1], [r2, c2]]);
  if (runs.length === 0 && !square) {
    st.board[r1][c1] = a;
    st.board[r2][c2] = b;
    return { error: "That swap makes no match." };
  }

  st.event = null;
  st.movesLeft--;
  resolveCascades(st, [r2, c2], square);
  return { consumed: true, reshuffled: st.event === "reshuffled", result: st.result };
}

/** Hammer booster: destroy one gem (or crack one crate). Costs no move. */
export function hammer(st: LevelState, r: number, c: number): LevelMoveOutcome {
  if (st.result) return { error: "This attempt is already finished." };
  const size = st.def.size;
  if (!Number.isInteger(r) || !Number.isInteger(c) || r < 0 || c < 0 || r >= size || c >= size) {
    return { error: "Off the board." };
  }
  const cell = st.board[r][c];
  const crate = st.crates[r][c] > 0;
  if (!cell && !crate) return { error: "Nothing to smash there." };

  st.event = null;
  if (crate) {
    damageCrate(st, r, c);
  } else if (cell) {
    // Gem smash: remove it, count it, then let physics do the rest.
    st.board[r][c] = null;
    st.collected[cell.c] = (st.collected[cell.c] ?? 0) + 1;
    st.score += 10;
  }
  // Gravity first (a broken crate re-opens its cell; a smashed gem leaves a
  // gap), then the cascade scan resolves anything the rearrangement created.
  applyGravity(st);
  resolveCascades(st, null, null);
  return { consumed: false, result: st.result };
}

/** Extra-moves booster: +n moves; reopens a lost-by-moves attempt. */
export function addMoves(st: LevelState, n: number): void {
  st.movesLeft += n;
  if (st.result && !st.result.won) st.result = null;
  st.event = null;
}

/* ----------------------------------------------------------------- view */

export function levelView(st: LevelState, now = Date.now()) {
  const { progress } = goalsMet(st);
  return {
    levelId: st.def.id,
    title: st.def.title,
    chapter: st.def.chapter,
    size: st.def.size,
    colours: st.def.colours,
    board: st.board,
    crates: st.crates,
    movesLeft: st.movesLeft,
    movesTotal: st.def.moves,
    score: st.score,
    collected: st.collected,
    cratesLeft: st.cratesLeft,
    cratesTotal: st.cratesTotal,
    goals: progress,
    starScores: st.def.starScores,
    stars: st.result?.won ? st.result.stars : starsFor(st.score, st.def),
    coinBase: st.def.coinBase,
    fx: st.fx,
    event: st.event,
    result: st.result,
    msSinceFx: st.fx ? now - st.fx.at : null,
  };
}