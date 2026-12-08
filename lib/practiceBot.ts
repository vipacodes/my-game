import { get, run } from "./db";
import { getRoom, roomPlayers, submitAction } from "./gameRuntime";
import { getGame } from "./games";
import { legalMoves } from "./games/chess";
import { rng } from "./games/types";

/**
 * Practice bot — a clearly-labelled house opponent for free practice sessions.
 *
 * Practice rooms are creditless and never settle prizes. The bot has no timer
 * of its own: serverless has no background workers, so it takes a step when
 * someone polls the match, rate-limited to keep its turns paced and predictable.
 * All practice rooms use the same fixed, balanced behavior; there are no bot
 * difficulty modes or per-room level settings.
 */

export const PRACTICE_BOT_USERNAME = "practice_bot";

/** Minimum ms between two bot steps per game (approximate "thinking" pace). */
const PACING: Record<string, number> = {
  chess: 900,
  match3: 1400,
  quiz: 2000,
  pool: 1500,
};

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

function chessBotMove(state: any, moves: any[], botSeat: number, botColour: "w" | "b", now: number) {
  const payloads = moves.map((m) => ({ from: m.from, to: m.to, promotion: (m as any).promotion }));
  const probes = payloads.map((p) => chessProbe(state, botSeat, p, now));

  // Prefer a free capture or promotion most of the time; otherwise play a
  // legal move at random so practice games remain varied.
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
  if (!force && now - (lastStep.get(gate) ?? 0) < (PACING[room.game] ?? 2000)) return;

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
      const m = chessBotMove(state, moves, Number(bot.seat), botIsWhite ? "w" : "b", now);
      payload = { from: m.from, to: m.to, promotion: (m as any).promotion };
      break;
    }
    case "match3": {
      // Probe a small, fixed sample of adjacent swaps and take the first legal one.
      const rnd = rng((now ^ (roomId * 2654435761)) >>> 0);
      for (let i = 0; i < 24 && !payload; i++) {
        const r = Math.floor(rnd() * 8);
        const c = Math.floor(rnd() * 8);
        const horiz = rnd() < 0.5;
        const r2 = r + (horiz ? 0 : 1);
        const c2 = c + (horiz ? 1 : 0);
        if (r2 > 7 || c2 > 7) continue;
        const probe = JSON.parse(JSON.stringify(state));
        try {
          mod.action(probe, bot.seat, actor, { from: [r, c], to: [r2, c2] }, now);
          payload = { from: [r, c], to: [r2, c2] };
        } catch {
          continue; // not a matching swap - try another
        }
      }
      if (!payload) return;
      break;
    }
    case "quiz": {
      const current = state.question;
      const q = current?.q;
      const cfg = { questionMs: 20_000, ...(state.config ?? {}) };
      if (
        state.result ||
        !q ||
        current.outcome != null ||
        current.answers?.[bot.seat] != null ||
        now - (state.roundStartAt ?? 0) >= cfg.questionMs
      ) return;
      const accuracy = 0.5;
      const wrongOptions = (q.options ?? []).filter((option: string) => option !== q.answer);
      const right = Math.random() < accuracy;
      const answer = right
        ? String(q.answer)
        : wrongOptions.length
        ? wrongOptions[Math.floor(Math.random() * wrongOptions.length)]
        : "zzz-incorrect";
      payload = { round: state.round, questionId: q.id, text: answer };
      break;
    }
    case "pool": {
      if (Number(state.turn) !== Number(bot.seat)) return;
      if (state.ballInHand?.[bot.seat]) {
        payload = { type: "place", x: 0.2 + Math.random() * 1.6, y: 0.15 + Math.random() * 0.7 };
      } else {
        payload = {
          type: "shoot",
          angle: Math.random() * 360,
          power: 0.5 + Math.random() * 0.3,
          spin: 0,
        };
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