import {
  KEEPER_DIVE_SECONDS,
  KEEPER_RECOVER_SECONDS,
  KEEPER_Z
} from "./constants";
const STANDING_DIVE = { x: 0, y: 1.85, commitment: 0 };
const KEEPER_RADIUS = 0.4;
const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
function diveProgress(t) {
  if (t <= 0) return 0;
  if (t >= KEEPER_DIVE_SECONDS) return 1;
  return easeOut(t / KEEPER_DIVE_SECONDS);
}
function keeperPoseAt(t, dive) {
  const p = diveProgress(t) * clamp(dive.commitment, 0, 1);
  const shuffle = dive.commitment >= 0.999 ? 0 : dive.x * 0.18;
  const anchorX = lerp(shuffle, dive.x * 0.12, p);
  const standHand = [lerp(shuffle, 0, 0.3), 1.85];
  const targetY = clamp(dive.y, 0.35, 2.35);
  const stretchedHand = [dive.x, targetY];
  const hand = [
    lerp(standHand[0], stretchedHand[0], p),
    lerp(standHand[1], stretchedHand[1], p)
  ];
  const airborne = clamp((targetY - 0.95) / 1.25, 0, 1);
  const footY = lerp(0.16, lerp(0.1, 1.02, airborne), p);
  const from = [anchorX, footY];
  return { from, to: hand, progress: p, stretched: p >= 0.999 };
}
function lerp(a, b, t) {
  return a + (b - a) * t;
}
function distanceToKeeper(ball, pose) {
  const [x, y] = ball;
  const [ax, ay] = pose.from;
  const [bx, by] = pose.to;
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((x - ax) * dx + (y - ay) * dy) / len2;
  t = clamp(t, 0, 1);
  const px = ax + dx * t;
  const py = ay + dy * t;
  return Math.hypot(x - px, y - py);
}
function diveFromSwipe(sx, sy, length) {
  const commitment = clamp(0.35 + length * 1.1, 0.35, 1);
  const x = clamp(sx * 5.2, -3, 3);
  const vertical = clamp(sy, -1, 1);
  const y = vertical > 0.05 ? lerp(1, 2.35, vertical) : vertical < -0.05 ? lerp(1, 0.35, -vertical) : lerp(1, 1.6, Math.min(1, Math.abs(sx) * 1.5));
  return { x, y, commitment };
}
export {
  KEEPER_RADIUS,
  KEEPER_RECOVER_SECONDS,
  KEEPER_Z,
  STANDING_DIVE,
  distanceToKeeper,
  diveFromSwipe,
  diveProgress,
  easeInOut,
  keeperPoseAt
};
