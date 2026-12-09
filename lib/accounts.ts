import { all, get, run, tx } from "./db";
import { ledgerTx, notify } from "./engine";

/**
 * Account safety core:
 * - deleteUserEverywhere: complete, refund-aware wipe used by self-deletion
 *   and admin deletion. Blocked while the user is in a live match or a
 *   locked tournament (those must finish first so nobody else is stranded).
 * - assertNotRestricted: moderation gate checked before creating/joining
 *   rooms, registering for tournaments, and chatting.
 */

const LOCKED_TOURNAMENT_STATES = ["ready", "in_progress", "awaiting_results"];

export async function assertNotRestricted(userId: number): Promise<void> {
  const row = await get<any>("SELECT is_restricted FROM users WHERE id=$1", [userId]);
  if (row && Number(row.is_restricted) === 1) {
    throw new Error("Your account is restricted by the NUZEK team. Contact support via your profile notifications.");
  }
}

export async function setRestricted(userId: number, restricted: boolean, byAdminId: number): Promise<void> {
  await run("UPDATE users SET is_restricted=$1 WHERE id=$2", [restricted ? 1 : 0, userId]);
  await notify(
    userId,
    restricted ? "account_restricted" : "account_unrestricted",
    restricted
      ? "Your account has been restricted by the NUZEK team (you can no longer host, join, register or chat). You can still sign in and close your account from your profile."
      : "Your account restrictions have been lifted. Welcome back."
  ).catch(() => {});
  void byAdminId;
}

/**
 * Refund helpers run BEFORE the wipe transaction (ledgerTx has its own tx).
 * - Hosted lobby rooms: refund every seated opponent their paid entry.
 * - Hosted open tournaments: refund every registration.
 */
async function refundHostedObligations(userId: number): Promise<void> {
  const hostedRooms = (await all(
    "SELECT id, title FROM game_rooms WHERE host_id=$1 AND state='lobby'",
    [userId]
  )) as any[];
  for (const room of hostedRooms) {
    const players = (await all(
      "SELECT user_id, paid_credits FROM game_room_players WHERE room_id=$1 AND user_id <> $2 AND paid_credits > 0",
      [room.id, userId]
    )) as any[];
    for (const p of players) {
      await ledgerTx(Number(p.user_id), "entry_credits", "refund", Number(p.paid_credits), "credit", `account-delete-room-${room.id}-${p.user_id}`, `Entry refunded - host account closed (${room.title})`).catch(() => {});
    }
  }

  const hostedTours = (await all(
    "SELECT id, title FROM tournaments WHERE host_id=$1 AND state IN ('pending_approval','registration_open','gathering_players')",
    [userId]
  )) as any[];
  for (const t of hostedTours) {
    const regs = (await all(
      "SELECT user_id, paid_credits FROM registrations WHERE tournament_id=$1 AND paid_credits > 0",
      [t.id]
    )) as any[];
    for (const r of regs) {
      await ledgerTx(Number(r.user_id), "entry_credits", "refund", Number(r.paid_credits), "credit", `account-delete-tour-${t.id}-${r.user_id}`, `Entry refunded - host account closed (${t.title})`).catch(() => {});
    }
  }
}

export async function deleteUserEverywhere(userId: number): Promise<{ username: string }> {
  const user = await get<any>("SELECT * FROM users WHERE id=$1", [userId]);
  if (!user) throw new Error("User not found.");
  if (Number(user.is_admin) === 1) throw new Error("Platform admin accounts cannot be deleted here.");

  // Abandoned practice rooms (closed tab mid-game vs the bot) must never
  // trap an account: clear them out first — nobody human is waiting on them.
  await run(
    `DELETE FROM game_room_players WHERE user_id=$1 AND room_id IN (SELECT id FROM game_rooms WHERE is_practice=1 AND state='playing')`,
    [userId]
  ).catch(() => {});
  await run("DELETE FROM game_rooms WHERE host_id=$1 AND is_practice=1 AND state='playing'", [userId]).catch(() => {});

  const playing = await get<any>(
    `SELECT r.id FROM game_room_players p JOIN game_rooms r ON r.id=p.room_id
      WHERE p.user_id=$1 AND r.state='playing' AND r.is_practice=0 LIMIT 1`,
    [userId]
  );
  if (playing) throw new Error("You are in an unfinished match. Finish or resign it, then delete your account.");

  const lockedReg = await get<any>(
    `SELECT t.id FROM registrations r JOIN tournaments t ON t.id=r.tournament_id
      WHERE r.user_id=$1 AND t.state = ANY($2::text[]) LIMIT 1`,
    [userId, LOCKED_TOURNAMENT_STATES]
  );
  const lockedHosted = await get<any>(
    "SELECT id FROM tournaments WHERE host_id=$1 AND state = ANY($2::text[]) LIMIT 1",
    [userId, LOCKED_TOURNAMENT_STATES]
  );
  if (lockedReg || lockedHosted) {
    throw new Error("A locked tournament you are part of must finish before this account can be deleted.");
  }

  await refundHostedObligations(userId);

  // Adventure tables carry plain user ids (no FK): wipe them OUTSIDE the
  // core transaction so a stray schema difference can never abort the wipe.
  for (const t of ["match3_scores", "match3_progress", "match3_attempts", "match3_economy"]) {
    await run(`DELETE FROM ${t} WHERE user_id=$1`, [userId]).catch(() => {});
  }

  await tx(async (r) => {
    // Order matters: NO ACTION foreign keys first, the user row last.
    await r.run("DELETE FROM game_chat WHERE user_id=$1", [userId]);
    await r.run("DELETE FROM game_room_players WHERE user_id=$1", [userId]);
    // Rooms this user hosted (lobby only at this point): their other seated
    // players were refunded above; remove the rooms and any stragglers.
    await r.run(
      `DELETE FROM game_room_players WHERE room_id IN (SELECT id FROM game_rooms WHERE host_id=$1)`,
      [userId]
    );
    await r.run("DELETE FROM game_rooms WHERE host_id=$1", [userId]);
    await r.run("DELETE FROM registrations WHERE tournament_id IN (SELECT id FROM tournaments WHERE host_id=$1)", [userId]);
    await r.run("DELETE FROM tournaments WHERE host_id=$1", [userId]);
    await r.run("DELETE FROM registrations WHERE user_id=$1", [userId]);
    await r.run("DELETE FROM ledger_entries WHERE user_id=$1", [userId]);
    await r.run("DELETE FROM notifications WHERE user_id=$1", [userId]);
    await r.run("DELETE FROM payouts WHERE user_id=$1", [userId]);
    await r.run("DELETE FROM user_reports WHERE reporter_id=$1 OR reported_id=$1", [userId]);
    await r.run("DELETE FROM wallets WHERE user_id=$1", [userId]);
    await r.run("DELETE FROM users WHERE id=$1", [userId]);
  });

  return { username: String(user.username) };
}
