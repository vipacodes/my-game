/**
 * End-to-end runtime verification against the configured database (prod Supabase).
 *
 * For each first-party game: create a free room, seat two real users, start it,
 * apply a REAL legal action through the runtime, and assert the persisted state
 * changed. Test rooms are deleted afterwards. Finally, four open lobbies are
 * left behind (one per game) so the owner can join and playtest from the UI.
 *
 * Run:  set -a; source .env.local; set +a; npx tsx scripts/e2e-rooms.ts
 */
import { createRoom, joinRoom, startRoom, submitAction, roomView, getRoom, rematchRoom, undoRoom } from "../lib/gameRuntime";
import { get, all, run } from "../lib/db";
import { getGame } from "../lib/games";
import { legalMoves } from "../lib/games/chess";
import { ensurePracticeBot, botStep, roomDifficulty } from "../lib/practiceBot";
import {
  levelsOverview,
  startLevel,
  moveLevel,
  hammerLevel,
  extraMovesLevel,
  abandonLevel,
  levelScores,
} from "../lib/levelRuntime";
import { createAttempt, tryMove, type LevelDef } from "../lib/games/match3levels";

let failures = 0;
function check(name: string, ok: boolean, extra = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? ` — ${extra}` : ""}`);
  if (!ok) failures++;
}

async function userIdOf(username: string): Promise<number> {
  const r = await get<any>("SELECT id FROM users WHERE username=$1", [username]);
  if (!r) throw new Error(`No user ${username}`);
  return Number(r.id);
}

async function rawState(roomId: number): Promise<any> {
  const room = await getRoom(roomId);
  return JSON.parse(room!.game_state_json || "{}");
}

/** Brute-force a legal chess move for the side-to-move on an in-memory copy. */
function findChessMove(state: any): { from: number; to: number } | null {
  const chess = getGame("chess");
  const white = state.turn === "w";
  const fromRows = white ? [6] : [1];
  const toRows = white ? [4, 5, 3, 2, 0, 1] : [3, 2, 4, 5, 6, 7];
  for (const r of fromRows)
    for (let c = 0; c < 8; c++)
      for (const r2 of toRows) {
        const probe = JSON.parse(JSON.stringify(state));
        try {
          chess.action(probe, state.whiteSeat === 0 ? (white ? 0 : 1) : white ? 1 : 0, { userId: 0, name: "t", seat: 0 as any }, { from: r * 8 + c, to: r2 * 8 + c });
          if (JSON.stringify(probe.board) !== JSON.stringify(state.board)) return { from: r * 8 + c, to: r2 * 8 + c };
        } catch {
          /* illegal */
        }
      }
  return null;
}

/** Brute-force a legal match-3 swap for seat 0 on an in-memory copy. */
function findMatch3Swap(state: any): { from: [number, number]; to: [number, number] } | null {
  const m3 = getGame("match3");
  outer: for (let r = 0; r < 8; r++)
    for (let c = 0; c < 8; c++)
      for (const [dr, dc] of [[0, 1], [1, 0]] as const) {
        const r2 = r + dr, c2 = c + dc;
        if (r2 > 7 || c2 > 7) continue;
        const probe = JSON.parse(JSON.stringify(state));
        try {
          m3.action(probe, 0, { userId: 0, name: "t", seat: 0 as any }, { from: [r, c], to: [r2, c2] }, Date.now());
          if (JSON.stringify(probe.boards[0]) !== JSON.stringify(state.boards[0])) return { from: [r, c], to: [r2, c2] };
        } catch {
          /* not a matching swap */
        }
      }
  return null;
}

async function userIdInRoom(roomId: number, seat: number): Promise<number> {
  const r = await get<any>("SELECT user_id FROM game_room_players WHERE room_id=$1 AND seat=$2", [roomId, seat]);
  if (!r) throw new Error(`No player in seat ${seat}`);
  return Number(r.user_id);
}

async function cleanupRoom(roomId: number) {
  await run("DELETE FROM game_chat WHERE room_id=$1", [roomId]);
  await run("DELETE FROM game_room_players WHERE room_id=$1", [roomId]);
  await run("DELETE FROM game_rooms WHERE id=$1", [roomId]);
}

async function exerciseGame(slug: string, adminId: number, otherId: number) {
  console.log(`\n=== ${slug} ===`);
  const roomId = await createRoom({ game: slug, hostId: adminId, title: `E2E ${slug} probe`, entryFee: 0 });
  await joinRoom(roomId, otherId);
  await startRoom(roomId, adminId);

  const view = await roomView(roomId, otherId);
  check(`${slug}: room started`, view?.state === "playing");
  check(`${slug}: seat assigned to joiner`, view?.yourSeat === 1);
  check(`${slug}: board state delivered`, !!view?.gameState);

  const before = JSON.stringify(await rawState(roomId));

  if (slug === "chess") {
    const st = await rawState(roomId);
    const mv = findChessMove(st);
    check("chess: legal move found", !!mv);
    if (mv) {
      const seat = st.turn === "w" ? st.whiteSeat : (1 - st.whiteSeat) as 0 | 1;
      const uid = await userIdInRoom(roomId, seat);
      await submitAction(roomId, uid, mv);
      const after = JSON.stringify(await rawState(roomId));
      check("chess: move persisted", after !== before);
    }
  } else if (slug === "match3") {
    const st = await rawState(roomId);
    const sw = findMatch3Swap(st);
    check("match3: legal swap found", !!sw);
    if (sw) {
      await submitAction(roomId, adminId, sw);
      const after = JSON.stringify(await rawState(roomId));
      check("match3: swap persisted", after !== before);
    }
  } else if (slug === "quiz") {
    const st = await rawState(roomId);
    const slot = st?.slots?.[0];
    const answer = slot?.q?.answer;
    check(
      "quiz: bank loaded from DB, round has two slots",
      !!answer && !!st?.slots?.[1]?.q,
      `prompt: ${slot?.q?.prompt ?? "?"}`
    );
    if (answer) {
      await submitAction(roomId, adminId, { slot: 0, text: String(answer) });
      const st2 = await rawState(roomId);
      check("quiz: correct answer scored for seat 0", st2?.slots?.[0]?.resolvedBy === 0, JSON.stringify(st2?.scores));
    }
  } else if (slug === "pool") {
    const st = await rawState(roomId);
    const seat = Number(st?.turn ?? 0);
    const uid = await userIdInRoom(roomId, seat);
    await submitAction(roomId, uid, { type: "shoot", angle: 27, power: 0.8, spin: 0 });
    const after = JSON.stringify(await rawState(roomId));
    check("pool: break shot persisted", after !== before);
  } else if (slug === "penalty") {
    const v0 = await roomView(roomId, adminId);
    const adminShoots = v0?.gameState?.myRole === "shooter";
    const firstSeat = v0?.gameState?.firstKickSeat;
    check(
      "penalty: coin toss decides who kicks first",
      firstSeat === 0 ? adminShoots : !adminShoots,
      `firstKickSeat=${firstSeat} adminShoots=${adminShoots}`
    );
    // Shooter plays bottom-centre at 90%; keeper dives top-centre (adjacent)
    // -> the 90% power beats the adjacent dive: GOAL.
    const shooterId = adminShoots ? adminId : otherId;
    const keeperId = adminShoots ? otherId : adminId;
    await submitAction(roomId, shooterId, { zone: 4, power: 0.9 });
    check("penalty: pick locked, waiting for keeper", (await rawState(roomId)).keeperPick === null);
    await submitAction(roomId, keeperId, { dive: 1 });
    const st = await rawState(roomId);
    const scoringSeat = adminShoots ? 0 : 1;
    check(
      "penalty: kick resolved as goal",
      st?.kicks?.[0]?.outcome === "goal" && st?.scores?.[scoringSeat] === 1,
      JSON.stringify(st?.kicks?.[0] ?? {})
    );
    const v1 = await roomView(roomId, otherId);
    check("penalty: roles swap on kick 2", v1?.gameState?.myRole === (adminShoots ? "shooter" : "keeper"));
  }

  // Illegal action must be rejected without corrupting state.
  // (Quiz: empty text is a legal buzz-in scored wrong by design, so the probe
  //  here is a double answer in the same round, which the engine must reject.)
  let rejected = false;
  try {
    if (slug === "chess") await submitAction(roomId, adminId, { from: 0, to: 7 });
    if (slug === "pool") await submitAction(roomId, adminId, { type: "shoot", angle: 0, power: 99 });
    if (slug === "quiz") await submitAction(roomId, adminId, { text: "x" });
    if (slug === "match3") await submitAction(roomId, await userIdInRoom(roomId, 1), { from: [7, 7], to: [0, 0] });
    if (slug === "penalty") await submitAction(roomId, adminId, { zone: 9, power: 0.9 });
  } catch {
    rejected = true;
  }
  check(`${slug}: illegal action rejected`, rejected);

  await cleanupRoom(roomId);
  const gone = await getRoom(roomId);
  check(`${slug}: test room cleaned up`, gone === null);
}

/** Paid 60/40 match: verify ranked settlement lands in the right wallets, then restore. */
async function paidSplitTest(adminId: number, otherId: number) {
  console.log("\n=== paid split settlement (entry 10 each, 60/40) ===");
  const wallet = async (uid: number) =>
    (await get<any>("SELECT entry_credits, pending_credits FROM wallets WHERE user_id=$1", [uid]))!;
  const a0 = await wallet(adminId);
  const b0 = await wallet(otherId);

  const roomId = await createRoom({
    game: "pool",
    hostId: adminId,
    title: "E2E split probe",
    entryFee: 10,
    prizeStructure: [
      { place: 1, pct: 60 },
      { place: 2, pct: 40 },
    ],
  });
  await joinRoom(roomId, otherId);
  await startRoom(roomId, adminId);
  // Runner-up resigns -> host wins. Gross 20, commission 4, pool 16 -> 9 / 6, remainder 1.
  await submitAction(roomId, otherId, { type: "resign" });

  const room = await getRoom(roomId);
  check("split: room finished", room?.state === "finished");
  check("split: winner recorded", Number(room?.winner_user_id) === adminId);

  const a1 = await wallet(adminId);
  const b1 = await wallet(otherId);
  check("split: both entries debited 10", a0.entry_credits - a1.entry_credits === 10 && b0.entry_credits - b1.entry_credits === 10);
  check("split: winner pending +9 (60% of 16)", a1.pending_credits - a0.pending_credits === 9, `delta ${a1.pending_credits - a0.pending_credits}`);
  check("split: runner-up pending +6 (40% of 16)", b1.pending_credits - b0.pending_credits === 6, `delta ${b1.pending_credits - b0.pending_credits}`);

  // Restore balances and remove every trace of the probe.
  await run("UPDATE wallets SET entry_credits = entry_credits + 10, pending_credits = pending_credits - 9 WHERE user_id=$1", [adminId]);
  await run("UPDATE wallets SET entry_credits = entry_credits + 10, pending_credits = pending_credits - 6 WHERE user_id=$1", [otherId]);
  await run("DELETE FROM ledger_entries WHERE reference = $1 OR reference LIKE $2", [`room-prize-${roomId}`, `room-${roomId}-%`]);
  await run("DELETE FROM notifications WHERE body LIKE $1", ["%E2E split probe%"]);
  await cleanupRoom(roomId);
  check("split: probe cleaned up", (await getRoom(roomId)) === null);
}

/** Practice sessions for EVERY game: the house bot must participate legally. */
async function practiceAllGamesTest(adminId: number) {
  console.log("\n=== practice bots (all games) ===");
  const botId = await ensurePracticeBot();
  for (const slug of ["chess", "match3", "quiz", "pool", "penalty"]) {
    const roomId = await createRoom({
      game: slug,
      hostId: adminId,
      title: `E2E practice ${slug}`,
      entryFee: 0,
      practice: true,
    });
    await joinRoom(roomId, botId);
    await startRoom(roomId, adminId);
    await roomView(roomId, adminId); // ticks (starts the first quiz round)

    const room = await getRoom(roomId);
    check(`practice/${slug}: room flagged`, Number(room?.is_practice) === 1);

    const botSeatRow = await get<any>("SELECT seat FROM game_room_players WHERE room_id=$1 AND user_id=$2", [roomId, botId]);
    const botSeat = Number(botSeatRow?.seat);
    const adminSeatRow = await get<any>("SELECT seat FROM game_room_players WHERE room_id=$1 AND user_id=$2", [roomId, adminId]);
    const adminSeat = Number(adminSeatRow?.seat);
    const before = JSON.stringify(await rawState(roomId));

    let progressed = false;
    for (let i = 0; i < 16 && !progressed; i++) {
      const st = await rawState(roomId);
      if (slug === "chess") {
        const moverSeat = st.turn === "w" ? Number(st.whiteSeat) : (1 - Number(st.whiteSeat)) as number;
        if (moverSeat === botSeat) await botStep(roomId, true);
        else {
          const mv = legalMoves(st);
          if (mv.length) await submitAction(roomId, adminId, { from: mv[0].from, to: mv[0].to });
        }
      } else if (slug === "match3") {
        await botStep(roomId, true);
      } else if (slug === "quiz") {
        await botStep(roomId, true);
        await roomView(roomId, adminId);
      } else if (slug === "pool") {
        if (Number(st.turn) === botSeat) await botStep(roomId, true);
        else {
          try {
            await submitAction(roomId, adminId, { type: "shoot", angle: Math.random() * 360, power: 0.7, spin: 0 });
          } catch {
            /* occasional illegal random shot is fine */
          }
        }
      } else if (slug === "penalty") {
        const shooter = (st.round % 2 + (st.firstKickSeat === 1 ? 1 : 0)) % 2;
        if (adminSeat === shooter) {
          if (!st.shooterPick) await submitAction(roomId, adminId, { zone: st.round % 6, power: 0.7 });
        } else if (!st.keeperPick) {
          await submitAction(roomId, adminId, { dive: (st.round + 2) % 6 });
        }
        await botStep(roomId, true);
      }
      progressed = JSON.stringify(await rawState(roomId)) !== before;
    }
    check(`practice/${slug}: bot participated`, progressed);

    await run("DELETE FROM notifications WHERE body LIKE $1", [`%E2E practice ${slug}%`]);
    await cleanupRoom(roomId);
  }
}

/** Practice chess: the undo API must rewind moves (and the bot's replies). */
async function undoTest(adminId: number) {
  console.log("\n=== practice chess undo ===");
  const botId = await ensurePracticeBot();
  const roomId = await createRoom({
    game: "chess",
    hostId: adminId,
    title: "E2E undo probe",
    entryFee: 0,
    practice: true,
  });
  try {
    await joinRoom(roomId, botId);
    await startRoom(roomId, adminId);
    const adminSeatRow = await get<any>("SELECT seat FROM game_room_players WHERE room_id=$1 AND user_id=$2", [roomId, adminId]);
    const adminSeat = Number(adminSeatRow!.seat);

    // If the bot drew White it moves first; let it, so the admin always answers.
    let st = await rawState(roomId);
    for (let i = 0; i < 6; i++) {
      const moverSeat = st.turn === "w" ? Number(st.whiteSeat) : (1 - Number(st.whiteSeat)) as number;
      if (moverSeat === adminSeat) break;
      await botStep(roomId, true);
      st = await rawState(roomId);
    }
    check("undo: it is the admin's turn", st.turn === (adminSeat === Number(st.whiteSeat) ? "w" : "b"));

    // Admin plays a legal move, then the bot answers.
    const mv = legalMoves(st)[0];
    check("undo: a legal move exists", !!mv);
    await submitAction(roomId, adminId, { from: mv!.from, to: mv!.to });
    await botStep(roomId, true);
    st = await rawState(roomId);
    check("undo: bot replied (2+ moves on the board)", st.moves.length >= 2, `moves=${st.moves.length}`);
    check("undo: snapshots recorded in state", (st.undoStack?.length ?? 0) >= 2, `stack=${st.undoStack?.length}`);

    const view = await roomView(roomId, adminId);
    check("undo: view exposes undoCount", typeof view?.gameState?.undoCount === "number", String(view?.gameState?.undoCount));

    // First press: rewinds the admin's move AND the bot's reply - back on the admin's turn.
    const beforeFirst = st.moves.length;
    await undoRoom(roomId, adminId);
    st = await rawState(roomId);
    check("undo: first press rewound moves", st.moves.length < beforeFirst, `${beforeFirst} -> ${st.moves.length}`);
    check("undo: back on the admin's turn", st.turn === (adminSeat === Number(st.whiteSeat) ? "w" : "b"));
    check("undo: seq bumped", (st.undoSeq ?? 0) >= 1, `seq=${st.undoSeq}`);

    // Repeated presses keep stepping back until nothing is left.
    let presses = 1;
    let lastMoves = st.moves.length;
    let threw = "";
    for (;;) {
      try {
        await undoRoom(roomId, adminId);
      } catch (e: any) {
        threw = e.message;
        break;
      }
      presses++;
      const s2 = await rawState(roomId);
      check(`undo: press ${presses} rewound further`, s2.moves.length < lastMoves, `${lastMoves} -> ${s2.moves.length}`);
      lastMoves = s2.moves.length;
      if (presses > 6) break;
    }
    check("undo: eventually reports nothing to undo", /No moves to undo/.test(threw), threw);
    const final = await rawState(roomId);
    check("undo: opening position restored", final.moves.length === 0 && final.turn === "w" && lastMoves === 0);

    // Hosted (non-practice) rooms must refuse undo outright.
    const hostedId = await createRoom({ game: "chess", hostId: adminId, title: "E2E undo hosted probe", entryFee: 0 });
    try {
      await joinRoom(hostedId, botId);
      await startRoom(hostedId, adminId);
      let threw2 = "";
      try {
        await undoRoom(hostedId, adminId);
      } catch (e: any) {
        threw2 = e.message;
      }
      check("undo: hosted rooms refuse undo", /practice/i.test(threw2), threw2);
    } finally {
      await cleanupRoom(hostedId);
    }
  } finally {
    await cleanupRoom(roomId);
  }
}

/** Rematch voting: both players must agree inside the 10s window. */
async function rematchTest(adminId: number, otherId: number) {
  console.log("\n=== rematch ===");
  const roomId = await createRoom({ game: "penalty", hostId: adminId, title: `E2E rematch probe`, entryFee: 0 });
  await joinRoom(roomId, otherId);
  await startRoom(roomId, adminId);
  await run("UPDATE game_rooms SET state='finished', finished_at=now() WHERE id=$1", [roomId]);

  await rematchRoom(roomId, adminId);
  const r1 = await getRoom(roomId);
  check(
    "rematch: first vote recorded, match stays finished",
    r1?.state === "finished" && !!(r1 as any)?.rematch_votes
  );

  // A stale lone vote (older than the window) must not let the other player restart instantly.
  const stale = Date.now() - 15_000;
  await run("UPDATE game_rooms SET rematch_votes=$1 WHERE id=$2", [JSON.stringify({ [adminId]: stale }), roomId]);
  await rematchRoom(roomId, otherId);
  const r2 = await getRoom(roomId);
  check("rematch: votes older than 10s do not restart", r2?.state === "finished");

  // Fresh double vote inside the window restarts the match immediately.
  await run("UPDATE game_rooms SET rematch_votes=NULL WHERE id=$1", [roomId]);
  await rematchRoom(roomId, adminId);
  await rematchRoom(roomId, otherId);
  const r3 = await getRoom(roomId);
  check(
    "rematch: both votes restart the match",
    r3?.state === "playing" && !(r3 as any)?.rematch_votes && !!r3?.game_state_json
  );
  check("rematch: prize structure cleared (no double settlement)", r3?.prize_structure === "[]");

  await cleanupRoom(roomId);
  await run("DELETE FROM notifications WHERE body LIKE $1", ["%E2E rematch%"]);
}

/** Hard-level practice rooms: exercises the bot's material search and pool aim. */
async function practiceHardTest(adminId: number) {
  console.log("\n=== practice hard levels ===");
  const botId = await ensurePracticeBot();
  for (const slug of ["chess", "pool"]) {
    const roomId = await createRoom({
      game: slug,
      hostId: adminId,
      title: `E2E practice hard ${slug}`,
      entryFee: 0,
      practice: true,
      config: { difficulty: "hard" },
    });
    await joinRoom(roomId, botId);
    await startRoom(roomId, adminId);
    await roomView(roomId, adminId); // ticks (seats the first quiz round, etc.)

    const room = await getRoom(roomId);
    check(`practice/${slug}: hard difficulty stored`, roomDifficulty(room as any) === "hard");

    const botSeatRow = await get<any>(
      "SELECT seat FROM game_room_players WHERE room_id=$1 AND user_id=$2",
      [roomId, botId]
    );
    const botSeat = Number(botSeatRow?.seat);
    const before = JSON.stringify(await rawState(roomId));

    let progressed = false;
    for (let i = 0; i < 12 && !progressed; i++) {
      const st = await rawState(roomId);
      if (slug === "chess") {
        const moverSeat = st.turn === "w" ? Number(st.whiteSeat) : (1 - Number(st.whiteSeat)) as number;
        if (moverSeat === botSeat) await botStep(roomId, true);
        else {
          const mv = legalMoves(st);
          if (mv.length) await submitAction(roomId, adminId, { from: mv[0].from, to: mv[0].to });
        }
      } else {
        if (Number(st.turn) === botSeat) await botStep(roomId, true);
        else {
          try {
            await submitAction(roomId, adminId, { type: "shoot", angle: Math.random() * 360, power: 0.7, spin: 0 });
          } catch {
            /* occasional illegal random shot is fine */
          }
        }
      }
      progressed = JSON.stringify(await rawState(roomId)) !== before;
    }
    check(`practice/${slug}: hard bot moved`, progressed);

    await run("DELETE FROM notifications WHERE body LIKE $1", [`%E2E practice hard ${slug}%`]);
    await cleanupRoom(roomId);
  }
}

async function main() {
  const adminId = await userIdOf("admin_kola");

/* ---------------------------------------------------------------- levels */

async function levelsTest() {
  console.log("\n=== gem rush adventure levels ===");
  const uname = `e2e_lvl_${Date.now() % 1000000}`;
  await run(
    "INSERT INTO users (username, display_name, password_hash, is_admin) VALUES ($1,$2,'',0)",
    [uname, uname]
  );
  const uid = Number((await get<any>("SELECT id FROM users WHERE username=$1", [uname]))!.id);

  try {
    // 1. Fresh overview
    const ov = await levelsOverview(uid);
    check("levels: 24 levels in catalogue", ov.levels.length === 24, String(ov.levels.length));
    check("levels: L1 unlocked, L2 locked", ov.levels[0].unlocked && !ov.levels[1].unlocked);
    check("levels: fresh economy 200 coins / 5 lives", ov.economy?.coins === 200 && ov.economy?.lives === 5);
    check("levels: no active attempt", ov.active === null);

    // 2. Start + determinism (same seed -> identical board)
    const a1 = await startLevel(uid, 1);
    check("levels: start spends a life", a1.economy.lives === 4, String(a1.economy.lives));
    check("levels: attempt has a board", Array.isArray(a1.view.board) && a1.view.board.length >= 7);
    const a2 = await startLevel(uid, 1);
    check("levels: restart spends another life", a2.economy.lives === 3);
    check(
      "levels: seeded board is deterministic",
      JSON.stringify(a1.view.board) === JSON.stringify(a2.view.board)
    );

    // 3. Pure-engine probe finds a legal move on the identical board
    const row = await get<any>("SELECT * FROM match3_levels WHERE id=1");
    const def: LevelDef = {
      id: row.id,
      title: row.title,
      chapter: row.chapter,
      seed: Number(row.seed),
      size: Number(row.size),
      colours: Number(row.colours),
      moves: Number(row.moves),
      goals: typeof row.goals === "string" ? JSON.parse(row.goals) : row.goals,
      crateCells: (typeof row.crate_cells === "string" ? JSON.parse(row.crate_cells) : row.crate_cells) ?? [],
      crateHp: Number(row.crate_hp),
      starScores: (typeof row.star_scores === "string" ? JSON.parse(row.star_scores) : row.star_scores) ?? [0, 0, 0],
      coinBase: Number(row.coin_base),
    };
    const probe = createAttempt(def);
    check("levels: probe board matches server attempt", JSON.stringify(probe.board) === JSON.stringify(a2.view.board));
    let mv: [[number, number], [number, number]] | null = null;
    outer: for (let r = 0; r < def.size; r++)
      for (let c = 0; c < def.size; c++)
        for (const [dr, dc] of [[0, 1], [1, 0]] as const) {
          const r2 = r + dr;
          const c2 = c + dc;
          if (r2 >= def.size || c2 >= def.size) continue;
          const clone = JSON.parse(JSON.stringify(probe)) as typeof probe;
          const out = tryMove(clone, [r, c], [r2, c2], 12345);
          if (!out.error && out.consumed) {
            mv = [[r, c], [r2, c2]];
            break outer;
          }
        }
    check("levels: legal move found", !!mv, mv ? JSON.stringify(mv) : "none");
    if (!mv) return;

    // 4. A real move through the runtime
    const before = a2.view;
    const mvRes = await moveLevel(uid, mv[0], mv[1]);
    check("levels: move scored", mvRes.view.score > (before.score ?? 0), `${before.score} -> ${mvRes.view.score}`);
    check("levels: move consumed", mvRes.view.movesLeft === before.movesLeft - 1);
    check("levels: fx stages recorded for replay", Array.isArray(mvRes.view.fx?.stages) && mvRes.view.fx.stages.length > 0);

    // 5. Hammer: costs coins, does not consume a move
    let gemCell: [number, number] | null = null;
    for (let r = 0; r < mvRes.view.board.length && !gemCell; r++)
      for (let c = 0; c < mvRes.view.board[r].length; c++)
        if (mvRes.view.board[r][c] && (mvRes.view.crates?.[r]?.[c] ?? 0) === 0) {
          gemCell = [r, c];
          break;
        }
    check("levels: hammer target found", !!gemCell);
    const hRes = await hammerLevel(uid, gemCell![0], gemCell![1]);
    check("levels: hammer cost 40 coins", hRes.economy.coins === mvRes.economy.coins - 40, String(hRes.economy.coins));
    check("levels: hammer did not consume a move", hRes.view.movesLeft === mvRes.view.movesLeft);
    let threw = "";
    try {
      await hammerLevel(uid, -1, 0);
    } catch (e: any) {
      threw = String(e?.message ?? e);
    }
    check("levels: off-board hammer rejected", /Off the board/.test(threw), threw);

    // 6. Extra moves: SQL-park movesLeft at 0, buy the booster once
    const att = await get<any>("SELECT state_json FROM match3_attempts WHERE user_id=$1", [uid]);
    const st = typeof att.state_json === "string" ? JSON.parse(att.state_json) : att.state_json;
    st.movesLeft = 0;
    st.result = null;
    await run("UPDATE match3_attempts SET state_json=$1 WHERE user_id=$2", [JSON.stringify(st), uid]);
    const xRes = await extraMovesLevel(uid);
    check("levels: extra moves cost 80 coins", xRes.economy.coins === hRes.economy.coins - 80, String(xRes.economy.coins));
    check("levels: +5 moves granted", xRes.view.movesLeft === 5, String(xRes.view.movesLeft));
    check("levels: extraUsed flag set", xRes.extraUsed === true);
    threw = "";
    try {
      await extraMovesLevel(uid);
    } catch (e: any) {
      threw = String(e?.message ?? e);
    }
    check("levels: second extra-moves refused", /already used/i.test(threw), threw);

    // 7. Abandon clears the attempt
    await abandonLevel(uid);
    const ov2 = await levelsOverview(uid);
    check("levels: abandon clears active attempt", ov2.active === null);

    // 8. Forced win: satisfy goals in SQL, then land the known move
    const st2raw = await (async () => {
      await startLevel(uid, 1);
      const a = await get<any>("SELECT state_json FROM match3_attempts WHERE user_id=$1", [uid]);
      return typeof a.state_json === "string" ? JSON.parse(a.state_json) : a.state_json;
    })();
    st2raw.score = Math.max(...def.goals.filter((g: any) => g.type === "score").map((g: any) => g.target), def.starScores[2]) + 100;
    st2raw.collected = (st2raw.collected ?? []).map(() => 999);
    st2raw.cratesLeft = 0;
    st2raw.movesLeft = 1;
    st2raw.result = null;
    await run("UPDATE match3_attempts SET state_json=$1 WHERE user_id=$2", [JSON.stringify(st2raw), uid]);
    const coinsBefore = (await levelsOverview(uid)).economy!.coins;
    const win = await moveLevel(uid, mv[0], mv[1]);
    check("levels: win detected", win.result?.won === true, JSON.stringify(win.result));
    check("levels: 3 stars at forced score", win.result?.stars === 3, String(win.result?.stars));
    const expectedCoins = def.coinBase + 3 * 15 + 50; // base + stars + first-clear bonus
    check("levels: win payout correct", win.finish?.coins === expectedCoins, `${win.finish?.coins} vs ${expectedCoins}`);
    check("levels: first clear flagged", win.finish?.firstClear === true);
    check("levels: coins landed", win.economy.coins === coinsBefore + expectedCoins, String(win.economy.coins));
    check("levels: attempt deleted on win", (await get<any>("SELECT 1 FROM match3_attempts WHERE user_id=$1", [uid])) === null);
    const prog = await get<any>("SELECT stars, wins FROM match3_progress WHERE user_id=$1 AND level_id=1", [uid]);
    check("levels: progress recorded", Number(prog?.stars) === 3 && Number(prog?.wins) === 1, JSON.stringify(prog));
    const board = await levelScores(1);
    check("levels: leaderboard row written", board.some((r: any) => r.name === uname), JSON.stringify(board.slice(0, 2)));

    // 9. Unlock chain + life gates
    const ov3 = await levelsOverview(uid);
    check("levels: L2 unlocked after win", ov3.levels[1].unlocked);
    await startLevel(uid, 2);
    threw = "";
    try {
      await startLevel(uid, 3);
    } catch (e: any) {
      threw = String(e?.message ?? e);
    }
    check("levels: L3 still locked", /Clear the previous level/.test(threw), threw);
    await run("UPDATE match3_economy SET lives=0 WHERE user_id=$1", [uid]);
    threw = "";
    try {
      await startLevel(uid, 1);
    } catch (e: any) {
      threw = String(e?.message ?? e);
    }
    check("levels: no-lives start refused", /No lives left/.test(threw), threw);
    threw = "";
    try {
      await startLevel(uid, 999);
    } catch (e: any) {
      threw = String(e?.message ?? e);
    }
    check("levels: unknown level rejected", /Level not found/.test(threw), threw);
  } finally {
    await run("DELETE FROM match3_attempts WHERE user_id=$1", [uid]);
    await run("DELETE FROM match3_progress WHERE user_id=$1", [uid]);
    await run("DELETE FROM match3_economy WHERE user_id=$1", [uid]);
    await run("DELETE FROM match3_scores WHERE user_id=$1", [uid]);
    await run("DELETE FROM notifications WHERE user_id=$1", [uid]);
    await run("DELETE FROM users WHERE id=$1", [uid]);
    const gone = await get<any>("SELECT 1 FROM users WHERE id=$1", [uid]);
    check("levels: test user cleaned up", gone === null);
  }
}

  const otherId = await userIdOf("tunde_pro");

  for (const slug of ["chess", "match3", "quiz", "pool", "penalty"]) {
    await exerciseGame(slug, adminId, otherId);
  }

  await paidSplitTest(adminId, otherId);
  await practiceAllGamesTest(adminId);
  await practiceHardTest(adminId);
  await undoTest(adminId);
  await rematchTest(adminId, otherId);
  await levelsTest();

  // Clean any notifications left by the probes.
  await run("DELETE FROM notifications WHERE body LIKE $1", ["%E2E %"]);

  // Leave four open lobbies for the owner to playtest.
  console.log("\n=== open lobbies for playtesting ===");
  const titles: Record<string, string> = {
    chess: "Chess — open lobby",
    match3: "Gem Rush — open lobby",
    quiz: "Quiz — open lobby",
    pool: "Eight-Ball — open lobby",
    penalty: "Penalty Duel — open lobby",
  };
  for (const slug of ["chess", "match3", "quiz", "pool", "penalty"]) {
    // Remove a previous lobby of the same game so reruns stay tidy.
    const old = await all("SELECT id FROM game_rooms WHERE game=$1 AND title=$2", [slug, titles[slug]]);
    for (const o of old as any[]) await cleanupRoom(Number(o.id));
    const id = await createRoom({ game: slug, hostId: adminId, title: titles[slug], entryFee: 0 });
    console.log(`lobby #${id}  /play/${id}  (${titles[slug]})`);
  }

  console.log(failures === 0 ? "\nALL E2E CHECKS PASSED" : `\n${failures} E2E CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("E2E crashed:", e);
  process.exit(1);
});