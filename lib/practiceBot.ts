import { get, run } from "./db";
import { getRoom, roomPlayers, submitAction, type RoomRow } from "./gameRuntime";
import { getGame } from "./games";
import { legalMoves, inCheck } from "./games/chess";
import { normalizeAnswer } from "./games/quiz";
import { rng } from "./games/types";
import { simulate, groupOf, BALL_R, TABLE_W, TABLE_H, POCKETS, isValidCueSpot, type Ball } from "./games/pool";
import type { Cell } from "./games/match3";

/**
 * Practice bot — a lazy, clearly-labelled house opponent for practice sessions.
 *
 * Practice rooms are free, creditless and never settle prizes, so a bot here
 * cannot fake a real result (the platform rule "no simulated opponents"
 * applies to played matches, not to solo practice). The bot has no timer of
 * its own: serverless has no background workers, so it takes a step whenever
 * someone polls the match (the API route calls botStep), rate-limited per game.
 *
 * Three levels, chosen per room via config.difficulty (default medium):
 * - easy   — random play, slow, low quiz accuracy
 * - medium — notices free captures and big match-3 cascades
 * - hard   — one-ply material search with reply penalty (chess), best-pot
 *            search (pool), high quiz accuracy
 */

export const PRACTICE_BOT_USERNAME = "practice_bot";

/** Minimum ms between two bot steps per game (approximate "thinking" pace). */
const PACING: Record<string, number> = {
  chess: 250,
  match3: 2100,
  quiz: 2000,
  pool: 1500,
  penalty: 1100,
};

export type Difficulty = "easy" | "medium" | "hard";
const LEVELS: Difficulty[] = ["easy", "medium", "hard"];

/** Bot level for a room; defaults to medium. */
export function roomDifficulty(row: { config_json?: string | null }): Difficulty {
  try {
    const cfg = JSON.parse(row.config_json || "{}");
    return LEVELS.includes(cfg.difficulty) ? cfg.difficulty : "medium";
  } catch {
    return "medium";
  }
}

const lastStep = new Map<string, number>();

export async function ensurePracticeBot(): Promise<number> {
  await run(
    "INSERT INTO users (username, display_name, password_hash, is_admin) VALUES ($1,$2,$3,0) ON CONFLICT (username) DO NOTHING",
    [PRACTICE_BOT_USERNAME, "Practice Bot (house)", "no-login-no-password"]
  );
  const r = await get<any>("SELECT id FROM users WHERE username=$1", [PRACTICE_BOT_USERNAME]);
  if (!r) throw new Error("Could not provision practice bot");
  return Number(r.id);
}

// ---------------------------------------------------------------- chess ----

const MAT: Record<string, number> = { P: 1, N: 3, B: 3.2, R: 5, Q: 9, K: 0 };

function material(board: string[], colour: "w" | "b"): number {
  let s = 0;
  for (const p of board) {
    if (!p) continue;
    const v = MAT[p[1]] ?? 0;
    s += p[0] === colour ? v : -v;
  }
  return s;
}

/** Apply a move to a deep copy; returns null when the engine rejects it. */
function chessProbe(state: any, seat: number, payload: any, now: number) {
  const probe = JSON.parse(JSON.stringify(state));
  try {
    getGame("chess").action(probe, seat as any, { userId: 0, name: "bot", seat } as any, payload, now);
    return probe;
  } catch {
    return null;
  }
}

function chessBotMove(state: any, moves: any[], botSeat: number, botColour: "w" | "b", diff: Difficulty, now: number) {
  if (diff === "easy") return moves[Math.floor(Math.random() * moves.length)];

  const payloads = moves.map((m) => ({ from: m.from, to: m.to, promotion: (m as any).promotion }));
  const probes = payloads.map((p) => chessProbe(state, botSeat, p, now));

  if (diff === "medium") {
    // 1-ply: take free captures and promotions most of the time, else random.
    let best = -1;
    let bestGain = 0;
    for (let i = 0; i < probes.length; i++) {
      if (!probes[i]) continue;
      const gain = material(probes[i].board, botColour) - material(state.board, botColour);
      if (gain > bestGain) {
        bestGain = gain;
        best = i;
      }
    }
    if (best >= 0 && bestGain > 0.5 && Math.random() < 0.85) return moves[best];
    return moves[Math.floor(Math.random() * moves.length)];
  }

  // hard: material gain minus the opponent's best immediate reply.
  let bestIdx = -1;
  let bestScore = -Infinity;
  for (let i = 0; i < probes.length; i++) {
    const probe = probes[i];
    if (!probe) continue;
    let s = material(probe.board, botColour) - material(state.board, botColour);
    if (probe.turn !== botColour && inCheck(probe.board, probe.turn)) s += 0.4; // gave check
    let worst = 0;
    const replySeat = probe.turn === "w" ? Number(state.whiteSeat) : 1 - Number(state.whiteSeat);
    for (const r of legalMoves(probe)) {
      const rp = chessProbe(probe, replySeat, { from: r.from, to: r.to, promotion: (r as any).promotion }, now);
      if (!rp) continue;
      const loss = material(probe.board, botColour) - material(rp.board, botColour);
      if (loss > worst) worst = loss;
    }
    s -= worst * 0.85;
    s += (Math.random() - 0.5) * 0.2; // keep games from being identical
    if (s > bestScore) {
      bestScore = s;
      bestIdx = i;
    }
  }
  return bestIdx >= 0 ? moves[bestIdx] : moves[Math.floor(Math.random() * moves.length)];
}

// ----------------------------------------------------------------- pool ----

function poolLegalTargets(state: any, botSeat: number): { targets: Ball[]; onEight: boolean; myGroup: string | null } {
  const balls: Ball[] = (state.balls ?? []) as Ball[];
  const myGroup: string | null = state.groups?.[botSeat] ?? null;
  if (!myGroup) {
    return {
      targets: balls.filter((b) => !b.potted && b.id !== 0 && b.id !== 8),
      onEight: false,
      myGroup: null,
    };
  }
  const own = balls.filter((b) => !b.potted && groupOf(b.id) === myGroup);
  if (own.length === 0) {
    return {
      targets: balls.filter((b) => !b.potted && b.id === 8),
      onEight: true,
      myGroup,
    };
  }
  return { targets: own, onEight: false, myGroup };
}

function isLegalPoolFirstHit(firstHit: number | null, myGroup: string | null, onEight: boolean): boolean {
  if (firstHit === null) return false;
  if (onEight) return firstHit === 8;
  if (!myGroup) return firstHit !== 8;
  return groupOf(firstHit) === myGroup;
}

/** Find a valid, collision-free, pocket-clear cue-ball placement. Hard lines up straight behind a target pot. */
function poolBotPlace(state: any, botSeat: number, diff: Difficulty): { x: number; y: number } {
  const balls: Ball[] = (state.balls ?? []) as Ball[];
  const { targets } = poolLegalTargets(state, botSeat);

  if (diff !== "easy") {
    let best: { x: number; y: number; score: number } | null = null;
    for (const t of targets) {
      for (const [px, py] of POCKETS) {
        const dx = px - t.x;
        const dy = py - t.y;
        const dTP = Math.hypot(dx, dy);
        if (dTP < 0.04) continue;
        const ux = dx / dTP;
        const uy = dy / dTP;
        const standoffs = diff === "hard" ? [0.22, 0.34, 0.48, 0.16] : [0.3, 0.45];
        for (const dist of standoffs) {
          const cx = t.x - ux * dist;
          const cy = t.y - uy * dist;
          if (!isValidCueSpot(balls, cx, cy)) continue;
          // Ensure direct path from (cx, cy) -> t -> pocket has no blocker.
          const blocked = balls.some((b) => {
            if (b.potted || b.id === 0 || b.id === t.id) return false;
            const bdx = b.x - cx;
            const bdy = b.y - cy;
            const proj = bdx * ux + bdy * uy;
            if (proj <= 0 || proj >= dist + dTP) return false;
            const perp = Math.abs(bdx * uy - bdy * ux);
            return perp < BALL_R * 2.08;
          });
          if (blocked) continue;
          const score = 10 - dTP - Math.abs(dist - 0.28) * 1.5;
          if (!best || score > best.score) best = { x: cx, y: cy, score };
        }
      }
    }
    if (best) return { x: best.x, y: best.y };
  }

  // Preferred open spots, then concentric deterministic fallback.
  const pref: [number, number][] = [
    [TABLE_W * 0.24, TABLE_H * 0.5],
    [TABLE_W * 0.5, TABLE_H * 0.5],
    [TABLE_W * 0.35, TABLE_H * 0.3],
    [TABLE_W * 0.35, TABLE_H * 0.7],
    [TABLE_W * 0.65, TABLE_H * 0.3],
    [TABLE_W * 0.65, TABLE_H * 0.7],
  ];
  for (const [x, y] of pref) {
    if (isValidCueSpot(balls, x, y)) return { x, y };
  }
  for (let x = 0.12; x <= TABLE_W - 0.12; x += BALL_R * 1.5) {
    for (let y = 0.12; y <= TABLE_H - 0.12; y += BALL_R * 1.5) {
      if (isValidCueSpot(balls, x, y)) return { x, y };
    }
  }
  return { x: TABLE_W * 0.24, y: TABLE_H * 0.5 };
}

/** Realistic aim search across all 3 difficulties; respects potted status, legal first hits, and 8-ball rules. */
function poolBotShot(state: any, botSeat: number, diff: Difficulty): { angle: number; power: number; spinX: number; spinY: number } {
  const balls: Ball[] = (state.balls ?? []) as Ball[];
  const cue = balls[0];
  const maxPower = Number(state.config?.maxPower ?? 1);

  // Opening break shot: drive firmly into the apex of the rack.
  if (!state.breakDone) {
    const jitter = diff === "easy" ? (Math.random() - 0.5) * 6 : diff === "medium" ? (Math.random() - 0.5) * 2.4 : (Math.random() - 0.5) * 0.9;
    const baseAngle = Math.atan2(TABLE_H / 2 - cue.y, TABLE_W * 0.72 - cue.x) * (180 / Math.PI);
    const power = diff === "easy" ? 0.72 + Math.random() * 0.16 : diff === "medium" ? 0.86 + Math.random() * 0.12 : 0.96;
    return { angle: baseAngle + jitter, power: Math.min(1, power), spinX: 0, spinY: diff === "hard" ? 0.15 : 0 };
  }

  const { targets, onEight, myGroup } = poolLegalTargets(state, botSeat);
  if (targets.length === 0) {
    return { angle: 0, power: 0.45, spinX: 0, spinY: 0 };
  }

  let bestPot: { angle: number; power: number; score: number } | null = null;
  let bestSafe: { angle: number; power: number; score: number } | null = null;

  const powerSamples = diff === "hard" ? [0.42, 0.62, 0.82] : [0.58];

  for (const t of targets) {
    for (const [px, py] of POCKETS) {
      const tpx = px - t.x;
      const tpy = py - t.y;
      const dTP = Math.hypot(tpx, tpy);
      if (dTP < 1e-5) continue;
      const gx = t.x - (tpx / dTP) * (2 * BALL_R);
      const gy = t.y - (tpy / dTP) * (2 * BALL_R);
      const cx = gx - cue.x;
      const cy = gy - cue.y;
      const dCP = Math.hypot(cx, cy);
      if (dCP < 1e-5) continue;

      // Skip impossible back-cuts (> 78°).
      const cutCos = (cx * tpx + cy * tpy) / (dCP * dTP);
      if (cutCos < 0.2) continue;

      const angle = (Math.atan2(cy, cx) * 180) / Math.PI;
      const basePower = Math.min(0.92, Math.max(0.32, 0.28 + (dCP + dTP) * 0.24 + (1 - cutCos) * 0.22));
      const candidates = diff === "hard" ? [basePower, ...powerSamples] : [basePower];

      for (const power of candidates) {
        const copy = balls.map((b) => ({ ...b }));
        let res: { firstHit: number | null; potted: number[] };
        try {
          res = simulate(copy, { angle, power, spinX: 0, spinY: 0 }, maxPower);
        } catch {
          continue;
        }
        const legalHit = isLegalPoolFirstHit(res.firstHit, myGroup, onEight);
        const scratched = res.potted.includes(0);
        const earlyEight = !onEight && res.potted.includes(8);
        if (!legalHit || scratched || earlyEight) continue;

        const ownPotted = res.potted.filter((id) =>
          onEight ? id === 8 : id !== 0 && id !== 8 && (!myGroup || groupOf(id) === myGroup)
        ).length;
        const oppPotted = res.potted.filter((id) => myGroup && id !== 0 && id !== 8 && groupOf(id) !== myGroup).length;

        if (ownPotted > 0) {
          const score = ownPotted * 12 - oppPotted * 3 + cutCos * 2.5 - dTP * 1.4 - dCP * 0.35;
          if (!bestPot || score > bestPot.score) {
            bestPot = { angle, power, score };
          }
          if (diff !== "hard") break;
        }
      }
    }
  }

  if (bestPot) {
    const jitter =
      diff === "easy"
        ? (Math.random() - 0.5) * 9.5
        : diff === "medium"
          ? (Math.random() - 0.5) * 3.1
          : (Math.random() - 0.5) * 0.35;
    return {
      angle: bestPot.angle + jitter,
      power: Math.min(1, Math.max(0.18, bestPot.power)),
      spinX: 0,
      spinY: 0,
    };
  }

  // Fallback: aim cleanly at an unblocked legal ball without scratching or potting 8 early.
  for (const t of targets) {
    const d = Math.hypot(t.x - cue.x, t.y - cue.y);
    const angle = (Math.atan2(t.y - cue.y, t.x - cue.x) * 180) / Math.PI;
    const power = Math.min(0.65, Math.max(0.3, 0.25 + d * 0.25));
    const copy = balls.map((b) => ({ ...b }));
    try {
      const res = simulate(copy, { angle, power, spinX: 0, spinY: 0 }, maxPower);
      const legalHit = isLegalPoolFirstHit(res.firstHit, myGroup, onEight);
      if (legalHit && !res.potted.includes(0) && (onEight || !res.potted.includes(8))) {
        const score = 5 - d;
        if (!bestSafe || score > bestSafe.score) bestSafe = { angle, power, score };
      }
    } catch {
      continue;
    }
  }

  if (bestSafe) {
    const jitter = diff === "easy" ? (Math.random() - 0.5) * 6 : diff === "medium" ? (Math.random() - 0.5) * 2 : 0;
    return { angle: bestSafe.angle + jitter, power: bestSafe.power, spinX: 0, spinY: 0 };
  }

  // Snookered: try simple single-cushion kick angles toward a legal ball (hard & medium).
  if (diff !== "easy") {
    for (let deg = 0; deg < 360; deg += diff === "hard" ? 10 : 20) {
      const copy = balls.map((b) => ({ ...b }));
      try {
        const res = simulate(copy, { angle: deg, power: 0.62, spinX: 0, spinY: 0 }, maxPower);
        if (
          isLegalPoolFirstHit(res.firstHit, myGroup, onEight) &&
          !res.potted.includes(0) &&
          (onEight || !res.potted.includes(8))
        ) {
          return { angle: deg, power: 0.62, spinX: 0, spinY: 0 };
        }
      } catch {
        continue;
      }
    }
  }

  // Last resort: tap directly toward the nearest legal target.
  const nearest = targets.reduce((a, b) =>
    Math.hypot(a.x - cue.x, a.y - cue.y) <= Math.hypot(b.x - cue.x, b.y - cue.y) ? a : b
  );
  return {
    angle: (Math.atan2(nearest.y - cue.y, nearest.x - cue.x) * 180) / Math.PI,
    power: 0.45,
    spinX: 0,
    spinY: 0,
  };
}

// ----------------------------------------------------------------- main ----

/**
 * Advance a practice match if the bot is due to move. No-op for normal rooms.
 * `force` bypasses the pacing gate (used by the E2E verification script).
 * `knownRoom` lets the poll route pass the row it just read so no-op polls
 * cost no extra query. Returns true when the bot actually submitted a move
 * (callers must then re-read the room instead of reusing their copy).
 */
export async function botStep(roomId: number, force = false, knownRoom?: RoomRow | null): Promise<boolean> {
  const room = knownRoom ?? (await getRoom(roomId));
  if (!room || Number(room.is_practice) !== 1 || room.state !== "playing") return false;

  const mod = getGame(room.game);
  if (mod.unavailable) return false;
  const state = JSON.parse(room.game_state_json || "{}");
  if (mod.isFinished(state)) return false;

  const diff = roomDifficulty(room);
  // Quiz progress token changes when either player has used their one attempt
  // or the shared question is resolved, so the house bot can answer once.
  const quizProgress = state.question
    ? `${(state.question.answers ?? []).map((answer: string | null) => (answer == null ? 0 : 1)).join("")}:${state.question.outcome ?? "open"}`
    : Array.isArray(state.slots)
    ? state.slots.reduce(
        (n: number, s: any) => n + (s?.resolvedBy != null || s?.skipped ? 1 : 0) + (s?.wrongBy?.length ? 1 : 0),
        0
      )
    : 0;
  const gate = `${roomId}:${room.game}:${state.round ?? state.turn ?? 0}:${state.kicksLog?.length ?? 0}:${quizProgress}`;
  const now = Date.now();
  // Quiz uses persisted per-question thinking timestamps (`roundStartAt`) so
  // delays survive serverless cold starts and never fire instantaneously on Q1.
  if (room.game !== "quiz" && !force && now - (lastStep.get(gate) ?? 0) < (PACING[room.game] ?? 2000)) return false;

  // Most polls fall inside the pace gate. Avoid loading the room roster unless
  // this request may actually produce a bot action.
  const players = await roomPlayers(roomId);
  const bot = players.find((p) => p.username === PRACTICE_BOT_USERNAME);
  if (!bot) return false;

  // Persisted pace gate: lastMove survives cold starts, so a fresh instance
  // cannot move again immediately just because its in-memory map is empty.
  // (Matches were moving on nearly every poll — the bot "played itself".)
  if (!force && room.game !== "quiz") {
    const lm = state.lastMove;
    if (lm && Number(lm.seat) === Number(bot.seat) && now - Number(lm.at ?? 0) < (PACING[room.game] ?? 2000)) return false;
  }

  const actor = { userId: Number(bot.user_id), name: bot.display_name || bot.username, seat: bot.seat };
  let payload: any = null;

  switch (room.game) {
    case "chess": {
      const botIsWhite = Number(state.whiteSeat) === Number(bot.seat);
      if ((state.turn === "w") !== botIsWhite) return false; // human to move
      const moves = legalMoves(state);
      if (!moves.length) return false;
      const m = chessBotMove(state, moves, Number(bot.seat), botIsWhite ? "w" : "b", diff, now);
      payload = { from: m.from, to: m.to, promotion: (m as any).promotion };
      break;
    }
    case "match3": {
      // Real-time score attack on a dynamic (default 12×8) board. Enumerate
      // every orthogonal adjacent pair (including direct special swaps), sample
      // deterministically per difficulty, and score probes by points gained.
      const board = state.boards?.[bot.seat];
      const rows = board?.length ?? 0;
      const cols = board?.[0]?.length ?? 0;
      if (!rows || !cols) return false;
      const pairs: { from: [number, number]; to: [number, number] }[] = [];
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (c + 1 < cols) pairs.push({ from: [r, c], to: [r, c + 1] });
          if (r + 1 < rows) pairs.push({ from: [r, c], to: [r + 1, c] });
        }
      }
      const rnd = rng(((now >>> 0) ^ Math.imul(roomId, 2654435761)) >>> 0);
      for (let i = pairs.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
      }
      const tries = Math.min(pairs.length, diff === "hard" ? 90 : diff === "medium" ? 24 : 30);
      type SwapPayload = { from: [number, number]; to: [number, number] };
      const legal: { payload: SwapPayload; gain: number }[] = [];
      let best: { payload: SwapPayload; gain: number } | null = null;
      for (let i = 0; i < tries; i++) {
        const cand = pairs[i];
        // Probe a lightweight copy: cascade replays (`fx`/`seatFx`) can hold
        // dozens of board snapshots and are never read while scoring a move.
        const probeBoards: Cell[][][] = [state.boards[0], state.boards[1]];
        probeBoards[bot.seat] = (board as Cell[][]).map((row) => row.map((cell) => ({ ...cell })));
        const probe = {
          ...state,
          boards: probeBoards,
          scores: [...(state.scores ?? [0, 0])],
          meters: [...(state.meters ?? [0, 0])],
          randStates: [...(state.randStates ?? [1, 1])],
          nextIds: state.nextIds ? [...state.nextIds] : [1, 1],
          result: null,
          lastMove: null,
          fx: null,
          seatFx: [null, null],
        };
        const before = probe.scores[bot.seat] ?? 0;
        try {
          mod.action(probe, bot.seat, actor, { from: cand.from, to: cand.to }, now);
        } catch {
          continue; // not a matching swap - try another
        }
        const gain = (probe.scores[bot.seat] ?? 0) - before;
        const entry = { payload: { from: cand.from, to: cand.to }, gain };
        legal.push(entry);
        if (diff === "easy") {
          best = entry; // easy takes the first legal swap it stumbles on
          break;
        }
        if (!best || gain > best.gain) best = entry;
        if (diff === "hard" && best.gain >= 1200) break; // cascade (+1,000) or combo found
      }
      if (diff === "medium" && legal.length > 1) {
        // Medium plays a good move, not the perfect cascade every time:
        // pick from the top few scoring swaps instead of the argmax.
        const top = [...legal].sort((a, b) => b.gain - a.gain).slice(0, Math.min(3, legal.length));
        payload = top[Math.floor(rnd() * top.length)].payload;
      } else {
        payload = best?.payload ?? null;
      }
      if (!payload) return false;
      break;
    }
    case "quiz": {
      const current = state.question;
      const q = current?.q;
      const phase = state.phase ?? (q ? "playing" : "countdown");
      if (
        state.result ||
        (phase !== "playing" && phase !== "overtime") ||
        !q ||
        current.outcome != null ||
        current.answers?.[bot.seat] != null ||
        (Array.isArray(current.wrongBy) && current.wrongBy.includes(bot.seat))
      ) return false;
      if (phase === "playing" && state.sessionEndsAt && now >= state.sessionEndsAt && state.scores?.[0] !== state.scores?.[1]) {
        return false;
      }

      if (!force) {
        // Deterministic per-question reaction delay anchored to server `roundStartAt`
        // so players always get fair reading time on every serverless instance.
        const delaySeed =
          (Math.imul(roomId, 2654435761) ^ Math.imul(Number(state.round ?? 1), 40503) ^ Math.imul(Number(q.id ?? 1), 97531)) >>> 0;
        const r = rng(delaySeed || 1)();
        const [minMs, maxMs] =
          diff === "easy" ? [4200, 7800] : diff === "hard" ? [1600, 3400] : [2700, 5400];
        const roundStart = Number(state.roundStartAt ?? 0);
        let readyAt = roundStart + minMs + r * (maxMs - minMs);

        // If the human already spent their wrong attempt, don't stall them long.
        const humanSeat = Number(bot.seat) === 0 ? 1 : 0;
        const humanWrongAt = Array.isArray(current.wrongAt) ? current.wrongAt[humanSeat] : null;
        if (typeof humanWrongAt === "number" && humanWrongAt > 0) {
          readyAt = Math.min(readyAt, humanWrongAt + 1400);
        }
        if (now < readyAt) return false;
      }

      const accuracy = diff === "easy" ? 0.35 : diff === "hard" ? 0.8 : 0.58;
      const targetNorm = normalizeAnswer(String(q.answer));
      const wrongOptions = (q.options ?? []).filter((option: string) => normalizeAnswer(option) !== targetNorm);
      const right = Math.random() < accuracy;
      const answer = right
        ? String(q.answer)
        : wrongOptions.length
          ? wrongOptions[Math.floor(Math.random() * wrongOptions.length)]
          : String((q.options ?? [])[0] ?? "zzz-incorrect");
      payload = { round: state.round, questionId: q.id, text: answer };
      break;
    }
    case "pool": {
      if (Number(state.turn) !== Number(bot.seat)) return false;
      // Wait for the previous shot replay to settle plus a short human-like pause
      // so the bot never fires mid-animation while still staying comfortably inside 15s.
      if (!force && typeof state.turnStartsAt === "number") {
        const thinkMs = diff === "easy" ? 1500 : diff === "medium" ? 1150 : 850;
        if (now < state.turnStartsAt + thinkMs) return false;
      }
      // Called-pocket rule: on the black, the bot must call its pocket first.
      const botGroup = (state.groups?.[bot.seat] ?? null) as any;
      const botOnEight = !!botGroup && !(state.balls as any[]).some((b) => !b.potted && groupOf(b.id) === botGroup);
      if (botOnEight && state.calledPocket?.seat !== bot.seat) {
        const eightBall = (state.balls as any[]).find((b) => b.id === 8);
        if (eightBall) {
          let pocket = 0;
          let bd = Infinity;
          POCKETS.forEach((p, i) => {
            const d = Math.hypot(p[0] - eightBall.x, p[1] - eightBall.y);
            if (d < bd) { bd = d; pocket = i; }
          });
          await submitAction(roomId, Number(bot.user_id), { type: "call-pocket", pocket }).catch(() => {});
        }
      }
      if (state.ballInHand?.[bot.seat]) {
        const spot = poolBotPlace(state, Number(bot.seat), diff);
        payload = { type: "place", x: spot.x, y: spot.y };
      } else {
        const shot = poolBotShot(state, Number(bot.seat), diff);
        payload = { type: "shoot", angle: shot.angle, power: shot.power, spin: shot.spinY, spinX: shot.spinX, spinY: shot.spinY };
      }
      break;
    }
    case "penalty": {
      // Phased shootout: the bot shoots during "aim" and dives during
      // "flight", reacting to the locked shot exactly like a human keeper —
      // with a difficulty-based reaction delay and read error.
      const totalKicks = Number(state.kicksTaken?.[0] ?? 0) + Number(state.kicksTaken?.[1] ?? 0);
      const first = Number(state.firstShooter ?? 0);
      const kicker = totalKicks % 2 === 0 ? first : 1 - first;
      const kickIndex = totalKicks;
      const clamp01 = (n: number) => Math.max(-0.3, Math.min(1.3, n));
      if (Number(bot.seat) === kicker) {
        if (state.phase !== "aim" || state.pending?.shot) return false;
        if (!force) await new Promise((resolve) => setTimeout(resolve, diff === "easy" ? 900 : diff === "medium" ? 550 : 250));
        let target: { x: number; y: number };
        let power: number;
        if (diff === "easy") {
          target = { x: 0.3 + Math.random() * 0.4, y: 0.35 + Math.random() * 0.4 };
          power = 0.35 + Math.random() * 0.2;
        } else if (diff === "medium") {
          const left = Math.random() < 0.5;
          target = { x: left ? 0.08 + Math.random() * 0.12 : 0.8 + Math.random() * 0.12, y: Math.random() < 0.5 ? 0.14 + Math.random() * 0.2 : 0.66 + Math.random() * 0.2 };
          power = 0.55 + Math.random() * 0.2;
        } else {
          const left = Math.random() < 0.5;
          target = { x: left ? 0.04 + Math.random() * 0.08 : 0.88 + Math.random() * 0.08, y: Math.random() < 0.6 ? 0.06 + Math.random() * 0.16 : 0.8 + Math.random() * 0.14 };
          power = 0.8 + Math.random() * 0.18;
        }
        payload = { type: "shoot", target, power, kickIndex };
      } else {
        if (state.phase !== "flight" || state.pending?.save || !state.pending?.shot) return false;
        if (!force) await new Promise((resolve) => setTimeout(resolve, diff === "easy" ? 420 : diff === "medium" ? 200 : 100));
        const shotTarget = state.pending.shot.target as { x: number; y: number };
        let target: { x: number; y: number };
        let effort: number;
        if (diff === "easy") {
          // Poor read: often guesses the mirror side or stays central.
          const roll = Math.random();
          if (roll < 0.45) target = { x: clamp01(1 - Number(shotTarget.x)), y: clamp01(Number(shotTarget.y)) };
          else if (roll < 0.7) target = { x: 0.5, y: 0.55 };
          else target = { x: clamp01(Number(shotTarget.x) + (Math.random() - 0.5) * 0.6), y: clamp01(Number(shotTarget.y) + (Math.random() - 0.5) * 0.5) };
          effort = 0.3 + Math.random() * 0.25;
        } else if (diff === "medium") {
          target = {
            x: clamp01(Number(shotTarget.x) + (Math.random() - 0.5) * 0.36),
            y: clamp01(Number(shotTarget.y) + (Math.random() - 0.5) * 0.3),
          };
          effort = 0.55 + Math.random() * 0.25;
        } else {
          target = {
            x: clamp01(Number(shotTarget.x) + (Math.random() - 0.5) * 0.14),
            y: clamp01(Number(shotTarget.y) + (Math.random() - 0.5) * 0.12),
          };
          effort = 0.85 + Math.random() * 0.15;
        }
        payload = { type: "save", target, effort, kickIndex };
      }
      break;
    }
    case "wordfrenzy": {
      // Submit real formable words. Easy: short ones. Hard: hunts the longest.
      const { formableWords } = await import("./games/wordfrenzy");
      const letters: string[] = Array.isArray(state.letters) ? state.letters : [];
      const mine: string[] = Array.isArray(state.words?.[Number(bot.seat)]) ? state.words[Number(bot.seat)] : [];
      const candidates = formableWords(letters).filter((w: string) => !mine.includes(w));
      if (!candidates.length) return false;
      const rnd = rng(((now >>> 0) ^ Math.imul(roomId, 2246822519)) >>> 0);
      const byLen = (list: string[]) => list.sort((a, b) => b.length - a.length);
      let poolWords = candidates;
      if (diff === "easy") poolWords = candidates.filter((w: string) => w.length <= 4);
      else if (diff === "medium") poolWords = candidates.filter((w: string) => w.length <= 5);
      if (!poolWords.length) poolWords = candidates;
      const sorted = byLen([...poolWords]);
      const top = sorted.slice(0, Math.max(1, Math.floor(sorted.length * (diff === "hard" ? 0.15 : 0.4))));
      const word = top[Math.floor(rnd() * top.length)];
      payload = { word };
      break;
    }
    default:
      return false;
  }

  lastStep.set(gate, now);
  try {
    await submitAction(roomId, Number(bot.user_id), payload);
    return true;
  } catch {
    /* lost a race with the human or the round moved on - harmless */
    return false;
  }
}