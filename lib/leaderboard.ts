import { all, get } from "./db";
import { avatarKeyForUser } from "./avatars";
import {
  levelForPoints,
  periodWindow,
  pointsFor,
  winRate,
  hoursFromMinutes,
  type RankPeriod,
} from "./leaderboardMath";
import { GAME_LIST } from "./games";

export { levelForPoints, pointsFor, winRate, hoursFromMinutes, badgesFor } from "./leaderboardMath";
export type { RankPeriod } from "./leaderboardMath";

/**
 * NUZEK leaderboards — built ONLY from verified platform data:
 * finished, non-practice matches (game_room_players + game_rooms),
 * Gem Rush adventure scores (match3_scores), and audited admin adjustments
 * (ranking_adjustments, always reasoned). Guest test accounts and the
 * practice bot are excluded. No fabricated players, hours or points.
 */

export interface GameRankRow {
  userId: number;
  username: string;
  name: string;
  avatarKey: string;
  points: number;
  wins: number;
  matches: number;
  winRate: number;
  level: number;
  hours: number;
  /** Rank change vs the previous period (+ climbed, − dropped, null = new). */
  movement: number | null;
  /** Gem Rush adventure total (match3 only, otherwise null). */
  adventurePoints: number | null;
}

export interface GlobalGameStat {
  points: number;
  wins: number;
  matches: number;
  level: number;
}

export interface GlobalRankRow {
  userId: number;
  username: string;
  name: string;
  avatarKey: string;
  points: number;
  level: number;
  wins: number;
  matches: number;
  hours: number;
  gamesPlayed: number;
  perGame: Record<string, GlobalGameStat>;
  movement: number | null;
}

interface StatRow {
  user_id: number;
  username: string;
  display_name: string | null;
  avatar_key: string | null;
  game: string;
  matches: number;
  wins: number;
  minutes: number;
}

interface UserAcc {
  userId: number;
  username: string;
  name: string;
  avatarKey: string;
  perGame: Map<string, { wins: number; matches: number; minutes: number }>;
}

const EXCLUDE_GUESTS = `left(u.username, 6) <> 'guest_' AND u.username <> 'practice_bot'`;

async function fetchStats(
  fromMs: number | null,
  toMs: number,
  gameSlug: string | null
): Promise<StatRow[]> {
  const fromIso = fromMs == null ? null : new Date(fromMs).toISOString();
  const toIso = new Date(toMs).toISOString();
  return (await all(
    `SELECT p.user_id, u.username, u.display_name, u.avatar_key, r.game,
            COUNT(*)::int AS matches,
            COUNT(*) FILTER (WHERE r.winner_user_id = p.user_id)::int AS wins,
            COALESCE(SUM(
              LEAST(120, GREATEST(0, EXTRACT(EPOCH FROM (COALESCE(r.finished_at, r.started_at) - r.started_at) / 60)))
            ) FILTER (WHERE r.started_at IS NOT NULL), 0) AS minutes
       FROM game_room_players p
       JOIN game_rooms r ON r.id = p.room_id
       JOIN users u ON u.id = p.user_id
      WHERE r.state = 'finished' AND r.is_practice = 0
        AND ($1::timestamptz IS NULL OR COALESCE(r.finished_at, r.started_at, r.created_at) >= $1::timestamptz)
        AND COALESCE(r.finished_at, r.started_at, r.created_at) < $2::timestamptz
        AND ($3::text IS NULL OR r.game = $3)
        AND ${EXCLUDE_GUESTS}
      GROUP BY p.user_id, u.username, u.display_name, u.avatar_key, r.game`,
    [fromIso, toIso, gameSlug]
  )) as StatRow[];
}

async function fetchAdjustments(
  fromMs: number | null,
  toMs: number,
  gameSlug: string | null
): Promise<Map<string, number>> {
  // Key: `${userId}|${game}` where game may be '' for global adjustments.
  const fromIso = fromMs == null ? null : new Date(fromMs).toISOString();
  const toIso = new Date(toMs).toISOString();
  let rows: any[] = [];
  try {
    rows = (await all(
      `SELECT a.user_id, a.game, COALESCE(SUM(a.points_delta), 0)::int AS pts,
              u.username, u.display_name, u.avatar_key
         FROM ranking_adjustments a
         JOIN users u ON u.id = a.user_id
        WHERE ($1::timestamptz IS NULL OR a.created_at >= $1::timestamptz)
          AND a.created_at < $2::timestamptz
          AND ($3::text IS NULL OR a.game = $3 OR a.game IS NULL)
          AND left(u.username, 6) <> 'guest_' AND u.username <> 'practice_bot'
        GROUP BY a.user_id, a.game, u.username, u.display_name, u.avatar_key`,
      [fromIso, toIso, gameSlug]
    )) as any[];
  } catch {
    return new Map();
  }
  const map = new Map<string, number>();
  for (const r of rows) map.set(`${Number(r.user_id)}|${r.game ?? ""}`, Number(r.pts ?? 0));
  return map;
}

async function fetchAdventurePoints(
  fromMs: number | null,
  toMs: number
): Promise<Map<number, number>> {
  const fromIso = fromMs == null ? null : new Date(fromMs).toISOString();
  const toIso = new Date(toMs).toISOString();
  const rows = (await all(
    `SELECT s.user_id, COALESCE(SUM(s.score), 0)::int AS pts
       FROM match3_scores s
       JOIN users u ON u.id = s.user_id
      WHERE ($1::timestamptz IS NULL OR s.updated_at >= $1::timestamptz)
        AND s.updated_at < $2::timestamptz
        AND left(u.username, 6) <> 'guest_' AND u.username <> 'practice_bot'
      GROUP BY s.user_id`,
    [fromIso, toIso]
  )) as any[];
  return new Map(rows.map((r) => [Number(r.user_id), Number(r.pts ?? 0)]));
}

function accumulate(stats: StatRow[]): Map<number, UserAcc> {
  const users = new Map<number, UserAcc>();
  for (const s of stats) {
    const id = Number(s.user_id);
    let acc = users.get(id);
    if (!acc) {
      acc = {
        userId: id,
        username: s.username,
        name: s.display_name || s.username,
        avatarKey: avatarKeyForUser(s.avatar_key, id),
        perGame: new Map(),
      };
      users.set(id, acc);
    }
    const g = acc.perGame.get(s.game) ?? { wins: 0, matches: 0, minutes: 0 };
    g.wins += Number(s.wins ?? 0);
    g.matches += Number(s.matches ?? 0);
    g.minutes += Number(s.minutes ?? 0);
    acc.perGame.set(s.game, g);
  }
  return users;
}

function sortRows<T extends { username: string }>(rows: T[], key: (r: T) => [number, number, number]): T[] {
  return rows.sort((a, b) => {
    const [pa, wa, ma] = key(a);
    const [pb, wb, mb] = key(b);
    return pb - pa || wb - wa || mb - ma || a.username.localeCompare(b.username);
  });
}

/* ------------------------------------------------------------ game board */

async function buildGameRows(
  slug: string,
  fromMs: number | null,
  toMs: number
): Promise<Omit<GameRankRow, "movement">[]> {
  const [stats, adj, adventure] = await Promise.all([
    fetchStats(fromMs, toMs, slug),
    fetchAdjustments(fromMs, toMs, slug),
    slug === "match3" ? fetchAdventurePoints(fromMs, toMs) : Promise.resolve(new Map<number, number>()),
  ]);
  const users = accumulate(stats);
  const rows: Omit<GameRankRow, "movement">[] = [];
  for (const acc of users.values()) {
    const g = acc.perGame.get(slug);
    if (!g) continue;
    const pts = pointsFor(g.wins, g.matches) + (adj.get(`${acc.userId}|${slug}`) ?? 0);
    rows.push({
      userId: acc.userId,
      username: acc.username,
      name: acc.name,
      avatarKey: acc.avatarKey,
      points: pts,
      wins: g.wins,
      matches: g.matches,
      winRate: winRate(g.wins, g.matches),
      level: levelForPoints(pts),
      hours: hoursFromMinutes(g.minutes),
      adventurePoints: slug === "match3" ? adventure.get(acc.userId) ?? null : null,
    });
  }
  return sortRows(rows, (r) => [r.points, r.wins, r.matches]);
}

export async function getGameLeaderboard(
  slug: string,
  period: RankPeriod,
  asOf: number = Date.now()
): Promise<{ rows: GameRankRow[]; generatedAt: number }> {
  const w = periodWindow(period, asOf);
  const [cur, prev] = await Promise.all([
    buildGameRows(slug, w.from, w.to),
    buildGameRows(slug, w.prevFrom, w.prevTo),
  ]);
  const prevRank = new Map(prev.map((r, i) => [r.userId, i + 1]));
  const rows = cur.map((r, i) => ({
    ...r,
    movement: prevRank.has(r.userId) ? prevRank.get(r.userId)! - (i + 1) : null,
  }));
  return { rows, generatedAt: asOf };
}

/* ---------------------------------------------------------- global board */

async function buildGlobalRows(
  fromMs: number | null,
  toMs: number
): Promise<Omit<GlobalRankRow, "movement">[]> {
  const [stats, adj] = await Promise.all([
    fetchStats(fromMs, toMs, null),
    fetchAdjustments(fromMs, toMs, null),
  ]);
  const users = accumulate(stats);
  // Users with adjustments but no matches in window still rank (audited points).
  for (const key of adj.keys()) {
    const userId = Number(key.split("|")[0]);
    if (!users.has(userId)) {
      const u = await get<any>("SELECT username, display_name, avatar_key FROM users WHERE id=$1", [userId]);
      if (!u) continue;
      users.set(userId, {
        userId,
        username: u.username,
        name: u.display_name || u.username,
        avatarKey: avatarKeyForUser(u.avatar_key, userId),
        perGame: new Map(),
      });
    }
  }
  const rows: Omit<GlobalRankRow, "movement">[] = [];
  for (const acc of users.values()) {
    const perGame: Record<string, GlobalGameStat> = {};
    let points = adj.get(`${acc.userId}|`) ?? 0;
    let wins = 0;
    let matches = 0;
    let minutes = 0;
    for (const [slug, g] of acc.perGame) {
      const pts = pointsFor(g.wins, g.matches) + (adj.get(`${acc.userId}|${slug}`) ?? 0);
      perGame[slug] = { points: pts, wins: g.wins, matches: g.matches, level: levelForPoints(pts) };
      points += pts;
      wins += g.wins;
      matches += g.matches;
      minutes += g.minutes;
    }
    rows.push({
      userId: acc.userId,
      username: acc.username,
      name: acc.name,
      avatarKey: acc.avatarKey,
      points,
      level: levelForPoints(points),
      wins,
      matches,
      hours: hoursFromMinutes(minutes),
      gamesPlayed: acc.perGame.size,
      perGame,
    });
  }
  return sortRows(rows, (r) => [r.points, r.wins, r.matches]);
}

export async function getGlobalLeaderboard(
  period: RankPeriod,
  asOf: number = Date.now()
): Promise<{ rows: GlobalRankRow[]; generatedAt: number }> {
  const w = periodWindow(period, asOf);
  const [cur, prev] = await Promise.all([
    buildGlobalRows(w.from, w.to),
    buildGlobalRows(w.prevFrom, w.prevTo),
  ]);
  const prevRank = new Map(prev.map((r, i) => [r.userId, i + 1]));
  const rows = cur.map((r, i) => ({
    ...r,
    movement: prevRank.has(r.userId) ? prevRank.get(r.userId)! - (i + 1) : null,
  }));
  return { rows, generatedAt: asOf };
}

/* ------------------------------------------------------------- player bits */

export interface PlayerRankStats {
  global: (GlobalRankRow & { rank: number }) | null;
  perGame: { slug: string; name: string; row: (GameRankRow & { rank: number }) | null }[];
}

/** All-time global + per-game ranks for one player (profile integration). */
export async function getPlayerStats(userId: number): Promise<PlayerRankStats> {
  const [globalBoard, ...gameBoards] = await Promise.all([
    getGlobalLeaderboard("all"),
    ...GAME_LIST.map((g) => getGameLeaderboard(g.slug, "all")),
  ]);
  const gi = globalBoard.rows.findIndex((r) => r.userId === userId);
  const global = gi >= 0 ? { ...globalBoard.rows[gi], rank: gi + 1 } : null;
  const perGame = GAME_LIST.map((g, i) => {
    const rows = gameBoards[i].rows;
    const idx = rows.findIndex((r) => r.userId === userId);
    return {
      slug: g.slug,
      name: g.name,
      row: idx >= 0 ? { ...rows[idx], rank: idx + 1 } : null,
    };
  });
  return { global, perGame };
}

/** Lightweight all-time level for the header chip. */
export async function getUserLevel(userId: number): Promise<{ level: number; points: number }> {
  const row = await get<any>(
    `SELECT COUNT(*)::int AS matches,
            COUNT(*) FILTER (WHERE r.winner_user_id = p.user_id)::int AS wins
       FROM game_room_players p
       JOIN game_rooms r ON r.id = p.room_id
      WHERE p.user_id = $1 AND r.state = 'finished' AND r.is_practice = 0`,
    [userId]
  );
  let adj = 0;
  try {
    const a = await get<any>(
      "SELECT COALESCE(SUM(points_delta), 0)::int AS pts FROM ranking_adjustments WHERE user_id=$1",
      [userId]
    );
    adj = Number(a?.pts ?? 0);
  } catch {
    adj = 0;
  }
  const points = pointsFor(Number(row?.wins ?? 0), Number(row?.matches ?? 0)) + adj;
  return { level: levelForPoints(points), points };
}
