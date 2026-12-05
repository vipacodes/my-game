import { GameModule, PlayerInfo, Seat } from "./types";

/**
 * Penalty Kick Duel - a two-player penalty shootout, fully server-side.
 *
 * Players alternate roles kick by kick: one shoots (picks one of six goal
 * zones plus a power level), the other keeps (picks one zone to dive to).
 * Picks are secret until both are in, so it is a pure mind game - no dice,
 * no luck, no client-side state.
 *
 * Resolution rules (deterministic):
 *   - Keeper dives to the exact zone:        saved if power < 0.85, else goal
 *   - Keeper dives to an adjacent zone:      saved if power < 0.50, else goal
 *   - Any other dive:                        goal
 *   - Timeout with no picks:                 kick voided
 *   - Timeout, shooter picked only:          goal (keeper was too slow)
 *   - Timeout, keeper picked only:           missed (shooter was too slow)
 *
 * Match = `kicksEach` kicks per player (default 5). Level after regulation
 * goes to sudden death, decided pair by pair.
 */

export interface PenaltyConfig {
  kicksEach: number;
  pickSeconds: number;
}

export type KickOutcome = "goal" | "save" | "miss" | "void";

export interface KickRecord {
  kick: number;
  shooter: Seat;
  keeper: Seat;
  zone: number | null;
  power: number | null;
  dive: number | null;
  outcome: KickOutcome;
}

export interface PenaltyState {
  config: PenaltyConfig;
  /** Index of the kick currently being taken (0-based). */
  round: number;
  /** Seat that takes kick 1 — the coin toss, derived from the room seed. */
  firstKickSeat: Seat;
  scores: [number, number];
  shooterPick: { zone: number; power: number } | null;
  keeperPick: { zone: number } | null;
  /** Epoch ms when the current kick's pick window opened (0 = not started). */
  kickStartedAt: number;
  kicks: KickRecord[];
  suddenDeath: boolean;
  result: { winner: Seat | null; reason: string } | null;
}

export const ZONE_LABELS = [
  "top left",
  "top centre",
  "top right",
  "bottom left",
  "bottom centre",
  "bottom right",
];

const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
/**
 * Shooter for a given kick: roles alternate, and the coin toss (seed parity)
 * decides whether seat 0 or seat 1 opens. States saved before the toss
 * existed lack firstKickSeat; they fall back to seat 0 kicking first.
 */
const shooterOf = (state: PenaltyState, round = state.round): Seat =>
  (((round % 2 === 0 ? 0 : 1) + (state.firstKickSeat === 1 ? 1 : 0)) % 2) as Seat;

function isZone(v: any): v is number {
  return Number.isInteger(v) && v >= 0 && v <= 5;
}

/** Orthogonally adjacent zones on the 3x2 goal grid. */
function adjacent(a: number, b: number): boolean {
  const ra = Math.floor(a / 3), ca = a % 3;
  const rb = Math.floor(b / 3), cb = b % 3;
  return (ra === rb && Math.abs(ca - cb) === 1) || (ca === cb && Math.abs(ra - rb) === 1);
}

function resolveZone(state: PenaltyState, zone: number, power: number, dive: number): KickOutcome {
  if (zone === dive) return power < 0.85 ? "save" : "goal";
  if (adjacent(zone, dive)) return power < 0.5 ? "save" : "goal";
  return "goal";
}

function recordKick(state: PenaltyState, outcome: KickOutcome, nowMs: number) {
  const shooter = shooterOf(state);
  state.kicks.push({
    kick: state.kicks.length + 1,
    shooter,
    keeper: other(shooter),
    zone: state.shooterPick?.zone ?? null,
    power: state.shooterPick?.power ?? null,
    dive: state.keeperPick?.zone ?? null,
    outcome,
  });
  if (outcome === "goal") state.scores[shooter] += 1;
  state.round += 1;
  state.shooterPick = null;
  state.keeperPick = null;
  state.kickStartedAt = nowMs;
  maybeFinish(state);
}

function maybeFinish(state: PenaltyState) {
  const regulation = state.config.kicksEach * 2;
  if (state.round < regulation) return;
  const [a, b] = state.scores;
  if (!state.suddenDeath) {
    if (a !== b) {
      state.result = { winner: a > b ? 0 : 1, reason: `won ${Math.max(a, b)}-${Math.min(a, b)} after ${state.config.kicksEach} kicks each` };
    } else {
      state.suddenDeath = true; // level: next pair decides
    }
    return;
  }
  // Sudden death is judged at pair boundaries (even round numbers).
  if (state.round % 2 === 0 && a !== b) {
    state.result = { winner: a > b ? 0 : 1, reason: `won ${Math.max(a, b)}-${Math.min(a, b)} in sudden death` };
  }
}

export const penalty: GameModule<PenaltyConfig, PenaltyState> = {
  slug: "penalty",
  name: "Penalty Duel",
  tagline: "Shootout mind games - out-aim the keeper",
  maxPlayers: 2,
  defaults: { kicksEach: 5, pickSeconds: 20 },

  init(seed: number, config: PenaltyConfig): PenaltyState {
    const firstKickSeat: Seat = Math.abs(Math.round(seed || 0)) % 2 === 1 ? 1 : 0;
    return {
      config: {
        kicksEach: Math.max(1, Math.floor(config?.kicksEach ?? 5)),
        pickSeconds: Math.max(5, Math.floor(config?.pickSeconds ?? 20)),
      },
      round: 0,
      firstKickSeat,
      scores: [0, 0],
      shooterPick: null,
      keeperPick: null,
      kickStartedAt: 0,
      kicks: [],
      suddenDeath: false,
      result: null,
    };
  },

  action(state: PenaltyState, seat: Seat, _actor: PlayerInfo, payload: any, nowMs = Date.now()): void {
    if (state.result) throw new Error("This match is already finished.");
    if (!state.kickStartedAt) state.kickStartedAt = nowMs;

    const shooter = shooterOf(state);
    if (seat === shooter) {
      const zone = payload?.zone;
      const power = Number(payload?.power);
      if (!isZone(zone)) throw new Error("Pick a valid goal zone.");
      if (!Number.isFinite(power) || power < 0.4 || power > 1)
        throw new Error("Power must be between 40% and 100%.");
      state.shooterPick = { zone, power };
    } else {
      const dive = payload?.dive;
      if (!isZone(dive)) throw new Error("Pick a zone to dive to.");
      state.keeperPick = { zone: dive };
    }

    if (state.shooterPick && state.keeperPick) {
      const outcome = resolveZone(state, state.shooterPick.zone, state.shooterPick.power, state.keeperPick.zone);
      recordKick(state, outcome, nowMs);
    }
  },

  tick(state: PenaltyState, nowMs: number): void {
    if (state.result) return;
    const start = state.kickStartedAt || nowMs;
    state.kickStartedAt = start;
    if (nowMs - start > state.config.pickSeconds * 1000) {
      if (!state.shooterPick && !state.keeperPick) recordKick(state, "void", nowMs);
      else if (state.shooterPick && !state.keeperPick) recordKick(state, "goal", nowMs);
      else recordKick(state, "miss", nowMs);
    }
  },

  isFinished(state: PenaltyState): boolean {
    return !!state.result;
  },

  result(state: PenaltyState) {
    if (!state.result) return { winner: null, reason: "" };
    return { winner: state.result.winner, reason: state.result.reason };
  },

  summary(state: PenaltyState): string {
    const [a, b] = state.scores;
    return `Penalty shootout finished ${a}-${b}${state.suddenDeath ? " (sudden death)" : ""}${
      state.result?.winner !== null && state.result ? ` - ${state.result.reason}` : ""
    }`;
  },

  view(state: PenaltyState, seat: Seat, nowMs: number) {
    const shooter = shooterOf(state);
    const myRole: "shooter" | "keeper" | null = state.result ? null : seat === shooter ? "shooter" : "keeper";
    const myPick =
      myRole === "shooter" ? state.shooterPick : myRole === "keeper" ? state.keeperPick : null;
    const start = state.kickStartedAt || nowMs;
    return {
      phase: state.result ? "done" : "pick",
      kick: Math.min(state.round + 1, state.config.kicksEach * 2),
      regulationKicks: state.config.kicksEach * 2,
      suddenDeath: state.suddenDeath,
      extraKicks: state.suddenDeath ? Math.ceil((state.round - state.config.kicksEach * 2) / 2) : 0,
      firstKickSeat: state.firstKickSeat === 1 ? 1 : 0,
      myRole,
      shooterSeat: shooter,
      keeperSeat: other(shooter),
      myPick,
      opponentPicked:
        (myRole === "shooter" && !!state.keeperPick) || (myRole === "keeper" && !!state.shooterPick),
      scores: state.scores,
      kicks: state.kicks,
      zoneLabels: ZONE_LABELS,
      msLeft: state.result ? 0 : Math.max(0, start + state.config.pickSeconds * 1000 - nowMs),
      now: nowMs,
      result: state.result,
    };
  },
};