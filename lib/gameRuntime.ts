import { all, get, run, tx, type DbRunner } from "./db";
import { getGame, hasGame } from "./games";
import { undo as chessUndo } from "./games/chess";
import { newSeed, Seat } from "./games/types";
import { ledgerTx, notify, getWallet, awardPrizeCredit } from "./engine";
import { avatarKeyForUser } from "./avatars";
import { assertNotRestricted } from "./accounts";
import {
  GAMES_PAUSED_MESSAGE,
  comingSoonMessage,
  gameComingSoon,
  gamesPaused,
  getSettings,
} from "./settings";

/**
 * Room runtime: owns the lifecycle of a first-party match.
 *
 *   lobby  -> players join and pay entry -> host starts
 *   playing -> server-authoritative simulation; every action is validated here
 *   finished -> prizes credit instantly (or sit in admin-only review if flagged)
 *
 * All game state is persisted as JSON so a match survives a server restart and
 * can be replayed for dispute resolution.
 */

export type RoomState = "lobby" | "playing" | "finished" | "cancelled";

export interface RoomRow {
  id: number;
  game: string;
  title: string;
  host_id: number;
  tournament_id: number | null;
  state: RoomState;
  is_practice: number;
  entry_fee: number;
  prize_structure: string;
  config_json: string;
  game_state_json: string | null;
  seed: number | null;
  max_players: number;
  winner_user_id: number | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface RoomPlayer {
  user_id: number;
  seat: Seat;
  paid_credits: number;
  username: string;
  display_name: string | null;
  avatar_key: string | null;
}

/**
 * Owner-controlled availability gate, enforced on every server entry point
 * that can create, join, start or rematch a room. Matches already in progress
 * are left alone so a pause never strands players mid-game.
 */
async function assertGameAvailable(game: string, mod = getGame(game)): Promise<void> {
  const settings = await getSettings();
  if (gamesPaused(settings)) throw new Error(GAMES_PAUSED_MESSAGE);
  if (gameComingSoon(settings, game)) throw new Error(comingSoonMessage(mod.name));
  if (mod.unavailable) throw new Error(mod.unavailable);
}

/** Private financials - server-side only, NEVER included in a room view (spec 8.4). */
async function roomFinancials(roomId: number) {
  const row = await get<any>(
    "SELECT COALESCE(SUM(paid_credits),0) AS g FROM game_room_players WHERE room_id=$1",
    [roomId]
  );
  const gross = Number(row?.g ?? 0);
  const commission = Math.round(gross * 0.2);
  return { gross, commission, pool: gross - commission };
}

export async function createRoom(input: {
  game: string;
  hostId: number;
  title?: string;
  config?: any;
  entryFee?: number;
  maxPlayers?: number;
  prizeStructure?: { place: number; pct: number }[];
  tournamentId?: number | null;
  practice?: boolean;
}): Promise<number> {
  await assertNotRestricted(input.hostId);
  if (!hasGame(input.game)) throw new Error(`Unknown game: ${input.game}`);
  const mod = getGame(input.game);
  await assertGameAvailable(input.game, mod);
  const fee = Math.max(0, Math.floor(input.entryFee ?? 0));
  const structure = input.prizeStructure ?? [{ place: 1, pct: 100 }];

  if (fee > 0) {
    if ((input.maxPlayers ?? mod.maxPlayers) < 2)
      throw new Error("Paid matches require at least 2 genuine players.");
    const sum = structure.reduce((a, p) => a + p.pct, 0);
    if (sum !== 100) throw new Error(`Prize percentages must total exactly 100% (currently ${sum}%).`);
  }

  const seed = newSeed();
  const r = await run(
    `INSERT INTO game_rooms (game, title, host_id, tournament_id, state, entry_fee, prize_structure, config_json, seed, max_players, is_practice)
     VALUES ($1,$2,$3,$4,'lobby',$5,$6,$7,$8,$9,$10) RETURNING id`,
    [
      input.game,
      input.title || `${mod.name} match`,
      input.hostId,
      input.tournamentId ?? null,
      fee,
      JSON.stringify(structure),
      JSON.stringify({ ...(mod.defaults ?? {}), ...(input.config ?? {}) }),
      seed,
      input.maxPlayers ?? mod.maxPlayers,
      input.practice ? 1 : 0,
    ]
  );
  const roomId = r.id as number;

  // The host is player one: seat them (and charge the entry) so a creator is
  // actually in their own match. If the host cannot pay, tear the room down.
  try {
    await joinRoom(roomId, input.hostId);
  } catch (e) {
    await run("DELETE FROM game_rooms WHERE id=$1", [roomId]);
    throw e;
  }
  return roomId;
}

export async function getRoom(roomId: number): Promise<RoomRow | null> {
  return (await get("SELECT * FROM game_rooms WHERE id=$1", [roomId])) as RoomRow | null;
}

export async function roomPlayers(roomId: number): Promise<RoomPlayer[]> {
  return (await all(
    `SELECT p.user_id, p.seat, p.paid_credits, u.username, u.display_name, u.avatar_key
     FROM game_room_players p JOIN users u ON u.id = p.user_id
     WHERE p.room_id=$1 ORDER BY p.seat ASC`,
    [roomId]
  )) as RoomPlayer[];
}

async function chargeEntry(userId: number, fee: number, roomId: number, title: string): Promise<void> {
  if (fee <= 0) return;
  const w = await getWallet(userId);
  // Pending credits are frozen in review — entries come from the spendable
  // balance only. Only a platform admin can clear pending credits.
  if (Number(w.entry_credits) < fee)
    throw new Error("Not enough Entry Credits for this match entry.");
  await ledgerTx(userId, "entry_credits", "entry_fee", fee, "debit", `room-${roomId}-${userId}`, `Entry - ${title}`);
}

export async function joinRoom(roomId: number, userId: number): Promise<{ seat: Seat }> {
  const room = await getRoom(roomId);
  if (!room) throw new Error("Match not found.");
  if (room.state !== "lobby") throw new Error("This match has already started.");
  await assertGameAvailable(room.game);
  const players = await roomPlayers(roomId);
  const existing = players.find((p) => Number(p.user_id) === Number(userId));
  if (existing) return { seat: existing.seat };
  if (players.length >= room.max_players) throw new Error("This match is full.");
  await assertNotRestricted(userId);

  // Never strand a joiner in a lobby whose host has left: the host is the
  // first seat (creator) and must be present (heartbeat < 90s) to accept
  // opponents. Practice rooms (house bot) are exempt — the bot never leaves.
  // The host themself is always allowed: creating the room is presence, and a
  // host must never be locked out of their own match by a stale heartbeat.
  const isOwnRoom = Number(room.host_id) === Number(userId);
  if (!room.is_practice) {
    if (isOwnRoom) {
      const { touchPresence } = await import("./presence");
      await touchPresence(userId).catch(() => {});
    } else {
      const host = await get<any>("SELECT last_seen_at FROM users WHERE id=$1", [room.host_id]);
      const { isHostOnline } = await import("./presence");
      if (!isHostOnline(host?.last_seen_at ?? null)) {
        throw new Error("The host of this match is offline right now. Pick another room or host your own.");
      }
    }
  }

  const seat = players.length as Seat;
  const fee = Number(room.entry_fee);
  if (fee > 0) await chargeEntry(userId, fee, roomId, room.title);
  await run(
    "INSERT INTO game_room_players (room_id, user_id, seat, paid_credits) VALUES ($1,$2,$3,$4)",
    [roomId, userId, seat, fee]
  );
  await notify(userId, "joined_match", `You joined "${room.title}". Waiting for the match to start.`);

  // The host created the room before anyone joined. The moment the last
  // seat fills, the match starts itself — nobody waits on a host who may
  // have closed the tab (presence guard above already refuses that case).
  const filled = await roomPlayers(roomId);
  if (filled.length >= Number(room.max_players)) {
    await beginPlay(room, filled).catch(() => {});
  }
  return { seat };
}

export async function leaveRoom(roomId: number, userId: number): Promise<void> {
  const room = await getRoom(roomId);
  if (!room) throw new Error("Match not found.");
  if (room.state === "playing") throw new Error("You cannot leave a match in progress.");
  const p = await get<any>("SELECT * FROM game_room_players WHERE room_id=$1 AND user_id=$2", [roomId, userId]);
  if (!p) return;
  if (Number(p.paid_credits) > 0) {
    await ledgerTx(
      userId,
      "entry_credits",
      "refund",
      Number(p.paid_credits),
      "credit",
      `refund-${roomId}-${userId}`,
      `Entry refunded - ${room.title}`
    );
  }
  await run("DELETE FROM game_room_players WHERE room_id=$1 AND user_id=$2", [roomId, userId]);
  const remaining = await roomPlayers(roomId);
  if (remaining.length === 0) {
    await run("DELETE FROM game_rooms WHERE id=$1", [roomId]);
  }
}

/** Shared match boot: used for manual host starts and auto-starts when a room fills. */
async function beginPlay(room: RoomRow, players: RoomPlayer[]): Promise<void> {
  const fresh = await getRoom(Number(room.id));
  if (!fresh || fresh.state !== "lobby") return; // already started (race-safe)
  const mod = getGame(fresh.game);
  const config = JSON.parse(fresh.config_json || "{}");
  // Quiz needs its question bank loaded from the database at match start,
  // prioritizing questions unseen by the seated human players across sessions.
  if (fresh.game === "quiz") config.bank = await loadQuestionBank(config, undefined, players);

  const state = mod.init(Number(fresh.seed ?? newSeed()), config);
  await run(
    "UPDATE game_rooms SET state='playing', game_state_json=$1, started_at=now() WHERE id=$2 AND state='lobby'",
    [JSON.stringify(state), fresh.id]
  );
  for (const p of players) {
    await notify(Number(p.user_id), "match_started", `"${fresh.title}" has started. Good luck.`);
  }
}

export async function startRoom(roomId: number, userId: number): Promise<void> {
  const room = await getRoom(roomId);
  if (!room) throw new Error("Match not found.");
  if (Number(room.host_id) !== Number(userId)) throw new Error("Only the host can start this match.");
  if (room.state === "playing") return; // auto-started when the room filled — Start is a no-op
  if (room.state !== "lobby") throw new Error("This match has already started.");
  await assertGameAvailable(room.game);
  const players = await roomPlayers(roomId);
  const minNeeded = Number(room.entry_fee) > 0 ? 2 : Math.min(2, room.max_players);
  if (players.length < minNeeded) {
    throw new Error(
      Number(room.entry_fee) > 0
        ? "Paid matches require 2 genuine players. No simulated opponents are ever used."
        : `You need at least ${minNeeded} players to start.`
    );
  }
  await beginPlay(room, players);
}

export async function submitAction(roomId: number, userId: number, payload: any): Promise<void> {
  const room = await getRoom(roomId);
  if (!room) throw new Error("Match not found.");
  if (room.state !== "playing") throw new Error("This match is not being played.");
  const mod = getGame(room.game);

  // Quiz is a true first-correct race: lock the room row so simultaneous answers
  // are validated against the winner's committed question state, not stale copies.
  if (room.game === "quiz") {
    const outcome = await tx(async (r) => {
      const lockedRoom = await r.get<RoomRow>("SELECT * FROM game_rooms WHERE id=$1 FOR UPDATE", [roomId]);
      if (!lockedRoom) throw new Error("Match not found.");
      if (lockedRoom.state !== "playing") throw new Error("This match is not being played.");

      const players = await r.all<RoomPlayer>(
        `SELECT p.user_id, p.seat, p.paid_credits, u.username, u.display_name, u.avatar_key
         FROM game_room_players p JOIN users u ON u.id = p.user_id
         WHERE p.room_id=$1 ORDER BY p.seat ASC`,
        [roomId]
      );
      const me = players.find((p) => Number(p.user_id) === Number(userId));
      if (!me) throw new Error("You are not in this match.");

      const state = JSON.parse(lockedRoom.game_state_json || "{}");
      const before = JSON.stringify(state);
      const now = Date.now();
      mod.tick?.(state, now);
      let actionError: unknown = null;
      try {
        mod.action(state, me.seat, { userId, name: me.display_name || me.username, seat: me.seat }, payload, now);
      } catch (error) {
        // Persist any timer transition above even when this answer was too late
        // or the question had already been claimed by the other player.
        actionError = error;
      }
      mod.tick?.(state, now);

      const finished = mod.isFinished(state);
      await recordQuizSeenQuestions(roomId, state, players, r);
      const encoded = JSON.stringify(state);
      if (finished) {
        const res = mod.result(state);
        const winnerPlayer = res.winner === null ? null : players.find((p) => p.seat === res.winner) ?? null;
        await r.run(
          "UPDATE game_rooms SET state='finished', game_state_json=$1, winner_user_id=$2, finished_at=now() WHERE id=$3",
          [encoded, winnerPlayer?.user_id ?? null, roomId]
        );
        // Match chat is session-only: wiped the moment the game ends.
        await r.run("DELETE FROM game_chat WHERE room_id=$1", [roomId]);
      } else if (encoded !== before) {
        await r.run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [encoded, roomId]);
      }
      return { state, finished, actionError };
    });

    if (outcome.finished) await settleRoom(roomId, outcome.state);
    if (outcome.actionError) throw outcome.actionError;
    return;
  }

  const outcome = await tx(async (r) => {
    // Serialize every game action against other players and timed polling reads.
    // Without the row lock, two requests can both load the same JSON snapshot
    // and the later write silently erases the first move.
    const lockedRoom = await r.get<RoomRow>("SELECT * FROM game_rooms WHERE id=$1 FOR UPDATE", [roomId]);
    if (!lockedRoom) throw new Error("Match not found.");
    if (lockedRoom.state !== "playing") throw new Error("This match is not being played.");

    const players = await r.all<RoomPlayer>(
      `SELECT p.user_id, p.seat, p.paid_credits, u.username, u.display_name, u.avatar_key
       FROM game_room_players p JOIN users u ON u.id = p.user_id
       WHERE p.room_id=$1 ORDER BY p.seat ASC`,
      [roomId]
    );
    const me = players.find((p) => Number(p.user_id) === Number(userId));
    if (!me) throw new Error("You are not in this match.");

    const state = JSON.parse(lockedRoom.game_state_json || "{}");
    const before = JSON.stringify(state);
    const now = Date.now();
    mod.tick?.(state, now);
    mod.action(state, me.seat, { userId, name: me.display_name || me.username, seat: me.seat }, payload, now);
    mod.tick?.(state, now);

    const finished = mod.isFinished(state);
    // Chess undo snapshots are practice-only; dropping them from real
    // matches keeps stored state (and every poll parse) small.
    if (Number(lockedRoom.is_practice) !== 1 && state && typeof state === "object") delete (state as any).undoStack;
    const encoded = JSON.stringify(state);
    if (finished) {
      const res = mod.result(state);
      const winnerPlayer = res.winner === null ? null : players.find((p) => p.seat === res.winner) ?? null;
      await r.run(
        "UPDATE game_rooms SET state='finished', game_state_json=$1, winner_user_id=$2, finished_at=now() WHERE id=$3",
        [encoded, winnerPlayer?.user_id ?? null, roomId]
      );
      // Match chat is session-only: wiped the moment the game ends.
      await r.run("DELETE FROM game_chat WHERE room_id=$1", [roomId]);
    } else if (encoded !== before) {
      await r.run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [encoded, roomId]);
    }
    return { state, finished };
  });

  if (outcome.finished) await settleRoom(roomId, outcome.state);
}

/**
 * Practice-only takeback (chess). Rewinds the requester's last move — and the
 * bot's reply to it, so the bot cannot simply answer with the same move again —
 * restoring the position to the requester's turn. Repeated calls keep stepping
 * back one move at a time until nothing is left to undo.
 */
export async function undoRoom(roomId: number, userId: number): Promise<void> {
  await tx(async (r) => {
    const room = await r.get<RoomRow>("SELECT * FROM game_rooms WHERE id=$1 FOR UPDATE", [roomId]);
    if (!room) throw new Error("Match not found.");
    if (room.state !== "playing") throw new Error("This match is not being played.");
    if (Number(room.is_practice) !== 1) throw new Error("Undo is only available in practice mode.");
    if (room.game !== "chess") throw new Error("Undo is not available in this game.");
    const players = await r.all<RoomPlayer>(
      `SELECT p.user_id, p.seat, p.paid_credits, u.username, u.display_name, u.avatar_key
       FROM game_room_players p JOIN users u ON u.id = p.user_id
       WHERE p.room_id=$1 ORDER BY p.seat ASC`,
      [roomId]
    );
    const me = players.find((p) => Number(p.user_id) === Number(userId));
    if (!me) throw new Error("You are not in this match.");

    const state = JSON.parse(room.game_state_json || "{}");
    chessUndo(state, me.seat);
    await r.run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(state), roomId]);
  });
}

/** Settle a finished match: winner takes the pool (or nothing, for free rooms). */
async function settleRoom(roomId: number, state: any): Promise<void> {
  const room = (await getRoom(roomId))!;
  const mod = getGame(room.game);
  const res = mod.result(state);
  const players = await roomPlayers(roomId);
  const summary = mod.summary(state);

  if (res.winner === null) {
    // Draw: refund entry fees so nobody is out of pocket on a void result.
    for (const p of players) {
      if (Number(p.paid_credits) > 0) {
        await ledgerTx(p.user_id, "entry_credits", "refund", Number(p.paid_credits), "credit", `draw-refund-${roomId}-${p.user_id}`, `Draw - entry refunded (${room.title})`);
      }
      await notify(Number(p.user_id), "match_draw", `"${room.title}" ended in a draw: ${summary}. Your entry has been refunded.`);
    }
    return;
  }

  const winner = players.find((p) => p.seat === res.winner);
  const { pool } = await roomFinancials(roomId);

  // Ranked payout per the room's advertised prize structure: place 1 is the
  // winner, place 2+ are the remaining players in seat order. Shares for
  // places nobody occupied stay unallocated (the host is notified).
  let structure: { place: number; pct: number }[] = [];
  try {
    structure = JSON.parse(room.prize_structure || "[]");
  } catch {
    structure = [];
  }
  const ranked: RoomPlayer[] = winner
    ? [winner, ...players.filter((p) => p.seat !== res.winner)]
    : [];
  const payouts: { player: RoomPlayer; place: number; amount: number }[] = [];
  let allocated = 0;
  if (winner && pool > 0) {
    for (const slot of [...structure].sort((a, b) => a.place - b.place)) {
      const player = ranked[slot.place - 1];
      const amount = Math.floor((pool * slot.pct) / 100);
      if (!player || amount <= 0) continue;
      payouts.push({ player, place: slot.place, amount });
      allocated += amount;
    }
  }
  const awardStatus = new Map<number, string>();
  for (const p of payouts) {
    const res = await awardPrizeCredit({
      userId: Number(p.player.user_id),
      amount: p.amount,
      expectedAmount: p.amount,
      reference: `room-prize-${roomId}-${p.place}-${p.player.user_id}`,
      noteImmediate: `Place #${p.place} - "${room.title}" - credited to your balance`,
      noteReview: `Place #${p.place} - "${room.title}" - held for review`,
      sourceType: "room",
      sourceId: roomId,
    });
    awardStatus.set(Number(p.player.user_id), res.status);
  }
  const prizeWord = (uid: number, amount: number) =>
    awardStatus.get(uid) === "review" ? `${amount} credits held for a quick safety review` : `${amount} credits added to your balance`;
  if (winner) {
    const wPay = payouts.find((p) => p.player.user_id === winner.user_id);
    await notify(
      Number(winner.user_id),
      "match_won",
      wPay
        ? `You won "${room.title}"! ${prizeWord(Number(winner.user_id), wPay.amount)} (place #${wPay.place}). ${summary}`
        : `You won "${room.title}"! ${summary}`
    );
  }
  for (const p of ranked) {
    if (winner && p.user_id === winner.user_id) continue;
    const pay = payouts.find((x) => x.player.user_id === p.user_id);
    await notify(
      Number(p.user_id),
      "match_lost",
      pay
        ? `"${room.title}" finished: ${summary}. You placed #${pay.place} - ${prizeWord(Number(p.user_id), pay.amount)}.`
        : `"${room.title}" finished: ${summary}.`
    );
  }
  const remainder = pool - allocated;
  if (remainder > 0 && room.host_id) {
    await notify(
      Number(room.host_id),
      "pool_remainder",
      `${remainder} credits of "${room.title}" were not allocated to any placing.`
    );
  }
  if (room.host_id) {
    await notify(Number(room.host_id), "match_finished", `"${room.title}" finished. ${winner ? `${winner.display_name || winner.username} wins.` : "Draw."}`);
  }
}

/**
 * Admin: settle a finished match. New prizes credit instantly, so this is
 * a no-op ("already_credited") unless a legacy pending hold exists, which
 * matures into Prize Coins + payout queue — exactly once. Credits held
 * for review are decided per-item in the admin review queue instead.
 */
export async function settleRoomPrize(roomId: number): Promise<{ status: "already_credited" | "in_review" | "settled" | "nothing" }> {
  const room = await getRoom(roomId);
  if (!room) throw new Error("Match not found.");
  if (room.state !== "finished") throw new Error("Match is not finished.");
  if (!room.winner_user_id) throw new Error("No winner to settle.");
  const winnerId = Number(room.winner_user_id);

  const instant = await get<any>(
    "SELECT id FROM ledger_entries WHERE user_id=$1 AND reference LIKE $2 AND direction='credit' LIMIT 1",
    [winnerId, `room-prize-${roomId}-%`]
  );
  if (instant) return { status: "already_credited" };

  const heldReview = await get<any>(
    "SELECT id FROM credit_reviews WHERE user_id=$1 AND source_type='room' AND source_id=$2 AND status='in_review' LIMIT 1",
    [winnerId, roomId]
  ).catch(() => null);
  if (heldReview) return { status: "in_review" };

  const settled = await get<any>("SELECT id FROM ledger_entries WHERE user_id=$1 AND type='prize_matured' AND reference=$2 LIMIT 1", [
    winnerId,
    `room-settle-${roomId}`,
  ]);
  if (settled) return { status: "settled" };

  const held = await get<any>(
    "SELECT amount FROM ledger_entries WHERE user_id=$1 AND type='prize_pending' AND reference=$2 AND direction='credit' LIMIT 1",
    [winnerId, `room-prize-${roomId}`]
  );
  if (!held) return { status: "nothing" };
  const heldAmount = Number(held.amount);
  const { pool } = await roomFinancials(roomId);
  if (pool <= 0) throw new Error("Nothing to settle.");
  await ledgerTx(winnerId, "pending_credits", "prize_matured", heldAmount, "debit", `room-settle-${roomId}`, "Confirmation window closed - pending matured");
  await ledgerTx(winnerId, "prize_coins", "prize_matured", heldAmount, "credit", `room-settle-${roomId}`, "Prize Coins credited from a settled match");
  await run("INSERT INTO payouts (user_id, tournament_id, amount_credits) VALUES ($1,NULL,$2)", [winnerId, heldAmount]);
  await notify(winnerId, "prize_settled", `Prize settled: ${heldAmount} Prize Coins credited for "${room.title}".`);
  return { status: "settled" };
}

export async function sendChat(roomId: number, userId: number, body: string): Promise<void> {
  const clean = String(body ?? "").trim().slice(0, 300);
  if (!clean) return;
  const room = await getRoom(roomId);
  if (!room) throw new Error("Match not found.");
  if (room.state === "finished") throw new Error("Chat closes when the match ends.");
  const p = await get("SELECT 1 FROM game_room_players WHERE room_id=$1 AND user_id=$2", [roomId, userId]);
  if (!p) throw new Error("You are not in this match.");
  await assertNotRestricted(userId);
  await run("INSERT INTO game_chat (room_id, user_id, body) VALUES ($1,$2,$3)", [roomId, userId, clean]);
}

export async function chatHistory(roomId: number, limit = 50, knownRoom?: RoomRow | null) {
  const room = knownRoom ?? (await getRoom(roomId));
  if (!room || room.state === "finished") return []; // session chat never outlives the game
  const rows = await all<{
    body: string;
    created_at: string;
    display_name: string | null;
    username: string;
    user_id: number;
    avatar_key: string | null;
  }>(
    `SELECT c.body, c.created_at, u.display_name, u.username, c.user_id, u.avatar_key
     FROM game_chat c JOIN users u ON u.id=c.user_id
     WHERE c.room_id=$1 ORDER BY c.id DESC LIMIT $2`,
    [roomId, limit]
  );
  return rows.reverse().map((row) => ({
    ...row,
    avatarKey: avatarKeyForUser(row.avatar_key, row.user_id),
  }));
}

/** Full read model for a client polling a match. */
export async function roomView(roomId: number, userId: number | null, knownRoom?: RoomRow | null) {
  const room = knownRoom ?? (await getRoom(roomId));
  if (!room) return null;
  const mod = getGame(room.game);
  const players = await roomPlayers(roomId);
  const me = userId ? players.find((p) => Number(p.user_id) === Number(userId)) ?? null : null;
  const seat: Seat | null = me ? me.seat : null;

  let gameState: any = null;
  if (room.game_state_json) {
    try {
      gameState = JSON.parse(room.game_state_json);
    } catch {
      gameState = null;
    }
  }

  // Timed reads project the current clock in memory. Ordinary polls must not
  // lock and rewrite the same room row: with two players polling sub-second,
  // that makes reads contend with every move in chess, quiz and match-3.
  // We only take the room lock when a tick actually changes game state. Chess
  // clock deltas are derived for the response and persisted with the next move
  // or once, at timeout.
  let now = Date.now();
  const untimed = !!gameState?.clocks && gameState.clocks.w === 0 && gameState.clocks.b === 0;
  if (room.state === "playing" && gameState && mod.tick && !untimed) {
    const beforeProjection = JSON.stringify(gameState);
    const projected = JSON.parse(beforeProjection);
    mod.tick?.(projected, now);
    const projectionChanged = JSON.stringify(projected) !== beforeProjection;
    const shouldPersist = projectionChanged && (room.game !== "chess" || !!projected.result);

    if (shouldPersist) {
      const tickResult = await tx(async (r) => {
        const lockedRoom = await r.get<RoomRow>("SELECT * FROM game_rooms WHERE id=$1 FOR UPDATE", [roomId]);
        const tickNow = Date.now();
        if (!lockedRoom) {
          return {
            state: null,
            roomState: "cancelled" as const,
            winnerUserId: null,
            becameFinished: false,
            now: tickNow,
          };
        }

        const current = lockedRoom.game_state_json ? JSON.parse(lockedRoom.game_state_json) : null;
        if (lockedRoom.state !== "playing" || !current) {
          return {
            state: current,
            roomState: lockedRoom.state,
            winnerUserId: lockedRoom.winner_user_id,
            becameFinished: false,
            now: tickNow,
          };
        }

        // Re-tick the latest locked state, never the stale projection that
        // prompted this transaction. A concurrent move/answer therefore wins.
        const before = JSON.stringify(current);
        mod.tick?.(current, tickNow);
        if (lockedRoom.game === "quiz") {
          await recordQuizSeenQuestions(roomId, current, players, r);
        }
        // Chess undo snapshots are practice-only; dropping them from real
        // matches keeps stored state (and every poll parse) small.
        if (Number(lockedRoom.is_practice) !== 1 && current && typeof current === "object") delete (current as any).undoStack;
        const encoded = JSON.stringify(current);
        const finished = mod.isFinished(current);
        let winnerUserId = lockedRoom.winner_user_id;
        if (finished) {
          const res = mod.result(current);
          const winnerPlayer = res.winner === null ? null : players.find((p) => p.seat === res.winner) ?? null;
          winnerUserId = winnerPlayer?.user_id ?? null;
          await r.run(
            "UPDATE game_rooms SET state='finished', game_state_json=$1, winner_user_id=$2, finished_at=now() WHERE id=$3",
            [encoded, winnerUserId, roomId]
          );
          // Match chat is session-only: wiped the moment the game ends.
          await r.run("DELETE FROM game_chat WHERE room_id=$1", [roomId]);
        } else if (encoded !== before) {
          await r.run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [encoded, roomId]);
        }
        return {
          state: current,
          roomState: finished ? "finished" as const : lockedRoom.state,
          winnerUserId,
          becameFinished: finished,
          now: tickNow,
        };
      });

      if (tickResult.state) gameState = tickResult.state;
      room.state = tickResult.roomState;
      room.winner_user_id = tickResult.winnerUserId;
      now = tickResult.now;
      if (tickResult.becameFinished && gameState) await settleRoom(roomId, gameState);
    } else {
      // Use the fresh projected clocks/timers for this response, without a DB write.
      gameState = projected;
    }
  }

  const view = mod.view && gameState && seat !== null
    ? (mod.view as any)(gameState, seat, now)
    : (room.game === "quiz" || room.game === "penalty" || room.game === "pool" || room.game === "chess") && mod.view && gameState
    ? (mod.view as any)(gameState, null, now) // spectators only receive a sanitized public view (never the raw stored state)
    : room.game === "match3" && mod.view && gameState
    ? // Spectators watch seat 0 for the clock + FX, but must never receive that
      // seat's refill RNG cursor / tile-id cursor: with them a spectator could
      // replay the hidden opponent board move-for-move.
      {
        ...(mod.view as (state: unknown, seat: number, now: number) => Record<string, unknown>)(gameState, 0, now),
        randState: null,
        nextId: null,
      }
    : gameState;

  // Existing lobbies for a paused / coming-soon game render the unavailable
  // notice. Matches already in progress can finish so a pause never strands
  // players mid-game.
  let unavailable = mod.unavailable ?? null;
  if (room.state === "lobby") {
    const settings = await getSettings();
    if (gamesPaused(settings)) unavailable = GAMES_PAUSED_MESSAGE;
    else if (gameComingSoon(settings, room.game)) unavailable = comingSoonMessage(mod.name);
  }

  return {
    id: room.id,
    game: room.game,
    gameName: mod.name,
    gameTagline: mod.tagline,
    unavailable,
    title: room.title,
    state: room.state,
    isPractice: Number(room.is_practice) === 1,
    prizeStructure: (() => {
      try {
        return JSON.parse(room.prize_structure || "[]");
      } catch {
        return [];
      }
    })(),
    entryFee: room.entry_fee,
    maxPlayers: room.max_players,
    seed: room.seed,
    createdAt: room.created_at,
    startedAt: room.started_at,
    finishedAt: room.finished_at,
    players: players.map((p) => ({
      userId: p.user_id,
      seat: p.seat,
      name: p.display_name || p.username,
      username: p.username,
      paid: p.paid_credits,
      avatarKey: avatarKeyForUser(p.avatar_key, p.user_id),
    })),
    hostId: room.host_id,
    winnerUserId: room.winner_user_id,
    yourSeat: seat,
    you: me ? {
      userId: me.user_id,
      seat: me.seat,
      name: me.display_name || me.username,
      avatarKey: avatarKeyForUser(me.avatar_key, me.user_id),
    } : null,
    canStart: !!me && Number(me.user_id) === Number(room.host_id) && room.state === "lobby" && players.length >= Math.min(2, room.max_players),
    result: gameState && mod.isFinished(gameState) ? mod.result(gameState) : null,
    summary: gameState ? mod.summary(gameState) : null,
    gameState: room.state === "lobby" ? null : view,
    chat: await chatHistory(roomId, 50, room),
    now,
    // Practice rooms expose the bot level so the in-game control can show it.
    practiceDifficulty: Number(room.is_practice) === 1 ? practiceLevel(room.config_json) : null,
    // Finished rooms expose rematch votes so both players can agree to a rerun.
    rematch: room.state === "finished" ? rematchInfo((room as any).rematch_votes) : null,
  };
}

function practiceLevel(configJson: string | null): string {
  try {
    const c = JSON.parse(configJson || "{}");
    return ["easy", "medium", "hard"].includes(c.difficulty) ? c.difficulty : "medium";
  } catch {
    return "medium";
  }
}

function rematchInfo(votesJson: string | null) {
  try {
    const votes = JSON.parse(votesJson || "{}") as Record<string, number>;
    const ts = Object.values(votes);
    if (!ts.length) return null;
    return { votes, expiresAt: Math.min(...ts) + 10_000 };
  } catch {
    return null;
  }
}

/**
 * Rematch: both seated players must vote within a 10-second window. The first
 * vote records a timestamp; the second within the window wipes the match and
 * starts a fresh one immediately (no re-entry charge, no second settlement).
 * A lone vote older than the window is treated as declined and replaced by
 * the next offer.
 */
export async function rematchRoom(roomId: number, userId: number): Promise<void> {
  // Serialize votes on the room row. Without this lock, simultaneous acceptances
  // can each write a different single-vote JSON value and lose the rematch.
  const result = await tx(async (r) => {
    const room = await r.get<RoomRow>("SELECT * FROM game_rooms WHERE id=$1 FOR UPDATE", [roomId]);
    if (!room) throw new Error("Match not found.");
    if (room.state !== "finished") throw new Error("Only finished matches can be rematched.");
    const mod = getGame(room.game);
    await assertGameAvailable(room.game, mod);
    const players = await r.all<RoomPlayer>(
      `SELECT p.user_id, p.seat, p.paid_credits, u.username, u.display_name, u.avatar_key
       FROM game_room_players p JOIN users u ON u.id = p.user_id
       WHERE p.room_id=$1 ORDER BY p.seat ASC`,
      [roomId]
    );
    if (!players.some((p) => Number(p.user_id) === Number(userId))) {
      throw new Error("You are not a player in this match.");
    }

    const now = Date.now();
    let votes: Record<string, number> = {};
    try {
      votes = JSON.parse((room as any).rematch_votes || "{}") || {};
    } catch {
      votes = {};
    }
    // Expired votes are removed before recording this offer, so a stale vote
    // cannot silently count toward a later rematch.
    for (const [playerId, stamp] of Object.entries(votes)) {
      if (now - Number(stamp) > 10_000) delete votes[playerId];
    }
    votes[String(userId)] = now;

    const stamps = players.map((p) => Number(votes[String(p.user_id)] ?? 0));
    // Practice rooms: the house bot never votes, so the human's single tap
    // restarts immediately instead of waiting on an opponent who can't act.
    // (The bot's missing stamp is 0 — it must not count in the window diff.)
    const isPractice = Number((room as any).is_practice) === 1;
    const bothVoted =
      isPractice ||
      (players.length >= 2 && stamps.every((stamp) => stamp > 0));
    if (bothVoted && (isPractice || Math.max(...stamps) - Math.min(...stamps) <= 10_000)) {
      const config = JSON.parse(room.config_json || "{}");
      if (room.game === "quiz") {
        // Ensure every question served in the just-finished match is recorded
        // before drawing the rematch deck so players get brand-new questions.
        if (room.game_state_json) {
          try {
            const prevState = JSON.parse(room.game_state_json);
            await recordQuizSeenQuestions(roomId, prevState, players, r);
          } catch {
            /* ignore malformed legacy snapshot */
          }
        }
        config.bank = await loadQuestionBank(config, r, players);
      }
      let seed = newSeed();
      // Chess colours rotate every rematch: flip White to the other seat
      // (seed parity decides colours: even = seat 0 White).
      if (room.game === "chess" && room.game_state_json) {
        try {
          const prev = JSON.parse(room.game_state_json);
          if (prev && Number.isFinite(prev.whiteSeat)) {
            const wantWhite = 1 - Number(prev.whiteSeat);
            if ((seed % 2 === 0 ? 0 : 1) !== wantWhite) seed += 1;
          }
        } catch {
          /* legacy snapshot — random colours are fine */
        }
      }
      const state = mod.init(seed, config);
      await r.run(
        `UPDATE game_rooms
           SET state='playing', game_state_json=$1, started_at=now(), winner_user_id=NULL,
               finished_at=NULL, rematch_votes=NULL, seed=$2, entry_fee=0, prize_structure='[]'
         WHERE id=$3`,
        [JSON.stringify(state), seed, roomId]
      );
      // Fresh session, fresh chat.
      await r.run("DELETE FROM game_chat WHERE room_id=$1", [roomId]);
      return { restarted: true as const, title: room.title, players };
    }

    await r.run("UPDATE game_rooms SET rematch_votes=$1 WHERE id=$2", [JSON.stringify(votes), roomId]);
    return { restarted: false as const };
  });

  if (result.restarted) {
    for (const player of result.players) {
      await notify(Number(player.user_id), "match_started", `Rematch — "${result.title}" has started.`);
    }
  }
}

/** Change the house-bot level of a practice match (seated players only). */
export async function setPracticeDifficulty(roomId: number, userId: number, difficulty: string): Promise<void> {
  if (!["easy", "medium", "hard"].includes(difficulty)) throw new Error("Unknown bot level.");
  const room = await getRoom(roomId);
  if (!room) throw new Error("Match not found.");
  if (Number(room.is_practice) !== 1) throw new Error("Only practice matches have a bot level.");
  const players = await roomPlayers(roomId);
  if (!players.some((p) => Number(p.user_id) === Number(userId))) {
    throw new Error("You are not a player in this match.");
  }
  let config: any = {};
  try {
    config = JSON.parse(room.config_json || "{}");
  } catch {
    config = {};
  }
  config.difficulty = difficulty;
  await run("UPDATE game_rooms SET config_json=$1 WHERE id=$2", [JSON.stringify(config), roomId]);
}

/**
 * Practice chess colour choice: before the first move, the human may swap
 * who holds White. In hosted matches the seed decides colours (fair coin
 * toss) and this is refused.
 */
export async function setPracticeColor(roomId: number, userId: number, color: string): Promise<void> {
  if (color !== "w" && color !== "b") throw new Error("Colour must be White or Black.");
  const room = await getRoom(roomId);
  if (!room) throw new Error("Match not found.");
  if (room.game !== "chess" || Number(room.is_practice) !== 1) throw new Error("Colour choice is for practice chess only.");
  if (room.state !== "playing") throw new Error("This match is not being played.");
  const players = await roomPlayers(roomId);
  const me = players.find((p) => Number(p.user_id) === Number(userId));
  if (!me) throw new Error("You are not a player in this match.");
  const state = JSON.parse(room.game_state_json || "{}");
  if ((state.moves?.length ?? 0) > 0) throw new Error("Colour can only be chosen before the first move.");
  state.whiteSeat = color === "w" ? Number(me.seat) : 1 - Number(me.seat);
  await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(state), roomId]);
}

export async function listOpenRooms(filter?: {
  game?: string;
  state?: RoomState;
  /** Admin/ops callers may include full + offline-host rooms. Public lists never do. */
  includeHidden?: boolean;
}): Promise<RoomRow[]> {
  const clauses: string[] = [];
  const params: any[] = [];
  if (filter?.game) {
    params.push(filter.game);
    clauses.push(`r.game=$${params.length}`);
  }
  if (filter?.state) {
    params.push(filter.state);
    clauses.push(`r.state=$${params.length}`);
  }
  if (!filter?.includeHidden) {
    // A room is only "open" while it has a free seat AND its host is present
    // (heartbeat within 90s). Full rooms auto-start on join, so a full lobby
    // row here is one whose host vanished mid-fill — never advertise it.
    clauses.push(`(SELECT COUNT(*) FROM game_room_players p WHERE p.room_id = r.id) < r.max_players`);
    clauses.push(`(r.is_practice = 1 OR h.last_seen_at > now() - interval '90 seconds')`);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return (await all(
    `SELECT r.* FROM game_rooms r JOIN users h ON h.id = r.host_id ${where} ORDER BY r.id DESC LIMIT 100`,
    params
  )) as RoomRow[];
}

async function recordQuizSeenQuestions(
  roomId: number,
  state: any,
  players: RoomPlayer[],
  runner: DbRunner
): Promise<void> {
  const served: number[] = Array.isArray(state?.servedIds) ? state.servedIds : [];
  const already = Number(state?.persistedSeenCount ?? 0);
  if (served.length <= already) return;
  const freshIds = served
    .slice(already)
    .map((id) => Number(id))
    .filter((id) => Number.isInteger(id) && id > 0);
  const humanIds = players
    .filter((p) => p.username !== "practice_bot")
    .map((p) => Number(p.user_id))
    .filter((id) => Number.isInteger(id) && id > 0);

  if (freshIds.length > 0 && humanIds.length > 0) {
    // JOIN against quiz_questions so synthetic IDs in custom banks never abort the tx.
    await runner.run(
      `INSERT INTO quiz_seen_questions (user_id, question_id, room_id, seen_at)
       SELECT u_id, q.id, $3, now()
       FROM unnest($1::bigint[]) AS u_id
       JOIN quiz_questions q ON q.id = ANY($2::bigint[])
       ON CONFLICT (user_id, question_id)
       DO UPDATE SET seen_at = now(), room_id = EXCLUDED.room_id`,
      [humanIds, freshIds, roomId]
    );
  }
  state.persistedSeenCount = served.length;
}

async function loadQuestionBank(config: any, runner?: DbRunner, players: RoomPlayer[] = []) {
  if (Array.isArray(config?.bank) && config.bank.length) return config.bank;
  const sql =
    "SELECT id, category, kind, prompt, answer, options_json, difficulty FROM quiz_questions WHERE active=1 AND options_json IS NOT NULL";
  const rows = runner ? await runner.all<any>(sql) : await all<any>(sql);

  // Track seen history only for genuine human players so the house bot never
  // exhausts a player's unseen question pool.
  const humanIds = players
    .filter((p) => p.username !== "practice_bot")
    .map((p) => Number(p.user_id))
    .filter((id) => Number.isInteger(id) && id > 0);

  const seenMap = new Map<number, { seenBy: number; lastSeenAt: number }>();
  if (humanIds.length > 0) {
    const seenSql = `
      SELECT question_id,
             COUNT(DISTINCT user_id)::int AS seen_by,
             MAX(EXTRACT(EPOCH FROM seen_at) * 1000) AS last_seen_ms
      FROM quiz_seen_questions
      WHERE user_id = ANY($1::bigint[])
      GROUP BY question_id
    `;
    const seenRows = runner ? await runner.all<any>(seenSql, [humanIds]) : await all<any>(seenSql, [humanIds]);
    for (const sr of seenRows) {
      seenMap.set(Number(sr.question_id), {
        seenBy: Number(sr.seen_by ?? 0),
        lastSeenAt: Number(sr.last_seen_ms ?? 0),
      });
    }
  }

  const parsed: any[] = [];
  for (const r of rows) {
    let options: string[] | undefined;
    try {
      const p = r.options_json ? JSON.parse(r.options_json) : undefined;
      if (Array.isArray(p) && p.length === 4) options = p;
    } catch {
      options = undefined;
    }
    if (!options) continue;
    const id = Number(r.id);
    const seen = seenMap.get(id);
    const freshTier: 0 | 1 | 2 =
      !seen || seen.seenBy === 0
        ? 0
        : humanIds.length > 1 && seen.seenBy < humanIds.length
          ? 1
          : 2;
    parsed.push({
      id,
      category: r.category,
      kind: r.kind,
      prompt: r.prompt,
      answer: r.answer,
      options,
      difficulty: Number(r.difficulty ?? 1),
      freshTier,
      lastSeenAt: seen?.lastSeenAt ?? 0,
    });
  }
  return parsed;
}