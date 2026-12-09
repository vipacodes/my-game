import { all, get } from "./db";
import { avatarKeyForUser } from "./avatars";
import { getGame } from "./games";

/** Social + history data for player profiles (follows, recent matches). */

export interface FollowPerson {
  userId: number;
  username: string;
  name: string;
  avatarKey: string;
}

export async function getFollowCounts(userId: number): Promise<{ followers: number; following: number }> {
  const [f1, f2] = await Promise.all([
    get<any>("SELECT COUNT(*)::int AS c FROM user_follows WHERE following_id=$1", [userId]).catch(() => null),
    get<any>("SELECT COUNT(*)::int AS c FROM user_follows WHERE follower_id=$1", [userId]).catch(() => null),
  ]);
  return { followers: Number(f1?.c ?? 0), following: Number(f2?.c ?? 0) };
}

export async function isFollowing(followerId: number, followingId: number): Promise<boolean> {
  const row = await get<any>("SELECT 1 FROM user_follows WHERE follower_id=$1 AND following_id=$2", [
    followerId,
    followingId,
  ]).catch(() => null);
  return !!row;
}

async function followList(userId: number, direction: "followers" | "following"): Promise<FollowPerson[]> {
  const rows = (await all(
    direction === "followers"
      ? `SELECT u.id, u.username, u.display_name, u.avatar_key FROM user_follows f
          JOIN users u ON u.id=f.follower_id WHERE f.following_id=$1 ORDER BY f.created_at DESC LIMIT 100`
      : `SELECT u.id, u.username, u.display_name, u.avatar_key FROM user_follows f
          JOIN users u ON u.id=f.following_id WHERE f.follower_id=$1 ORDER BY f.created_at DESC LIMIT 100`,
    [userId]
  ).catch(() => [])) as any[];
  return rows.map((r) => ({
    userId: Number(r.id),
    username: String(r.username),
    name: String(r.display_name || r.username),
    avatarKey: avatarKeyForUser(r.avatar_key, Number(r.id)),
  }));
}

/** Mutual follows only (both directions) — the Friends list. */
export async function getMutuals(userId: number): Promise<FollowPerson[]> {
  const rows = (await all(
    `SELECT u.id, u.username, u.display_name, u.avatar_key FROM user_follows f1
      JOIN user_follows f2 ON f2.follower_id = f1.following_id AND f2.following_id = f1.follower_id
      JOIN users u ON u.id = f1.following_id
     WHERE f1.follower_id = $1 ORDER BY f1.created_at DESC LIMIT 100`,
    [userId]
  ).catch(() => [])) as any[];
  return rows.map((r) => ({
    userId: Number(r.id),
    username: String(r.username),
    name: String(r.display_name || r.username),
    avatarKey: avatarKeyForUser(r.avatar_key, Number(r.id)),
  }));
}

export async function getFollowers(userId: number): Promise<FollowPerson[]> {
  return followList(userId, "followers");
}

export async function getFollowing(userId: number): Promise<FollowPerson[]> {
  return followList(userId, "following");
}

export interface MatchHistoryRow {
  roomId: number;
  game: string;
  gameName: string;
  outcome: "W" | "L" | "D";
  opponentName: string | null;
  opponentUsername: string | null;
  opponentAvatarKey: string | null;
  entryFee: number;
  pointsEarned: number;
  finishedAt: string | null;
}

/** Latest finished verified matches for the History tab. */
export async function getRecentMatches(userId: number, limit = 20): Promise<MatchHistoryRow[]> {
  const rows = (await all(
    `SELECT r.id AS room_id, r.game, r.winner_user_id, r.entry_fee, r.finished_at,
            opp.display_name AS opp_name, opp.username AS opp_username, opp.avatar_key AS opp_avatar
       FROM game_room_players p
       JOIN game_rooms r ON r.id=p.room_id
       LEFT JOIN game_room_players op ON op.room_id=r.id AND op.user_id <> p.user_id
       LEFT JOIN users opp ON opp.id=op.user_id
      WHERE p.user_id=$1 AND r.state='finished' AND r.is_practice=0
      ORDER BY r.finished_at DESC NULLS LAST, r.id DESC LIMIT $2`,
    [userId, limit]
  ).catch(() => [])) as any[];

  return rows.map((r) => {
    const won = r.winner_user_id != null && Number(r.winner_user_id) === userId;
    const draw = r.winner_user_id == null;
    let gameName = String(r.game);
    try {
      gameName = getGame(String(r.game)).name;
    } catch {
      /* legacy slug */
    }
    return {
      roomId: Number(r.room_id),
      game: String(r.game),
      gameName,
      outcome: draw ? "D" : won ? "W" : "L",
      opponentName: r.opp_name ? String(r.opp_name) : null,
      opponentUsername: r.opp_username ? String(r.opp_username) : null,
      opponentAvatarKey: r.opp_avatar != null ? avatarKeyForUser(r.opp_avatar, 0) : null,
      entryFee: Number(r.entry_fee ?? 0),
      pointsEarned: won ? 110 : 10,
      finishedAt: r.finished_at ?? null,
    };
  });
}
