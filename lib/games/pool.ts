import { GameModule, PlayerInfo, Seat, rng } from "./types";

/**
 * 8-ball pool - deterministic, server-simulated physics.
 *
 * The client only ever sends an intent: { angle, power, spin }. The SERVER runs
 * the entire shot to rest and decides what happened - who potted, whether a foul
 * occurred, whether the turn continues, and whether the game is over. Because the
 * simulation is deterministic (fixed timestep, no randomness), a shot can be
 * replayed exactly for dispute resolution.
 *
 * Coordinates: x runs 0 (head rail) to TABLE_W (foot rail), y runs 0 to TABLE_H.
 */

export const TABLE_W = 2.0;
export const TABLE_H = 1.0;
export const BALL_R = 0.0283;
export const POCKET_R = 0.062;
const RESTITUTION = 0.94;
const CUSHION_RESTITUTION = 0.72;
const DAMPING = 0.9915; // per step
const STOP_SPEED = 0.0025;
const DT = 1 / 240;
const MAX_STEPS = 9000;

export type Group = "solid" | "stripe";

export interface Ball {
  id: number; // 0 = cue, 1-7 solids, 8 = eight, 9-15 stripes
  x: number;
  y: number;
  vx: number;
  vy: number;
  potted: boolean;
}

export interface PoolConfig {
  maxPower: number;
}

export interface ShotRecord {
  seat: Seat;
  angle: number;
  power: number;
  spin: number;
  potted: number[];
  firstHit: number | null;
  foul: string | null;
  cueScratch: boolean;
}

export interface PoolState {
  config: PoolConfig;
  seed: number;
  balls: Ball[];
  turn: Seat;
  groups: [Group | null, Group | null];
  ballInHand: [boolean, boolean];
  openTable: boolean;
  breakDone: boolean;
  shots: number;
  log: string[];
  lastShot: ShotRecord | null;
  result: { winner: Seat | null; reason: string } | null;
}

const DEFAULT_CONFIG: PoolConfig = { maxPower: 1 };

const POCKETS: [number, number][] = [
  [0, 0],
  [TABLE_W / 2, 0],
  [TABLE_W, 0],
  [0, TABLE_H],
  [TABLE_W / 2, TABLE_H],
  [TABLE_W, TABLE_H],
];

export const groupOf = (id: number): Group | "eight" | "cue" =>
  id === 0 ? "cue" : id === 8 ? "eight" : id < 8 ? "solid" : "stripe";

/** Convert a touch/mouse pull vector (screen/table coordinates, y down) into a shot. */
export function shotFromPull(dx: number, dy: number): { angle: number; power: number } | null {
  const distance = Math.hypot(dx, dy);
  const minPull = 8;
  const fullPowerPull = 48;
  if (!Number.isFinite(distance) || distance < minPull) return null;
  return {
    // Pull away from the target; the cue sends the ball in the opposite direction.
    angle: (Math.atan2(-dy, -dx) * 180) / Math.PI,
    power: Math.min(1, Math.max(0.08, (distance - minPull) / (fullPowerPull - minPull))),
  };
}

function standardRack(seed: number): Ball[] {
  const balls: Ball[] = [];
  const cueY = TABLE_H / 2;
  balls.push({ id: 0, x: TABLE_W * 0.22, y: cueY, vx: 0, vy: 0, potted: false });

  // Deterministic rack order: 8-ball fixed at the centre of row 3, back corners
  // must be one solid and one stripe (standard rules), everything else shuffled.
  const solids = [1, 2, 3, 4, 5, 6, 7];
  const stripes = [9, 10, 11, 12, 13, 14, 15];
  const rand = rng(seed);
  const shuffle = <T,>(arr: T[]): T[] => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  let order = [...shuffle(solids), ...shuffle(stripes)];
  // Triangle positions in row order: row0=1, row1=2, row2=3, row3=4, row4=5.
  // Index 4 is the centre of row 2 -> reserved for the 8-ball.
  // Indices 10 and 14 are the two back corners.
  const slots: (number | null)[] = new Array(15).fill(null);
  slots[4] = 8;
  const rest = order.filter((id) => id !== 8);
  let k = 0;
  for (let i = 0; i < 15; i++) if (slots[i] === null) slots[i] = rest[k++];
  if (groupOf(slots[10]!) === groupOf(slots[14]!)) {
    // Swap a back corner with a non-corner slot until the corners differ.
    for (let i = 0; i < 15; i++) {
      if (i === 4 || i === 10 || i === 14) continue;
      if (groupOf(slots[i]!) !== groupOf(slots[10]!)) {
        [slots[i], slots[14]] = [slots[14], slots[i]];
        break;
      }
    }
  }

  const apexX = TABLE_W * 0.72;
  const rowGap = BALL_R * 2 * Math.cos(Math.PI / 6) + 0.0005;
  let idx = 0;
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i <= row; i++) {
      const x = apexX + row * rowGap;
      const y = TABLE_H / 2 + (i - row / 2) * (BALL_R * 2 + 0.0005);
      balls.push({ id: slots[idx++]!, x, y, vx: 0, vy: 0, potted: false });
    }
  }
  return balls;
}

function nearPocket(x: number, y: number, margin = 1.6): boolean {
  return POCKETS.some(([px, py]) => Math.hypot(x - px, y - py) < POCKET_R * margin);
}

/** Run the shot to rest. Mutates balls. Deterministic.
 *  `onTick` (optional) is called with the live ball array every 4th step so a
 *  client can replay the exact same simulation as a smooth animation - the
 *  physics are untouched, this is a pure observer. */
export function simulate(
  balls: Ball[],
  shot: { angle: number; power: number; spin: number },
  maxPower: number,
  onTick?: (balls: Ball[], step: number) => void
): { firstHit: number | null; potted: number[] } {
  const cue = balls[0];
  const speed = Math.max(0.05, Math.min(1, shot.power)) * maxPower * 6;
  const rad = (shot.angle * Math.PI) / 180;
  cue.vx = Math.cos(rad) * speed;
  cue.vy = Math.sin(rad) * speed;

  // Side spin bends the cue path slightly; top/back spin alters cue travel after contact.
  const spin = Math.max(-1, Math.min(1, shot.spin ?? 0));

  let firstHit: number | null = null;
  const potted: number[] = [];
  let cueContacted = false;

  for (let step = 0; step < MAX_STEPS; step++) {
    let moving = false;

    for (const b of balls) {
      if (b.potted) continue;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      b.vx *= DAMPING;
      b.vy *= DAMPING;

      // Spin curves the cue ball very slightly while it travels.
      if (b.id === 0 && spin !== 0 && Math.hypot(b.vx, b.vy) > STOP_SPEED) {
        const perp = rad + Math.PI / 2;
        b.x += Math.cos(perp) * spin * 0.00035;
        b.y += Math.sin(perp) * spin * 0.00035;
      }

      if (Math.hypot(b.vx, b.vy) < STOP_SPEED) {
        b.vx = 0;
        b.vy = 0;
      } else {
        moving = true;
      }
    }

    // Ball-ball collisions (equal mass, elastic along the normal).
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i];
      if (a.potted) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j];
        if (b.potted) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const min = BALL_R * 2;
        if (dist === 0 || dist >= min) continue;

        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = min - dist;
        a.x -= (nx * overlap) / 2;
        a.y -= (ny * overlap) / 2;
        b.x += (nx * overlap) / 2;
        b.y += (ny * overlap) / 2;

        const rvx = b.vx - a.vx;
        const rvy = b.vy - a.vy;
        const sep = rvx * nx + rvy * ny;
        if (sep > 0) continue;
        const impulse = -(1 + RESTITUTION) * sep * 0.5;
        a.vx -= impulse * nx;
        a.vy -= impulse * ny;
        b.vx += impulse * nx;
        b.vy += impulse * ny;

        // Follow / draw: after cue contact, spin pushes the cue ball forward or back.
        if ((a.id === 0 || b.id === 0) && !cueContacted) {
          cueContacted = true;
          firstHit = a.id === 0 ? b.id : a.id;
          if (spin !== 0) {
            const cueBall = a.id === 0 ? a : b;
            const mag = Math.hypot(cueBall.vx, cueBall.vy);
            if (mag > 0) {
              cueBall.vx += (cueBall.vx / mag) * spin * mag * 0.35;
              cueBall.vy += (cueBall.vy / mag) * spin * mag * 0.35;
            }
          }
        }
      }
    }

    // Cushions (skipped near pockets so balls can drop).
    for (const b of balls) {
      if (b.potted) continue;
      if (nearPocket(b.x, b.y)) continue;
      if (b.x - BALL_R < 0) {
        b.x = BALL_R;
        b.vx = Math.abs(b.vx) * CUSHION_RESTITUTION;
      } else if (b.x + BALL_R > TABLE_W) {
        b.x = TABLE_W - BALL_R;
        b.vx = -Math.abs(b.vx) * CUSHION_RESTITUTION;
      }
      if (b.y - BALL_R < 0) {
        b.y = BALL_R;
        b.vy = Math.abs(b.vy) * CUSHION_RESTITUTION;
      } else if (b.y + BALL_R > TABLE_H) {
        b.y = TABLE_H - BALL_R;
        b.vy = -Math.abs(b.vy) * CUSHION_RESTITUTION;
      }
    }

    // Pocket capture.
    for (const b of balls) {
      if (b.potted) continue;
      for (const [px, py] of POCKETS) {
        if (Math.hypot(b.x - px, b.y - py) < POCKET_R) {
          b.potted = true;
          b.vx = 0;
          b.vy = 0;
          potted.push(b.id);
          break;
        }
      }
    }

    if (onTick && step % 4 === 0) onTick(balls, step);
    if (!moving && step > 30) break;
  }

  // Safety: never leave a ball resting outside the table.
  for (const b of balls) {
    if (b.potted) continue;
    b.x = Math.max(BALL_R, Math.min(TABLE_W - BALL_R, b.x));
    b.y = Math.max(BALL_R, Math.min(TABLE_H - BALL_R, b.y));
  }

  if (onTick) onTick(balls, -1);
  return { firstHit, potted };
}

function groupCleared(balls: Ball[], group: Group): boolean {
  return balls.filter((b) => !b.potted && groupOf(b.id) === group).length === 0;
}

function repositionCue(state: PoolState, seat: Seat): void {
  const cue = state.balls[0];
  cue.potted = false;
  cue.vx = 0;
  cue.vy = 0;
  // Default spot: behind the head string, nudged clear of other balls.
  let x = TABLE_W * 0.22;
  let y = TABLE_H / 2;
  for (let attempt = 0; attempt < 40; attempt++) {
    const clash = state.balls.some(
      (b) => !b.potted && b.id !== 0 && Math.hypot(b.x - x, b.y - y) < BALL_R * 2.2
    );
    if (!clash) break;
    y = TABLE_H / 2 + (attempt % 2 === 0 ? 1 : -1) * Math.ceil(attempt / 2) * BALL_R * 2.5;
    if (y < BALL_R * 2) y = TABLE_H / 2;
    if (y > TABLE_H - BALL_R * 2) y = TABLE_H / 2;
  }
  cue.x = x;
  cue.y = y;
  state.ballInHand[seat] = true;
}

export const pool: GameModule<PoolConfig, PoolState> = {
  slug: "pool",
  name: "Eight-Ball",
  tagline: "Classic 8-ball pool",
  maxPlayers: 2,
  defaults: DEFAULT_CONFIG,

  init(seed: number, config: PoolConfig): PoolState {
    const cfg = { ...DEFAULT_CONFIG, ...config };
    return {
      config: cfg,
      seed,
      balls: standardRack(seed),
      turn: (seed % 2) as Seat, // seeded: neither player always breaks
      groups: [null, null],
      // The cue ball starts on the standard break spot, so nobody is "in hand"
      // at the break. Ball in hand is only awarded after a foul or scratch.
      ballInHand: [false, false],
      openTable: true,
      breakDone: false,
      shots: 0,
      log: [],
      lastShot: null,
      result: null,
    };
  },

  action(state: PoolState, seat: Seat, actor: PlayerInfo, payload: any): void {
    if (state.result) throw new Error("This match is already finished.");

    // Resigning is always allowed, even when it is the opponent's shot.
    if (payload?.type === "resign") {
      state.result = { winner: seat === 0 ? 1 : 0, reason: `${actor.name} resigned` };
      return;
    }

    if (state.turn !== seat) throw new Error("It is not your turn.");

    if (payload?.type === "place") {
      if (!state.ballInHand[seat]) throw new Error("You do not have ball in hand.");
      const x = Number(payload.x);
      const y = Number(payload.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Malformed placement.");
      if (x < BALL_R || x > TABLE_W - BALL_R || y < BALL_R || y > TABLE_H - BALL_R)
        throw new Error("Place the cue ball on the table.");
      const clash = state.balls.some(
        (b) => !b.potted && b.id !== 0 && Math.hypot(b.x - x, b.y - y) < BALL_R * 2
      );
      if (clash) throw new Error("That spot is occupied.");
      const cue = state.balls[0];
      cue.x = x;
      cue.y = y;
      cue.vx = 0;
      cue.vy = 0;
      cue.potted = false;
      state.ballInHand[seat] = false;
      return;
    }

    if (payload?.type !== "shoot" && payload?.angle === undefined)
      throw new Error("Unknown action.");

    if (state.ballInHand[seat]) throw new Error("Place the cue ball before shooting.");

    const angle = Number(payload.angle);
    const power = Number(payload.power);
    const spin = Number(payload.spin ?? 0);
    if (!Number.isFinite(angle) || !Number.isFinite(power)) throw new Error("Malformed shot.");
    if (power <= 0 || power > 1) throw new Error("Power must be between 0 and 1.");

    // Snapshot for the shot record, then let the server own the outcome.
    const before = state.balls.map((b) => ({ ...b }));
    const { firstHit, potted } = simulate(state.balls, { angle, power, spin }, state.config.maxPower);

    state.shots += 1;
    const cueScratch = potted.includes(0);
    const eightPotted = potted.includes(8);
    const shooterGroup = state.groups[seat];
    const isBreak = !state.breakDone;

    // ---- Foul determination (server-side, always) ----
    let foul: string | null = null;
    if (firstHit === null) foul = "Cue ball hit nothing";
    else if (state.openTable && firstHit === 8) foul = "Illegal hit on the 8-ball first";
    else if (shooterGroup) {
      const ownCleared = groupCleared(before, shooterGroup);
      const hitGroup = groupOf(firstHit);
      if (ownCleared) {
        if (firstHit !== 8) foul = "You must hit the 8-ball";
      } else if (hitGroup !== shooterGroup && hitGroup !== "eight") {
        foul = `You must hit your ${shooterGroup}s first`;
      } else if (hitGroup === "eight" && !ownCleared) {
        foul = "Cannot hit the 8-ball first";
      }
    }
    if (cueScratch) foul = foul ?? "Cue ball pocketed (scratch)";

    // ---- 8-ball resolution ----
    if (eightPotted) {
      const ownCleared = shooterGroup ? groupCleared(before, shooterGroup) : false;
      if (!shooterGroup || !ownCleared) {
        state.result = { winner: seat === 0 ? 1 : 0, reason: "8-ball pocketed too early - loss" };
        state.lastShot = { seat, angle, power, spin, potted, firstHit, foul, cueScratch };
        return;
      }
      if (cueScratch) {
        state.result = { winner: seat === 0 ? 1 : 0, reason: "Scratched while pocketing the 8-ball - loss" };
        state.lastShot = { seat, angle, power, spin, potted, firstHit, foul, cueScratch };
        return;
      }
      state.result = { winner: seat, reason: "8-ball pocketed legally - win" };
      state.lastShot = { seat, angle, power, spin, potted, firstHit, foul, cueScratch };
      state.log.push(`${actor.name} wins - 8-ball down.`);
      return;
    }

    // ---- Group assignment on the first legal pot after the break ----
    if (state.openTable && !isBreak && !foul) {
      const own = potted.filter((id) => id !== 0 && id !== 8);
      if (own.length > 0) {
        const first = groupOf(own[0]) as Group;
        const other: Group = first === "solid" ? "stripe" : "solid";
        state.groups[seat] = first;
        state.groups[seat === 0 ? 1 : 0] = other;
        state.openTable = false;
        state.log.push(
          `${actor.name} takes ${first}s. Opponent takes ${other}s.`
        );
      }
    }

    state.lastShot = { seat, angle, power, spin, potted, firstHit, foul, cueScratch };
    state.breakDone = true;

    // ---- Turn continuation ----
    const pottedOwn =
      !state.openTable && shooterGroup
        ? potted.some((id) => groupOf(id) === shooterGroup)
        : potted.some((id) => id !== 0 && id !== 8);

    if (foul) {
      state.log.push(`Foul - ${foul}. Ball in hand to the opponent.`);
      state.turn = seat === 0 ? 1 : 0;
      if (cueScratch) repositionCue(state, state.turn);
      else state.ballInHand[state.turn] = true;
      const cue = state.balls[0];
      cue.potted = false;
      cue.vx = 0;
      cue.vy = 0;
    } else if (pottedOwn) {
      state.log.push(`${actor.name} pots and continues.`);
    } else {
      state.log.push(`No pot - turn passes.`);
      state.turn = seat === 0 ? 1 : 0;
    }
  },

  isFinished(state: PoolState): boolean {
    return !!state.result;
  },

  result(state: PoolState) {
    return state.result ?? { winner: null, reason: "In progress" };
  },

  summary(state: PoolState): string {
    return state.result?.reason ?? "Match in progress";
  },

  view: poolView,
};

export function poolView(state: PoolState, seat: Seat | null) {
  const cue = state.balls[0];
  return {
    table: { w: TABLE_W, h: TABLE_H, r: BALL_R, pockets: POCKETS, pocketR: POCKET_R },
    config: state.config,
    balls: state.balls,
    turn: state.turn,
    yourSeat: seat,
    groups: state.groups,
    openTable: state.openTable,
    ballInHand: state.ballInHand,
    breakDone: state.breakDone,
    shots: state.shots,
    log: state.log.slice(-10),
    lastShot: state.lastShot,
    cueVisible: !cue.potted,
    remaining: {
      solid: state.balls.filter((b) => !b.potted && groupOf(b.id) === "solid").length,
      stripe: state.balls.filter((b) => !b.potted && groupOf(b.id) === "stripe").length,
    },
  };
}
