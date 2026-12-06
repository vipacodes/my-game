/** Map a downward pull on the mobile power control to a safe 0..1 shot value. */
export function powerFromPullDistance(distance: number, maxDistance: number, minDistance = 16): number | null {
  if (!Number.isFinite(distance) || !Number.isFinite(maxDistance) || distance < minDistance) return null;
  const range = Math.max(1, maxDistance - minDistance);
  const strength = Math.min(1, Math.max(0, (distance - minDistance) / range));
  return 0.1 + strength * 0.9;
}
