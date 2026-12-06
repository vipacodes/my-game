import {
  AIR_DRAG,
  BALL_RADIUS,
  GOAL_HEIGHT,
  GOAL_HALF_WIDTH,
  GOAL_Z,
  GRAVITY,
  MAX_LATERAL_TARGET,
  PENALTY_SPOT_Z
} from "./constants";
import {
  diveProgress,
  distanceToKeeper,
  keeperPoseAt,
  KEEPER_RADIUS,
  KEEPER_Z
} from "./keeper";
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const lerp = (a, b, t) => a + (b - a) * t;
function swipePower(input) {
  const vh = Math.max(240, input.viewportH || 720);
  const lengthNorm = clamp(Math.hypot(input.dx, input.dy) / vh, 0, 1.4);
  const seconds = clamp((input.durationMs || 220) / 1e3, 0.05, 1.5);
  const speedNorm = clamp(lengthNorm / seconds / 3.4, 0, 1);
  return clamp(0.15 + lengthNorm * 0.7 + speedNorm * 0.5, 0, 1);
}
function solveLaunch(target, speed, from = [0, BALL_RADIUS, PENALTY_SPOT_Z], goalZ = GOAL_Z) {
  const dxTotal = target[0] - from[0];
  const dzTotal = from[2] - goalZ;
  const horizontal = Math.hypot(dxTotal, dzTotal);
  if (horizontal <= 1e-3) return null;
  const dyTotal = target[1] - from[1];
  const f = (t) => {
    const vh2 = horizontal / t;
    const vy2 = dyTotal / t + 0.5 * GRAVITY * t;
    return vh2 * vh2 + vy2 * vy2 - speed * speed;
  };
  const STEP = 2e-3;
  let lo = 0.02;
  let prev = f(lo);
  let root = null;
  for (let t = lo + STEP; t <= 2.4; t += STEP) {
    const cur = f(t);
    if (prev > 0 && cur <= 0) {
      let a = t - STEP;
      let b = t;
      for (let i = 0; i < 40; i++) {
        const m = (a + b) / 2;
        if (f(m) > 0) a = m;
        else b = m;
      }
      root = (a + b) / 2;
      break;
    }
    prev = cur;
  }
  if (root === null) return null;
  const vh = horizontal / root;
  const vy = dyTotal / root + 0.5 * GRAVITY * root;
  const dirX = dxTotal / horizontal;
  const dirZ = -dzTotal / horizontal;
  return {
    velocity: [dirX * vh, vy, dirZ * vh],
    time: root
  };
}
function shotFromSwipe(input) {
  const vh = Math.max(240, input.viewportH || 720);
  const vw = Math.max(240, input.viewportW || vh * 0.56);
  const nx = clamp(input.dx / (vw * 0.42), -1.25, 1.25);
  const ny = clamp(-input.dy / vh, -1.4, 1.4);
  const power = swipePower(input);
  const speed = lerp(17, 32, power);
  const aimX = clamp(nx * MAX_LATERAL_TARGET, -MAX_LATERAL_TARGET, MAX_LATERAL_TARGET);
  const aimY = clamp(1.15 + ny * 4.2, 0.12, 4.6);
  const solved = solveLaunch([aimX, aimY], speed);
  const unit = solved ? normalise(solved.velocity) : normalise([0.35 * Math.sign(nx || 1), 0.32, -1]);
  const flightTime = solved?.time ?? 1.4;
  const arc = Math.abs(nx) * (0.35 + power);
  const curve = clamp(Math.sign(nx) * arc * 1.5, -1, 1);
  return {
    velocity: unit,
    speed: solved ? speed : speed * 0.72,
    power,
    curve,
    aim: [aimX, aimY],
    flightTime
  };
}
function normalise(v) {
  const n = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / n, v[1] / n, v[2] / n];
}
function shotToTarget(aim, speed, origin = [0, BALL_RADIUS, PENALTY_SPOT_Z], curve = 0) {
  let seed = [aim[0], aim[1]];
  let shot = null;
  for (let i = 0; i < 3; i++) {
    const solved = solveLaunch(seed, speed, origin);
    if (!solved) return null;
    shot = {
      velocity: normalise(solved.velocity),
      speed,
      power: clamp((speed - 17) / 15, 0, 1),
      curve,
      aim,
      flightTime: solved.time
    };
    const reach = simulateFlight(shot, { x: 99, y: 99, commitment: 0 }, { origin, dt: 1 / 240 });
    if (!reach.crossing) return shot;
    const errX = aim[0] - reach.crossing[0];
    const errY = aim[1] - reach.crossing[1];
    if (Math.abs(errX) < 0.03 && Math.abs(errY) < 0.03) return shot;
    seed = [clamp(seed[0] + errX, -9, 9), clamp(seed[1] + errY, -1, 6)];
  }
  return shot;
}
function ballAt(origin, shot, t) {
  const k = AIR_DRAG * shot.speed;
  const travelled = shot.speed / k * (1 - Math.exp(-k * t));
  const spin = shot.curve * 4.2;
  const bend = 0.5 * spin * t * t * Math.exp(-k * t);
  return [
    origin[0] + shot.velocity[0] * travelled + bend,
    origin[1] + shot.velocity[1] * travelled - 0.5 * GRAVITY * t * t,
    origin[2] + shot.velocity[2] * travelled
  ];
}
function simulateFlight(shot, dive, options = {}) {
  const dt = options.dt ?? 1 / 240;
  const maxSeconds = options.maxSeconds ?? 3;
  const keeperZ = options.keeperZ ?? KEEPER_Z;
  const goalZ = options.goalZ ?? GOAL_Z;
  const origin = options.origin ?? [0, BALL_RADIUS, PENALTY_SPOT_Z];
  const blockers = options.blockers ?? [];
  const slabFront = keeperZ + 0.14;
  const samples = [{ t: 0, position: origin }];
  let prev = origin;
  for (let t = dt; t <= maxSeconds + 1e-9; t += dt) {
    const p = ballAt(origin, shot, t);
    for (const b of blockers) {
      if (Math.abs(p[2] - b.center[2]) <= 0.22) {
        const dx = Math.abs(p[0] - b.center[0]);
        const span = Math.hypot(dx, p[1] - b.center[1]);
        if (dx <= b.halfWidth && span <= b.radius) {
          samples.push({ t, position: p });
          return {
            outcome: "blocked",
            crossing: [p[0], p[1]],
            time: t,
            samples,
            endIndex: samples.length - 1
          };
        }
      }
    }
    if (prev[2] > slabFront && p[2] <= slabFront) {
      const span = prev[2] - p[2] || 1;
      const f = clamp((prev[2] - slabFront) / span, 0, 1);
      const cross = [
        lerp(prev[0], p[0], f),
        lerp(prev[1], p[1], f),
        keeperZ
      ];
      const pose = keeperPoseAt(t, dive);
      if (distanceToKeeper(cross, pose) <= KEEPER_RADIUS) {
        samples.push({ t, position: cross });
        return { outcome: "save", crossing: [cross[0], cross[1]], time: t, samples, endIndex: samples.length - 1 };
      }
    }
    if (prev[2] > goalZ && p[2] <= goalZ) {
      const span = prev[2] - p[2] || 1;
      const f = clamp((prev[2] - goalZ) / span, 0, 1);
      const cross = [
        lerp(prev[0], p[0], f),
        lerp(prev[1], p[1], f),
        goalZ
      ];
      samples.push({ t, position: cross });
      const inside = Math.abs(cross[0]) <= GOAL_HALF_WIDTH - BALL_RADIUS && cross[1] <= GOAL_HEIGHT - BALL_RADIUS && cross[1] >= 0;
      return {
        outcome: inside ? "goal" : "miss",
        crossing: [cross[0], cross[1]],
        time: t,
        samples,
        endIndex: samples.length - 1
      };
    }
    if (p[1] <= BALL_RADIUS * 0.2 && p[2] > goalZ + 0.5) {
      samples.push({ t, position: [p[0], BALL_RADIUS, p[2]] });
      return { outcome: "miss", crossing: null, time: t, samples, endIndex: samples.length - 1 };
    }
    samples.push({ t, position: p });
    prev = p;
  }
  return {
    outcome: "miss",
    crossing: null,
    time: maxSeconds,
    samples,
    endIndex: samples.length - 1
  };
}
function predictCrossing(shot) {
  const res = simulateFlight(shot, { x: 99, y: 99, commitment: 0 }, { dt: 1 / 480 });
  return res.crossing;
}
function keeperAiDive(shot, accuracy) {
  const predicted = predictCrossing(shot) ?? [0, 1.2];
  const spread = (1 - clamp(accuracy, 0, 1)) * 1.9;
  const jitter = () => (Math.random() * 2 - 1) * spread;
  return {
    x: clamp(predicted[0] + jitter(), -2.9, 2.9),
    y: clamp(Math.max(0.35, predicted[1]) + jitter() * 0.45, 0.35, 2.35),
    commitment: clamp(0.45 + accuracy * 0.55, 0.45, 1)
  };
}
function freeKickWall(origin, goalZ = GOAL_Z, size = 3) {
  const dist = origin[2] - goalZ;
  const wallZ = goalZ + Math.min(9.15, Math.max(4, dist - 3.4));
  const t = (origin[2] - wallZ) / (origin[2] - goalZ);
  const x = origin[0] * (1 - t);
  const span = 0.55;
  const offsets = size <= 1 ? [0] : size === 2 ? [-span / 2, span / 2] : [-span, 0, span];
  return offsets.map((offset) => ({
    center: [x + offset, 1.05, wallZ],
    radius: 0.95,
    halfWidth: 0.3
  }));
}
export {
  ballAt,
  diveProgress,
  freeKickWall,
  keeperAiDive,
  predictCrossing,
  shotFromSwipe,
  shotToTarget,
  simulateFlight,
  solveLaunch,
  swipePower
};
