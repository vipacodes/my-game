import { GameModule, GameResult, PlayerInfo, Seat } from "./types";

/**
 * Penalty Duel — a hidden-intent, swipe-controlled penalty shootout.
 *
 * Each kick has a shooter and a keeper. Both choose independently: the shooter
 * swipes from the ball toward the goal, while the keeper swipes from the goal
 * toward the spot they think the ball will hit. Neither choice is revealed
 * until both are locked. The current format uses three kicks each, then one paired sudden-death round.
 *
 * The server owns every intent and outcome. Client coordinates are normalized
 * against the goal mouth; an aim outside the posts/crossbar is a miss. On-target
 * shots are saved only when the keeper both reads the direction and has enough
 * reach for the shot's power and their dive effort.
 */

export const PENALTY_KICKS_PER_PLAYER = 3;
export const PENALTY_TURN_MS = 10_000;

export interface PenaltyConfig {
  kicksPerPlayer: number;
  turnMs: number;
}

export interface PenaltyTarget {
  /** Relative to the inside of the goal mouth: left=0, right=1. */
  x: number;
  /** Relative to the inside of the goal mouth: bar=0, ground=1. */
  y: number;
}

export interface PenaltyShotIntent {
  target: PenaltyTarget;
  /** Swipe intensity in the range 0..1. Faster swipes make stronger shots. */
  power: number;
  timedOut?: boolean;
}

export interface PenaltySaveIntent {
  target: PenaltyTarget;
  /** Dive intensity in the range 0..1. Faster swipes give the keeper more reach. */
  effort: number;
  timedOut?: boolean;
}

export type PenaltyKickOutcome = "goal" | "saved" | "miss";

export interface PenaltyKick {
  number: number;
  kicker: Seat;
  keeper: Seat;
  suddenDeath: boolean;
  shot: PenaltyShotIntent;
  save: PenaltySaveIntent;
  outcome: PenaltyKickOutcome;
  reason: string;
  at: number;
}

export interface PenaltyState {
  config: PenaltyConfig;
  seed: number;
  firstShooter: Seat;
  scores: [number, number];
  kicksTaken: [number, number];
  kicksLog: PenaltyKick[];
  /** Private choices for the current kick. Never return these directly to clients. */
  pending: {
    shot: PenaltyShotIntent | null;
    save: PenaltySaveIntent | null;
  };
  deadlineAt: number;
  result: GameResult | null;
}

const DEFAULT_CONFIG: PenaltyConfig = {
  kicksPerPlayer: PENALTY_KICKS_PER_PLAYER,
  turnMs: PENALTY_TURN_MS,
};

function currentKicker(state: PenaltyState): Seat {
  const index = state.kicksLog.length;
  return (index % 2 === 0 ? state.firstShooter : (1 - state.firstShooter)) as Seat;
}

function otherSeat(seat: Seat): Seat {
  return (seat === 0 ? 1 : 0) as Seat;
}

function validTarget(value: unknown, label: string): PenaltyTarget {
  if (!value || typeof value !== "object") throw new Error(`Choose a valid ${label} direction.`);
  const point = value as Record<string, unknown>;
  const x = Number(point.x);
  const y = Number(point.y);
  // These generous bounds include every point on the rendered pitch. Values
  // outside the goal itself are retained as intentional wide/high/low misses.
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < -1.2 || x > 2.2 || y < -1 || y > 3.6) {
    throw new Error(`Choose a valid ${label} direction.`);
  }
  return {
    x: Math.round(x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
  };
}

function intensity(value: unknown, label: string): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 1) throw new Error(`Invalid ${label} strength.`);
  return Math.round(n * 1000) / 1000;
}

function missReason(target: PenaltyTarget): string {
  if (target.x < 0) return "Wide left";
  if (target.x > 1) return "Wide right";
  if (target.y < 0) return "Over the bar";
  if (target.y > 1) return "Under the bar";
  return "Off target";
}

function onTarget(target: PenaltyTarget): boolean {
  return target.x >= 0 && target.x <= 1 && target.y >= 0 && target.y <= 1;
}

function decideKick(shot: PenaltyShotIntent, save: PenaltySaveIntent): Pick<PenaltyKick, "outcome" | "reason"> {
  if (shot.timedOut) return { outcome: "miss", reason: "No kick — time expired" };
  if (!onTarget(shot.target)) return { outcome: "miss", reason: missReason(shot.target) };

  // The keeper must read the path AND be able to reach it. Horizontal travel is
  // weighted slightly more than vertical travel to reflect the wider goal.
  const shotPower = shot.power;
  const diveEffort = save.timedOut ? 0.15 : save.effort;
  const keeperDistance = Math.hypot((shot.target.x - 0.5) * 1.1, shot.target.y - 0.52);
  const readError = Math.hypot(
    (shot.target.x - save.target.x) * 1.25,
    shot.target.y - save.target.y
  );
  const maximumReach = 0.48 + diveEffort * 0.24 - shotPower * 0.08;
  const readWindow = 0.10 + diveEffort * 0.17 - shotPower * 0.055;
  const saved = keeperDistance <= maximumReach && readError <= readWindow;

  if (saved) {
    return {
      outcome: "saved",
      reason: save.timedOut ? "Keeper held the middle — saved" : "Saved by the keeper",
    };
  }
  return {
    outcome: "goal",
    reason: save.timedOut ? "Goal — the keeper was too late" : "Goal",
  };
}

function finishIfDecided(state: PenaltyState): void {
  if (state.result) return;
  const [score0, score1] = state.scores;
  const [taken0, taken1] = state.kicksTaken;
  const regular = state.config.kicksPerPlayer;

  // During the regulation shootout, end early once the trailing side cannot
  // catch the leader even if it scores on every remaining attempt.
  if (taken0 <= regular && taken1 <= regular) {
    const remaining0 = Math.max(0, regular - taken0);
    const remaining1 = Math.max(0, regular - taken1);
    if (score0 > score1 + remaining1) {
      state.result = { winner: 0, reason: `Seat 1 wins ${score0}–${score1}; the shootout is out of reach.` };
      return;
    }
    if (score1 > score0 + remaining0) {
      state.result = { winner: 1, reason: `Seat 2 wins ${score1}–${score0}; the shootout is out of reach.` };
      return;
    }
    if (taken0 === regular && taken1 === regular && score0 !== score1) {
      const winner = (score0 > score1 ? 0 : 1) as Seat;
      const winningScore = state.scores[winner];
      const losingScore = state.scores[otherSeat(winner)];
      state.result = { winner, reason: `Shootout won ${winningScore}–${losingScore} after ${regular} kicks each.` };
      return;
    }
  }

  // One paired sudden-death round follows regulation. Resolve only after both
  // players have taken their extra kick; a level pair is a draw.
  const extra0 = Math.max(0, taken0 - regular);
  const extra1 = Math.max(0, taken1 - regular);
  if (extra0 > 0 && extra0 === extra1) {
    if (score0 === score1) {
      state.result = { winner: null, reason: "The shootout remained level after one sudden-death pair." };
      return;
    }
    const winner = (score0 > score1 ? 0 : 1) as Seat;
    state.result = {
      winner,
      reason: `Sudden death: ${state.scores[winner]}–${state.scores[otherSeat(winner)]}.`,
    };
  }
}

function resolveKick(state: PenaltyState, nowMs: number): void {
  const kicker = currentKicker(state);
  const keeper = otherSeat(kicker);
  const timedOutShot: PenaltyShotIntent = {
    target: { x: -0.15, y: 1.2 },
    power: 0.2,
    timedOut: true,
  };
  const timedOutSave: PenaltySaveIntent = {
    target: { x: 0.5, y: 0.52 },
    effort: 0.15,
    timedOut: true,
  };
  const shot = state.pending.shot ?? timedOutShot;
  const save = state.pending.save ?? timedOutSave;
  const adjudication = decideKick(shot, save);
  const number = state.kicksLog.length + 1;
  const suddenDeath = number > state.config.kicksPerPlayer * 2;

  if (adjudication.outcome === "goal") state.scores[kicker]++;
  state.kicksTaken[kicker]++;
  state.kicksLog.push({
    number,
    kicker,
    keeper,
    suddenDeath,
    shot,
    save,
    ...adjudication,
    at: nowMs,
  });
  state.pending = { shot: null, save: null };
  state.deadlineAt = nowMs + state.config.turnMs;
  finishIfDecided(state);
}

export const penalty: GameModule<PenaltyConfig, PenaltyState> = {
  slug: "penalty",
  name: "Penalty Duel",
  tagline: "Swipe to shoot. Read the shot. Win the shootout.",
  maxPlayers: 2,
  defaults: DEFAULT_CONFIG,

  init(seed: number, config: PenaltyConfig): PenaltyState {
    const merged = { ...DEFAULT_CONFIG, ...(config ?? {}) };
    const kicksPerPlayer = Math.max(1, Math.min(10, Math.floor(Number(merged.kicksPerPlayer) || PENALTY_KICKS_PER_PLAYER)));
    const turnMs = Math.max(5_000, Math.min(90_000, Math.floor(Number(merged.turnMs) || PENALTY_TURN_MS)));
    return {
      config: { kicksPerPlayer, turnMs },
      seed: seed >>> 0,
      firstShooter: (seed % 2) as Seat,
      scores: [0, 0],
      kicksTaken: [0, 0],
      kicksLog: [],
      pending: { shot: null, save: null },
      deadlineAt: Date.now() + turnMs,
      result: null,
    };
  },

  action(state: PenaltyState, seat: Seat, actor: PlayerInfo, payload: unknown, nowMs = Date.now()): void {
    if (state.result) throw new Error("This shootout has already finished.");
    const data = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};

    // A deadline is authoritative even if an action arrives between polls.
    if (nowMs >= state.deadlineAt) {
      penalty.tick?.(state, nowMs);
      if (state.result) throw new Error("The shootout has already finished.");
      throw new Error("That kick timed out. Get ready for the next one.");
    }

    if (data.type === "resign") {
      state.result = { winner: otherSeat(seat), reason: `${actor.name} resigned from the shootout.` };
      return;
    }

    if (!Number.isInteger(data.kickIndex) || data.kickIndex !== state.kicksLog.length) {
      throw new Error("That swipe belongs to an earlier kick. Refresh the match.");
    }

    const kicker = currentKicker(state);
    const keeper = otherSeat(kicker);
    if (data.type === "shoot") {
      if (seat !== kicker) throw new Error("It's the keeper's move — wait for the next kick to shoot.");
      if (state.pending.shot) throw new Error("Your shot is already locked in.");
      const shot: PenaltyShotIntent = {
        target: validTarget(data.target, "shot"),
        power: intensity(data.power, "shot"),
      };
      state.pending.shot = shot;
      if (state.pending.save) resolveKick(state, nowMs);
      else state.deadlineAt = nowMs + state.config.turnMs;
      return;
    }

    if (data.type === "save") {
      if (seat !== keeper) throw new Error("You're taking the shot — swipe from the ball to aim.");
      if (state.pending.save) throw new Error("Your dive is already locked in.");
      const save: PenaltySaveIntent = {
        target: validTarget(data.target, "dive"),
        effort: intensity(data.effort, "dive"),
      };
      state.pending.save = save;
      if (state.pending.shot) resolveKick(state, nowMs);
      else state.deadlineAt = nowMs + state.config.turnMs;
      return;
    }

    throw new Error("Unknown penalty action.");
  },

  tick(state: PenaltyState, nowMs: number): void {
    if (state.result || nowMs < state.deadlineAt) return;
    // No action is visible to the opponent until the deadline. A late shooter
    // records a miss; a keeper who doesn't dive stays near the middle of goal.
    resolveKick(state, nowMs);
  },

  isFinished(state: PenaltyState): boolean {
    return state.result !== null;
  },

  result(state: PenaltyState): GameResult {
    return state.result ?? { winner: null, reason: "The shootout is still in progress." };
  },

  summary(state: PenaltyState): string {
    if (state.result) return state.result.reason;
    return `Shootout ${state.scores[0]}–${state.scores[1]} · ${state.kicksLog.length} kicks taken`;
  },

  view: penaltyView,
};

/**
 * Public per-seat view. Pending directions are deliberately never returned,
 * not even to the player who submitted them. Spectators get only readiness
 * indicators; an unplayed shot can never be inferred from a room poll.
 */
export function penaltyView(state: PenaltyState, seat: Seat | null, nowMs = Date.now()) {
  const kickIndex = state.kicksLog.length;
  const kicker = state.result ? null : currentKicker(state);
  const keeper = kicker === null ? null : otherSeat(kicker);
  const role = seat === null || state.result || kicker === null
    ? null
    : seat === kicker
      ? "shooter"
      : "keeper";
  const mySubmitted = role === "shooter"
    ? state.pending.shot !== null
    : role === "keeper"
      ? state.pending.save !== null
      : null;
  const opponentSubmitted = role === "shooter"
    ? state.pending.save !== null
    : role === "keeper"
      ? state.pending.shot !== null
      : null;

  return {
    kicksPerPlayer: state.config.kicksPerPlayer,
    turnMs: state.config.turnMs,
    turnMsLeft: Math.max(0, state.deadlineAt - nowMs),
    firstShooter: state.firstShooter,
    kickIndex,
    kickNumber: kickIndex + 1,
    suddenDeath: kickIndex > state.config.kicksPerPlayer * 2 ||
      (kickIndex === state.config.kicksPerPlayer * 2 && state.result === null),
    kicker,
    keeper,
    myRole: role,
    mySubmitted,
    opponentSubmitted,
    canAct: role !== null && mySubmitted === false,
    scores: [...state.scores],
    kicksTaken: [...state.kicksTaken],
    kicksLog: [...state.kicksLog],
    lastKick: state.kicksLog[state.kicksLog.length - 1] ?? null,
    result: state.result,
    yourSeat: seat,
  };
}
