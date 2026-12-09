import { run } from "./db";

/**
 * Player presence: open tabs heartbeat every 20s (PresenceBeacon).
 * A match host counts as online for 90s after their last heartbeat.
 * Rooms whose host is offline — or already full — never appear in
 * open-match lists, so nobody joins a lobby that cannot start.
 */

export const HOST_ONLINE_WINDOW_MS = 90_000;

export function isHostOnline(lastSeenAt: Date | string | number | null | undefined, now: number = Date.now()): boolean {
  if (lastSeenAt === null || lastSeenAt === undefined) return false;
  const t = lastSeenAt instanceof Date ? lastSeenAt.getTime() : new Date(lastSeenAt as any).getTime();
  if (!Number.isFinite(t)) return false;
  return now - t <= HOST_ONLINE_WINDOW_MS;
}

/** Pure joinability rule shared by listOpenRooms (SQL mirrors this) and tests. */
export function roomIsJoinable(
  room: { playerCount: number; maxPlayers: number; hostLastSeenAt: Date | string | number | null; isPractice?: boolean },
  now: number = Date.now()
): boolean {
  if (room.playerCount >= room.maxPlayers) return false;
  if (room.isPractice) return true;
  return isHostOnline(room.hostLastSeenAt, now);
}

export async function touchPresence(userId: number): Promise<void> {
  await run("UPDATE users SET last_seen_at = now() WHERE id=$1", [userId]);
}
