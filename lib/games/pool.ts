import { GameModule, PlayerInfo, Seat, rng } from "./types";

/**
 * 8-ball pool — deterministic, server-simulated physics & casual arcade rules.
 *
 * The client only ever sends intents (`place`, `shoot`, `resign`). The SERVER
 * runs the entire shot to rest, enforces first-hit/scratch/8-ball rules, tracks
 * the 15-second shot clock, and settles the outcome. Because simulation uses a
 * fixed timestep with zero randomness, both clients replay the exact same ball
 * trajectory and sound events deterministically.
 *
 * Coordinates: x runs 0 (head rail) to TABLE_W (foot rail), y runs 0 to TABLE_H.
 */

export const TABLE_W = 2.0;
export const TABLE_H = 1.0;
export const BALL_R = 0.0315;
export const POCKET_R = 0.062;
export const CORNER_OPEN = 0.078;
export const SIDE_OPEN = 0.068;
export const DEFAULT_SHOT_CLOCK_MS = 15_000;

const MAX_SPEED = 7.4;
const BALL_RESTITUTION = 0.955;
const CUSHION_RESTITUTION = 0.81;
const JAW_RESTITUTION = 0.65;
const DRAG = 0.9985; // per-step cloth drag (gentle; rolling resistance below does most of the work, like real worsted cloth)
const ROLL_DECEL = 0.30; // constant rolling resistance (units / s^2) — near-linear roll-out instead of an exponential crawl
const STOP_SPEED = 0.012;
const DT = 1 / 240;
const MAX_STEPS = 4800;

export type Group = "solid" | "stripe";

export interface Ball {
  id: number; // 0 = cue, 1-7 solids, 8 = eight, 9-15 stripes
  x: number;
  y: number;
  vx: number;
  vy: number;
  potted: boolean;
}

export interface CompactBall {
  id: number;
  x: number;
  y: number;
  potted: boolean;
}

export interface PoolConfig {
  maxPower: number;
  /** Per-shot timer in ms. Defaults to 15_000 (15 seconds). Set 0 to disable. */
  shotClockMs?: number;
}

export interface ShotInput {
  angle: number;
  power: number;
  /** Legacy 1D follow/draw alias (-1..1). Used when `spinY` is omitted. */
  spin?: number;
  /** Side english (-1 = left, +1 = right). */
  spinX?: number;
  /** Vertical spin (-1 = draw/backspin, +1 = follow/topspin). */
  spinY?: number;
}

export interface SimEvent {
  step: number;
  kind: "ball" | "cushion" | "pocket";
  x: number;
  y: number;
  intensity: number;
  ballId: number;
  otherId?: number;
  pocketIndex?: number;
}

export interface ShotRecord {
  seat: Seat;
  angle: number;
  power: number;
  /** Kept in sync with `spinY` for legacy compatibility. */
  spin: number;
  spinX: number;
  spinY: number;
  potted: number[];
  firstHit: number | null;
  foul: string | null;
  cueScratch: boolean;
  eightRespot?: boolean;
  assignedGroup?: Group | null;
  stepsUsed?: number;
  animMs?: number;
  /** Authoritative pre-shot layout so clients replay the exact trajectory even if a poll was missed. */
  preBalls?: CompactBall[];
}

export interface PoolEventBanner {
  seq: number;
  kind: "break" | "assign" | "foul" | "scratch" | "timeout" | "respot" | "turn" | "win";
  seat: Seat;
  title: string;
  subtitle?: string;
}

export interface PoolState {
  config: Required<PoolConfig>;
  seed: number;
  balls: Ball[];
  /** Ordered list of currently potted object balls (1..15, excluding cue ball and re-spotted 8). */
  pottedOrder: number[];
  turn: Seat;
  groups: [Group | null, Group | null];
  ballInHand: [boolean, boolean];
  /** True after a foul until the incoming shooter strikes, allowing repeated cue adjustments. */
  canRepositionCue?: boolean;
  openTable: boolean;
  breakDone: boolean;
  shots: number;
  /** Monotonic sequence counter incremented on every shot, placement, or timeout. */
  turnSeq: number;
  /** Epoch ms when the active shooter's aiming clock starts (after shot animation settles). */
  turnStartsAt: number;
  /** Epoch ms when the active shooter's 15-second shot clock expires. */
  turnExpiresAt: number;
  log: string[];
  lastShot: ShotRecord | null;
  lastBanner: PoolEventBanner | null;
  result: { winner: Seat | null; reason: string } | null;
  /** Pocket the shooter must pot the 8-ball in — called by tapping it before shooting at the black. */
  calledPocket: { seat: Seat; pocket: number } | null;
  /** Pocket the 8-ball actually fell in (called-pocket verdict display). */
  blackPocket: number | null;
}

const DEFAULT_CONFIG: Required<PoolConfig> = {
  maxPower: 1,
  shotClockMs: DEFAULT_SHOT_CLOCK_MS,
};

/** 6 logical pocket reference positions exposed in `poolView`. */
export const POCKETS: [number, number][] = [
  [0, 0],
  [TABLE_W / 2, 0],
  [TABLE_W, 0],
  [0, TABLE_H],
  [TABLE_W / 2, TABLE_H],
  [TABLE_W, TABLE_H],
];

export const POCKET_NAMES = ["top-left", "top-middle", "top-right", "bottom-left", "bottom-middle", "bottom-right"] as const;

/** Pocket a (potted) ball ended up in, by nearest pocket centre after capture snap. */
export function pocketIndexOfBall(state: PoolState, id: number): number {
  const b = state.balls.find((x) => x.id === id);
  if (!b) return -1;
  let best = -1;
  let bd = Infinity;
  POCKETS.forEach((p, i) => {
    const d = Math.hypot(b.x - p[0], b.y - p[1]);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return bd < 0.12 ? best : -1;
}

/**
 * Slightly recessed pocket capture wells so balls rolling cleanly parallel along
 * a rail skim past the side pocket mouth instead of getting unnaturally sucked in.
 */
export interface PocketWell {
  x: number;
  y: number;
  r: number;
  corner: boolean;
}

export const POCKET_WELLS: PocketWell[] = [
  { x: -0.015, y: -0.015, r: 0.072, corner: true },
  { x: TABLE_W / 2, y: -0.028, r: 0.056, corner: false },
  { x: TABLE_W + 0.015, y: -0.015, r: 0.072, corner: true },
  { x: -0.015, y: TABLE_H + 0.015, r: 0.072, corner: true },
  { x: TABLE_W / 2, y: TABLE_H + 0.028, r: 0.056, corner: false },
  { x: TABLE_W + 0.015, y: TABLE_H + 0.015, r: 0.072, corner: true },
];

export interface CushionSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  isJaw: boolean;
  /** Outward-into-table hint for applying side english cleanly on straight rails. */
  rail?: "top" | "bottom" | "left" | "right";
}

/**
 * Exact physical rails + angled pocket jaw facings. Exported so `PoolRenderer`
 * paints cushions and pockets in 1:1 pixel alignment with the physics engine.
 */
export const CUSHION_SEGMENTS: CushionSegment[] = [
  // 6 straight cushions (continuous left & right short rails — no fake short-rail pockets!)
  { x1: CORNER_OPEN, y1: 0, x2: TABLE_W / 2 - SIDE_OPEN, y2: 0, isJaw: false, rail: "top" },
  { x1: TABLE_W / 2 + SIDE_OPEN, y1: 0, x2: TABLE_W - CORNER_OPEN, y2: 0, isJaw: false, rail: "top" },
  { x1: CORNER_OPEN, y1: TABLE_H, x2: TABLE_W / 2 - SIDE_OPEN, y2: TABLE_H, isJaw: false, rail: "bottom" },
  { x1: TABLE_W / 2 + SIDE_OPEN, y1: TABLE_H, x2: TABLE_W - CORNER_OPEN, y2: TABLE_H, isJaw: false, rail: "bottom" },
  { x1: 0, y1: CORNER_OPEN, x2: 0, y2: TABLE_H - CORNER_OPEN, isJaw: false, rail: "left" },
  { x1: TABLE_W, y1: CORNER_OPEN, x2: TABLE_W, y2: TABLE_H - CORNER_OPEN, isJaw: false, rail: "right" },

  // Corner angled jaws (45° funnels into the recessed corner cups)
  { x1: CORNER_OPEN, y1: 0, x2: CORNER_OPEN - 0.044, y2: -0.044, isJaw: true },
  { x1: 0, y1: CORNER_OPEN, x2: -0.044, y2: CORNER_OPEN - 0.044, isJaw: true },

  { x1: TABLE_W - CORNER_OPEN, y1: 0, x2: TABLE_W - CORNER_OPEN + 0.044, y2: -0.044, isJaw: true },
  { x1: TABLE_W, y1: CORNER_OPEN, x2: TABLE_W + 0.044, y2: CORNER_OPEN - 0.044, isJaw: true },

  { x1: CORNER_OPEN, y1: TABLE_H, x2: CORNER_OPEN - 0.044, y2: TABLE_H + 0.044, isJaw: true },
  { x1: 0, y1: TABLE_H - CORNER_OPEN, x2: -0.044, y2: TABLE_H - CORNER_OPEN + 0.044, isJaw: true },

  { x1: TABLE_W - CORNER_OPEN, y1: TABLE_H, x2: TABLE_W - CORNER_OPEN + 0.044, y2: TABLE_H + 0.044, isJaw: true },
  { x1: TABLE_W, y1: TABLE_H - CORNER_OPEN, x2: TABLE_W + 0.044, y2: TABLE_H - CORNER_OPEN + 0.044, isJaw: true },

  // Side pocket angled jaws (subtle funnel inward toward side cups)
  { x1: TABLE_W / 2 - SIDE_OPEN, y1: 0, x2: TABLE_W / 2 - SIDE_OPEN + 0.016, y2: -0.048, isJaw: true },
  { x1: TABLE_W / 2 + SIDE_OPEN, y1: 0, x2: TABLE_W / 2 + SIDE_OPEN - 0.016, y2: -0.048, isJaw: true },

  { x1: TABLE_W / 2 - SIDE_OPEN, y1: TABLE_H, x2: TABLE_W / 2 - SIDE_OPEN + 0.016, y2: TABLE_H + 0.048, isJaw: true },
  { x1: TABLE_W / 2 + SIDE_OPEN, y1: TABLE_H, x2: TABLE_W / 2 + SIDE_OPEN - 0.016, y2: TABLE_H + 0.048, isJaw: true },
];

export const groupOf = (id: number): Group | "eight" | "cue" =>
  id === 0 ? "cue" : id === 8 ? "eight" : id < 8 ? "solid" : "stripe";

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function resolveSpin(shot: ShotInput): { spinX: number; spinY: number } {
  const rawX = Number(shot.spinX ?? 0);
  const rawY = Number(shot.spinY ?? shot.spin ?? 0);
  let spinX = Number.isFinite(rawX) ? clamp(rawX, -1, 1) : 0;
  let spinY = Number.isFinite(rawY) ? clamp(rawY, -1, 1) : 0;
  // Constrain to circular tip contact zone if magnitude exceeds 1.
  const mag = Math.hypot(spinX, spinY);
  if (mag > 1) {
    spinX /= mag;
    spinY /= mag;
  }
  return { spinX, spinY };
}

export function isValidCueSpot(balls: Ball[], x: number, y: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  if (x < BALL_R || x > TABLE_W - BALL_R || y < BALL_R || y > TABLE_H - BALL_R) return false;
  for (const well of POCKET_WELLS) {
    if (Math.hypot(x - well.x, y - well.y) < well.r + BALL_R * 0.25) return false;
  }
  return !balls.some(
    (b) => !b.potted && b.id !== 0 && Math.hypot(b.x - x, b.y - y) < BALL_R * 2
  );
}

/** Deterministic standard triangle rack (8 in centre of row 3, opposite groups on back corners). */
function standardRack(seed: number): Ball[] {
  const balls: Ball[] = [];
  balls.push({ id: 0, x: TABLE_W * 0.24, y: TABLE_H / 2, vx: 0, vy: 0, potted: false });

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
  const mixed = shuffle([...shuffle(solids), ...shuffle(stripes)]);
  const slots: (number | null)[] = new Array(15).fill(null);
  slots[4] = 8; // centre of row 3 (0-indexed row 2)
  let k = 0;
  for (let i = 0; i < 15; i++) {
    if (slots[i] === null) slots[i] = mixed[k++];
  }
  if (groupOf(slots[10]!) === groupOf(slots[14]!)) {
    for (let i = 0; i < 15; i++) {
      if (i === 4 || i === 10 || i === 14) continue;
      if (groupOf(slots[i]!) !== groupOf(slots[10]!)) {
        [slots[i], slots[14]] = [slots[14], slots[i]];
        break;
      }
    }
  }

  const apexX = TABLE_W * 0.72;
  const gap = 0.0006;
  const rowGap = BALL_R * 2 * Math.cos(Math.PI / 6) + gap;
  let idx = 0;
  for (let row = 0; row < 5; row++) {
    for (let i = 0; i <= row; i++) {
      const x = apexX + row * rowGap;
      const y = TABLE_H / 2 + (i - row / 2) * (BALL_R * 2 + gap);
      balls.push({ id: slots[idx++]!, x, y, vx: 0, vy: 0, potted: false });
    }
  }
  return balls;
}

function nearestPocketIndex(x: number, y: number): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < POCKET_WELLS.length; i++) {
    const d = Math.hypot(x - POCKET_WELLS[i].x, y - POCKET_WELLS[i].y);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/** Deterministic animation playback time matching `PoolTable` replay speed (true-speed 60fps frames). */
export function animDurationForSteps(stepsUsed: number): number {
  const frames = Math.max(2, Math.ceil(stepsUsed / 4) + 1);
  return Math.min(6000, Math.max(600, Math.round(frames * (1000 / 60))));
}

/**
 * Run a shot to rest. Mutates `balls` in place. Completely deterministic.
 * `onTick` (optional) receives the live balls every 4th step (and `-1` at rest).
 * `onEvent` (optional) receives pure observer events for frame-accurate SFX/VFX.
 */
export function simulate(
  balls: Ball[],
  shot: ShotInput,
  maxPower: number,
  onTick?: (balls: Ball[], step: number) => void,
  onEvent?: (event: SimEvent) => void
): { firstHit: number | null; potted: number[]; stepsUsed: number } {
  const cue = balls[0];
  const power = clamp(shot.power, 0.05, 1);
  const speed = power * maxPower * MAX_SPEED;
  const rad = (shot.angle * Math.PI) / 180;
  const shotUx = Math.cos(rad);
  const shotUy = Math.sin(rad);
  cue.vx = shotUx * speed;
  cue.vy = shotUy * speed;

  const { spinX, spinY } = resolveSpin(shot);
  // Active english & draw/follow reservoirs on the cue ball.
  let cueSpinX = spinX * clamp(0.35 + power * 0.65, 0.35, 1);
  let cueSpinY = spinY * speed * 0.92;
  let postContactDrive = 0;
  let driveUx = shotUx;
  let driveUy = shotUy;

  let firstHit: number | null = null;
  const potted: number[] = [];
  let cueContacted = false;
  let stepsUsed = 0;

  if (onTick) onTick(balls, 0);

  for (let step = 1; step <= MAX_STEPS; step++) {
    stepsUsed = step;
    let moving = false;

    for (const b of balls) {
      if (b.potted) continue;
      b.x += b.vx * DT;
      b.y += b.vy * DT;

      // Subtle post-contact follow / draw cloth grip acceleration along pre-contact line.
      if (b.id === 0 && Math.abs(postContactDrive) > 0.008) {
        const accel = postContactDrive * 11.5 * DT;
        b.vx += driveUx * accel;
        b.vy += driveUy * accel;
        postContactDrive *= 0.925;
      }

      // Very gentle side-english swerve while sliding at speed.
      if (b.id === 0 && Math.abs(cueSpinX) > 0.02) {
        const spd = Math.hypot(b.vx, b.vy);
        if (spd > 0.25) {
          const perpX = -b.vy / spd;
          const perpY = b.vx / spd;
          b.vx += perpX * cueSpinX * 0.065 * DT;
          b.vy += perpY * cueSpinX * 0.065 * DT;
        }
        cueSpinX *= 0.9988;
      }

      // Cloth drag + constant rolling deceleration for crisp realistic stops.
      b.vx *= DRAG;
      b.vy *= DRAG;
      const spd = Math.hypot(b.vx, b.vy);
      if (spd <= STOP_SPEED + ROLL_DECEL * DT) {
        b.vx = 0;
        b.vy = 0;
      } else {
        const nextSpd = spd - ROLL_DECEL * DT;
        const scale = nextSpd / spd;
        b.vx *= scale;
        b.vy *= scale;
        moving = true;
      }

      // While traveling before first contact, backspin/topspin slowly fades on cloth.
      if (b.id === 0 && !cueContacted) {
        cueSpinY *= 0.9972;
      }
    }

    // Also keep simulation alive briefly while strong draw grips right after a dead-straight hit.
    if (!cue.potted && Math.abs(postContactDrive) > 0.05) {
      moving = true;
    }

    // Ball-ball collisions (alternating forward/backward passes keep tight 15-ball break shockwaves symmetric & overlap-free).
    const passes = step < 120 ? 4 : 2;
    for (let pass = 0; pass < passes; pass++) {
      const rev = (pass & 1) === 1;
      for (let ii = 0; ii < balls.length; ii++) {
        const i = rev ? balls.length - 1 - ii : ii;
        const a = balls[i];
        if (a.potted) continue;
        for (let jj = ii + 1; jj < balls.length; jj++) {
          const j = rev ? balls.length - 1 - jj : jj;
          const b = balls[j];
          if (b.potted) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy;
          const min = BALL_R * 2;
          if (distSq === 0 || distSq >= min * min) continue;

          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;
          const overlap = min - dist;
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const sep = rvx * nx + rvy * ny;
          if (sep >= 0) continue;

          // Capture cue travel direction BEFORE elastic impulse so follow/draw drives along true line.
          const isCueHit = a.id === 0 || b.id === 0;
          let preCueUx = shotUx;
          let preCueUy = shotUy;
          let hitFullness = 1;
          if (isCueHit && !cueContacted) {
            const cBall = a.id === 0 ? a : b;
            const cSpd = Math.hypot(cBall.vx, cBall.vy);
            if (cSpd > 1e-6) {
              preCueUx = cBall.vx / cSpd;
              preCueUy = cBall.vy / cSpd;
            }
            const dirSign = a.id === 0 ? 1 : -1;
            hitFullness = clamp(Math.abs(preCueUx * nx * dirSign + preCueUy * ny * dirSign), 0, 1);
          }

          const impulse = -(1 + BALL_RESTITUTION) * sep * 0.5;
          a.vx -= impulse * nx;
          a.vy -= impulse * ny;
          b.vx += impulse * nx;
          b.vy += impulse * ny;

          if (onEvent && pass === 0 && -sep > 0.045) {
            onEvent({
              step,
              kind: "ball",
              x: (a.x + b.x) * 0.5,
              y: (a.y + b.y) * 0.5,
              intensity: clamp(-sep / 4.2, 0.08, 1),
              ballId: a.id,
              otherId: b.id,
            });
          }

          if (isCueHit && !cueContacted) {
            cueContacted = true;
            firstHit = a.id === 0 ? b.id : a.id;
            // Apply true follow (forward) or draw (backward) along pre-contact direction.
            if (Math.abs(cueSpinY) > 0.05) {
              driveUx = preCueUx;
              driveUy = preCueUy;
              // Draw needs slightly more punch on full hits so backspin visibly pulls back.
              const spinScale = cueSpinY < 0 ? 0.72 : 0.58;
              postContactDrive = cueSpinY * Math.pow(hitFullness, 0.65) * spinScale;
              cueSpinY = 0;
              moving = true;
            }
          }
        }
      }
    }

    // Cushion segments + angled pocket jaws (with exact rounded knuckle endpoints).
    for (const b of balls) {
      if (b.potted) continue;
      for (const seg of CUSHION_SEGMENTS) {
        const sdx = seg.x2 - seg.x1;
        const sdy = seg.y2 - seg.y1;
        const lenSq = sdx * sdx + sdy * sdy;
        const t = lenSq > 0 ? clamp(((b.x - seg.x1) * sdx + (b.y - seg.y1) * sdy) / lenSq, 0, 1) : 0;
        const cx = seg.x1 + t * sdx;
        const cy = seg.y1 + t * sdy;
        const dx = b.x - cx;
        const dy = b.y - cy;
        const distSq = dx * dx + dy * dy;
        if (distSq >= BALL_R * BALL_R || distSq < 1e-12) continue;

        const dist = Math.sqrt(distSq);
        const nx = dx / dist;
        const ny = dy / dist;
        b.x = cx + nx * BALL_R;
        b.y = cy + ny * BALL_R;

        const vn = b.vx * nx + b.vy * ny;
        if (vn >= 0) continue;

        const rest = seg.isJaw ? JAW_RESTITUTION : CUSHION_RESTITUTION;
        // Tangential cloth grip: the cushion bites a little speed off along
        // the rail as well as rebounding the normal component.
        const tvx = b.vx - vn * nx;
        const tvy = b.vy - vn * ny;
        b.vx -= (1 + rest) * vn * nx;
        b.vy -= (1 + rest) * vn * ny;
        const grip = seg.isJaw ? 0.97 : 0.92;
        b.vx -= tvx * (1 - grip);
        b.vy -= tvy * (1 - grip);

        // Apply side english deflection on flat rails for the cue ball.
        if (b.id === 0 && !seg.isJaw && Math.abs(cueSpinX) > 0.02) {
          const kick = cueSpinX * Math.abs(vn) * 0.42;
          if (seg.rail === "top") b.vx += kick;
          else if (seg.rail === "bottom") b.vx -= kick;
          else if (seg.rail === "left") b.vy -= kick;
          else if (seg.rail === "right") b.vy += kick;
          cueSpinX *= 0.55;
        }
        // Damping post-contact follow/draw once cue strikes a rail.
        if (b.id === 0) {
          postContactDrive *= 0.35;
        }

        if (onEvent && -vn > 0.05) {
          onEvent({
            step,
            kind: "cushion",
            x: cx,
            y: cy,
            intensity: clamp(-vn / 4.0, 0.08, 1),
            ballId: b.id,
          });
        }
      }
    }

    // Pocket capture (plus hard outer boundary capture so no ball can ever escape the table).
    for (const b of balls) {
      if (b.potted) continue;
      let capturedIdx = -1;
      for (let pi = 0; pi < POCKET_WELLS.length; pi++) {
        const w = POCKET_WELLS[pi];
        const pdx = w.x - b.x;
        const pdy = w.y - b.y;
        const pdist = Math.hypot(pdx, pdy);
        if (pdist < w.r) {
          capturedIdx = pi;
          break;
        }
        // Pocket gravity: a ball hanging over the jaw drops instead of
        // balancing on the knuckle — gentle pull toward the well centre.
        if (pdist < w.r * 1.6 && pdist > 1e-6) {
          const pull = 2.4 * DT;
          b.vx += (pdx / pdist) * pull;
          b.vy += (pdy / pdist) * pull;
        }
      }
      if (
        capturedIdx === -1 &&
        (b.x < -0.002 || b.x > TABLE_W + 0.002 || b.y < -0.002 || b.y > TABLE_H + 0.002)
      ) {
        capturedIdx = nearestPocketIndex(b.x, b.y);
      }
      if (capturedIdx !== -1) {
        const w = POCKET_WELLS[capturedIdx];
        b.potted = true;
        b.vx = 0;
        b.vy = 0;
        b.x = POCKETS[capturedIdx][0];
        b.y = POCKETS[capturedIdx][1];
        potted.push(b.id);
        if (b.id === 0) {
          postContactDrive = 0;
          cueSpinX = 0;
        }
        if (onEvent) {
          onEvent({
            step,
            kind: "pocket",
            x: w.x,
            y: w.y,
            intensity: 1,
            ballId: b.id,
            pocketIndex: capturedIdx,
          });
        }
      }
    }

    if (onTick && step % 4 === 0) onTick(balls, step);
    if (!moving && step > 24) break;
  }

  // Final safety clamp for resting balls inside playing surface.
  for (const b of balls) {
    if (b.potted) continue;
    b.vx = 0;
    b.vy = 0;
    b.x = clamp(b.x, BALL_R, TABLE_W - BALL_R);
    b.y = clamp(b.y, BALL_R, TABLE_H - BALL_R);
  }

  if (onTick) onTick(balls, -1);
  return { firstHit, potted, stepsUsed };
}

function groupCleared(balls: Ball[], group: Group): boolean {
  return balls.filter((b) => !b.potted && groupOf(b.id) === group).length === 0;
}

/** Find a clean non-overlapping, pocket-clear spot on the table near `(prefX, prefY)`. */
function findOpenSpot(
  balls: Ball[],
  ignoreId: number,
  prefX: number,
  prefY: number,
  preferFootLine = false
): { x: number; y: number } {
  const minX = BALL_R + 0.01;
  const maxX = TABLE_W - BALL_R - 0.01;
  const minY = BALL_R + 0.01;
  const maxY = TABLE_H - BALL_R - 0.01;
  const clearance = BALL_R * 2.08;

  const isFree = (x: number, y: number): boolean => {
    if (x < minX || x > maxX || y < minY || y > maxY) return false;
    for (const w of POCKET_WELLS) {
      if (Math.hypot(x - w.x, y - w.y) < w.r + BALL_R * 0.4) return false;
    }
    return !balls.some(
      (b) => !b.potted && b.id !== ignoreId && Math.hypot(b.x - x, b.y - y) < clearance
    );
  };

  if (isFree(prefX, prefY)) return { x: prefX, y: prefY };

  // Standard rule for re-spotting the 8-ball: walk along the long string toward the foot rail first.
  if (preferFootLine) {
    for (let dx = BALL_R * 0.5; prefX + dx <= maxX; dx += BALL_R * 0.4) {
      if (isFree(prefX + dx, prefY)) return { x: prefX + dx, y: prefY };
    }
    for (let dx = BALL_R * 0.5; prefX - dx >= minX; dx += BALL_R * 0.4) {
      if (isFree(prefX - dx, prefY)) return { x: prefX - dx, y: prefY };
    }
  }

  // Concentric ring spiral outward from preferred spot.
  for (let ring = 1; ring <= 28; ring++) {
    const r = ring * BALL_R * 1.15;
    const steps = Math.max(8, ring * 6);
    for (let s = 0; s < steps; s++) {
      const a = (s / steps) * Math.PI * 2;
      const x = prefX + Math.cos(a) * r;
      const y = prefY + Math.sin(a) * r;
      if (isFree(x, y)) return { x, y };
    }
  }

  // Deterministic full-table grid fallback.
  for (let gx = minX + 0.04; gx <= maxX - 0.04; gx += BALL_R * 1.1) {
    for (let gy = minY + 0.04; gy <= maxY - 0.04; gy += BALL_R * 1.1) {
      if (isFree(gx, gy)) return { x: gx, y: gy };
    }
  }

  return { x: clamp(prefX, minX, maxX), y: clamp(prefY, minY, maxY) };
}

function repositionCue(state: PoolState, seat: Seat): void {
  const cue = state.balls[0];
  const spot = findOpenSpot(state.balls, 0, TABLE_W * 0.24, TABLE_H / 2, false);
  cue.potted = false;
  cue.vx = 0;
  cue.vy = 0;
  cue.x = spot.x;
  cue.y = spot.y;
  state.ballInHand[seat] = true;
  state.ballInHand[seat === 0 ? 1 : 0] = false;
  state.canRepositionCue = true;
}

function respotEightBall(state: PoolState): void {
  const eight = state.balls.find((b) => b.id === 8);
  if (!eight) return;
  const spot = findOpenSpot(state.balls, 8, TABLE_W * 0.72, TABLE_H / 2, true);
  eight.potted = false;
  eight.vx = 0;
  eight.vy = 0;
  eight.x = spot.x;
  eight.y = spot.y;
}

function ensurePottedOrder(state: PoolState): number[] {
  if (!Array.isArray(state.pottedOrder)) {
    state.pottedOrder = state.balls
      .filter((b) => b.potted && b.id !== 0)
      .map((b) => b.id);
  }
  return state.pottedOrder;
}

function shotClockDuration(state: PoolState): number {
  const raw = state.config?.shotClockMs;
  if (typeof raw === "number" && Number.isFinite(raw) && raw >= 0) return raw;
  return DEFAULT_SHOT_CLOCK_MS;
}

function armClock(state: PoolState, nowMs: number, delayMs = 0): void {
  const dur = shotClockDuration(state);
  state.turnStartsAt = nowMs + Math.max(0, delayMs);
  state.turnExpiresAt = dur > 0 ? state.turnStartsAt + dur : 0;
}

export const pool: GameModule<PoolConfig, PoolState> = {
  slug: "pool",
  name: "8 Ball Pool",
  tagline: "Casual 8-ball · 15s shot clock",
  maxPlayers: 2,
  defaults: DEFAULT_CONFIG,

  init(seed: number, config: PoolConfig): PoolState {
    const cfg: Required<PoolConfig> = {
      maxPower: Number.isFinite(Number(config?.maxPower)) && Number(config.maxPower) > 0
        ? Number(config.maxPower)
        : DEFAULT_CONFIG.maxPower,
      shotClockMs:
        typeof config?.shotClockMs === "number" && Number.isFinite(config.shotClockMs) && config.shotClockMs >= 0
          ? config.shotClockMs
          : DEFAULT_CONFIG.shotClockMs,
    };
    const now = Date.now();
    const starter = (seed % 2) as Seat;
    return {
      config: cfg,
      seed,
      balls: standardRack(seed),
      pottedOrder: [],
      turn: starter,
      groups: [null, null],
      ballInHand: [false, false],
      canRepositionCue: false,
      openTable: true,
      breakDone: false,
      shots: 0,
      turnSeq: 1,
      turnStartsAt: now,
      turnExpiresAt: cfg.shotClockMs > 0 ? now + cfg.shotClockMs : 0,
      log: [],
      lastShot: null,
      lastBanner: {
        seq: 1,
        kind: "break",
        seat: starter,
        title: "Break Shot",
        subtitle: "15s shot clock",
      },
      result: null,
      calledPocket: null,
      blackPocket: null,
    };
  },

  tick(state: PoolState, nowMs: number): void {
    if (state.result) return;
    const dur = shotClockDuration(state);
    if (dur <= 0) return;

    // Gracefully upgrade legacy rooms that started before the shot clock existed.
    if (!Number.isFinite(state.turnExpiresAt) || state.turnExpiresAt <= 0) {
      armClock(state, nowMs, 0);
      return;
    }

    // Zero mutation on ordinary polls before deadline (keeps DB reads lock-free).
    if (nowMs < state.turnExpiresAt) return;

    // Foul-only timeout (no auto-forfeit): opponent gets ball-in-hand.
    // If both players were AFK across multiple windows, advance parity cleanly.
    const elapsed = nowMs - state.turnExpiresAt;
    const extraFlips = Math.floor(elapsed / dur);
    const totalFlips = 1 + extraFlips;
    const timedOutSeat = ((state.turn + (totalFlips - 1)) % 2) as Seat;
    const nextSeat = ((state.turn + totalFlips) % 2) as Seat;

    state.turn = nextSeat;
    state.calledPocket = null;
    state.ballInHand[0] = nextSeat === 0;
    state.ballInHand[1] = nextSeat === 1;
    state.canRepositionCue = true;

    const cue = state.balls[0];
    if (cue.potted || !isValidCueSpot(state.balls, cue.x, cue.y)) {
      repositionCue(state, nextSeat);
    }

    state.turnSeq = (state.turnSeq ?? 0) + 1;
    armClock(state, nowMs, 0);
    state.lastBanner = {
      seq: state.turnSeq,
      kind: "timeout",
      seat: nextSeat,
      title: "Time Up!",
      subtitle: "Ball in hand",
    };
    state.log.push(
      totalFlips > 1
        ? `Shot clock expired (${totalFlips}×) — ball in hand.`
        : `Seat ${timedOutSeat + 1} timed out (15s) — ball in hand.`
    );
  },

  action(state: PoolState, seat: Seat, actor: PlayerInfo, rawPayload: unknown, nowMs?: number): void {
    const payload = (rawPayload && typeof rawPayload === "object" ? rawPayload : {}) as Record<string, unknown>;
    const now = typeof nowMs === "number" && Number.isFinite(nowMs) ? nowMs : Date.now();
    if (state.result) throw new Error("This match is already finished.");

    // Resigning is always allowed, even on the opponent's turn.
    if (payload?.type === "resign") {
      state.result = { winner: seat === 0 ? 1 : 0, reason: `${actor.name} resigned` };
      state.turnSeq = (state.turnSeq ?? 0) + 1;
      state.lastBanner = {
        seq: state.turnSeq,
        kind: "win",
        seat: seat === 0 ? 1 : 0,
        title: "Match Forfeited",
        subtitle: `${actor.name} resigned`,
      };
      return;
    }

    if (state.turn !== seat) throw new Error("It is not your turn.");

    if (payload?.type === "place") {
      const allowed = state.ballInHand[seat] || !!state.canRepositionCue;
      if (!allowed) throw new Error("You do not have ball in hand.");
      const x = Number(payload.x);
      const y = Number(payload.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("Malformed placement.");
      if (x < BALL_R || x > TABLE_W - BALL_R || y < BALL_R || y > TABLE_H - BALL_R) {
        throw new Error("Place the cue ball on the table.");
      }
      for (const w of POCKET_WELLS) {
        if (Math.hypot(x - w.x, y - w.y) < w.r + BALL_R * 0.25) {
          throw new Error("Move the cue ball away from the pocket.");
        }
      }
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
      state.canRepositionCue = true; // remains adjustable until shot is actually struck
      state.turnSeq = (state.turnSeq ?? 0) + 1;
      return;
    }

    if (payload?.type === "call-pocket") {
      const pocket = Number(payload.pocket);
      if (!Number.isInteger(pocket) || pocket < 0 || pocket > 5) throw new Error("Tap a pocket on the table to call it.");
      const g = state.groups[seat];
      if (!g || !groupCleared(state.balls, g)) throw new Error("Pocket calls are only for the black ball.");
      state.calledPocket = { seat, pocket };
      state.log.push(`${actor.name} calls the ${POCKET_NAMES[pocket]} pocket for the black.`);
      return;
    }

    if (payload?.type !== "shoot" && payload?.angle === undefined) {
      throw new Error("Unknown action.");
    }

    // Require cue placement first unless client explicitly confirms the current valid auto-spot.
    if (state.ballInHand[seat]) {
      if (payload?.confirmSpot === true) {
        const cue = state.balls[0];
        if (cue.potted || !isValidCueSpot(state.balls, cue.x, cue.y)) {
          throw new Error("Place the cue ball in an open spot before shooting.");
        }
        state.ballInHand[seat] = false;
      } else {
        throw new Error("Place the cue ball before shooting.");
      }
    }

    // On the black, the shooter must first call the pocket (tap it) — no call, no shot.
    {
      const g0 = state.groups[seat];
      if (g0 && groupCleared(state.balls, g0) && state.calledPocket?.seat !== seat) {
        throw new Error("Call a pocket first — tap the pocket for the black ball.");
      }
    }

    const angle = Number(payload.angle);
    const power = Number(payload.power);
    if (!Number.isFinite(angle) || !Number.isFinite(power)) throw new Error("Malformed shot.");
    if (power <= 0 || power > 1) throw new Error("Power must be between 0 and 1.");

    const { spinX, spinY } = resolveSpin({
      angle,
      power,
      spin: payload.spin === undefined ? undefined : Number(payload.spin),
      spinX: payload.spinX === undefined ? undefined : Number(payload.spinX),
      spinY: payload.spinY === undefined ? undefined : Number(payload.spinY),
    });

    // Clear ball-in-hand repositioning now that the shot is struck.
    state.canRepositionCue = false;

    const before = state.balls.map((b) => ({ ...b }));
    const preBalls: CompactBall[] = before.map((b) => ({
      id: b.id,
      x: b.x,
      y: b.y,
      potted: b.potted,
    }));

    const { firstHit, potted, stepsUsed } = simulate(
      state.balls,
      { angle, power, spinX, spinY },
      state.config.maxPower
    );
    const animMs = animDurationForSteps(stepsUsed);

    state.shots += 1;
    state.turnSeq = (state.turnSeq ?? 0) + 1;

    const pottedOrder = ensurePottedOrder(state);
    for (const id of potted) {
      if (id !== 0 && !pottedOrder.includes(id)) {
        pottedOrder.push(id);
      }
    }

    const cueScratch = potted.includes(0);
    const eightPotted = potted.includes(8);
    const shooterGroup = state.groups[seat];
    const isBreak = !state.breakDone;
    const otherSeat = (seat === 0 ? 1 : 0) as Seat;

    // ---- Foul determination (casual arcade 8-ball rules) ----
    let foul: string | null = null;
    if (firstHit === null) {
      foul = "Cue ball hit nothing";
    } else if (state.openTable && firstHit === 8) {
      foul = "Illegal hit on the 8-ball first";
    } else if (shooterGroup) {
      const ownCleared = groupCleared(before, shooterGroup);
      const hitGroup = groupOf(firstHit);
      if (ownCleared) {
        if (firstHit !== 8) foul = "You must hit the 8-ball first";
      } else if (hitGroup === "eight") {
        foul = "Cannot hit the 8-ball first";
      } else if (hitGroup !== shooterGroup) {
        foul = `You must hit your ${shooterGroup}s first`;
      }
    }
    if (cueScratch) foul = foul ?? "Cue ball pocketed (scratch)";

    // ---- 8-ball on the break: re-spot instead of instant loss ----
    let eightRespot = false;
    if (eightPotted && isBreak) {
      respotEightBall(state);
      state.blackPocket = null;
      const idx = pottedOrder.indexOf(8);
      if (idx !== -1) pottedOrder.splice(idx, 1);
      eightRespot = true;
      state.log.push("8-ball pocketed on the break — re-spotted on the foot spot.");
    } else if (eightPotted) {
      // Non-break 8-ball resolution
      const ownCleared = shooterGroup ? groupCleared(before, shooterGroup) : false;
      state.lastShot = {
        seat,
        angle,
        power,
        spin: spinY,
        spinX,
        spinY,
        potted,
        firstHit,
        foul,
        cueScratch,
        eightRespot: false,
        assignedGroup: null,
        stepsUsed,
        animMs,
        preBalls,
      };
      if (!shooterGroup || !ownCleared) {
        state.result = { winner: otherSeat, reason: "8-ball pocketed too early — loss" };
        state.lastBanner = {
          seq: state.turnSeq,
          kind: "win",
          seat: otherSeat,
          title: "Early 8-Ball!",
          subtitle: "Match over",
        };
        state.log.push(`${actor.name} pocketed the 8-ball early — loss.`);
        return;
      }
      // Called-pocket verdict: the black must fall in the pocket that was called.
      const blackPocketIdx = pocketIndexOfBall(state, 8);
      state.blackPocket = blackPocketIdx >= 0 ? blackPocketIdx : null;
      const calledRight =
        state.calledPocket?.seat === seat && blackPocketIdx >= 0 && state.calledPocket.pocket === blackPocketIdx;
      if (!calledRight) {
        state.result = { winner: otherSeat, reason: "8-ball pocketed in the wrong pocket — loss" };
        state.lastBanner = {
          seq: state.turnSeq,
          kind: "win",
          seat: otherSeat,
          title: "Wrong Pocket!",
          subtitle:
            state.calledPocket?.seat === seat
              ? `Called the ${POCKET_NAMES[state.calledPocket.pocket]} pocket — black fell in pocket ${blackPocketIdx + 1}`
              : "No pocket was called",
        };
        state.log.push(`${actor.name} pocketed the 8-ball in the wrong pocket — loss.`);
        return;
      }
      if (cueScratch) {
        state.result = { winner: otherSeat, reason: "Scratched while pocketing the 8-ball — loss" };
        state.lastBanner = {
          seq: state.turnSeq,
          kind: "win",
          seat: otherSeat,
          title: "Scratch on 8-Ball!",
          subtitle: "Match over",
        };
        state.log.push(`${actor.name} scratched on the 8-ball — loss.`);
        return;
      }
      if (foul) {
        state.result = { winner: otherSeat, reason: `Foul on the 8-ball (${foul}) — loss` };
        state.lastBanner = {
          seq: state.turnSeq,
          kind: "win",
          seat: otherSeat,
          title: "Foul on 8-Ball!",
          subtitle: foul,
        };
        state.log.push(`${actor.name} fouled on the 8-ball — loss.`);
        return;
      }
      state.result = { winner: seat, reason: "8-ball pocketed legally — win" };
      state.lastBanner = {
        seq: state.turnSeq,
        kind: "win",
        seat,
        title: "8-Ball Potted!",
        subtitle: `${actor.name} wins`,
      };
      state.log.push(`${actor.name} wins — 8-ball down!`);
      return;
    }

    // ---- Group assignment on first legal non-break pot ----
    let assignedGroup: Group | null = null;
    if (state.openTable && !isBreak && !foul) {
      const own = potted.filter((id) => id !== 0 && id !== 8);
      if (own.length > 0) {
        const first = groupOf(own[0]) as Group;
        const other: Group = first === "solid" ? "stripe" : "solid";
        state.groups[seat] = first;
        state.groups[otherSeat] = other;
        state.openTable = false;
        assignedGroup = first;
        state.log.push(`${actor.name} takes ${first}s. Opponent takes ${other}s.`);
      }
    }

    state.lastShot = {
      seat,
      angle,
      power,
      spin: spinY,
      spinX,
      spinY,
      potted,
      firstHit,
      foul,
      cueScratch,
      eightRespot,
      assignedGroup,
      stepsUsed,
      animMs,
      preBalls,
    };
    state.breakDone = true;

    // ---- Turn continuation ----
    const pottedObjectBall = potted.some((id) => id !== 0 && id !== 8);
    const pottedOwn =
      !state.openTable && shooterGroup
        ? potted.some((id) => groupOf(id) === shooterGroup)
        : pottedObjectBall || eightRespot;

    if (foul) {
      state.log.push(`Foul — ${foul}. Ball in hand to the opponent.`);
      state.turn = otherSeat;
      state.calledPocket = null;
      if (cueScratch || !isValidCueSpot(state.balls, state.balls[0].x, state.balls[0].y)) {
        repositionCue(state, otherSeat);
      } else {
        state.ballInHand[otherSeat] = true;
        state.ballInHand[seat] = false;
        state.canRepositionCue = true;
        const cue = state.balls[0];
        cue.potted = false;
        cue.vx = 0;
        cue.vy = 0;
      }
      state.lastBanner = {
        seq: state.turnSeq,
        kind: cueScratch ? "scratch" : "foul",
        seat: otherSeat,
        title: cueScratch ? "Scratch!" : "Foul!",
        subtitle: eightRespot ? "8-ball re-spotted · Ball in hand" : `${foul} · Ball in hand`,
      };
    } else if (pottedOwn) {
      state.log.push(
        eightRespot && !pottedObjectBall
          ? `${actor.name} continues after 8-ball re-spot.`
          : `${actor.name} pots and continues.`
      );
      if (assignedGroup) {
        state.lastBanner = {
          seq: state.turnSeq,
          kind: "assign",
          seat,
          title: assignedGroup === "solid" ? "Solids Assigned" : "Stripes Assigned",
          subtitle: `${actor.name} shoots ${assignedGroup}s`,
        };
      } else if (eightRespot) {
        state.lastBanner = {
          seq: state.turnSeq,
          kind: "respot",
          seat,
          title: "8-Ball Re-spotted",
          subtitle: "Break continues",
        };
      } else {
        state.lastBanner = null;
      }
    } else {
      state.log.push("No pot — turn passes.");
      state.turn = otherSeat;
      state.calledPocket = null;
      state.lastBanner = {
        seq: state.turnSeq,
        kind: "turn",
        seat: otherSeat,
        title: "Turn Switch",
      };
    }

    // Start the next 15-second shot clock AFTER the shot animation settles.
    armClock(state, now, animMs);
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

export function poolView(state: PoolState, seat: Seat | null, nowMs = Date.now()) {
  const cue = state.balls[0];
  const dur = shotClockDuration(state);
  const startsAt = Number.isFinite(state.turnStartsAt) ? state.turnStartsAt : nowMs;
  const expiresAt = Number.isFinite(state.turnExpiresAt) ? state.turnExpiresAt : 0;
  const settleMsLeft = state.result ? 0 : Math.max(0, startsAt - nowMs);
  const turnMsLeft =
    state.result || dur <= 0 || expiresAt <= 0
      ? dur
      : settleMsLeft > 0
        ? dur
        : Math.max(0, expiresAt - nowMs);
  const pottedOrder = Array.isArray(state.pottedOrder)
    ? state.pottedOrder
    : state.balls.filter((b) => b.potted && b.id !== 0).map((b) => b.id);

  return {
    table: { w: TABLE_W, h: TABLE_H, r: BALL_R, pockets: POCKETS, pocketR: POCKET_R },
    config: {
      maxPower: state.config?.maxPower ?? DEFAULT_CONFIG.maxPower,
      shotClockMs: dur,
    },
    balls: state.balls,
    pottedOrder,
    turn: state.turn,
    yourSeat: seat,
    groups: state.groups,
    openTable: state.openTable,
    ballInHand: state.ballInHand,
    canRepositionCue: !!state.canRepositionCue,
    breakDone: state.breakDone,
    shots: state.shots,
    turnSeq: state.turnSeq ?? state.shots,
    shotClockMs: dur,
    settleMsLeft,
    turnMsLeft,
    log: state.log.slice(-12),
    lastShot: state.lastShot,
    lastBanner: state.lastBanner ?? null,
    cueVisible: !cue.potted,
    calledPocket: state.calledPocket ?? null,
    blackPocket: state.blackPocket ?? null,
    remaining: {
      solid: state.balls.filter((b) => !b.potted && groupOf(b.id) === "solid").length,
      stripe: state.balls.filter((b) => !b.potted && groupOf(b.id) === "stripe").length,
    },
  };
}
