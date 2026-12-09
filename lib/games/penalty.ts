import { GameModule, GameResult, PlayerInfo, Seat } from "./types";

/**
 * Penalty Duel — a server-authoritative 1v1 penalty shootout.
 *
 * Each kick has a shooter and a keeper, and the roles alternate every kick so
 * both players attack and defend the same number of times. A kick runs in
 * three phases:
 *
 *   1. "aim"    — the shooter swipes from the ball to pick a target point and
 *                 power, then releases to shoot. The keeper cannot see the
 *                 target yet; there is nothing to leak.
 *   2. "flight" — the ball is in the air. Both clients animate the SAME
 *                 deterministic trajectory (see penaltyBallAt) from the locked
 *                 shot. The keeper watches the ball fly and dives by swiping;
 *                 the dive is submitted during the flight window.
 *   3. "reveal" — the server resolves the kick (goal / saved / post / bar /
 *                 miss) from the shot target, the keeper's glove position at
 *                 the moment the ball arrives, and the shot power. A fingertip
 *                 touch on a powerful shot can still spin in — a touch is not
 *                 automatically a save.
 *
 * Scoring: goal = +1 point to the striker, save = +1 point to the keeper,
 * miss/post/bar = 0. Points accumulate across both roles, so the winner is
 * whoever earns more points over the match. Default format is 5 kicks each
 * (configurable to 3 or 10), then sudden-death pairs until the points differ.
 * The server owns the state machine, the flight timing and every outcome;
 * clients only send shot/dive intents and can never submit a score.
 */

export const PENALTY_KICKS_PER_PLAYER = 5;
export const PENALTY_TURN_MS = 15_000;
export const PENALTY_REVEAL_MS = 2_800;
export const PENALTY_READY_MS = 2_100;
export const PENALTY_FLIGHT_GRACE_MS = 400;

export interface PenaltyConfig {
  kicksPerPlayer: number;
  /** Aim window per kick in milliseconds. */
  turnMs: number;
  suddenDeath: boolean;
}

export interface PenaltyTarget {
  /** Relative to the goal mouth: left post = 0, right post = 1. Values outside
   *  [0,1] are deliberate misses wide of the posts. */
  x: number;
  /** Relative to the goal mouth: crossbar = 0, ground = 1. Values outside
   *  [0,1] are deliberate misses over/under. */
  y: number;
}

export interface PenaltyShotIntent {
  target: PenaltyTarget;
  /** Swipe strength in the range 0..1. Stronger shots fly faster and are
   *  harder to save cleanly. */
  power: number;
  timedOut?: boolean;
}

export interface PenaltySaveIntent {
  target: PenaltyTarget;
  /** Dive commitment in the range 0..1. More committed dives travel faster. */
  effort: number;
  /** Server timestamp (ms) at which the dive was received; the keeper can
   *  only be as far as their dive could physically travel by ball arrival. */
  at?: number;
  /** Every position update received during the flight, in order. The keeper
   *  tracks the ball continuously; the glove chases these points at a
   *  physically capped speed, so the outcome is the glove's true position
   *  when the ball arrives — never a teleport. */
  path?: { target: PenaltyTarget; effort: number; at: number }[];
  timedOut?: boolean;
}

export type PenaltyKickOutcome = "goal" | "saved" | "miss" | "post" | "bar";

export interface PenaltyKick {
  number: number;
  kicker: Seat;
  keeper: Seat;
  suddenDeath: boolean;
  shot: PenaltyShotIntent;
  save: PenaltySaveIntent;
  outcome: PenaltyKickOutcome;
  reason: string;
  flightMs: number;
  at: number;
}

export type PenaltyPhase = "ready" | "aim" | "flight" | "reveal" | "finished";

export interface PenaltyState {
  config: PenaltyConfig;
  seed: number;
  firstShooter: Seat;
  phase: PenaltyPhase;
  /** Phase deadline (ready expiry / aim expiry / flight resolution / reveal end). */
  deadlineAt: number;
  flightAt: number | null;
  flightMs: number;
  /** Where the keeper takes guard during "ready" — the glove starts here
   *  when the ball flies, so pre-kick positioning genuinely matters. */
  keeperStart: PenaltyTarget;
  /** Match points: goals scored as striker + penalties saved as keeper. */
  points: [number, number];
  kicksTaken: [number, number];
  kicksLog: PenaltyKick[];
  pending: {
    shot: PenaltyShotIntent | null;
    save: PenaltySaveIntent | null;
  };
  result: GameResult | null;
}

const DEFAULT_CONFIG: PenaltyConfig = {
  kicksPerPlayer: PENALTY_KICKS_PER_PLAYER,
  turnMs: PENALTY_TURN_MS,
  suddenDeath: true,
};

/** Flight time in ms for a shot of the given power (0..1): 1700ms .. 900ms.
 *  Long enough for a keeper on a 200ms poll to read the ball and move. */
export function penaltyFlightMs(power: number): number {
  const p = Math.max(0, Math.min(1, Number(power) || 0));
  return Math.round(1700 - 800 * p);
}

/**
 * Deterministic ball position in goal-plane coordinates at progress t (0..1)
 * of a shot. z = 0 at the penalty spot, z = 1 on the goal line. The server
 * resolves outcomes from the locked target; clients use this exact function
 * to animate the identical flight on both devices.
 */
export function penaltyBallAt(
  target: PenaltyTarget,
  power: number,
  t: number
): { x: number; y: number; z: number } {
  const p = Math.max(0, Math.min(1, t));
  const x = 0.5 + (target.x - 0.5) * p;
  // The ball starts on the ground at the spot (y just past 1 in goal-plane
  // terms), arcs slightly, and arrives at the target height on the line.
  const lift = 0.13 * (0.5 + 0.5 * Math.max(0, Math.min(1, power)));
  const y = 1.05 + (target.y - 1.05) * p - Math.sin(Math.PI * p) * lift;
  return { x, y, z: p };
}

function otherSeat(seat: Seat): Seat {
  return (seat === 0 ? 1 : 0) as Seat;
}

/** Kicks already taken in total = index of the kick being played now. */
function kickIndexOf(state: PenaltyState): number {
  return state.kicksTaken[0] + state.kicksTaken[1];
}

function currentKicker(state: PenaltyState): Seat {
  return (kickIndexOf(state) % 2 === 0 ? state.firstShooter : otherSeat(state.firstShooter)) as Seat;
}

function validTarget(value: unknown, label: string): PenaltyTarget {
  if (!value || typeof value !== "object") throw new Error(`Choose a valid ${label} direction.`);
  const point = value as Record<string, unknown>;
  const x = Number(point.x);
  const y = Number(point.y);
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < -0.75 || x > 1.75 || y < -0.6 || y > 1.75) {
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

function snapKicks(value: unknown): number {
  const allowed = [3, 5, 10];
  const n = Math.floor(Number(value) || PENALTY_KICKS_PER_PLAYER);
  let best = PENALTY_KICKS_PER_PLAYER;
  for (const option of allowed) {
    if (Math.abs(option - n) < Math.abs(best - n)) best = option;
  }
  return best;
}

const POST_MARGIN = 0.045;
const BAR_MARGIN = 0.055;
const KEEPER_CENTER: PenaltyTarget = { x: 0.5, y: 0.55 };

function moveToward(from: PenaltyTarget, to: PenaltyTarget, maxDist: number): PenaltyTarget {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0 || maxDist <= 0) return { ...from };
  const k = Math.min(1, maxDist / dist);
  return { x: from.x + dx * k, y: from.y + dy * k };
}

/**
 * Where the keeper's glove physically is when the ball reaches the line.
 * The keeper starts at centre and chases each submitted target in turn at a
 * speed set by that update's commitment. A single late dive therefore barely
 * moves; continuous tracking through the flight genuinely arrives — but
 * nobody can teleport across goal after seeing the shot.
 */
function keeperGloveAtArrival(state: PenaltyState, save: PenaltySaveIntent): PenaltyTarget {
  const flightStart = state.flightAt ?? save.at ?? 0;
  const arrival = flightStart + state.flightMs;
  // No dive at all: the keeper simply stays where they took guard.
  if (save.timedOut) return { ...state.keeperStart };
  const path =
    save.path && save.path.length > 0
      ? save.path
      : [{ target: save.target, effort: save.effort, at: save.at ?? flightStart }];
  const speed = (effort: number) => 1.6 + effort * 1.5; // goal widths per second
  let pos: PenaltyTarget = { ...state.keeperStart };
  let tPrev = Math.min(path[0].at, arrival);
  let chase: PenaltyTarget = { ...state.keeperStart };
  for (const update of path) {
    const segEnd = Math.min(Math.max(update.at, tPrev), arrival);
    pos = moveToward(pos, chase, speed(update.effort) * ((segEnd - tPrev) / 1000));
    tPrev = segEnd;
    chase = update.target;
    if (tPrev >= arrival) break;
  }
  if (tPrev < arrival) {
    pos = moveToward(pos, chase, speed(path[path.length - 1].effort) * ((arrival - tPrev) / 1000));
  }
  return {
    x: Math.round(pos.x * 1000) / 1000,
    y: Math.round(pos.y * 1000) / 1000,
  };
}

function decideKick(
  state: PenaltyState,
  shot: PenaltyShotIntent,
  save: PenaltySaveIntent
): Pick<PenaltyKick, "outcome" | "reason"> {
  if (shot.timedOut) return { outcome: "miss", reason: "No kick taken — the aim clock ran out" };
  const { x: tx, y: ty } = shot.target;

  // Woodwork first: a shot that hits the post or bar and stays out scores
  // nothing for either player, however well the keeper read it.
  if (ty < 0) {
    if (ty >= -BAR_MARGIN && tx >= -POST_MARGIN && tx <= 1 + POST_MARGIN) {
      return { outcome: "bar", reason: "Off the crossbar!" };
    }
    return { outcome: "miss", reason: tx < 0 || tx > 1 ? "Wide and over the bar" : "Over the crossbar" };
  }
  if (ty > 1) return { outcome: "miss", reason: tx >= 0 && tx <= 1 ? "Skied into the ground" : "Off target" };
  if (tx < 0) {
    return tx >= -POST_MARGIN
      ? { outcome: "post", reason: "Off the post!" }
      : { outcome: "miss", reason: "Wide left" };
  }
  if (tx > 1) {
    return tx <= 1 + POST_MARGIN
      ? { outcome: "post", reason: "Off the post!" }
      : { outcome: "miss", reason: "Wide right" };
  }

  // On target: compare the ball's arrival point with the keeper's glove.
  // Vertical distance is weighted because the goal is much wider than tall.
  const savedEffort = save.effort;
  const glove = keeperGloveAtArrival(state, save);
  const contactDist = Math.hypot(tx - glove.x, (ty - glove.y) * 1.35);
  const contactRadius = Math.max(0.13, 0.2 + savedEffort * 0.06 - shot.power * 0.05);
  if (contactDist <= contactRadius) {
    const quality = 1 - contactDist / contactRadius;
    if (shot.power >= 0.82 && quality < 0.38) {
      return {
        outcome: "goal",
        reason: "Deflected in! Only fingertips on it — the ball spins into the net",
      };
    }
    return {
      outcome: "saved",
      reason: save.timedOut ? "Saved! The keeper held the middle" : "Saved by the keeper!",
    };
  }
  return {
    outcome: "goal",
    reason: save.timedOut ? "Goal — the keeper never moved" : "Goal!",
  };
}

function finishIfDecided(state: PenaltyState): void {
  if (state.result) return;
  const [p0, p1] = state.points;
  const [t0, t1] = state.kicksTaken;
  const regular = state.config.kicksPerPlayer;

  if (t0 + t1 >= regular * 2) {
    const extra0 = t0 - regular;
    const extra1 = t1 - regular;
    // Decide only at a level point of the shootout (regulation end, then
    // after each sudden-death pair) and never while the points are tied —
    // mid-pair, the trailing player still has their kick to come.
    if (extra0 === extra1) {
      if (p0 === p1) {
        if (!state.config.suddenDeath) {
          state.result = { winner: null, reason: `Level at ${p0}–${p1} after ${regular} kicks each — the shootout is drawn.` };
        }
        return;
      }
      const winner = (p0 > p1 ? 0 : 1) as Seat;
      const loser = otherSeat(winner);
      const sd = extra0 > 0;
      state.result = {
        winner,
        reason: sd
          ? `Sudden death: Seat ${winner + 1} wins ${state.points[winner]}–${state.points[loser]} on points.`
          : `Seat ${winner + 1} wins the shootout ${state.points[winner]}–${state.points[loser]} on points.`,
      };
    }
    return;
  }

  // During regulation, end early once the trailing player cannot catch up:
  // every remaining kick offers each player exactly one scoring opportunity.
  const remaining = regular * 2 - (t0 + t1);
  if (p0 > p1 + remaining) {
    state.result = { winner: 0, reason: `Seat 1 wins ${p0}–${p1} on points — the shootout is out of reach.` };
  } else if (p1 > p0 + remaining) {
    state.result = { winner: 1, reason: `Seat 2 wins ${p1}–${p0} on points — the shootout is out of reach.` };
  }
}

function resolveKick(state: PenaltyState, nowMs: number): void {
  const kicker = currentKicker(state);
  const keeper = otherSeat(kicker);
  const timedOutShot: PenaltyShotIntent = {
    target: { x: -0.2, y: 1.2 },
    power: 0.2,
    timedOut: true,
  };
  const shot = state.pending.shot ?? timedOutShot;
  const save: PenaltySaveIntent = state.pending.save ?? {
    target: { ...state.keeperStart },
    effort: 0.15,
    timedOut: true,
  };
  if (!state.pending.shot) {
    // Aim-clock expiry: there was no flight, so stamp timings for the log.
    state.flightAt = nowMs;
    state.flightMs = penaltyFlightMs(shot.power);
  }
  const adjudication = decideKick(state, shot, save);
  const number = kickIndexOf(state) + 1;
  const suddenDeath = number - 1 >= state.config.kicksPerPlayer * 2;

  if (adjudication.outcome === "goal") state.points[kicker]++;
  else if (adjudication.outcome === "saved") state.points[keeper]++;
  state.kicksTaken[kicker]++;
  state.kicksLog.push({
    number,
    kicker,
    keeper,
    suddenDeath,
    shot,
    save,
    outcome: adjudication.outcome,
    reason: adjudication.reason,
    flightMs: state.flightMs,
    at: nowMs,
  });
  state.pending = { shot: null, save: null };
  state.flightAt = null;
  state.flightMs = 0;
  finishIfDecided(state);
  state.phase = state.result ? "finished" : "reveal";
  state.deadlineAt = nowMs + PENALTY_REVEAL_MS;
}

function startReady(state: PenaltyState, nowMs: number): void {
  state.phase = "ready";
  state.flightAt = null;
  state.flightMs = 0;
  state.pending = { shot: null, save: null };
  state.keeperStart = { x: 0.5, y: 0.55 };
  state.deadlineAt = nowMs + PENALTY_READY_MS;
}

function startAim(state: PenaltyState, nowMs: number): void {
  state.phase = "aim";
  state.flightAt = null;
  state.flightMs = 0;
  state.pending = { shot: null, save: null };
  state.deadlineAt = nowMs + state.config.turnMs;
}

export const penalty: GameModule<PenaltyConfig, PenaltyState> = {
  slug: "penalty",
  name: "Penalty Shootout",
  tagline: "Swipe to shoot. Dive to save. Win the shootout.",
  unavailable: "Penalty Shootout is being rebuilt in 3D — coming soon.",
  maxPlayers: 2,
  defaults: DEFAULT_CONFIG,

  init(seed: number, config: PenaltyConfig): PenaltyState {
    const merged = { ...DEFAULT_CONFIG, ...(config ?? {}) };
    const turnMs = Math.max(5_000, Math.min(60_000, Math.floor(Number(merged.turnMs) || PENALTY_TURN_MS)));
    return {
      config: {
        kicksPerPlayer: snapKicks(merged.kicksPerPlayer),
        turnMs,
        suddenDeath: merged.suddenDeath !== false,
      },
      seed: seed >>> 0,
      firstShooter: (seed % 2) as Seat,
      phase: "ready",
      deadlineAt: Date.now() + PENALTY_READY_MS,
      flightAt: null,
      flightMs: 0,
      keeperStart: { x: 0.5, y: 0.55 },
      points: [0, 0],
      kicksTaken: [0, 0],
      kicksLog: [],
      pending: { shot: null, save: null },
      result: null,
    };
  },

  action(state: PenaltyState, seat: Seat, actor: PlayerInfo, payload: unknown, nowMs = Date.now()): void {
    // Time is authoritative: settle any elapsed phase before judging intent.
    penalty.tick?.(state, nowMs);
    if (state.result || state.phase === "finished") throw new Error("This shootout has already finished.");

    const data = payload && typeof payload === "object" ? (payload as Record<string, unknown>) : {};

    if (data.type === "resign") {
      state.result = { winner: otherSeat(seat), reason: `${actor.name} resigned from the shootout.` };
      state.phase = "finished";
      return;
    }

    const kickIndex = kickIndexOf(state);
    if (!Number.isInteger(data.kickIndex) || data.kickIndex !== kickIndex) {
      throw new Error("That action belongs to an earlier kick. Refresh the match.");
    }

    const kicker = currentKicker(state);
    const keeper = otherSeat(kicker);

    if (data.type === "ready") {
      // Taking guard: the keeper shuffles along the line during the
      // countdown and the dive starts from wherever they settle.
      if (state.phase !== "ready") throw new Error("Guard positioning is only open during the countdown.");
      if (seat !== keeper) throw new Error("You are shooting — line your kick up during the countdown.");
      const target = validTarget(data.target, "guard position");
      state.keeperStart = { x: Math.round(Math.max(0.12, Math.min(0.88, target.x)) * 1000) / 1000, y: 0.55 };
      return;
    }

    if (data.type === "shoot") {
      if (seat !== kicker) throw new Error("You are keeping this kick — your dive comes when the ball flies.");
      if (state.phase === "flight") throw new Error("Your shot is already on its way.");
      if (state.phase !== "aim") throw new Error("Wait for the next kick.");
      const power = intensity(data.power, "shot");
      if (power < 0.05) throw new Error("Drag further to strike it with some power.");
      state.pending.shot = {
        target: validTarget(data.target, "shot"),
        power,
      };
      state.flightAt = nowMs;
      state.flightMs = penaltyFlightMs(power);
      state.phase = "flight";
      state.deadlineAt = nowMs + state.flightMs + PENALTY_FLIGHT_GRACE_MS;
      return;
    }

    if (data.type === "save") {
      if (seat !== keeper) throw new Error("You are taking this kick — swipe from the ball to aim your shot.");
      if (state.phase === "aim") throw new Error("Hold your line — dive as the ball flies, not before.");
      if (state.phase !== "flight") throw new Error("That kick is already over.");
      const incoming = {
        target: validTarget(data.target, "dive"),
        effort: intensity(data.effort, "dive"),
        at: nowMs,
      };
      if (state.pending.save) {
        // Continuous tracking: later updates are appended; resolution chases
        // the path at capped speed, so mid-flight adjustments are real but
        // can never beat physics.
        const path = state.pending.save.path ?? [
          {
            target: state.pending.save.target,
            effort: state.pending.save.effort,
            at: state.pending.save.at ?? nowMs,
          },
        ];
        if (path.length < 40) path.push(incoming);
        state.pending.save = { ...incoming, path };
      } else {
        state.pending.save = { ...incoming, path: [incoming] };
      }
      return;
    }

    throw new Error("Unknown penalty action.");
  },

  tick(state: PenaltyState, nowMs: number): void {
    if (state.result) return;
    if (state.phase === "ready" && nowMs >= state.deadlineAt) {
      startAim(state, nowMs);
    } else if (state.phase === "aim" && nowMs >= state.deadlineAt) {
      resolveKick(state, nowMs);
    } else if (state.phase === "flight" && nowMs >= state.deadlineAt) {
      resolveKick(state, nowMs);
    } else if (state.phase === "reveal" && nowMs >= state.deadlineAt) {
      startReady(state, nowMs);
    }
  },

  isFinished(state: PenaltyState): boolean {
    return state.result !== null;
  },

  result(state: PenaltyState): GameResult {
    return state.result ?? { winner: null, reason: "The shootout is still in progress." };
  },

  summary(state: PenaltyState): string {
    if (state.result) return state.result.reason;
    return `Penalty Duel ${state.points[0]}–${state.points[1]} on points · ${kickIndexOf(state)} kicks taken`;
  },

  view: penaltyView,
};

/**
 * Per-seat public view. During "aim" no shot exists yet, so nothing can leak.
 * During "flight" the locked shot is public — both players are watching the
 * same ball fly, and the keeper must react to it. The keeper's dive target is
 * never exposed before the kick resolves. Spectators get the same sanitized
 * picture: flight trajectory yes, pending dive no.
 */
export function penaltyView(state: PenaltyState, seat: Seat | null, nowMs = Date.now()) {
  const kickIndex = kickIndexOf(state);
  const finished = state.result !== null || state.phase === "finished";
  const last = state.kicksLog[state.kicksLog.length - 1] ?? null;
  // During "reveal" the kick on screen is the one just taken, even though the
  // totals have already rolled over to the next kick.
  const inReveal = state.phase === "reveal" && last !== null;
  const kicker = finished ? null : inReveal ? last.kicker : currentKicker(state);
  const keeper = kicker === null ? null : otherSeat(kicker);
  const role =
    seat === null || finished || kicker === null ? null : seat === kicker ? "shooter" : "keeper";

  const stats = ([0, 1] as Seat[]).map((s) => {
    let goals = 0;
    let saves = 0;
    let misses = 0;
    for (const kick of state.kicksLog) {
      if (kick.kicker === s && kick.outcome === "goal") goals++;
      if (kick.kicker === s && (kick.outcome === "miss" || kick.outcome === "post" || kick.outcome === "bar")) misses++;
      if (kick.keeper === s && kick.outcome === "saved") saves++;
    }
    return { goals, saves, misses, attempts: state.kicksTaken[s] };
  });

  const inFlight = state.phase === "flight" && state.pending.shot && state.flightAt !== null;

  return {
    phase: state.phase,
    now: nowMs,
    phaseMsLeft: Math.max(0, state.deadlineAt - nowMs),
    turnMsLeft: Math.max(0, state.deadlineAt - nowMs),
    turnMs: state.config.turnMs,
    kicksPerPlayer: state.config.kicksPerPlayer,
    suddenDeathEnabled: state.config.suddenDeath,
    firstShooter: state.firstShooter,
    keeperStart: { ...state.keeperStart },
    kickIndex: inReveal ? kickIndex - 1 : kickIndex,
    kickNumber: (inReveal ? kickIndex - 1 : kickIndex) + 1,
    suddenDeath: kickIndex >= state.config.kicksPerPlayer * 2,
    kicker,
    keeper,
    myRole: role,
    canShoot: role === "shooter" && state.phase === "aim",
    canSave: role === "keeper" && state.phase === "flight",
    mySubmitted:
      role === "shooter" ? state.pending.shot !== null : role === "keeper" ? state.pending.save !== null : null,
    flight: inFlight
      ? {
          target: { ...(state.pending.shot as PenaltyShotIntent).target },
          power: (state.pending.shot as PenaltyShotIntent).power,
          flightAt: state.flightAt as number,
          flightMs: state.flightMs,
        }
      : null,
    points: [...state.points],
    scores: [...state.points],
    stats,
    kicksTaken: [...state.kicksTaken],
    kicksLog: [...state.kicksLog],
    lastKick: state.kicksLog[state.kicksLog.length - 1] ?? null,
    result: state.result,
    yourSeat: seat,
  };
}
