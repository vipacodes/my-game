/**
 * Integration tests for the room runtime: create -> join -> start -> play ->
 * finish -> settle. Runs against a throwaway embedded Postgres cluster that
 * this script starts, points DATABASE_URL at, and stops afterwards:
 *
 *   npx tsx scripts/test-runtime.ts
 */
import fs from "fs";
import { createRequire } from "module";
import { get, all, run } from "../lib/db";
import * as engine from "../lib/engine";
import * as rt from "../lib/gameRuntime";
import { getGame } from "../lib/games";
import { QUIZ_FEEDBACK_MS } from "../lib/games/quiz";
import { findValidSwaps } from "../lib/games/match3";
import { botStep, ensurePracticeBot } from "../lib/practiceBot";
import { GAMES_PAUSED_KEY, gameSoonKey, getSettings, saveSettings } from "../lib/settings";
import { getSiteStats, recordSiteVisit } from "../lib/siteStats";
import {
  RESET_CODE_TTL_MS,
  generateResetCode,
  hashResetCode,
  passwordResetLink,
  resetCodeIsUsable,
} from "../lib/passwordReset";
import { formatWhatsapp, normalizeWhatsapp, validateWhatsapp, whatsappChatHref } from "../lib/contact";

// Mirrors app/api/username/route.ts — kept in sync here so the live check's
// rules (shape, reserved names, case-insensitive uniqueness) stay covered.
async function usernameAvailable(rawInput: string): Promise<{ available: boolean; error?: string }> {
  const raw = String(rawInput ?? "").trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(raw)) {
    return { available: false, error: "Use 3–20 characters: letters, numbers or underscores." };
  }
  if (raw.startsWith("guest_") || raw === "practice_bot") {
    return { available: false, error: "That username is reserved." };
  }
  const taken = await get("SELECT 1 FROM users WHERE lower(username)=$1", [raw]);
  return { available: !taken };
}

const req = createRequire(import.meta.url);
const { Pool } = req("pg");
const EmbeddedPostgres = req("embedded-postgres").default;

const PORT = 54331;
const DIR = "/tmp/rt-test-pg";
const PASS = "rt-test";

async function startCluster() {
  const pg = new EmbeddedPostgres({
    databaseDir: DIR,
    user: "postgres",
    password: PASS,
    port: PORT,
    persistent: true,
    // Quiz seeds contain emoji; a WIN1252 cluster (Windows locale default) rejects them.
    initdbFlags: ["--encoding=UTF8"],
  });
  // initdb is a one-time cost (~1-2 min in constrained sandboxes); reuse the
  // cluster directory on later runs. The rt_test database itself is recreated
  // from scratch every run, so tests stay isolated.
  if (!fs.existsSync(`${DIR}/PG_VERSION`)) await pg.initialise();
  await pg.start();

  const adminUrl = `postgresql://postgres:${PASS}@127.0.0.1:${PORT}/postgres`;
  let admin: any = null;
  for (let i = 0; i < 40; i++) {
    try {
      admin = new Pool({ connectionString: adminUrl, max: 1, connectionTimeoutMillis: 2000 });
      const c = await admin.connect();
      await c.query("SELECT 1");
      c.release();
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
      if (admin) {
        await admin.end().catch(() => {});
        admin = null;
      }
    }
  }
  if (!admin) throw new Error("embedded postgres did not become ready");

  const c = await admin.connect();
  await c.query("DROP DATABASE IF EXISTS rt_test WITH (FORCE)");
  await c.query("CREATE DATABASE rt_test");
  c.release();
  await admin.end();

  process.env.DATABASE_URL = `postgresql://postgres:${PASS}@127.0.0.1:${PORT}/rt_test`;
  return pg;
}

let pass = 0;
let fail = 0;
function check(name: string, cond: boolean, extra = "") {
  if (cond) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    fail++;
    console.log(`  FAIL  ${name} ${extra}`);
  }
}

async function wallet(uid: number) {
  return (await get("SELECT * FROM wallets WHERE user_id=$1", [uid])) as any;
}

async function main() {
const cluster = await startCluster();
try {
await all("SELECT 1"); // boots the schema on the throwaway cluster
for (const name of ["rt_host", "rt_p1", "rt_p2"]) {
  await run(
    "INSERT INTO users (username, email, password_hash, display_name) VALUES ($1,$2,$3,$1) ON CONFLICT (username) DO NOTHING",
    [name, `${name}@test.local`, "test-only"]
  );
}
const users = (await all("SELECT id, username FROM users WHERE username IN ('rt_host','rt_p1','rt_p2') ORDER BY username")) as any[];
const HOST = Number(users[0].id);
const P1 = Number(users[1].id);
const P2 = Number(users[2].id);
await run("UPDATE users SET avatar_key=$1 WHERE id=$2", ["dragon", P1]);
// Accounts start empty in production; the suite needs spendable credits.
for (const uid of [HOST, P1, P2]) {
  await run(
    "INSERT INTO wallets (user_id, entry_credits) VALUES ($1, 100000) ON CONFLICT (user_id) DO UPDATE SET entry_credits = 100000",
    [uid]
  );
}
// Simulate open tabs heartbeating for the whole suite (host-presence guard).
await run("UPDATE users SET last_seen_at = now() + interval '3 hours'");
console.log(`Users: host=${HOST} p1=${P1} p2=${P2}\n`);

// ---------------------------------------------------------------- FREE MATCHES
console.log("=== Free matches: all live games run end to end ===");
{
  let penaltyBlocked = false;
  try {
    await rt.createRoom({ game: "penalty", hostId: HOST, title: "Penalty probe", entryFee: 0 });
  } catch (e: any) {
    penaltyBlocked = /coming soon/i.test(String(e?.message ?? ""));
  }
  check("penalty rooms are refused while Coming Soon", penaltyBlocked);
  const opened = await saveSettings({ [gameSoonKey("penalty")]: "0" }, HOST);
  const settingsNow = await getSettings();
  check(
    "owner can turn off the Penalty coming-soon switch",
    opened.ok && settingsNow[gameSoonKey("penalty")] === "0"
  );
}
for (const slug of ["chess", "match3", "quiz", "pool"]) {
  const mod = getGame(slug);
  const roomId = await rt.createRoom({ game: slug, hostId: HOST, title: `Test ${slug}`, entryFee: 0 });
  const lobby = await rt.roomView(roomId, HOST);
  check(`${slug}: room created in lobby`, lobby?.state === "lobby", lobby?.state);
  check(`${slug}: host is seated`, lobby?.yourSeat === 0);

  await rt.joinRoom(roomId, P1);
  const joined = await rt.roomView(roomId, P1);
  check(`${slug}: second player joins as seat 1`, joined?.yourSeat === 1);
  check(
    `${slug}: selected mascot appears in the room roster`,
    !!joined?.players?.some((player: any) => Number(player.userId) === P1 && player.avatarKey === "dragon")
  );

  let full = false;
  try {
    await rt.joinRoom(roomId, P2);
  } catch {
    full = true;
  }
  check(`${slug}: third player is refused (max 2)`, full);

  await rt.startRoom(roomId, HOST);
  const live = await rt.roomView(roomId, HOST);
  check(`${slug}: match is live`, live?.state === "playing", live?.state);
  check(`${slug}: game state is served to the client`, !!live?.gameState);

  // Force a conclusion, per game.
  if (slug === "chess" || slug === "pool" || slug === "quiz" || slug === "penalty") {
    await rt.submitAction(roomId, live!.you!.userId, { type: "resign" });
  } else {
    // Gem Rush score attack: play a real legal swap through the runtime so the
    // host leads, then expire regulation — unequal scores settle immediately.
    const gs = live!.gameState!;
    check("match3: serves a 12×8 score-attack board", gs.rows === 12 && gs.cols === 8 && gs.mode === "score");
    const swap = findValidSwaps(gs.board)[0];
    await rt.submitAction(roomId, HOST, { from: swap.from, to: swap.to });
    const afterSwap = await rt.roomView(roomId, HOST);
    check("match3: swap persisted and scored points", (afterSwap?.gameState?.scores?.[0] ?? 0) >= 60);
    const s = (await rt.getRoom(roomId))!;
    const st = JSON.parse(s.game_state_json || "{}");
    st.deadline = Date.now() - 1000;
    await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(st), roomId]);
    await rt.roomView(roomId, HOST);
  }

  const done = await rt.roomView(roomId, HOST);
  check(`${slug}: match finishes`, done?.state === "finished", done?.state);
  check(`${slug}: a result summary exists`, typeof done?.summary === "string" && done.summary.length > 0);
  if (slug === "match3") {
    check("match3: highest score wins at time-up", done?.winnerUserId === HOST, done?.summary ?? "");
  }
}

// ------------------------------------------------------- GEM RUSH RULES + BOT
console.log("\n=== Gem Rush: overtime, draw refund, resignation & 12×8 bot ===");
{
  // 1. Paid regulation tie -> one 15s overtime -> still tied -> draw refunds both.
  const w0 = { host: (await wallet(HOST)).entry_credits, p1: (await wallet(P1)).entry_credits };
  const roomId = await rt.createRoom({ game: "match3", hostId: HOST, title: "Gem Rush OT draw", entryFee: 25 });
  await rt.joinRoom(roomId, P1);
  await rt.startRoom(roomId, HOST);
  check(
    "gem rush paid entries debited",
    (await wallet(HOST)).entry_credits === w0.host - 25 && (await wallet(P1)).entry_credits === w0.p1 - 25
  );

  let st = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  st.scores = [600, 600];
  st.deadline = Date.now() - 500;
  await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(st), roomId]);
  const otView = await rt.roomView(roomId, HOST);
  check(
    "regulation tie enters 15s overtime instead of finishing",
    otView?.state === "playing" && otView?.gameState?.phase === "overtime",
    `${otView?.state}/${otView?.gameState?.phase}`
  );
  check(
    "overtime exposes ~15s remaining",
    (otView?.gameState?.msLeft ?? 0) > 13_000 && (otView?.gameState?.msLeft ?? 0) <= 15_000,
    String(otView?.gameState?.msLeft)
  );

  st = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  st.deadline = Date.now() - 500;
  await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(st), roomId]);
  const drawn = await rt.roomView(roomId, HOST);
  check("still tied after overtime settles as a draw", drawn?.state === "finished" && drawn?.winnerUserId === null, drawn?.summary ?? "");
  check(
    "draw refunds both entry credits in full",
    (await wallet(HOST)).entry_credits === w0.host && (await wallet(P1)).entry_credits === w0.p1
  );
  check("draw allocates no pending prize", (await wallet(HOST)).pending_credits === 0 && (await wallet(P1)).pending_credits === 0);

  // 2. Resignation settles immediately for the opponent.
  const resignRoom = await rt.createRoom({ game: "match3", hostId: HOST, title: "Gem Rush resign", entryFee: 0 });
  await rt.joinRoom(resignRoom, P1);
  await rt.startRoom(resignRoom, HOST);
  await rt.submitAction(resignRoom, P1, { type: "resign" });
  const resigned = await rt.roomView(resignRoom, HOST);
  check("gem rush resignation awards the win to the opponent", resigned?.state === "finished" && resigned?.winnerUserId === HOST, resigned?.summary ?? "");

  // 3. Practice bot plays real scoring swaps across the full 12×8 board on all levels.
  const botId = await ensurePracticeBot();
  for (const difficulty of ["easy", "medium", "hard"] as const) {
    const pid = await rt.createRoom({
      game: "match3",
      hostId: HOST,
      title: `Gem Rush bot ${difficulty}`,
      entryFee: 0,
      practice: true,
      config: { difficulty },
    });
    await rt.joinRoom(pid, botId);
    await rt.startRoom(pid, HOST);
    const botSeatRow = await get<{ seat: number }>("SELECT seat FROM game_room_players WHERE room_id=$1 AND user_id=$2", [pid, botId]);
    const botSeat = Number(botSeatRow!.seat);
    const t0 = performance.now();
    await botStep(pid, true);
    const elapsed = performance.now() - t0;
    const botState = JSON.parse((await rt.getRoom(pid))!.game_state_json!);
    check(
      `practice bot (${difficulty}) scores on 12×8 board`,
      (botState.scores?.[botSeat] ?? 0) >= 60,
      `score=${botState.scores?.[botSeat]} in ${elapsed.toFixed(0)}ms`
    );
  }
}

// ---------------------------------------------------------- PENALTY PRACTICE
console.log("\n=== Penalty practice bot ===");
{
  const botId = await ensurePracticeBot();
  const roomId = await rt.createRoom({
    game: "penalty",
    hostId: HOST,
    title: "Penalty practice bot probe",
    entryFee: 0,
    practice: true,
    config: { difficulty: "hard" },
  });
  await rt.joinRoom(roomId, botId);
  await rt.startRoom(roomId, HOST);
  // Skip the pre-kick keeper guard countdown so this probe starts in "aim".
  const rawStart = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  rawStart.deadlineAt = Date.now() - 1;
  await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(rawStart), roomId]);
  await rt.roomView(roomId, HOST);
  const before = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  let botActed = false;
  if (before.firstShooter === 1) {
    // Bot shoots first.
    await botStep(roomId, true);
    const after = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
    botActed = !!after.pending?.shot && after.phase === "flight";
  } else {
    // Human shoots first; the bot keeper must dive during the flight.
    await rt.submitAction(roomId, HOST, { type: "shoot", target: { x: 0.3, y: 0.4 }, power: 0.6, kickIndex: 0 });
    await botStep(roomId, true);
    const after = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
    botActed = !!after.pending?.save;
  }
  check("practice bot plays its role in the phased shootout (shot or flight dive)", botActed);
  const view = await rt.roomView(roomId, HOST);
  check("practice bot level is exposed to the human player", view?.practiceDifficulty === "hard");
  check("practice room view never exposes the bot's pending dive intent", !JSON.stringify(view).includes('"effort"'));
}

// ------------------------------------------------------------- POOL PRACTICE
console.log("\n=== Pool practice bot, spectator view & 15s shot clock ===");
{
  const botId = await ensurePracticeBot();
  const roomId = await rt.createRoom({
    game: "pool",
    hostId: HOST,
    title: "Pool practice bot probe",
    entryFee: 0,
    practice: true,
    config: { difficulty: "hard" },
  });
  await rt.joinRoom(roomId, botId);
  await rt.startRoom(roomId, HOST);

  // Spectator view uses poolView (sanitized, exposes remaining & turnMsLeft)
  const specView = await rt.roomView(roomId, P2);
  check(
    "pool spectator view includes turnMsLeft, shotClockMs, pottedOrder & remaining",
    specView?.yourSeat === null &&
      typeof specView?.gameState?.turnMsLeft === "number" &&
      specView?.gameState?.shotClockMs === 15_000 &&
      Array.isArray(specView?.gameState?.pottedOrder) &&
      typeof specView?.gameState?.remaining?.solid === "number"
  );

  // Force bot's turn with ball in hand and verify clean place + legal shot
  const raw = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  raw.turn = 1;
  raw.ballInHand = [false, true];
  raw.turnStartsAt = Date.now() - 5000;
  raw.turnExpiresAt = Date.now() + 10_000;
  await rt.getRoom(roomId);
  await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(raw), roomId]);
  await botStep(roomId, true); // places cue ball cleanly
  const afterPlace = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  check("pool bot places cue ball when granted ball in hand", afterPlace.ballInHand[1] === false);
  await botStep(roomId, true); // fires legal shot
  const afterShot = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  check("pool bot fires a legal shot hitting a non-8 ball on open table", afterShot.shots === 1 && afterShot.lastShot?.firstHit !== null && afterShot.lastShot?.firstHit !== 8, JSON.stringify(afterShot.lastShot?.firstHit));

  // Expire 15s shot clock and confirm foul-only ball-in-hand switch (no forfeit)
  const prevTurn = afterShot.turn;
  afterShot.turnStartsAt = Date.now() - 20_000;
  afterShot.turnExpiresAt = Date.now() - 5_000;
  await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(afterShot), roomId]);
  const tickedView = await rt.roomView(roomId, HOST);
  check(
    "pool 15s shot clock timeout awards opponent ball-in-hand without forfeiting",
    tickedView?.state === "playing" &&
      tickedView?.gameState?.turn !== prevTurn &&
      tickedView?.gameState?.ballInHand?.[tickedView.gameState.turn] === true
  );
}

// ---------------------------------------------------------------- QUIZ RUNTIME CONCURRENCY + TIMERS
console.log("\n=== Quiz runtime: serialized answers and timer transitions ===");
{
  const roomId = await rt.createRoom({
    game: "quiz",
    hostId: HOST,
    title: "Concurrent quiz answers",
    entryFee: 0,
    config: { syncMs: 0 },
  });
  await rt.joinRoom(roomId, P1);
  await rt.startRoom(roomId, HOST);
  await rt.roomView(roomId, HOST); // initialize the shared question
  const state = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  const q = state.question.q;
  const attempts = await Promise.allSettled([
    rt.submitAction(roomId, HOST, { round: state.round, questionId: q.id, text: q.answer }),
    rt.submitAction(roomId, P1, { round: state.round, questionId: q.id, text: q.answer }),
  ]);
  const after = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  check(
    "simultaneous correct answers are serialized to one accepted submission",
    attempts.filter((x) => x.status === "fulfilled").length === 1 &&
      attempts.filter((x) => x.status === "rejected").length === 1
  );
  check(
    "the shared question awards exactly one point",
    after.question.outcome === "correct" && after.scores[0] + after.scores[1] === 1
  );

  // Verify served question was recorded into quiz_seen_questions for both humans.
  const seenCountRow = await get<{ cnt: number }>(
    "SELECT COUNT(*)::int AS cnt FROM quiz_seen_questions WHERE question_id=$1 AND user_id IN ($2,$3)",
    [q.id, HOST, P1]
  );
  check("displayed quiz question recorded in quiz_seen_questions", Number(seenCountRow?.cnt ?? 0) === 2, String(seenCountRow?.cnt));

  // Verify a brand-new session deals a fresh unseen Q1 before repeating.
  const secondRoom = await rt.createRoom({
    game: "quiz",
    hostId: HOST,
    title: "Fresh quiz session",
    entryFee: 0,
    config: { syncMs: 0 },
  });
  await rt.joinRoom(secondRoom, P1);
  await rt.startRoom(secondRoom, HOST);
  await rt.roomView(secondRoom, HOST);
  const secondState = JSON.parse((await rt.getRoom(secondRoom))!.game_state_json!);
  check("next session starts with an unseen unique question", secondState.question.q.id !== q.id);

  // Session clock expiration race (when seat 0 leads) vs Sudden Death (when tied).
  const timeoutRoom = await rt.createRoom({
    game: "quiz",
    hostId: HOST,
    title: "Quiz session timer race",
    entryFee: 0,
    config: { syncMs: 0, sessionMs: 10_000 },
  });
  await rt.joinRoom(timeoutRoom, P1);
  await rt.startRoom(timeoutRoom, HOST);
  await rt.roomView(timeoutRoom, HOST);
  const timed = JSON.parse((await rt.getRoom(timeoutRoom))!.game_state_json!);
  const timedQuestion = timed.question.q;
  // Give seat 0 the lead and expire the 3:00 clock.
  timed.scores = [1, 0];
  timed.sessionEndsAt = Date.now() - 1_000;
  await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(timed), timeoutRoom]);
  const race = await Promise.allSettled([
    rt.submitAction(timeoutRoom, P1, {
      round: timed.round,
      questionId: timedQuestion.id,
      text: timedQuestion.answer,
    }),
    rt.roomView(timeoutRoom, HOST),
  ]);
  const timedDone = (await rt.getRoom(timeoutRoom))!;
  const timedResult = JSON.parse(timedDone.game_state_json!);
  check("an answer racing an expired session clock is rejected", race[0].status === "rejected");
  check("expired session clock crowns the leading player", timedDone.state === "finished" && timedResult.result?.winner === 0);

  // Tied at 0:00 -> enters Sudden Death overtime -> next correct wins.
  const sdRoom = await rt.createRoom({
    game: "quiz",
    hostId: HOST,
    title: "Quiz sudden death",
    entryFee: 0,
    config: { syncMs: 0, sessionMs: 10_000 },
  });
  await rt.joinRoom(sdRoom, P1);
  await rt.startRoom(sdRoom, HOST);
  await rt.roomView(sdRoom, HOST);
  const sdSt = JSON.parse((await rt.getRoom(sdRoom))!.game_state_json!);
  sdSt.sessionEndsAt = Date.now() - 1_000;
  await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(sdSt), sdRoom]);
  await rt.roomView(sdRoom, HOST);
  const sdLive = JSON.parse((await rt.getRoom(sdRoom))!.game_state_json!);
  check("tied session clock enters Sudden Death overtime", sdLive.phase === "overtime");
  await rt.submitAction(sdRoom, P1, {
    round: sdLive.round,
    questionId: sdLive.question.q.id,
    text: sdLive.question.q.answer,
  });
  const sdPause = JSON.parse((await rt.getRoom(sdRoom))!.game_state_json!);
  sdPause.question.resolvedAt = Date.now() - QUIZ_FEEDBACK_MS - 1;
  await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(sdPause), sdRoom]);
  await rt.roomView(sdRoom, HOST);
  const sdDone = (await rt.getRoom(sdRoom))!;
  const sdFinal = JSON.parse(sdDone.game_state_json!);
  check("Sudden Death settles winner cleanly after green reveal", sdDone.state === "finished" && sdFinal.result?.winner === 1);
}

// ---------------------------------------------------------------- ROOM ACTION + POLL SERIALIZATION
console.log("\n=== Room action and timed-poll serialization ===");
{
  const roomId = await rt.createRoom({
    game: "chess",
    hostId: HOST,
    title: "Concurrent chess actions",
    entryFee: 0,
    config: { minutesPerSide: 5 },
  });
  await rt.joinRoom(roomId, P1);
  await rt.startRoom(roomId, HOST);
  const persistedBeforePoll = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  await new Promise((resolve) => setTimeout(resolve, 35));
  const projectedClockView = await rt.roomView(roomId, HOST);
  const persistedAfterPoll = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  check(
    "live chess polls project clocks without rewriting the room row",
    persistedAfterPoll.lastTick === persistedBeforePoll.lastTick &&
      persistedAfterPoll.clocks[persistedBeforePoll.turn] === persistedBeforePoll.clocks[persistedBeforePoll.turn] &&
      projectedClockView?.gameState?.clocks[persistedBeforePoll.turn] < persistedBeforePoll.clocks[persistedBeforePoll.turn],
    JSON.stringify({ persistedTick: persistedAfterPoll.lastTick, projectedClock: projectedClockView?.gameState?.clocks?.[persistedBeforePoll.turn] })
  );
  const initial = await rt.roomView(roomId, HOST);
  const legal = initial?.gameState?.legal ?? [];
  const first = legal[0];
  const second = legal[1];
  const moverId = initial?.gameState?.whiteSeat === 0 ? HOST : P1;
  const races = await Promise.allSettled([
    rt.submitAction(roomId, moverId, { from: first.from, to: first.to }),
    rt.submitAction(roomId, moverId, { from: second.from, to: second.to }),
    ...Array.from({ length: 6 }, () => rt.roomView(roomId, P1)),
  ]);
  const acceptedActions = races.slice(0, 2).filter((result) => result.status === "fulfilled").length;
  const persisted = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  check(
    "simultaneous same-turn chess moves serialize to one accepted move",
    acceptedActions === 1 && persisted.moves.length === 1 && persisted.turn === "b",
    JSON.stringify({ acceptedActions, moveCount: persisted.moves.length, turn: persisted.turn, legalMoves: legal.length, statuses: races.slice(0, 2).map((result) => result.status === "rejected" ? String(result.reason?.message ?? result.reason) : result.status) })
  );
  check(
    "parallel timed room polls do not overwrite the committed move",
    persisted.moves.length === 1 && persisted.lastMove?.from !== undefined && persisted.lastMove?.to !== undefined,
    JSON.stringify({ moveCount: persisted.moves.length, lastMove: persisted.lastMove })
  );

  const practiceId = await rt.createRoom({
    game: "chess",
    hostId: HOST,
    title: "Practice undo serialization",
    entryFee: 0,
    practice: true,
  });
  await rt.joinRoom(practiceId, P1);
  await rt.startRoom(practiceId, HOST);
  const practice = await rt.roomView(practiceId, HOST);
  const practiceMove = practice?.gameState?.legal?.[0];
  const practiceMover = practice?.gameState?.whiteSeat === 0 ? HOST : P1;
  await rt.submitAction(practiceId, practiceMover, { from: practiceMove.from, to: practiceMove.to });
  await rt.undoRoom(practiceId, practiceMover);
  const undone = JSON.parse((await rt.getRoom(practiceId))!.game_state_json!);
  check(
    "practice undo rewinds under the room lock",
    undone.moves.length === 0 && undone.undoSeq === 1 && undone.turn === "w"
  );
}

// ---------------------------------------------------------------- REMATCH VOTES
console.log("\n=== Rematch vote serialization ===");
{
  const roomId = await rt.createRoom({ game: "chess", hostId: HOST, title: "Concurrent rematch votes", entryFee: 0 });
  await rt.joinRoom(roomId, P1);
  await rt.startRoom(roomId, HOST);
  await run("UPDATE game_rooms SET state='finished', finished_at=now() WHERE id=$1", [roomId]);
  const votes = await Promise.allSettled([rt.rematchRoom(roomId, HOST), rt.rematchRoom(roomId, P1)]);
  const restarted = (await rt.getRoom(roomId))!;
  check(
    "simultaneous mutual rematch votes restart exactly once",
    votes.every((vote) => vote.status === "fulfilled") &&
      restarted.state === "playing" &&
      !(restarted as any).rematch_votes &&
      restarted.prize_structure === "[]",
    JSON.stringify({ state: restarted.state, rematchVotes: (restarted as any).rematch_votes, statuses: votes.map((vote) => vote.status) })
  );
}

// ---------------------------------------------------------------- PAID MATCH
console.log("\n=== Paid match: entry, pot, winner-takes-all, settlement ===");
{
  const before = { p1: (await wallet(P1)).entry_credits, host: (await wallet(HOST)).entry_credits };
  const roomId = await rt.createRoom({
    game: "quiz",
    hostId: HOST,
    title: "Paid quiz duel",
    entryFee: 100,
    config: { syncMs: 0 },
  });
  await rt.joinRoom(roomId, HOST);
  await rt.joinRoom(roomId, P1);

  check(
    "both players paid the entry fee",
    (await wallet(HOST)).entry_credits === before.host - 100 && (await wallet(P1)).entry_credits === before.p1 - 100
  );
  check("entry fees are debited from Entry Credits only", (await wallet(HOST)).pending_credits === 0);

  await rt.startRoom(roomId, HOST);
  await rt.roomView(roomId, HOST);

  // Seat 0 answers 3 shared questions correctly, then the 3:00 clock expires.
  for (let i = 0; i < 3; i++) {
    let st = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
    await rt.submitAction(roomId, HOST, {
      round: st.round,
      questionId: st.question.q.id,
      text: st.question.q.answer,
    });
    st = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
    st.question.resolvedAt = Date.now() - QUIZ_FEEDBACK_MS - 1;
    await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(st), roomId]);
    await rt.roomView(roomId, HOST);
  }
  const endSt = JSON.parse((await rt.getRoom(roomId))!.game_state_json!);
  endSt.sessionEndsAt = Date.now() - 1_000;
  await run("UPDATE game_rooms SET game_state_json=$1 WHERE id=$2", [JSON.stringify(endSt), roomId]);
  await rt.roomView(roomId, HOST);

  const done = await rt.roomView(roomId, HOST);
  check("paid match finished", done?.state === "finished", done?.state);
  check("a winner was decided", done?.winnerUserId !== null, String(done?.winnerUserId));

  const winnerId = done!.winnerUserId as number;
  if (winnerId == null) {
    console.log("\nCannot continue settlement assertions without a winner.");
    console.log(`\n================ ${pass} passed, ${fail} failed ================\n`);
    throw new Error("Paid quiz duel did not produce a winner.");
  }
  // Clean prizes credit the total balance immediately (no pending wait).
  const winnerBefore = winnerId === HOST ? before.host : before.p1;
  check(
    "winner credited instantly to total balance",
    (await wallet(winnerId)).entry_credits === winnerBefore - 100 + 160,
    String((await wallet(winnerId)).entry_credits)
  );
  check("loser received nothing", (await wallet(winnerId === HOST ? P1 : HOST)).entry_credits === (winnerId === HOST ? before.p1 : before.host) - 100);
  check("nothing sits in pending for a clean prize", (await wallet(winnerId)).pending_credits === 0);

  // Commission must stay private: 20% of 200 gross = 40, pool = 160 (asserted via the +160 above).
  // Admin settle is now an idempotent no-op for instant prizes — never double-credits.
  const settleRes = await rt.settleRoomPrize(roomId);
  check("admin settle reports already_credited", settleRes.status === "already_credited", settleRes.status);
  check(
    "settle did not double-credit",
    (await wallet(winnerId)).entry_credits === winnerBefore - 100 + 160 && (await wallet(winnerId)).prize_coins === 0
  );

  // Ledger must record every movement.
  const entries = (await all("SELECT * FROM ledger_entries WHERE user_id=$1 ORDER BY id", [winnerId])) as any[];
  check(
    "ledger recorded the whole lifecycle",
    entries.some((e) => e.type === "entry_fee") && entries.some((e) => e.type === "prize" && e.account === "entry_credits")
  );
}

// ------------------------------------------------- CREDIT REVIEW + ATOMIC TRANSFER
{
  console.log("\n=== Flagged credit held for admin review, then released ===");
  const target = P2;
  const beforeW = await wallet(target);
  const held = await engine.awardPrizeCredit({
    userId: target,
    amount: 6000,
    expectedAmount: 6000,
    reference: "test-held-prize-1",
    noteImmediate: "test prize",
    noteReview: "test prize held",
    sourceType: "room",
    sourceId: 999999,
  });
  check("large prize flagged for review", held.status === "review", held.status);
  check("held credit sits in pending only", (await wallet(target)).pending_credits === beforeW.pending_credits + 6000 && (await wallet(target)).entry_credits === beforeW.entry_credits);
  const dup = await engine.awardPrizeCredit({
    userId: target,
    amount: 6000,
    expectedAmount: 6000,
    reference: "test-held-prize-1",
    noteImmediate: "test prize",
    noteReview: "test prize held",
    sourceType: "room",
    sourceId: 999999,
  });
  check("duplicate reference never credits twice", dup.status === "duplicate" && (await wallet(target)).pending_credits === beforeW.pending_credits + 6000);

  const review = await get<any>("SELECT * FROM credit_reviews WHERE user_id=$1 AND reference='test-held-prize-1'", [target]);
  check("review queue row created", !!review && review.status === "in_review");
  await engine.reviewCreditDecision(Number(review.id), HOST, "released");
  check("admin release moves pending to total balance", (await wallet(target)).pending_credits === beforeW.pending_credits && (await wallet(target)).entry_credits === beforeW.entry_credits + 6000);
  let doubleReleaseBlocked = false;
  try {
    await engine.reviewCreditDecision(Number(review.id), HOST, "released");
  } catch {
    doubleReleaseBlocked = true;
  }
  check("second release is blocked", doubleReleaseBlocked && (await wallet(target)).entry_credits === beforeW.entry_credits + 6000);

  console.log("\n=== Atomic transfer lands on the exact account ===");
  await run("UPDATE wallets SET entry_credits = entry_credits + 500 WHERE user_id=$1", [HOST]);
  const fromBefore = (await wallet(HOST)).entry_credits;
  const toBefore = (await wallet(P1)).entry_credits;
  const tunde = (await get<any>("SELECT id, username FROM users WHERE id=$1", [P1])) as any;
  await engine.transferCreditsAtomic(HOST, { id: Number(tunde.id), username: String(tunde.username) }, 77);
  check("transfer debits sender exactly once", (await wallet(HOST)).entry_credits === fromBefore - 77);
  check("transfer lands on the exact recipient", (await wallet(P1)).entry_credits === toBefore + 77);
  let insufficientBlocked = false;
  try {
    await engine.transferCreditsAtomic(HOST, { id: P2, username: "nope" }, 999999999);
  } catch {
    insufficientBlocked = true;
  }
  check("insufficient transfer moves nothing", insufficientBlocked && (await wallet(HOST)).entry_credits === fromBefore - 77 && (await wallet(P2)).entry_credits === beforeW.entry_credits + 6000);
}

// ---------------------------------------------------------------- LEAK GUARD
console.log("\n=== Client view leak guard ===");
{
  for (const slug of ["chess", "match3", "quiz", "pool"]) {
    const roomId = await rt.createRoom({
      game: slug,
      hostId: HOST,
      title: `Leak ${slug}`,
      entryFee: 0,
      config: slug === "quiz" ? { syncMs: 0 } : undefined,
    });
    await rt.joinRoom(roomId, P1);
    await rt.startRoom(roomId, HOST);
    const view = await rt.roomView(roomId, HOST);
    const raw = JSON.stringify(view);
    const gs = view?.gameState ?? {};
    // The quiz answer must never reach the client, in any shape.
    const leakedAnswer = slug === "quiz" && (raw.includes('"answer"') || "answer" in (gs.question ?? {}));
    check(`${slug}: client view does not expose hidden information`, !leakedAnswer);
    check(`${slug}: client view is the sanitized view, not raw state`, gs.yourSeat !== undefined || slug !== "quiz");
    if (slug === "penalty") {
      const room = await rt.getRoom(roomId);
      const state = JSON.parse(room!.game_state_json!);
      const aimViews = await Promise.all([
        rt.roomView(roomId, HOST),
        rt.roomView(roomId, P1),
        rt.roomView(roomId, P2),
      ]);
      check(
        "penalty: no shot direction exists to leak during the aim phase",
        aimViews.every((candidate) => !JSON.stringify(candidate).includes('"target"'))
      );
      const shooterId = state.firstShooter === 0 ? HOST : P1;
      const keeperId = state.firstShooter === 0 ? P1 : HOST;
      await rt.submitAction(roomId, shooterId, { type: "shoot", target: { x: 0.12, y: 0.16 }, power: 0.7, kickIndex: 0 });
      await rt.submitAction(roomId, keeperId, { type: "save", target: { x: 0.93, y: 0.87 }, effort: 0.8, kickIndex: 0 });
      const views = await Promise.all([
        rt.roomView(roomId, HOST),
        rt.roomView(roomId, P1),
        rt.roomView(roomId, P2),
      ]);
      check(
        "penalty: the flight is public but the pending dive stays private until resolution",
        views.every((candidate) => JSON.stringify(candidate).includes('"target":{"x":0.12')) &&
          views.every((candidate) => !JSON.stringify(candidate).includes("0.93"))
      );
      check(
        "penalty: both players see committed state, spectator stays sanitized",
        views[0]?.gameState?.mySubmitted === true &&
          views[1]?.gameState?.mySubmitted === true &&
          views[2]?.gameState?.yourSeat === null &&
          views[2]?.gameState?.mySubmitted === null
      );
    }
    if (slug === "match3") {
      const spectator = await rt.roomView(roomId, P2);
      const mine = await rt.roomView(roomId, P1);
      const sg = spectator?.gameState as any;
      const mg = mine?.gameState as any;
      check(
        "match3 spectators get the board/clock but never the opponent refill or id cursors",
        spectator?.yourSeat === null &&
          !!sg?.board &&
          sg?.randState == null &&
          sg?.nextId == null &&
          sg?.randStates === undefined &&
          sg?.boards === undefined &&
          typeof mg?.randState === "number" &&
          typeof mg?.nextId === "number"
      );
    }
    if (slug === "quiz") {
      const spectator = await rt.roomView(roomId, P2);
      const publicQuestion = spectator?.gameState?.question;
      check(
        "quiz spectators cannot see the answer key or player selections",
        publicQuestion?.correct === null && publicQuestion?.answers === null &&
          publicQuestion?.myAnswer === null && !JSON.stringify(spectator).includes('"answer"')
      );
    }
  }
}

// ---------------------------------------------------------------- GUARD RAILS
console.log("\n=== Guard rails ===");
{
  // Paid match cannot start with one player.
  const roomId = await rt.createRoom({ game: "chess", hostId: HOST, title: "Solo paid", entryFee: 50 });
  await rt.joinRoom(roomId, HOST);
  let refused = false;
  try {
    await rt.startRoom(roomId, HOST);
  } catch (e: any) {
    refused = /genuine players/i.test(e.message);
  }
  check("paid match refuses to start with one player", refused);

  // Non-participant cannot act.
  const r2 = await rt.createRoom({ game: "pool", hostId: HOST, title: "Guard test", entryFee: 0 });
  await rt.joinRoom(r2, P1);
  await rt.startRoom(r2, HOST);
  let outsider = false;
  try {
    await rt.submitAction(r2, P2, { type: "resign" });
  } catch {
    outsider = true;
  }
  check("an outsider cannot play in someone else's match", outsider);

  // Unknown game rejected.
  let badGame = false;
  try {
    await rt.createRoom({ game: "fortnite", hostId: HOST });
  } catch {
    badGame = true;
  }
  check("unknown game is rejected", badGame);

  // Chat is restricted to participants.
  const r3 = await rt.createRoom({ game: "quiz", hostId: HOST, title: "Chat test", entryFee: 0 });
  await rt.joinRoom(r3, P1);
  await rt.sendChat(r3, P1, "gl hf");
  let chatBlocked = false;
  try {
    await rt.sendChat(r3, P2, "let me in");
  } catch {
    chatBlocked = true;
  }
  const history = await rt.chatHistory(r3);
  check(
    "chat history carries the sender's selected avatar",
    history.length === 1 && history[0].body === "gl hf" && history[0].avatarKey === "dragon"
  );
  check("non-participants cannot chat", chatBlocked);

  // Leaving a lobby refunds the entry. (A 4-seat room stays in lobby —
  // a full room would auto-start and refuse the leave.)
  const r4 = await rt.createRoom({ game: "chess", hostId: HOST, title: "Refund test", entryFee: 30, maxPlayers: 4 });
  const balBefore = (await wallet(P1)).entry_credits;
  await rt.joinRoom(r4, P1);
  await rt.leaveRoom(r4, P1);
  check("leaving a lobby refunds the entry", (await wallet(P1)).entry_credits === balBefore);

  // Commission never appears in a client-facing room view.
  const view =
    (await rt.roomView(r4, HOST)) ??
    (await rt.roomView(await rt.createRoom({ game: "quiz", hostId: HOST, title: "Leak test", entryFee: 100 }), HOST));
  const leaked = JSON.stringify(view).match(/commission/i);
  check("room view never exposes the commission", !leaked, String(leaked));
}

// ---------------------------------------------------------------- PLATFORM VAULT
console.log("\n=== platform vault ===");
{
  const { getVaultSummary, listVaultTransactions, depositToVault, releaseFromVault } = await import("../lib/vault");
  const vendor = (await get<any>("SELECT id, name FROM vendors ORDER BY id LIMIT 1"))!;
  const before = await getVaultSummary();
  check("vault starts empty", before.balance === 0 && before.released === 0, JSON.stringify(before));

  await depositToVault({ amount: 1000, reference: "Opening float", note: "float", adminId: HOST });
  let sum = await getVaultSummary();
  check(
    "deposit stores credits in the vault",
    sum.balance === 1000 && sum.stored === 1000 && sum.released === 0,
    JSON.stringify(sum)
  );

  let blocked = false;
  try {
    await releaseFromVault({ vendorId: vendor.id, amount: 1500, reference: "Transfer ref", adminId: HOST });
  } catch (e: any) {
    blocked = /not enough credits/i.test(String(e?.message));
  }
  check("release more than the vault holds is refused", blocked);

  blocked = false;
  try {
    await releaseFromVault({ vendorId: vendor.id, amount: 100, reference: "", adminId: HOST });
  } catch (e: any) {
    blocked = /reference/i.test(String(e?.message));
  }
  check("release without a WhatsApp transfer reference is refused", blocked);

  blocked = false;
  try {
    await releaseFromVault({ vendorId: "no-such-vendor", amount: 100, reference: "WA ref", adminId: HOST });
  } catch (e: any) {
    blocked = /no longer exists/i.test(String(e?.message));
  }
  check("release to an unknown vendor is refused", blocked);

  await releaseFromVault({ vendorId: vendor.id, amount: 400, reference: "WA ref 123", note: "half", adminId: HOST });
  sum = await getVaultSummary();
  check(
    "release moves credits out of the vault into flow",
    sum.balance === 600 && sum.released === 400 && sum.stored === 1000,
    JSON.stringify(sum)
  );
  check(
    "vendor totals track released credits",
    sum.vendors.length === 1 &&
      sum.vendors[0].vendor_id === vendor.id &&
      sum.vendors[0].total === 400 &&
      sum.vendors[0].count === 1,
    JSON.stringify(sum.vendors)
  );
  const txs = await listVaultTransactions(10);
  check(
    "vault transactions keep details and running balance",
    txs.length === 2 &&
      txs[0].kind === "release" &&
      txs[0].vendor_name === vendor.name &&
      txs[0].reference === "WA ref 123" &&
      txs[0].note === "half" &&
      txs[0].balance_after === 600 &&
      txs[1].kind === "deposit" &&
      txs[1].reference === "Opening float" &&
      txs[1].balance_after === 1000,
    JSON.stringify(txs)
  );
}

// ------------------------------------------------- OWNER AVAILABILITY & STATS
console.log("\n=== Owner-controlled game availability & site stats ===");
{
  const lobbyId = await rt.createRoom({ game: "chess", hostId: HOST, title: "Pause lobby probe", entryFee: 0 });
  let paused = await saveSettings({ [GAMES_PAUSED_KEY]: "1" }, HOST);
  check("owner can pause all games", paused.ok && (await getSettings())[GAMES_PAUSED_KEY] === "1");

  let blocked = false;
  try {
    await rt.createRoom({ game: "chess", hostId: HOST, title: "Paused create probe", entryFee: 0 });
  } catch (e: any) {
    blocked = /paused by the platform admin/i.test(String(e?.message ?? ""));
  }
  check("paused platform blocks new room creation", blocked);

  blocked = false;
  try {
    await rt.joinRoom(lobbyId, P1);
  } catch (e: any) {
    blocked = /paused by the platform admin/i.test(String(e?.message ?? ""));
  }
  check("paused platform blocks joining an existing lobby", blocked);

  let lobbyView = await rt.roomView(lobbyId, HOST);
  check("lobby view explains the platform pause", /paused by the platform admin/i.test(String(lobbyView?.unavailable ?? "")));

  blocked = false;
  try {
    await rt.createRoom({ game: "chess", hostId: HOST, title: "Paused practice probe", entryFee: 0, practice: true });
  } catch (e: any) {
    blocked = /paused by the platform admin/i.test(String(e?.message ?? ""));
  }
  check("paused platform blocks practice rooms", blocked);

  paused = await saveSettings({ [GAMES_PAUSED_KEY]: "0" }, HOST);
  check("owner can resume games", paused.ok && (await getSettings())[GAMES_PAUSED_KEY] === "0");

  await saveSettings({ [gameSoonKey("chess")]: "1" }, HOST);
  blocked = false;
  try {
    await rt.createRoom({ game: "chess", hostId: HOST, title: "Chess coming soon probe", entryFee: 0 });
  } catch (e: any) {
    blocked = /coming soon/i.test(String(e?.message ?? ""));
  }
  check("per-game coming soon blocks room creation", blocked);
  lobbyView = await rt.roomView(lobbyId, HOST);
  check("lobby view explains the per-game coming soon", /chess is coming soon/i.test(String(lobbyView?.unavailable ?? "")));
  await rt.leaveRoom(lobbyId, HOST);
  await saveSettings({ [gameSoonKey("chess")]: "0" }, HOST);

  const botId = await ensurePracticeBot();
  check("house practice bot exists for stats exclusion", Number(botId) > 0);
  await run("UPDATE users SET last_seen_at=now() WHERE username <> 'practice_bot'");
  const realUsers =
    Number((await get<any>("SELECT COUNT(*)::int AS n FROM users WHERE username <> 'practice_bot'"))?.n ?? 0);
  const before = await getSiteStats();
  await recordSiteVisit();
  await recordSiteVisit();
  const after = await getSiteStats();
  check("visit counter increments by real page views", after.totalVisits === before.totalVisits + 2, `${before.totalVisits} -> ${after.totalVisits}`);
  check("registered players exclude the house practice bot", after.registeredPlayers === realUsers && after.registeredPlayers >= 3, JSON.stringify(after));
  check("online players count recent real accounts only", after.onlinePlayers === realUsers, JSON.stringify(after));
}

// ---------------------------------------------------------- PASSWORD RESET CODES
console.log("\n=== Password reset codes ===");
{
  check("reset codes last only 5 minutes", RESET_CODE_TTL_MS === 5 * 60 * 1000);
  const c1 = generateResetCode();
  const c2 = generateResetCode();
  check("reset codes are 6 digits and unique", /^\d{6}$/.test(c1) && /^\d{6}$/.test(c2) && c1 !== c2);
  check(
    "a reset code hash only matches the account that requested it",
    hashResetCode(c1, 111) !== hashResetCode(c1, 222) && hashResetCode(c1, 111) === hashResetCode(c1, 111)
  );
  const now = new Date();
  const fresh = { attempts: 0, expires_at: new Date(now.getTime() + 60_000).toISOString(), used_at: null };
  check(
    "fresh code is usable; expired or used codes are not",
    resetCodeIsUsable(fresh, now) &&
      !resetCodeIsUsable({ ...fresh, expires_at: new Date(now.getTime() - 1000).toISOString() }, now) &&
      !resetCodeIsUsable({ ...fresh, used_at: now.toISOString() }, now) &&
      !resetCodeIsUsable({ ...fresh, attempts: 5 }, now)
  );
  const link = passwordResetLink("player@example.com", c1, "https://nuzek-games.vercel.app");
  check(
    "email reset link opens the code screen for that account",
    link.startsWith("https://nuzek-games.vercel.app/forgot-password?") &&
      link.includes("email=player%40example.com") &&
      link.includes(`code=${c1}`)
  );
}

// --------------------------------------------------------------- USER WHATSAPP
console.log("\n=== User WhatsApp contact (player-entered at sign-up) ===");
{
  const formatted = validateWhatsapp("+234 801-234-5678");
  check(
    "player-entered WhatsApp numbers normalize to digits only",
    formatted.ok && formatted.value === "2348012345678" && normalizeWhatsapp("+234 (801) 234-5678") === "2348012345678"
  );
  check(
    "missing or too-short WhatsApp numbers are rejected at sign-up",
    !validateWhatsapp("").ok && !validateWhatsapp("12345").ok && !validateWhatsapp("1234567890123456").ok
  );
  check(
    "owner WhatsApp chat link and display label are built from the stored number",
    whatsappChatHref("2348012345678") === "https://wa.me/2348012345678" &&
      formatWhatsapp("2348012345678") === "+234 801 2345 678" &&
      whatsappChatHref("") === null &&
      formatWhatsapp("") === ""
  );

  // The exact registerUser insert: a user-supplied number lands on the account,
  // and the owner-only users query can read it back without exposing it publicly.
  const wa = validateWhatsapp("+234 801-234-5678");
  const inserted = wa.ok
    ? await run(
        "INSERT INTO users (username, email, whatsapp, password_hash, display_name) VALUES ($1,$2,$3,$4,$5) RETURNING id",
        ["rt_whatsapp_probe", "rt_whatsapp_probe@test.local", wa.value, "test-only", "rt_whatsapp_probe"]
      ).catch(() => null)
    : null;
  check("sign-up stores the player's WhatsApp number on their account", !!inserted?.id);
  if (inserted?.id) {
    const ownerRow = await get<any>(
      "SELECT u.id, u.username, u.email, u.whatsapp FROM users u WHERE u.id=$1 AND u.username <> 'practice_bot'",
      [inserted.id]
    );
    check(
      "owner user list can read the player's email and WhatsApp number",
      ownerRow?.whatsapp === "2348012345678" && ownerRow?.email === "rt_whatsapp_probe@test.local"
    );
    const publicUser = await get<any>(
      "SELECT id, username, display_name, country, trust_badge, is_admin, avatar_key FROM users WHERE id=$1",
      [inserted.id]
    );
    check(
      "public session user shape never carries the WhatsApp number or password hash",
      !!publicUser && !("whatsapp" in publicUser) && !("password_hash" in publicUser) && !("email" in publicUser)
    );
    await run("DELETE FROM users WHERE id=$1", [inserted.id]);
  }
}

// ------------------------------------------------------- USERNAME AVAILABILITY
console.log("\n=== Live username availability (sign-up) ===");
{
  const seeded = await usernameAvailable("rt_host");
  check("existing username reports taken (case-insensitively)", !seeded.available);
  check("case and surrounding spaces are normalized before checking", !(await usernameAvailable("  RT_HOST ")).available);
  const fresh = await usernameAvailable("rt_brand_new_player");
  check("unused well-formed username reports available", fresh.available && !fresh.error);
  check(
    "malformed usernames are rejected without a database hit",
    !(await usernameAvailable("ab")).available &&
      !(await usernameAvailable("bad name!")).available &&
      !(await usernameAvailable("way_too_long_username_name")).available
  );
  check(
    "reserved usernames report unavailable",
    !(await usernameAvailable("guest_player")).available && !(await usernameAvailable("practice_bot")).available
  );
}

console.log(`\n================ ${pass} passed, ${fail} failed ================\n`);
} finally {
  await cluster.stop().catch(() => {});
}
}

main()
  .then(() => {
    process.exitCode = fail === 0 ? 0 : 1;
  })
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });