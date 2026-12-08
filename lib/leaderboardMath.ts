/**
 * NUZEK ranking math — pure functions, no database.
 *
 * Transparent model (also shown in the UI):
 *   Game points  = wins × 100 + matches × 10   (verified, finished matches only)
 *   Global points = sum of per-game points + audited admin adjustments
 *   Level        = 1 + floor(sqrt(points / 100))   (0–99 pts = L1, 100–399 = L2, …)
 *   Hours        = sum of per-match durations, each clamped to 0–120 minutes,
 *                  so idle/abandoned rooms cannot inflate playtime.
 */

export type RankPeriod = "all" | "month" | "week";

export const POINTS_PER_WIN = 100;
export const POINTS_PER_MATCH = 10;
export const MAX_MATCH_MINUTES = 120;

export function pointsFor(wins: number, matches: number): number {
  const w = Math.max(0, Math.floor(Number(wins) || 0));
  const m = Math.max(0, Math.floor(Number(matches) || 0));
  return w * POINTS_PER_WIN + m * POINTS_PER_MATCH;
}

export function levelForPoints(points: number): number {
  const p = Math.max(0, Number(points) || 0);
  return 1 + Math.floor(Math.sqrt(p / 100));
}

export function clampMatchMinutes(minutes: number): number {
  const m = Number(minutes);
  if (!Number.isFinite(m) || m < 0) return 0;
  return Math.min(MAX_MATCH_MINUTES, m);
}

export function hoursFromMinutes(minutes: number): number {
  return Math.round((Math.max(0, Number(minutes) || 0) / 60) * 10) / 10;
}

export function winRate(wins: number, matches: number): number {
  const m = Math.max(0, Number(matches) || 0);
  if (m === 0) return 0;
  return Math.round((Math.max(0, Number(wins) || 0) / m) * 100);
}

export interface PeriodWindow {
  from: number | null;
  to: number;
  prevFrom: number | null;
  prevTo: number;
}

/** Current window + the previous equal-length window (for rank movement). */
export function periodWindow(period: RankPeriod, asOf: number = Date.now()): PeriodWindow {
  const DAY = 24 * 60 * 60 * 1000;
  if (period === "week") {
    return { from: asOf - 7 * DAY, to: asOf, prevFrom: asOf - 14 * DAY, prevTo: asOf - 7 * DAY };
  }
  if (period === "month") {
    return { from: asOf - 30 * DAY, to: asOf, prevFrom: asOf - 60 * DAY, prevTo: asOf - 30 * DAY };
  }
  // All-time: movement is vs the all-time table as it stood 7 days ago.
  return { from: null, to: asOf, prevFrom: null, prevTo: asOf - 7 * DAY };
}

export interface BadgeStats {
  wins: number;
  matches: number;
  gamesPlayed: number;
  level: number;
}

/** Achievements derived strictly from verified stats — never granted manually. */
export function badgesFor(s: BadgeStats): string[] {
  const badges: string[] = [];
  if (s.wins >= 1) badges.push("First victory");
  if (s.wins >= 10) badges.push("10 wins");
  if (s.wins >= 25) badges.push("25 wins");
  if (s.matches >= 50) badges.push("50 matches");
  if (s.gamesPlayed >= 3) badges.push("All-rounder");
  if (s.level >= 5) badges.push("Level 5");
  if (s.level >= 10) badges.push("Level 10");
  return badges;
}
