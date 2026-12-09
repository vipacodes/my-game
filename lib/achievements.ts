import { all, run } from "./db";

/**
 * Achievement definitions derived strictly from verified stats.
 * Earned state is computed from the same numbers the leaderboards use —
 * nothing here can be granted by hand. Unlock timestamps are recorded the
 * first time a profile view observes the achievement as earned.
 */
export interface AchievementStats {
  wins: number;
  matches: number;
  points: number;
  level: number;
  gamesPlayed: number;
  hours: number;
}

export interface AchievementProgress {
  current: number;
  target: number;
  unit: string;
  ratio: number;
}

export interface Achievement {
  id: string;
  label: string;
  requirement: string;
  earned: boolean;
  progress: AchievementProgress;
  earnedAt?: string | null;
}

interface Def {
  id: string;
  label: string;
  requirement: string;
  test: (s: AchievementStats) => boolean;
  metric: (s: AchievementStats) => { current: number; target: number; unit: string };
}

export const ACHIEVEMENTS: Def[] = [
  { id: "first-victory", label: "First Victory", requirement: "Win your first verified match", test: (s) => s.wins >= 1, metric: (s) => ({ current: Math.min(1, s.wins), target: 1, unit: "wins" }) },
  { id: "ten-wins", label: "10 Wins", requirement: "Win 10 verified matches", test: (s) => s.wins >= 10, metric: (s) => ({ current: s.wins, target: 10, unit: "wins" }) },
  { id: "twentyfive-wins", label: "25 Wins", requirement: "Win 25 verified matches", test: (s) => s.wins >= 25, metric: (s) => ({ current: s.wins, target: 25, unit: "wins" }) },
  { id: "fifty-wins", label: "50 Wins", requirement: "Win 50 verified matches", test: (s) => s.wins >= 50, metric: (s) => ({ current: s.wins, target: 50, unit: "wins" }) },
  { id: "fifty-matches", label: "50 Matches", requirement: "Play 50 verified matches", test: (s) => s.matches >= 50, metric: (s) => ({ current: s.matches, target: 50, unit: "matches" }) },
  { id: "all-rounder", label: "All-Rounder", requirement: "Play verified matches in 3+ different games", test: (s) => s.gamesPlayed >= 3, metric: (s) => ({ current: s.gamesPlayed, target: 3, unit: "games" }) },
  { id: "rising-star", label: "Rising Star", requirement: "Reach Level 5", test: (s) => s.level >= 5, metric: (s) => ({ current: s.level, target: 5, unit: "level" }) },
  { id: "pro-gamer", label: "Pro Gamer", requirement: "Reach Level 10", test: (s) => s.level >= 10, metric: (s) => ({ current: s.level, target: 10, unit: "level" }) },
  { id: "centurion", label: "Centurion", requirement: "Earn 1,000 verified points", test: (s) => s.points >= 1000, metric: (s) => ({ current: s.points, target: 1000, unit: "points" }) },
  { id: "marathon", label: "Marathon", requirement: "Play 10 verified hours", test: (s) => s.hours >= 10, metric: (s) => ({ current: Math.round(s.hours * 10) / 10, target: 10, unit: "hours" }) },
];

export function earnedAchievements(stats: AchievementStats): Achievement[] {
  return ACHIEVEMENTS.map((a) => {
    const m = a.metric(stats);
    return {
      id: a.id,
      label: a.label,
      requirement: a.requirement,
      earned: a.test(stats),
      progress: { ...m, ratio: m.target > 0 ? Math.min(1, m.current / m.target) : 0 },
    };
  });
}

/**
 * Record first-observed unlocks for a player (idempotent) and return the
 * achievementId -> ISO earned_at map. Best-effort: never breaks a profile.
 */
export async function recordAndGetUnlocks(userId: number, stats: AchievementStats): Promise<Record<string, string>> {
  try {
    for (const a of ACHIEVEMENTS) {
      if (a.test(stats)) {
        await run(
          "INSERT INTO achievement_unlocks (user_id, achievement_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
          [userId, a.id]
        );
      }
    }
    const rows = (await all("SELECT achievement_id, earned_at FROM achievement_unlocks WHERE user_id=$1", [userId])) as any[];
    const map: Record<string, string> = {};
    for (const r of rows) map[String(r.achievement_id)] = String(r.earned_at);
    return map;
  } catch {
    return {};
  }
}

/** Points needed to reach `level` (inverse of levelForPoints). */
export function pointsForLevel(level: number): number {
  const l = Math.max(1, Math.floor(level));
  return (l - 1) * (l - 1) * 100;
}

/** Progress 0–1 from current level toward the next. */
export function levelProgress(points: number, level: number): number {
  const cur = pointsForLevel(level);
  const next = pointsForLevel(level + 1);
  if (next <= cur) return 1;
  return Math.min(1, Math.max(0, (Math.max(0, points) - cur) / (next - cur)));
}
