import { get, run } from "./db";
import { getRoom, roomPlayers, submitAction } from "./gameRuntime";
import { getGame } from "./games";
import { legalMoves, inCheck } from "./games/chess";
import { normalizeAnswer } from "./games/quiz";
import { rng } from "./games/types";
import { simulate, groupOf, BALL_R } from "./games/pool";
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
  chess: 900,
  match3: 1400,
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

const POCKETS: [number, number][] = [
  [0, 0],
  [1, 0],
  [2, 0],
  [0, 1],
  [1, 1],
  [2, 1],
];

/** Hard-level aim: search every ball-pocket pair for a real potting shot. */
function poolAim(state: any, botSeat: number): { angle: number; power: number } | null {
  const balls = state.balls;
  const cue = balls[0];
  const myGroup = state.groups[botSeat];
  const targets = balls.filter(
    (b: any) => b.id !== 0 && b.id !== 8 && (!myGroup || groupOf(b.id) === myGroup)
  );
  let best: { angle: number; power: number; score: number } | null = null;
  for (const t of targets as any[]) {
    for (const [px, py] of POCKETS) {
      const tpx = px - t.x;
      const tpy = py - t.y;
      const dTP = Math.hypot(tpx, tpy);
      if (dTP < 1e-6) continue;
      const gx = t.x - (tpx / dTP) * 2 * BALL_R; // ghost-ball point
      const gy = t.y - (tpy / dTP) * 2 * BALL_R;
      const cx = gx - cue.x;
      const cy = gy - cue.y;
      const dCP = Math.hypot(cx, cy);
      if (dCP < 1e-6) continue;
      const angle = (Math.atan2(cy, cx) * 180) / Math.PI;
      const power = Math.min(0.95, Math.max(0.35, 0.3 + (dCP + dTP) * 0.28));
      const copy = JSON.parse(JSON.stringify(balls));
      let res: { firstHit: number | null; potted: number[] };
      try {
        res = simulate(copy, { angle, power, spin: 0 }, state.config.maxPower);
      } catch {
        continue;
      }
      if (res.potted.includes(t.id) && !res.potted.includes(0)) {
        const score = 10 - dTP - dCP * 0.3;
        if (!best || score > best.score) best = { angle, power, score };
      }
    }
  }
  if (best) return { angle: best.angle, power: best.power };
  // No pot found: nudge the nearest legal ball instead of spraying randomly.
  let nearest: any = null;
  let nd = Infinity;
  for (const b of targets as any[]) {
    const d = Math.hypot(b.x - cue.x, b.y - cue.y);
    if (d < nd) {
      nd = d;
      nearest = b;
    }
  }
  if (!nearest) return null;
  return {
    angle: (Math.atan2(nearest.y - cue.y, nearest.x - cue.x) * 180) / Math.PI,
    power: 0.55,
  };
}

// ----------------------------------------------------------------- main ----

/**
 * Advance a practice match if the bot is due to move. No-op for normal rooms.
 * `force` bypasses the pacing gate (used by the E2E verification script).
 */
export async function botStep(roomId: number, force = false): Promise<void> {
  const room = await getRoom(roomId);
  if (!room || Number(room.is_practice) !== 1 || room.state !== "playing") return;

  const mod = getGame(room.game);
  if (mod.unavailable) return;
  const state = JSON.parse(room.game_state_json || "{}");
  if (mod.isFinished(state)) return;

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
  if (room.game !== "quiz" && !force && now - (lastStep.get(gate) ?? 0) < (PACING[room.game] ?? 2000)) return;

  // Most polls fall inside the pace gate. Avoid loading the room roster unless
  // this request may actually produce a bot action.
  const players = await roomPlayers(roomId);
  const bot = players.find((p) => p.username === PRACTICE_BOT_USERNAME);
  if (!bot) return;

  const actor = { userId: Number(bot.user_id), name: bot.display_name || bot.username, seat: bot.seat };
  let payload: any = null;

  switch (room.game) {
    case "chess": {
      const botIsWhite = Number(state.whiteSeat) === Number(bot.seat);
      if ((state.turn === "w") !== botIsWhite) return; // human to move
      const moves = legalMoves(state);
      if (!moves.length) return;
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
      if (!rows || !cols) return;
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
      const tries = Math.min(pairs.length, diff === "hard" ? 90 : diff === "medium" ? 36 : 12);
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
      if (diff === "medium" && legal.length > 1 && rnd() < 0.25) {
        // Medium spots good cascades most of the time but occasionally settles
        // for an ordinary match so practice doesn't feel like a perfect solver.
        payload = legal[Math.floor(rnd() * legal.length)].payload;
      } else {
        payload = best?.payload ?? null;
      }
      if (!payload) return;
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
      ) return;
      if (phase === "playing" && state.sessionEndsAt && now >= state.sessionEndsAt && state.scores?.[0] !== state.scores?.[1]) {
        return;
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
        if (now < readyAt) return;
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
      if (Number(state.turn) !== Number(bot.seat)) return;
      if (state.ballInHand?.[bot.seat]) {
        // Hard puts the cue ball mid-table where most shots are available.
        const x = diff === "hard" ? 1.0 : 0.2 + Math.random() * 1.6;
        const y = diff === "hard" ? 0.5 : 0.15 + Math.random() * 0.7;
        payload = { type: "place", x, y };
      } else if (diff === "hard") {
        const aim = poolAim(state, Number(bot.seat));
        payload = aim
          ? { type: "shoot", angle: aim.angle, power: aim.power, spin: 0 }
          : { type: "shoot", angle: Math.random() * 360, power: 0.6, spin: 0 };
      } else {
        payload = {
          type: "shoot",
          angle: Math.random() * 360,
          power: diff === "medium" ? 0.5 + Math.random() * 0.3 : 0.35 + Math.random() * 0.4,
          spin: 0,
        };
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
        if (state.phase !== "aim" || state.pending?.shot) return;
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
        if (state.phase !== "flight" || state.pending?.save || !state.pending?.shot) return;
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
    default:
      return;
  }

  lastStep.set(gate, now);
  try {
    await submitAction(roomId, Number(bot.user_id), payload);
  } catch {
    /* lost a race with the human or the round moved on - harmless */
  }
}