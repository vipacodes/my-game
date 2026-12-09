/**
 * Achievement definitions derived strictly from verified stats.
 * Earned state is computed from the same numbers the leaderboards use —
 * nothing here can be granted by hand.
 */
export interface AchievementStats {
  wins: number;
  matches: number;
  points: number;
  level: number;
  gamesPlayed: number;
  hours: number;
}

export interface Achievement {
  id: string;
  label: string;
  requirement: string;
  earned: boolean;
}

export const ACHIEVEMENTS: { id: string; label: string; requirement: string; test: (s: AchievementStats) => boolean }[] = [
  { id: "first-victory", label: "First Victory", requirement: "Win your first verified match", test: (s) => s.wins >= 1 },
  { id: "ten-wins", label: "10 Wins", requirement: "Win 10 verified matches", test: (s) => s.wins >= 10 },
  { id: "twentyfive-wins", label: "25 Wins", requirement: "Win 25 verified matches", test: (s) => s.wins >= 25 },
  { id: "fifty-wins", label: "50 Wins", requirement: "Win 50 verified matches", test: (s) => s.wins >= 50 },
  { id: "fifty-matches", label: "50 Matches", requirement: "Play 50 verified matches", test: (s) => s.matches >= 50 },
  { id: "all-rounder", label: "All-Rounder", requirement: "Play verified matches in 3+ different games", test: (s) => s.gamesPlayed >= 3 },
  { id: "rising-star", label: "Rising Star", requirement: "Reach Level 5", test: (s) => s.level >= 5 },
  { id: "pro-gamer", label: "Pro Gamer", requirement: "Reach Level 10", test: (s) => s.level >= 10 },
  { id: "centurion", label: "Centurion", requirement: "Earn 1,000 verified points", test: (s) => s.points >= 1000 },
  { id: "marathon", label: "Marathon", requirement: "Play 10 verified hours", test: (s) => s.hours >= 10 },
];

export function earnedAchievements(stats: AchievementStats): Achievement[] {
  return ACHIEVEMENTS.map((a) => ({
    id: a.id,
    label: a.label,
    requirement: a.requirement,
    earned: a.test(stats),
  }));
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
