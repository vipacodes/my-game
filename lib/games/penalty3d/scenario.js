import { BALL_RADIUS, GOAL_Z, PENALTY_SPOT_Z } from "./constants";
import {
  freeKickWall,
  simulateFlight,
  shotToTarget,
  shotFromSwipe,
  predictCrossing
} from "./shot";
const PENALTY_SPOT = {
  kind: "penalty",
  origin: [0, BALL_RADIUS, PENALTY_SPOT_Z],
  distance: 11,
  angle: 0,
  wallSize: 0
};
function freeKick(distance, angle, wallSize = 3) {
  const rad = angle * Math.PI / 180;
  return {
    kind: "freekick",
    origin: [Math.sin(rad) * distance, BALL_RADIUS, GOAL_Z + Math.cos(rad) * distance],
    distance,
    angle,
    wallSize: distance < 32 ? Math.max(0, Math.min(3, wallSize)) : 0
  };
}
const SHOOTOUT_ROUNDS = [
  PENALTY_SPOT,
  freeKick(22, -18),
  freeKick(26, 14),
  PENALTY_SPOT,
  freeKick(19, 24),
  freeKick(29, -8),
  PENALTY_SPOT,
  freeKick(24, -26),
  freeKick(31, 6),
  PENALTY_SPOT
];
function blockersFor(scenario) {
  return scenario.wallSize > 0 ? freeKickWall(scenario.origin, GOAL_Z, scenario.wallSize) : [];
}
function freeKickSpeed(scenario, power) {
  const base = 17 + scenario.distance * 0.32;
  return base + power * 9;
}
function shotForScenario(scenario, input) {
  if (scenario.kind === "penalty") return shotFromSwipe(input);
  const vh = Math.max(240, input.viewportH || 720);
  const vw = Math.max(240, input.viewportW || vh * 0.56);
  const nx = Math.max(-1.25, Math.min(1.25, input.dx / (vw * 0.42)));
  const ny = Math.max(-1.4, Math.min(1.4, -input.dy / vh));
  const length = Math.min(1.4, Math.hypot(input.dx, input.dy) / vh);
  const seconds = Math.max(0.05, Math.min(1.5, (input.durationMs || 220) / 1e3));
  const power = Math.min(1, 0.15 + length * 0.7 + Math.min(1, length / seconds / 3.4) * 0.5);
  const aimX = Math.max(-3.6, Math.min(3.6, nx * 3.1));
  const aimY = Math.max(0.12, Math.min(4.2, 1.15 + ny * 3.4));
  const curve = Math.max(-1, Math.min(1, Math.sign(nx) * Math.abs(nx) * (0.5 + power) * 1.7));
  const shot = shotToTarget([aimX, aimY], freeKickSpeed(scenario, power), scenario.origin, curve);
  return shot ?? shotFromSwipe(input);
}
function chipShot(scenario) {
  const blockers = blockersFor(scenario);
  const open = { x: 99, y: 99, commitment: 0 };
  const aim = [0, 1.5];
  let best = null;
  for (const speed of [13.5, 14.5, 15.5, 16.5, 18, 19.5, 21, 23, 25, 28]) {
    const shot = shotToTarget(aim, speed, scenario.origin, 0);
    if (!shot) continue;
    const res = simulateFlight(shot, open, { origin: scenario.origin, blockers, maxSeconds: 5 });
    if (res.outcome !== "goal" || !res.crossing) continue;
    best = shot;
    break;
  }
  return best ?? shotToTarget(aim, scenario.kind === "penalty" ? 14 : 24, scenario.origin, 0);
}
function flyScenario(scenario, shot, dive) {
  return simulateFlight(shot, dive, {
    origin: scenario.origin,
    blockers: blockersFor(scenario),
    maxSeconds: 4
  });
}
function previewScenario(shot) {
  return predictCrossing(shot);
}
const FREE_KICK_LEVELS = [
  { id: 1, name: "Warm-up", distance: 18, angle: 0, stars: [2.3, 1], wall: 0 },
  { id: 2, name: "Wide right", distance: 20, angle: 18, stars: [2.1, 0.9], wall: 2 },
  { id: 3, name: "Wide left", distance: 22, angle: -22, stars: [1.9, 0.8] },
  { id: 4, name: "Sniper", distance: 24, angle: 6, stars: [1.6, 0.7] },
  { id: 5, name: "Tight angle", distance: 26, angle: 30, stars: [1.5, 0.65] },
  { id: 6, name: "Long range", distance: 27, angle: -10, stars: [1.4, 0.6] },
  { id: 7, name: "Deep left", distance: 29, angle: -28, stars: [1.3, 0.55] },
  { id: 8, name: "Screamer", distance: 32, angle: 0, stars: [1.2, 0.5] }
];
function levelScenario(level) {
  return freeKick(level.distance, level.angle, level.wall ?? 3);
}
function starsFor(level, crossing, outcome) {
  if (outcome !== "goal" || !crossing) return 0;
  const fromPost = Math.abs(3.66 - Math.abs(crossing[0]));
  const fromBar = Math.abs(2.44 - crossing[1]);
  const edge = Math.hypot(fromPost, fromBar);
  if (edge <= level.stars[1]) return 3;
  if (edge <= level.stars[0]) return 2;
  return 1;
}
const STORAGE_KEY = "penalty-duel-levels-v1";
function loadLevelStars() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}
function saveLevelStars(stars) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(stars));
  } catch {
  }
}
export {
  FREE_KICK_LEVELS,
  PENALTY_SPOT,
  SHOOTOUT_ROUNDS,
  blockersFor,
  chipShot,
  flyScenario,
  freeKick,
  freeKickSpeed,
  levelScenario,
  loadLevelStars,
  previewScenario,
  saveLevelStars,
  shotForScenario,
  starsFor
};
