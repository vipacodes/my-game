/**
 * Engine smoke tests. Run with:  npx tsx scripts/test-games.ts
 * These verify the server-authoritative logic BEFORE any UI is built on it.
 */
import { chess, chessView, legalMoves, undo as chessUndo } from "../lib/games/chess";
import {
  pointsFor,
  levelForPoints,
  clampMatchMinutes,
  hoursFromMinutes,
  winRate,
  periodWindow,
  badgesFor,
} from "../lib/leaderboardMath";
import { isHostOnline, roomIsJoinable, HOST_ONLINE_WINDOW_MS } from "../lib/presence";
import { currencyOption, formatCreditValue } from "../lib/currency";
import { earnedAchievements, levelProgress, pointsForLevel } from "../lib/achievements";
import {
  wordfrenzy,
  formableWords,
  isDictionaryWord,
  canFormWord,
  SCORE_BY_LENGTH,
} from "../lib/games/wordfrenzy";
import {
  quiz,
  quizView,
  isCorrect,
  QUIZ_FEEDBACK_MS,
  QUIZ_SESSION_MS,
  QUIZ_SYNC_MS,
  type Question,
} from "../lib/games/quiz";
import { SEED_QUIZ_QUESTIONS, QUIZ_CATEGORIES } from "../lib/games/quizBank";
import {
  match3,
  match3View,
  findRuns,
  findValidSwaps,
  findPotentialSwap,
  generateBoard,
  reshuffleBoard,
  densestClusterCenter,
  rngStep,
  isLegalSwap,
  predictMatch3Swap,
  boardFingerprint,
  SWAP_ANIMATION_MS,
  FALL_PER_CELL_MS,
  FX_STAGE_TTL_MS,
  type Cell,
  type Special,
  type Match3State,
  type Match3Fx,
} from "../lib/games/match3";
import { createAttempt, tryMove, hammer, addMoves, hasValidMove, starsFor, levelView } from "../lib/games/match3levels";
import { pool, poolView, TABLE_W, BALL_R, simulate } from "../lib/games/pool";
import { penalty, penaltyView, PENALTY_KICKS_PER_PLAYER, PENALTY_TURN_MS, penaltyFlightMs, penaltyBallAt } from "../lib/games/penalty";
import type { Seat } from "../lib/games/types";
import { assessCreditRisk, CREDIT_REVIEW_LIMITS } from "../lib/creditReview";
import { avatarPrice, parseOwnedAvatars } from "../lib/avatars";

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
const actor = (seat: Seat) => ({ userId: seat + 1, name: seat === 0 ? "Alice" : "Bob", seat });
const m3Init = (seed: number, over: Record<string, unknown> = {}) =>
  match3.init(seed, { ...match3.defaults, ...over });

// ---------------------------------------------------------------- CHESS
console.log("\n=== CHESS ===");
{
  const cfg = { minutesPerSide: 10, incrementSeconds: 5 };
  const s = chess.init(2, cfg); // seed 2 -> whiteSeat 0
  check("opening board has 32 pieces", s.board.filter(Boolean).length === 32);
  check("white moves first", s.turn === "w");
  check("seat 0 plays White for seed 2", s.whiteSeat === 0);
  check("20 legal opening moves", legalMoves(s).length === 20, `got ${legalMoves(s).length}`);

  // Fool's mate: 1.f3 e5 2.g4 Qh4#
  const seq: [number, number, Seat][] = [
    [53, 45, 0], // f2-f3
    [12, 28, 1], // e7-e5
    [54, 38, 0], // g2-g4
    [3, 39, 1], //  Qd8-h4#
  ];
  let threw = false;
  for (const [from, to, seat] of seq) {
    try {
      chess.action(s, seat, actor(seat), { from, to });
    } catch (e: any) {
      threw = true;
      console.log(`    (rejected at ${from}->${to}: ${e.message})`);
    }
  }
  check("all four moves accepted", !threw);
  check("checkmate detected", !!s.result, JSON.stringify(s.result));
  check("Black wins by checkmate", s.result?.winner === 1, JSON.stringify(s.result));
  check("summary mentions checkmate", /checkmate/i.test(chess.summary(s)), chess.summary(s));

  // Illegal move rejection
  const s2 = chess.init(4, cfg);
  let rejected = false;
  try {
    chess.action(s2, 1, actor(1), { from: 8, to: 24 }); // black pawn two squares on white's turn
  } catch {
    rejected = true;
  }
  check("moves out of turn are rejected", rejected);

  // Clock ticks down for the side to move
  const s3 = chess.init(2, { minutesPerSide: 1, incrementSeconds: 0 });
  const before = s3.clocks.w;
  chess.tick?.(s3, Date.now() + 5000);
  check("clock decrements for side to move", s3.clocks.w === before - 5000, `${before} -> ${s3.clocks.w}`);

  // Time-out ends the game
  const s4 = chess.init(2, { minutesPerSide: 0.05, incrementSeconds: 0 }); // 3s
  chess.tick?.(s4, Date.now() + 10_000);
  check("flag fall ends the match", !!s4.result && s4.result.winner === 1, JSON.stringify(s4.result));

  const v = chessView(s);
  check("view exposes board + clocks", Array.isArray(v.board) && !!v.clocks);

  // Resignation: the OTHER seat always wins, whichever colour resigns.
  for (const seed of [2, 3]) {
    // seed 2 -> seat0 White; seed 3 -> seat1 White
    for (const seat of [0, 1] as const) {
      const g = chess.init(seed, cfg);
      chess.action(g, seat, actor(seat), { type: "resign" });
      check(
        `resign: seat ${seat} loses (seed ${seed}, whiteSeat ${g.whiteSeat})`,
        g.result?.winner === 1 - seat,
        JSON.stringify(g.result)
      );
    }
  }

  // --- Regression suite: move legality edge cases ---
  const crafted = (
    pieces: Record<number, string>,
    turn: "w" | "b",
    over: Partial<ReturnType<typeof chess.init>> = {},
  ) => {
    const st = chess.init(2, { minutesPerSide: 0, incrementSeconds: 0 });
    st.board = new Array(64).fill("");
    for (const [idx, p] of Object.entries(pieces)) st.board[Number(idx)] = p;
    st.turn = turn;
    st.timed = false;
    st.clocks = { w: 0, b: 0 };
    st.castling = { wK: false, wQ: false, bK: false, bQ: false };
    st.ep = -1;
    st.halfmove = 0;
    st.moves = [];
    st.result = null;
    st.positionHistory = [];
    Object.assign(st, over);
    return st;
  };

  // En passant: target is set by a double push and expires after one move.
  {
    const ep = chess.init(2, cfg);
    const play = (seat: Seat, from: number, to: number) => chess.action(ep, seat, actor(seat), { from, to });
    play(0, 52, 36); // e4
    check("en-passant target is set after a double push", ep.ep === 44, `ep=${ep.ep}`);
    play(1, 8, 16); // a6
    play(0, 36, 28); // e5
    play(1, 11, 27); // d5 (double)
    check("en-passant target lands behind the doubled pawn", ep.ep === 19, `ep=${ep.ep}`);
    check("en-passant capture is offered as legal", legalMoves(ep).some((m) => m.from === 28 && m.to === 19 && m.ep));
    play(0, 28, 19); // exd6 e.p.
    check("en-passant capture removes the passed pawn", ep.board[27] === "" && ep.board[19] === "wP");
    check("en-passant SAN names the capturing file", ep.moves[ep.moves.length - 1] === "exd6", ep.moves[ep.moves.length - 1]);

    const ep2 = chess.init(2, cfg);
    const play2 = (seat: Seat, from: number, to: number) => chess.action(ep2, seat, actor(seat), { from, to });
    play2(0, 52, 36); play2(1, 8, 16); play2(0, 36, 28); play2(1, 11, 27);
    play2(0, 62, 45); // Nf3 instead of capturing
    play2(1, 6, 21); // Nf6
    check("en-passant right expires after one move", ep2.ep === -1 && !legalMoves(ep2).some((m) => m.from === 28 && m.to === 19));

    // Classic EP pin: both pawns leave the 5th rank, exposing the king to a rook.
    const pin = crafted({ 31: "wK", 29: "wP", 30: "bP", 24: "bR", 4: "bK" }, "w", { ep: 22 });
    check("en-passant capture that exposes the king is illegal", !legalMoves(pin).some((m) => m.from === 29 && m.to === 22));
    check("the pinned pawn may still push (the other pawn still blocks)", legalMoves(pin).some((m) => m.from === 29 && m.to === 21));
  }

  // Castling: through check is banned, rights die with the rook.
  {
    const thru = crafted({ 60: "wK", 63: "wR", 56: "wR", 4: "bK", 5: "bR" }, "w", {
      castling: { wK: true, wQ: true, bK: false, bQ: false },
    });
    check("castling through check is illegal", !legalMoves(thru).some((m) => m.from === 60 && m.to === 62));
    check("queenside castling remains legal", legalMoves(thru).some((m) => m.from === 60 && m.to === 58 && m.castle === "Q"));

    const clear = crafted({ 60: "wK", 63: "wR", 56: "wR", 4: "bK" }, "w", {
      castling: { wK: true, wQ: true, bK: false, bQ: false },
    });
    chess.action(clear, 0, actor(0), { from: 60, to: 62 });
    check("kingside castle moves king and rook", clear.board[62] === "wK" && clear.board[61] === "wR" && clear.castling.wK === false);

    const rookTaken = crafted({ 60: "wK", 56: "wR", 4: "bK", 48: "bR" }, "b", {
      castling: { wK: false, wQ: true, bK: false, bQ: false },
    });
    chess.action(rookTaken, 1, actor(1), { from: 48, to: 56 });
    check("capturing a rook strips its castling right", rookTaken.castling.wQ === false);

    const pinned = crafted({ 60: "wK", 52: "wN", 4: "bR", 0: "bK" }, "w");
    check("an absolutely pinned knight has no legal moves", !legalMoves(pinned).some((m) => m.from === 52));
  }

  // Legal-move view cache: same piece sequence, different squares must not collide.
  {
    const posA = crafted({ 4: "bK", 60: "wK", 27: "bP", 36: "wP" }, "b");
    const posB = crafted({ 4: "bK", 60: "wK", 27: "bP", 44: "wP" }, "b");
    const viewA = chessView(posA).legal.map((m: any) => `${m.from}-${m.to}`);
    const viewB = chessView(posB).legal.map((m: any) => `${m.from}-${m.to}`);
    check("view legal list offers dxe4 when the pawn is on e4", viewA.includes("27-36"));
    check("view legal list does not leak dxe4 when the pawn is on e3", !viewB.includes("27-36"));
  }

  // Results credit the correct seat regardless of who plays White.
  {
    const m = chess.init(3, cfg); // seat 1 is White
    const white = m.whiteSeat;
    const black = (1 - white) as Seat;
    for (const [from, to] of [[53, 45], [12, 28], [54, 38], [3, 39]] as const) {
      const seat = m.turn === "w" ? white : black;
      chess.action(m, seat, actor(seat), { from, to });
    }
    check("checkmate credits Black's seat when seat 1 is White", m.result?.winner === black, JSON.stringify(m.result));

    const flag = chess.init(3, { minutesPerSide: 0.05, incrementSeconds: 0 });
    chess.tick?.(flag, Date.now() + 10_000);
    check("flag fall credits the opponent's seat when seat 1 is White", flag.result?.winner === (1 - flag.whiteSeat), JSON.stringify(flag.result));
  }

  // Dead positions and repetition.
  {
    const kbDraw = crafted({ 60: "wK", 4: "bK", 58: "wB", 5: "bB" }, "w");
    chess.action(kbDraw, 0, actor(0), { from: 60, to: 59 });
    check("KB vs KB on one colour complex is an insufficient-material draw", kbDraw.result?.winner === null && /insufficient/i.test(kbDraw.result?.reason ?? ""));

    const kbLive = crafted({ 60: "wK", 4: "bK", 58: "wB", 2: "bB" }, "w");
    chess.action(kbLive, 0, actor(0), { from: 60, to: 59 });
    check("KB vs KB on opposite colours is not drawn", kbLive.result === null);

    const rep = chess.init(2, { minutesPerSide: 0, incrementSeconds: 0 });
    const shuffle: [number, number][] = [[62, 45], [6, 21], [45, 62], [21, 6], [62, 45], [6, 21], [45, 62], [21, 6]];
    shuffle.forEach(([from, to], i) => {
      const seat = (rep.turn === "w" ? rep.whiteSeat : 1 - rep.whiteSeat) as Seat;
      chess.action(rep, seat, actor(seat), { from, to });
      if (i === 3) check("second occurrence is not yet a draw", rep.result === null);
    });
    check("third repetition is an automatic draw", rep.result?.winner === null && /threefold/i.test(rep.result?.reason ?? ""), JSON.stringify(rep.result));
  }
}

// ---------------------------------------------------------------- QUIZ
console.log("\n=== QUIZ ===");
{
  const four = (id: number, prompt: string, answer: string, extra?: Partial<Question>): Question => ({
    id,
    category: "Test",
    kind: "mcq",
    prompt,
    answer,
    options: [answer, `wrong-${id}a`, `wrong-${id}b`, `wrong-${id}c`],
    ...extra,
  });
  const bank: Question[] = [
    { id: 1, category: "Geography", kind: "text", prompt: "Capital of Nigeria?", answer: "Abuja" }, // filtered out
    four(2, "Largest planet?", "Jupiter"),
    four(3, "Capital of Ghana?", "Accra"),
    four(4, "Red planet?", "Mars"),
    four(5, "H2O?", "Water"),
    four(6, "Symbol for gold?", "Au"),
    four(7, "Bits in a byte?", "8"),
    four(8, "88-key instrument?", "Piano"),
    four(9, "Slam dunk sport?", "Basketball"),
    four(10, "Fastest land animal?", "Cheetah"),
    four(11, "Smallest prime?", "2"),
  ];
  const cfg = { sessionMs: QUIZ_SESSION_MS, syncMs: QUIZ_SYNC_MS, categories: [], bank };
  const s = quiz.init(7, cfg as any);
  check("bank filtered to four-option unique questions", s.bank.length === 10, String(s.bank.length));
  check("config.bank stripped from stored state", !("bank" in (s.config as any)));
  check("defaults to 3:00 (180s) session clock", quiz.init(7, { bank } as any).config.sessionMs === 180_000);
  check("queue contains strictly unique indices (zero repeats)", new Set(s.queue).size === s.queue.length && s.queue.length === 10);

  // Verify deterministic option shuffling spreads answers away from slot A.
  const slotCounts = [0, 0, 0, 0];
  for (let seed = 1; seed <= 40; seed++) {
    const tmp = quiz.init(seed, { bank } as any);
    for (const qq of tmp.bank) {
      const idx = qq.options!.indexOf(qq.answer);
      if (idx >= 0) slotCounts[idx]++;
    }
  }
  check(
    "option shuffling distributes correct answers across A/B/C/D",
    slotCounts.every((c) => c >= 60),
    JSON.stringify(slotCounts)
  );

  // Pre-match 3-2-1 sync countdown holds Q1 until sync expires.
  const t0 = 1_000_000;
  quiz.tick?.(s, t0);
  check("starts in 3-second pre-match sync countdown", s.phase === "countdown" && s.question.q === null);
  const cdView: any = quizView(s, 0, t0 + 1000);
  check("countdown hides question and keeps timer at 3:00", cdView.phase === "countdown" && cdView.question === null && cdView.sessionMsLeft === 180_000 && cdView.countdownMsLeft === 2_000);
  let cdBlocked = false;
  try {
    quiz.action(s, 0, actor(0), { round: 1, text: "Jupiter" }, t0 + 1000);
  } catch {
    cdBlocked = true;
  }
  check("cannot submit an answer during countdown", cdBlocked);

  // Countdown ends -> Q1 served identically to both players.
  const tPlay = t0 + QUIZ_SYNC_MS;
  quiz.tick?.(s, tPlay);
  check("transitions to playing after sync countdown", s.phase === "playing" && !!s.question.q);
  const q = s.question.q!;
  check("servedIds tracks only actually displayed questions", s.servedIds.length === 1 && s.servedIds[0] === q.id);

  const view0: any = quizView(s, 0, tPlay + 1000);
  const view1: any = quizView(s, 1, tPlay + 1000);
  const spectatorView: any = quizView(s, null, tPlay + 1000);
  check("both seats see the same shared prompt", view0.question.id === view1.question.id && view0.question.prompt === view1.question.prompt);
  check("both seats see the same shuffled four options", JSON.stringify(view0.question.options) === JSON.stringify(view1.question.options));
  check("answer key is hidden while question is live", view0.question.correct === null && view1.question.correct === null);
  check("no raw 'answer' key leaked in client view JSON", !JSON.stringify(view0).includes('"answer":'));
  check("spectators get read-only view with yourSeat=null", spectatorView.yourSeat === null && spectatorView.question.correct === null && spectatorView.question.myAnswer === null);

  // NO per-question timer: waiting 90 seconds on Q1 keeps Q1 live inside the 3:00 session!
  quiz.tick?.(s, tPlay + 90_000);
  check("no per-question timeout — Q1 stays open after 90s", s.round === 1 && s.question.outcome === null && s.question.q?.id === q.id);

  // Invalid / empty / non-option answer rejected without wasting attempt.
  let emptyBlocked = false;
  let invalidBlocked = false;
  try { quiz.action(s, 0, actor(0), { round: 1, questionId: q.id, text: "" }, tPlay + 90_100); } catch { emptyBlocked = true; }
  try { quiz.action(s, 0, actor(0), { round: 1, questionId: q.id, text: "not-an-option" }, tPlay + 90_200); } catch { invalidBlocked = true; }
  check("empty and non-option answers are rejected without burning attempt", emptyBlocked && invalidBlocked && s.question.wrongBy.length === 0);

  const wrongOpt = (question: Question, except?: string) =>
    question.options!.find((option) => option !== question.answer && option !== except)!;
  const wrong0 = wrongOpt(q);
  quiz.action(s, 0, actor(0), { round: 1, questionId: q.id, text: wrong0 }, tPlay + 91_000);
  check("wrong answer records one failed attempt without scoring", s.question.wrongBy.includes(0) && s.scores[0] === 0);
  const wrongView: any = quizView(s, 0, tPlay + 91_100);
  const otherView: any = quizView(s, 1, tPlay + 91_100);
  check("wrong answer is marked for the player who chose it", wrongView.question.myWrong && wrongView.question.myAnswer === wrong0);
  check("opponent cannot see an unrevealed answer", otherView.question.myAnswer === null && otherView.question.answers === null);

  let repeatRejected = false;
  try {
    quiz.action(s, 0, actor(0), { round: 1, questionId: q.id, text: q.answer }, tPlay + 91_500);
  } catch {
    repeatRejected = true;
  }
  check("a player cannot answer the same question twice", repeatRejected);

  // Opponent answers correctly -> +1, streak 1, green reveal sent to BOTH players & spectators.
  quiz.action(s, 1, actor(1), { round: 1, questionId: q.id, text: q.answer }, tPlay + 93_000);
  check("first correct answer wins the point", s.scores[0] === 0 && s.scores[1] === 1 && s.question.resolvedBy === 1);
  check("correct answer resolves with outcome=correct and streak=1", s.question.outcome === "correct" && s.streaks[1] === 1);
  check("result stays visible for the reveal pause", s.round === 1);
  const revealed0: any = quizView(s, 0, tPlay + 93_100);
  const revealed1: any = quizView(s, 1, tPlay + 93_100);
  check("both players get green answer reveal when one scores", revealed0.question.correct === q.answer && revealed1.question.correct === q.answer);
  quiz.tick?.(s, tPlay + 93_000 + QUIZ_FEEDBACK_MS);
  check("next unique question starts after feedback pause", s.round === 2 && !!s.question.q && s.question.q.id !== q.id);
  check("round log stores the shared prompt", s.roundLog.length === 1 && s.roundLog[0].outcome === "correct");

  // Both players wrong -> 0 pts, outcome = "both-failed", NO green reveal (correct === null!), auto-advance.
  const bothWrong = quiz.init(8, { ...cfg, syncMs: 0 } as any);
  quiz.tick?.(bothWrong, t0);
  const q2 = bothWrong.question.q!;
  const wrongA = wrongOpt(q2);
  const wrongB = wrongOpt(q2, wrongA);
  quiz.action(bothWrong, 0, actor(0), { round: 1, questionId: q2.id, text: wrongA }, t0 + 500);
  quiz.action(bothWrong, 1, actor(1), { round: 1, questionId: q2.id, text: wrongB }, t0 + 900);
  check("two wrong attempts close the question as both-failed", bothWrong.question.outcome === "both-failed");
  check("both failed answers award no points", bothWrong.scores[0] === 0 && bothWrong.scores[1] === 0);
  const bothFail0: any = quizView(bothWrong, 0, t0 + 1000);
  const bothFail1: any = quizView(bothWrong, 1, t0 + 1000);
  check("both-failed does NOT reveal the correct answer (correct is null)", bothFail0.question.correct === null && bothFail1.question.correct === null);
  check("both-failed shows both red choices", bothFail0.question.wrongBy.length === 2 && bothFail0.question.answers[0] === wrongA && bothFail1.question.answers[1] === wrongB);
  quiz.tick?.(bothWrong, t0 + 900 + QUIZ_FEEDBACK_MS);
  check("both-failed auto-advances to next unique question", bothWrong.round === 2 && bothWrong.question.q!.id !== q2.id);

  // 3:00 expiration with leader -> finishes immediately with leader as winner.
  quiz.tick?.(s, tPlay + QUIZ_SESSION_MS + 10);
  check("3:00 expiration ends match when one player leads", s.phase === "finished" && s.result?.winner === 1, JSON.stringify(s.result));

  // 3:00 expiration while TIED -> enters Sudden Death overtime; next correct answer wins after green reveal!
  const sd = quiz.init(11, { sessionMs: 60_000, syncMs: 0, categories: [], bank } as any);
  quiz.tick?.(sd, t0);
  quiz.tick?.(sd, t0 + 60_000);
  check("tied at 0:00 enters Sudden Death overtime", sd.phase === "overtime" && sd.result === null);
  const sdQ1 = sd.question.q!;
  // Both fail in Sudden Death -> advances to next unique overtime question!
  quiz.action(sd, 0, actor(0), { round: sd.round, questionId: sdQ1.id, text: wrongOpt(sdQ1) }, t0 + 61_000);
  quiz.action(sd, 1, actor(1), { round: sd.round, questionId: sdQ1.id, text: wrongOpt(sdQ1) }, t0 + 61_500);
  check("both-failed in Sudden Death stays alive with no green reveal", sd.result === null && quizView(sd, 0, t0 + 61_600).question?.correct === null);
  quiz.tick?.(sd, t0 + 61_500 + QUIZ_FEEDBACK_MS);
  check("Sudden Death deals a fresh unique question after both-failed", sd.phase === "overtime" && sd.round === 2 && sd.question.q!.id !== sdQ1.id);
  const sdQ2 = sd.question.q!;
  quiz.action(sd, 0, actor(0), { round: sd.round, questionId: sdQ2.id, text: sdQ2.answer }, t0 + 64_000);
  check("Sudden Death winning shot pauses to show green reveal first", sd.result === null && !!sd.pendingFinish && quizView(sd, 1, t0 + 64_100).question?.correct === sdQ2.answer);
  quiz.tick?.(sd, t0 + 64_000 + QUIZ_FEEDBACK_MS);
  check("Sudden Death finishes after reveal pause", sd.phase === "finished" && sd.result?.winner === 0 && /Sudden Death/.test(sd.result.reason), JSON.stringify(sd.result));

  // Resign works cleanly at any live phase.
  const resGame = quiz.init(12, cfg as any);
  quiz.tick?.(resGame, t0);
  quiz.action(resGame, 0, actor(0), { type: "resign" }, t0 + 500);
  check("resign awards immediate victory to opponent", resGame.phase === "finished" && resGame.result?.winner === 1 && /resignation/i.test(resGame.result.reason));

  // Cross-session freshness tiers: tier 0 always precedes tier 1, which precedes tier 2.
  const tieredBank: Question[] = [
    four(101, "Seen by both recent", "A", { freshTier: 2, lastSeenAt: 900 }),
    four(102, "Seen by both older", "B", { freshTier: 2, lastSeenAt: 100 }),
    four(103, "Seen by one #1", "C", { freshTier: 1, lastSeenAt: 500 }),
    four(104, "Seen by one #2", "D", { freshTier: 1, lastSeenAt: 400 }),
    four(105, "Brand new #1", "E", { freshTier: 0 }),
    four(106, "Brand new #2", "F", { freshTier: 0 }),
    four(107, "Brand new #3", "G", { freshTier: 0 }),
    four(108, "Brand new #4", "H", { freshTier: 0 }),
  ];
  const ts = quiz.init(33, { bank: tieredBank, syncMs: 0 } as any);
  const firstFourIds = ts.bank.slice(0, 4).map((x) => x.id).sort((a, b) => a - b);
  const nextTwoIds = ts.bank.slice(4, 6).map((x) => x.id).sort((a, b) => a - b);
  check("tier-0 unseen questions always precede tier-1 and tier-2", JSON.stringify(firstFourIds) === "[105,106,107,108]" && JSON.stringify(nextTwoIds) === "[103,104]");

  // Migrate saved rooms from the old two-question-per-round schema.
  const legacy: any = {
    config: { maxRounds: 2, questionMs: 20_000, openAfterMs: 8_000, categories: [] },
    seed: 7,
    queue: [0, 1, 2, 3],
    bank: s.bank,
    round: 1,
    maxRounds: 2,
    scores: [0, 0],
    roundStartAt: t0 - 5_000,
    roundPts: [0, 0],
    slots: [
      { q: s.bank[0], owner: 0, resolvedBy: null, wrongBy: [], skipped: false },
      { q: s.bank[1], owner: 1, resolvedBy: null, wrongBy: [], skipped: false },
    ],
    roundLog: [],
    result: null,
  };
  quiz.tick?.(legacy, t0);
  check("legacy room migrates to one shared question in 3:00 mode", legacy.question.q?.id === s.bank[0].id && !legacy.slots && legacy.phase === "playing");
  check("migration initializes a full session window", legacy.sessionEndsAt === t0 + QUIZ_SESSION_MS);

  const legacyWrong: any = {
    ...legacy,
    phase: undefined,
    countdownStartedAt: 0,
    sessionStartAt: 0,
    question: undefined,
    slots: [
      { q: s.bank[0], owner: 0, resolvedBy: null, wrongBy: [0], skipped: false },
      { q: s.bank[1], owner: 1, resolvedBy: null, wrongBy: [], skipped: false },
    ],
  };
  quiz.tick?.(legacyWrong, t0 + 1);
  let migratedAttemptRejected = false;
  try {
    quiz.action(legacyWrong, 0, actor(0), {
      round: legacyWrong.round,
      questionId: legacyWrong.question.q.id,
      text: legacyWrong.question.q.answer,
    }, t0 + 2);
  } catch {
    migratedAttemptRejected = true;
  }
  check("legacy wrong answer remains locked after migration", migratedAttemptRejected && legacyWrong.question.wrongBy.includes(0));

  const legacyCorrect: any = {
    ...legacy,
    phase: undefined,
    countdownStartedAt: 0,
    sessionStartAt: 0,
    question: undefined,
    scores: [0, 1],
    roundPts: [0, 1],
    slots: [
      { q: s.bank[0], owner: 0, resolvedBy: 1, wrongBy: [0], skipped: false },
      { q: s.bank[1], owner: 1, resolvedBy: null, wrongBy: [], skipped: true },
    ],
  };
  quiz.tick?.(legacyCorrect, t0 + 3);
  check(
    "legacy correct answer migrates into a resolved shared question",
    legacyCorrect.question.outcome === "correct" &&
      legacyCorrect.question.answers[1] === legacyCorrect.question.q.answer &&
      legacyCorrect.question.wrongBy.includes(0)
  );

  // Curated seed bank invariants (all 281 questions).
  const bankPrompts = new Set<string>();
  const validCatSet = new Set<string>(QUIZ_CATEGORIES);
  const flagRe = /[\u{1F1E6}-\u{1F1FF}]{2}/u;
  let bankValid = true;
  for (const [cat, kind, prompt, ans, opts] of SEED_QUIZ_QUESTIONS) {
    const key = prompt.trim().toLowerCase().replace(/\s+/g, " ");
    if (
      !validCatSet.has(cat) ||
      opts.length !== 4 ||
      new Set(opts.map((o) => o.trim().toLowerCase())).size !== 4 ||
      !opts.includes(ans) ||
      bankPrompts.has(key) ||
      (kind === "emoji" && flagRe.test(prompt))
    ) {
      bankValid = false;
      break;
    }
    bankPrompts.add(key);
  }
  check("curated quiz bank has 250+ unique verified 4-option rows (no flag leaks)", bankValid && SEED_QUIZ_QUESTIONS.length >= 250, String(SEED_QUIZ_QUESTIONS.length));

  // Answer normalisation
  const qText: Question = { id: 9, category: "x", kind: "text", prompt: "p", answer: "New York" };
  check("case insensitive", isCorrect(qText, "new york"));
  check("punctuation insensitive", isCorrect(qText, "New York!"));
  check("numeric answer", isCorrect({ ...qText, answer: "36" }, "36"));
  check("wrong answer rejected", !isCorrect(qText, "Lagos"));
}
// ---------------------------------------------------------------- MATCH 3
console.log("\n=== MATCH-3 ===");
{
  const cfg = { rows: 12, cols: 8, colours: 6, seconds: 90 };
  const s = match3.init(12345, cfg);
  const def = m3Init(12345);
  check("default board is 12 rows × 8 columns", def.boards[0].length === 12 && def.boards[0][0].length === 8);
  check("explicit 12×8 matches default board", JSON.stringify(s.boards[0]) === JSON.stringify(def.boards[0]));
  check("both seats start on an IDENTICAL board (colours + tile ids)", JSON.stringify(s.boards[0]) === JSON.stringify(s.boards[1]));
  check("scores and meters start at zero", s.scores[0] === 0 && s.scores[1] === 0 && s.meters[0] === 0 && s.meters[1] === 0);
  check("opening board has no instant matches", findRuns(s.boards[0]).length === 0);

  // Same seed -> same board (deterministic generation)
  const s2 = match3.init(12345, cfg);
  check("generation is deterministic for a seed", JSON.stringify(s.boards[0]) === JSON.stringify(s2.boards[0]));
  const s3 = match3.init(999, cfg);
  check("different seed -> different board", JSON.stringify(s.boards[0]) !== JSON.stringify(s3.boards[0]));

  // Find a legal swap on the full 12×8 grid, then verify it scores
  const found = findValidSwaps(s.boards[0])[0] ?? null;
  check("a legal swap exists on the opening board", found !== null);
  if (found) {
    const before = { sc: s.scores[0], board: JSON.stringify(s.boards[0]) };
    match3.action(s, 0, actor(0), { from: found.from, to: found.to }, Date.now());
    check("legal swap changes the board", JSON.stringify(s.boards[0]) !== before.board);
    check("legal swap scores points", s.scores[0] > before.sc, `score ${before.sc} -> ${s.scores[0]}`);
    check("legal swap records cascade stages for replay", !!s.fx && s.fx.seat === 0 && s.fx.stages.length >= 2);
    check(
      "final cascade stage equals the settled board",
      !!s.fx && JSON.stringify(s.fx.stages[s.fx.stages.length - 1]) === JSON.stringify(s.boards[0])
    );
    check("settled board is run-free and still has a move", findRuns(s.boards[0]).length === 0 && !!findPotentialSwap(s.boards[0]));
  }

  // Invalid swap is rejected AND the board is restored
  let invalidRejected = false;
  const snapshot = JSON.stringify(s.boards[0]);
  outerInvalid: for (let r = 0; r < 12; r++) {
    for (let c = 0; c < 7; c++) {
      if (isLegalSwap(s.boards[0], [r, c], [r, c + 1])) continue;
      try {
        match3.action(s, 0, actor(0), { from: [r, c], to: [r, c + 1] }, Date.now());
      } catch {
        invalidRejected = true;
        check("board restored after an invalid swap", JSON.stringify(s.boards[0]) === snapshot);
        break outerInvalid;
      }
    }
  }
  check("some swap was rejected", invalidRejected);

  // Non-adjacent and off-board swaps rejected
  let nonAdjacent = false;
  try {
    match3.action(s, 0, actor(0), { from: [0, 0], to: [5, 5] }, Date.now());
  } catch {
    nonAdjacent = true;
  }
  check("non-adjacent swap rejected", nonAdjacent);

  // Each seat drives its own board; seat 1 actions must not disturb seat 0
  const seat0Before = JSON.stringify(s.boards[0]);
  try {
    match3.action(s, 1, actor(1), { from: [0, 0], to: [0, 1] }, Date.now());
  } catch {
    /* may or may not be a matching swap for seat 1 */
  }
  check("seat 1 actions leave seat 0's board untouched", JSON.stringify(s.boards[0]) === seat0Before);

  // Time limit with a clear leader ends the match immediately (no OT needed)
  const s4 = match3.init(12345, { ...cfg, seconds: 1 });
  s4.scores = [300, 120];
  s4.deadline = Date.now() - 1;
  match3.tick?.(s4, Date.now());
  check("time expiry with unequal scores settles the match", s4.result?.winner === 0, JSON.stringify(s4.result));

  const v = match3View(s, 0, Date.now());
  check("view exposes score-attack mode without a target", v.mode === "score" && v.target === null);
  check(
    "view exposes 12×8 dimensions + timing constants",
    v.rows === 12 && v.cols === 8 && v.swapMs === SWAP_ANIMATION_MS && v.fallPerCellMs === FALL_PER_CELL_MS && v.hintDelayMs === 2000
  );
  check("opponent's exact board is hidden", v.opponentBoard === null);
  check("seat 1 view does not receive seat 0's fx", match3View(s, 1, Date.now()).fx === null);
}

// ------------------------------------------------ MATCH-3 SCORE ATTACK RULES
console.log("\n=== MATCH-3 SCORE ATTACK ===");
{
  const paintRunFree = (rows: number, cols: number): Cell[][] => {
    const b: Cell[][] = [];
    for (let r = 0; r < rows; r++) {
      const row: Cell[] = [];
      for (let c = 0; c < cols; c++) row.push({ c: 4 + ((r + c) % 2), s: null, id: r * cols + c + 1 });
      b.push(row);
    }
    return b;
  };

  // -- Constructive generator guarantee under degenerate RNGs & 3 colours.
  {
    let bad = 0;
    for (const [rows, cols] of [[3, 3], [4, 6], [6, 4], [8, 8], [12, 8]] as const) {
      for (const colours of [3, 5, 6]) {
        for (const rand of [() => 0, () => 0.999999]) {
          const b = generateBoard(rows, colours, rand, cols, true);
          if (findRuns(b).length > 0 || !findPotentialSwap(b)) bad++;
        }
      }
    }
    check("generateBoard(requireMove) always run-free + playable even with constant RNG", bad === 0, `${bad} bad boards`);
    let solvableOpenings = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const st = m3Init(seed * 7919);
      if (findRuns(st.boards[0]).length === 0 && findPotentialSwap(st.boards[0])) solvableOpenings++;
    }
    check("200 seeded 12×8 openings all start run-free with a legal move", solvableOpenings === 200, `${solvableOpenings}/200`);
  }

  // -- Exact reference scoring: (cleared - 2) * 60 per wave + FLAT +1000 from wave 2 on.
  {
    const s = m3Init(31415);
    s.deadline = Date.now() + 120_000;
    const b = paintRunFree(12, 8);
    // Wave 1: swap [4,3] down to [5,3] -> clears colour 1 at [5,1..3] (3 gems = 60).
    // Gravity drops colour 2 from [4,1] & [4,2] beside [5,0]=2 -> wave 2 clears
    // 3 gems = (3 - 2) * 60 + 1000 = 1060 (not cumulative x chain).
    b[5][0] = { c: 2, s: null, id: 901 };
    b[4][1] = { c: 2, s: null, id: 902 };
    b[4][2] = { c: 2, s: null, id: 903 };
    b[5][1] = { c: 1, s: null, id: 904 };
    b[5][2] = { c: 1, s: null, id: 905 };
    b[5][3] = { c: 0, s: null, id: 906 };
    b[4][3] = { c: 1, s: null, id: 907 };
    s.boards[0] = b;
    check("crafted cascade fixture starts run-free", findRuns(b).length === 0);
    check("crafted fixture swap is legal", isLegalSwap(b, [4, 3], [5, 3]));
    match3.action(s, 0, actor(0), { from: [4, 3], to: [5, 3] }, Date.now());
    const fx = s.fx!;
    check("wave 1 scores (3 - 2) × 60 = 60", fx.steps[0]?.cleared === 3 && fx.steps[0]?.gained === 60 && fx.steps[0]?.cascadeBonus === 0, JSON.stringify(fx.steps[0]));
    check("wave 2 scores (3 - 2) × 60 + flat 1,000 = 1,060", fx.steps[1]?.chain === 2 && fx.steps[1]?.cleared === 3 && fx.steps[1]?.gained === 1060 && fx.steps[1]?.cascadeBonus === 1000, JSON.stringify(fx.steps[1]));
    const everyWaveMatchesFormula = fx.steps.every(
      (st) => st.gained === Math.max(0, st.cleared - 2) * 60 + (st.chain >= 2 ? 1000 : 0) && st.cascadeBonus === (st.chain >= 2 ? 1000 : 0)
    );
    check("every wave uses flat +1,000 (never 1,000 × chain)", everyWaveMatchesFormula, JSON.stringify(fx.steps));
    check("totalGain equals sum of wave gains and lands on score", fx.totalGain === fx.steps.reduce((a, st) => a + st.gained, 0) && s.scores[0] === fx.totalGain && s.scores[0] >= 1120, `score=${s.scores[0]}`);
    check("fx carries monotonically increasing seq", fx.seq === 1 && fx.seat === 0);
  }

  // -- Per-seat replay isolation & malformed payload safety.
  {
    const s = m3Init(777);
    s.deadline = Date.now() + 120_000;
    const m0 = findValidSwaps(s.boards[0])[0];
    const m1 = findValidSwaps(s.boards[1])[1] ?? findValidSwaps(s.boards[1])[0];
    match3.action(s, 0, actor(0), { from: m0.from, to: m0.to }, Date.now());
    const seqAfter0 = s.fx!.seq;
    match3.action(s, 1, actor(1), { from: m1.from, to: m1.to }, Date.now() + 5);
    const v0 = match3View(s, 0, Date.now());
    const v1 = match3View(s, 1, Date.now());
    check("each seat keeps its own latest fx after both move", v0.fx?.seq === seqAfter0 && v1.fx?.seq === seqAfter0 + 1 && v1.fx?.seat === 1);
    const snap = JSON.stringify(s);
    let malformed = 0;
    for (const bad of [null, {}, { from: [0, 0] }, { from: [0.5, 0], to: [1, 0] }, { from: [-1, 0], to: [0, 0] }, { from: [11, 7], to: [12, 7] }]) {
      try {
        match3.action(s, 0, actor(0), bad, Date.now());
      } catch {
        malformed++;
      }
    }
    check("malformed/off-board/half-cell payloads rejected without mutating state", malformed === 6 && JSON.stringify(s) === snap, `${malformed}/6`);
  }

  // -- Overtime: regulation tie -> one 15s OT -> leader wins / dead heat draws.
  {
    const now = Date.now();
    const s = m3Init(2026, { seconds: 30 });
    s.startedAt = now - 30_000;
    s.phaseStartedAt = s.startedAt;
    s.deadline = now - 1;
    s.scores = [1200, 1200];
    match3.tick?.(s, now);
    check("regulation tie enters overtime without finishing", s.phase === "overtime" && s.result === null && s.event === "overtime");
    check("overtime extends deadline by exactly 15s", s.deadline === now - 1 + 15_000);
    const otView = match3View(s, 0, now);
    check("overtime view reports 15s phase duration", otView.phase === "overtime" && otView.phaseDurationMs === 15_000 && otView.msLeft === 14_999, JSON.stringify({ dur: otView.phaseDurationMs, left: otView.msLeft }));

    // A swap during OT is accepted and clears the one-shot overtime banner.
    const mv = findValidSwaps(s.boards[0])[0];
    match3.action(s, 0, actor(0), { from: mv.from, to: mv.to }, now + 1000);
    check("swaps remain playable in overtime & clear the OT banner", s.scores[0] > 1200 && s.event === null);
    match3.tick?.(s, now + 14_998);
    check("OT does not finish before its own deadline", s.result === null);
    match3.tick?.(s, s.deadline);
    check("overtime leader wins at OT expiry", s.result?.winner === 0 && /Overtime/.test(s.result?.reason ?? ""), s.result?.reason);

    const late = m3Init(2027, { seconds: 30 });
    late.startedAt = now - 60_000;
    late.deadline = now - 30_000;
    late.scores = [660, 660];
    match3.tick?.(late, now);
    const lateView = match3View(late, 0, now);
    check("late poll past regulation + OT settles as draw with 15s OT duration", late.result?.winner === null && /after overtime/i.test(late.result?.reason ?? "") && lateView.phaseDurationMs === 15_000, late.result?.reason);

    const otDraw = m3Init(2028, { seconds: 30 });
    otDraw.phase = "overtime";
    otDraw.overtimeMs = 15_000;
    otDraw.startedAt = now - 45_000;
    otDraw.deadline = now - 1;
    delete otDraw.phaseStartedAt; // hydrate from deadline - overtimeMs
    otDraw.scores = [900, 900];
    const hydrated = match3View(otDraw, 0, now);
    check("hydrated OT room derives phaseStartedAt from deadline - 15s", hydrated.phaseDurationMs === 15_000, String(hydrated.phaseDurationMs));
    match3.tick?.(otDraw, now);
    check("tied OT expiry ends in a draw", otDraw.result?.winner === null && /draw/i.test(otDraw.result?.reason ?? ""), otDraw.result?.reason);

    // Action arriving right as regulation expires on a tie transitions into OT and still plays.
    const edge = m3Init(2029, { seconds: 30 });
    edge.deadline = now - 1;
    const emv = findValidSwaps(edge.boards[0])[0];
    match3.action(edge, 0, actor(0), { from: emv.from, to: emv.to }, now);
    check("swap arriving at 0:00 on a tie enters OT and scores", edge.phase === "overtime" && edge.scores[0] >= 60 && !edge.result);
  }

  // -- Resignation + finished-match lockout.
  {
    const s = m3Init(3030);
    match3.action(s, 1, actor(1), { type: "resign" }, Date.now());
    check("resignation immediately awards opponent the win", s.result?.winner === 0 && /Bob resigned/.test(s.result?.reason ?? ""), s.result?.reason);
    const mv = findValidSwaps(s.boards[0])[0];
    let locked = false;
    try {
      match3.action(s, 0, actor(0), { from: mv.from, to: mv.to }, Date.now());
    } catch {
      locked = true;
    }
    check("no swaps accepted after resignation", locked);
  }

  // -- Deterministic deadlock auto-reshuffle end-to-end through action().
  {
    const stripes = (rows: number, cols: number): Cell[][] =>
      Array.from({ length: rows }, (_, r) =>
        Array.from({ length: cols }, (_, c) => ({ c: (r + c) % 3, s: null, id: r * cols + c + 1 }))
      );
    const dead = stripes(4, 4);
    check("(r+c)%3 4×4 stripe board is run-free and genuinely deadlocked", findRuns(dead).length === 0 && findPotentialSwap(dead) === null);

    // Direct reshuffle preserves tile ids, specials and colour multiset.
    const directDead = stripes(12, 8);
    directDead[5][5].s = "bomb";
    directDead[6][6].s = "row";
    const idsBefore = directDead.flat().map((c) => c.id).join(",");
    const countsBefore = [0, 0, 0];
    for (const c of directDead.flat()) countsBefore[c.c]++;
    let rs = 123;
    reshuffleBoard(directDead, () => { const r = rngStep(rs); rs = r.next; return r.value; }, 3);
    const countsAfter = [0, 0, 0];
    for (const c of directDead.flat()) countsAfter[c.c]++;
    check(
      "reshuffleBoard unlocks a deadlocked 12×8 board, run-free, preserving ids/specials/colour counts",
      findRuns(directDead).length === 0 &&
        !!findPotentialSwap(directDead) &&
        directDead.flat().map((c) => c.id).join(",") === idsBefore &&
        directDead[5][5].s === "bomb" &&
        directDead[6][6].s === "row" &&
        countsBefore.join() === countsAfter.join()
    );
    // Degenerate RNG still recovers via constructive colour redraw (ids & specials intact).
    const hardDead = stripes(4, 4);
    hardDead[2][2].s = "prop";
    reshuffleBoard(hardDead, () => 0, 3);
    check(
      "reshuffleBoard recovers even with constant RNG, keeping ids & specials",
      findRuns(hardDead).length === 0 && !!findPotentialSwap(hardDead) && hardDead[2][2].s === "prop" && hardDead[3][3].id === 16
    );

    // Full action() path: find an RNG state whose next 3 draws are [0, 1, 2] so
    // clearing row 0 cols 0..2 refills them to T[0] = [0,1,2], leaving the exact
    // deadlocked stripe board T — forcing the engine's automatic reshuffle.
    let seedState = -1;
    for (let cand = 1; cand < 20_000 && seedState < 0; cand++) {
      const a = rngStep(cand), b = rngStep(a.next), c = rngStep(b.next);
      if (Math.floor(a.value * 3) === 0 && Math.floor(b.value * 3) === 1 && Math.floor(c.value * 3) === 2) seedState = cand;
    }
    check("found deterministic refill state producing [0,1,2]", seedState > 0, String(seedState));
    const s = match3.init(4040, { rows: 4, cols: 4, colours: 3, seconds: 90 });
    s.deadline = Date.now() + 120_000;
    const pre = stripes(4, 4);
    pre[0][0] = { c: 1, s: null, id: 101 };
    pre[0][1] = { c: 1, s: null, id: 102 };
    pre[0][2] = { c: 0, s: null, id: 103 };
    pre[0][3] = { c: 1, s: null, id: 104 };
    s.boards[0] = pre;
    s.randStates[0] = seedState;
    check("deadlock fixture starts run-free with the engineered swap legal", findRuns(pre).length === 0 && isLegalSwap(pre, [0, 2], [0, 3]));
    match3.action(s, 0, actor(0), { from: [0, 2], to: [0, 3] }, Date.now());
    check("engine auto-reshuffles when cascades settle into a deadlock", s.fx?.reshuffled === true && s.fx.stages.length === 3, `stages=${s.fx?.stages.length}`);
    check(
      "post-reshuffle board equals final stage, is run-free and playable, with no free reshuffle points",
      findRuns(s.boards[0]).length === 0 &&
        !!findPotentialSwap(s.boards[0]) &&
        JSON.stringify(s.fx?.stages[s.fx.stages.length - 1]) === JSON.stringify(s.boards[0]) &&
        s.scores[0] === 60,
      `score=${s.scores[0]}`
    );
  }

  // -- Legacy in-flight 8×8 target rooms stay playable (no overtime on old rooms).
  {
    const cfg = { size: 8, colours: 6, targetCount: 3, targetColour: 1, seconds: 90 };
    const s = match3.init(5050, cfg);
    s.deadline = Date.now() + 120_000;
    const b = paintRunFree(8, 8);
    b[4][0] = { c: 1, s: null, id: 1 };
    b[4][1] = { c: 1, s: null, id: 2 };
    b[4][3] = { c: 1, s: null, id: 3 };
    b[3][2] = { c: 1, s: null, id: 4 };
    b[4][2] = { c: 0, s: null, id: 5 };
    s.boards[0] = b;
    const v0 = match3View(s, 0, Date.now());
    check("legacy target config keeps 8×8 + target mode", v0.rows === 8 && v0.cols === 8 && v0.mode === "target" && v0.target === 3);
    match3.action(s, 0, actor(0), { from: [3, 2], to: [4, 2] }, Date.now());
    check("legacy target room still wins on filling the meter", s.meters[0] >= 3 && s.result?.winner === 0, JSON.stringify({ m: s.meters[0], res: s.result }));

    const tie = match3.init(5051, { ...cfg, targetCount: 40 });
    tie.deadline = Date.now() - 1;
    match3.tick?.(tie, Date.now());
    check("legacy target room time-up tie settles as draw without OT", tie.phase === "regulation" && tie.result?.winner === null, tie.result?.reason);
  }
}

// ---------------------------------------------------------------- POOL
console.log("\n=== POOL ===");
{
  const s = pool.init(42, { maxPower: 1 });
  check("16 balls racked", s.balls.length === 16);
  check("cue ball present", s.balls[0].id === 0);
  check("exactly one 8-ball", s.balls.filter((b) => b.id === 8).length === 1);
  check("7 solids + 7 stripes", s.balls.filter((b) => b.id >= 1 && b.id <= 7).length === 7 && s.balls.filter((b) => b.id >= 9).length === 7);
  check("table starts open", s.openTable === true);
  check("seed decides who breaks", s.turn === (42 % 2));

  // All balls inside the table and not overlapping
  const inside = s.balls.every((b) => b.x >= BALL_R - 0.01 && b.x <= TABLE_W - BALL_R + 0.01 && b.y >= BALL_R - 0.01 && b.y <= 1 - BALL_R + 0.01);
  check("rack is inside the table", inside);
  let overlap = false;
  for (let i = 0; i < s.balls.length; i++)
    for (let j = i + 1; j < s.balls.length; j++) {
      const d = Math.hypot(s.balls[i].x - s.balls[j].x, s.balls[i].y - s.balls[j].y);
      if (d < BALL_R * 2 - 0.001) overlap = true;
    }
  check("no overlapping balls in the rack", !overlap);

  // A shot must move balls and come to rest (deterministic simulation terminates)
  const snapshot = JSON.stringify(s.balls);
  pool.action(s, s.turn, actor(s.turn), { type: "shoot", angle: 0, power: 1 }, Date.now());
  const moved = JSON.stringify(s.balls) !== snapshot;
  check("shot moves balls", moved);
  const atRest = s.balls.every((b) => b.potted || (b.vx === 0 && b.vy === 0));
  check("simulation comes to rest", atRest);
  check("shot recorded", s.lastShot !== null && s.shots === 1);

  // Roll-out realism: a soft strike rolls a believable distance and stops,
  // and a full-power strike never escapes the table.
  const softBalls = [{ id: 0, x: 0.3, y: 0.5, vx: 0, vy: 0, potted: false }];
  const soft = simulate(softBalls, { angle: 0, power: 1 / 7.4 }, 1);
  const softDist = softBalls[0].x - 0.3;
  check("soft shot rolls ~0.6–1.3 units then stops", softDist > 0.55 && softDist < 1.3 && softBalls[0].vx === 0, `dist ${softDist.toFixed(3)}`);
  const hardBalls = [{ id: 0, x: 0.3, y: 0.5, vx: 0, vy: 0, potted: false }];
  simulate(hardBalls, { angle: 25, power: 1 }, 1);
  check(
    "hard shot stays on the table and settles",
    hardBalls[0].x >= BALL_R - 0.01 && hardBalls[0].x <= TABLE_W - BALL_R + 0.01 && hardBalls[0].vx === 0
  );

  // Determinism: same state + same shot -> identical outcome
  const a = pool.init(42, { maxPower: 1 });
  const b = pool.init(42, { maxPower: 1 });
  pool.action(a, a.turn, actor(a.turn), { type: "shoot", angle: 27, power: 0.8, spin: 0.3 }, Date.now());
  pool.action(b, b.turn, actor(b.turn), { type: "shoot", angle: 27, power: 0.8, spin: 0.3 }, Date.now());
  check("simulation is deterministic (replayable for disputes)", JSON.stringify(a.balls) === JSON.stringify(b.balls));

  // Client replay equivalence: the exported simulate must land on the exact
  // server outcome from the pre-shot state - this powers the on-device
  // ball-flight animation, so any divergence would show as a visible snap.
  const pre = pool.init(42, { maxPower: 1 }).balls.map((x) => ({ ...x }));
  const replayed = pre.map((x) => ({ ...x }));
  simulate(replayed, { angle: 27, power: 0.8, spin: 0.3 }, 1);
  check("client-side replay matches the server outcome exactly", JSON.stringify(replayed) === JSON.stringify(a.balls));
  check("lastShot records spin for replay", a.lastShot?.spin === 0.3);

  // Wrong turn rejected
  const c = pool.init(42, { maxPower: 1 });
  const otherSeat = (c.turn === 0 ? 1 : 0) as Seat;
  let rejected = false;
  try {
    pool.action(c, otherSeat, actor(otherSeat), { type: "shoot", angle: 0, power: 0.5 }, Date.now());
  } catch {
    rejected = true;
  }
  check("out-of-turn shot rejected", rejected);

  // Bad power rejected
  let badPower = false;
  try {
    pool.action(c, c.turn, actor(c.turn), { type: "shoot", angle: 0, power: 5 }, Date.now());
  } catch {
    badPower = true;
  }
  check("power outside 0..1 rejected", badPower);

  // Ball in hand placement
  const d = pool.init(42, { maxPower: 1 });
  d.ballInHand[d.turn] = true;
  pool.action(d, d.turn, actor(d.turn), { type: "place", x: 0.5, y: 0.5 }, Date.now());
  check("ball-in-hand placement works", d.ballInHand[d.turn] === false && d.balls[0].x === 0.5);
  let clash = false;
  d.ballInHand[d.turn] = true;
  try {
    pool.action(d, d.turn, actor(d.turn), { type: "place", x: d.balls[1].x, y: d.balls[1].y }, Date.now());
  } catch {
    clash = true;
  }
  check("cannot place cue ball on top of another ball", clash);

  // Resign
  const e = pool.init(42, { maxPower: 1 });
  pool.action(e, e.turn, actor(e.turn), { type: "resign" }, Date.now());
  check("resign ends the match", !!e.result && e.result.winner !== e.turn, JSON.stringify(e.result));

  const v: any = poolView(s, 0);
  check("view exposes table geometry", !!v.table && v.table.pockets.length === 6);
  check("view exposes remaining counts", typeof v.remaining.solid === "number");
  check("view exposes 15s shot clock and pottedOrder", v.shotClockMs === 15_000 && Array.isArray(v.pottedOrder));
  const specView: any = poolView(s, null);
  check("spectator view sets yourSeat null and keeps turnMsLeft", specView.yourSeat === null && typeof specView.turnMsLeft === "number");

  // Full-power break shot stays inside playable table bounds with zero overlapping resting balls
  const brk = pool.init(7, { maxPower: 1 });
  pool.action(brk, brk.turn, actor(brk.turn), { type: "shoot", angle: 0, power: 1 }, Date.now());
  const allInBounds = brk.balls.every(
    (b) => b.potted || (b.x >= BALL_R - 0.002 && b.x <= TABLE_W - BALL_R + 0.002 && b.y >= BALL_R - 0.002 && b.y <= 1 - BALL_R + 0.002)
  );
  check("full-power break keeps every resting ball inside cushion bounds", allInBounds);
  check("lastShot stores preBalls for accurate opponent replay", Array.isArray(brk.lastShot?.preBalls) && brk.lastShot!.preBalls.length === 16);

  // 2D spin: left/right english diverges on cushion bounce; follow vs draw diverges after head-on hit
  const leftEng = pool.init(1, { maxPower: 1 });
  const rightEng = pool.init(1, { maxPower: 1 });
  for (const st of [leftEng, rightEng]) {
    st.balls.forEach((b) => { if (b.id !== 0) b.potted = true; });
    st.balls[0] = { id: 0, x: 0.55, y: 0.45, vx: 0, vy: 0, potted: false };
  }
  simulate(leftEng.balls, { angle: -90, power: 0.75, spinX: -0.95, spinY: 0 }, 1);
  simulate(rightEng.balls, { angle: -90, power: 0.75, spinX: 0.95, spinY: 0 }, 1);
  check("2D side english alters cushion rebound angle", Math.abs(leftEng.balls[0].x - rightEng.balls[0].x) > 0.05, `${leftEng.balls[0].x.toFixed(3)} vs ${rightEng.balls[0].x.toFixed(3)}`);

  const followSt = pool.init(1, { maxPower: 1 });
  const drawSt = pool.init(1, { maxPower: 1 });
  for (const st of [followSt, drawSt]) {
    st.balls.forEach((b) => { if (b.id !== 0 && b.id !== 1) b.potted = true; });
    const b1 = st.balls.find((b) => b.id === 1)!;
    st.balls[0] = { id: 0, x: 0.5, y: 0.5, vx: 0, vy: 0, potted: false };
    Object.assign(b1, { x: 1.0, y: 0.5, vx: 0, vy: 0, potted: false });
  }
  simulate(followSt.balls, { angle: 0, power: 0.65, spinX: 0, spinY: 0.95 }, 1);
  simulate(drawSt.balls, { angle: 0, power: 0.65, spinX: 0, spinY: -0.95 }, 1);
  check("follow spin pushes cue ball ahead of draw spin", followSt.balls[0].x > drawSt.balls[0].x + 0.12, `${followSt.balls[0].x.toFixed(3)} vs ${drawSt.balls[0].x.toFixed(3)}`);

  // SimEvent observer emits ball, cushion, and pocket events
  const evSt = pool.init(1, { maxPower: 1 });
  evSt.balls.forEach((b) => { if (b.id !== 0 && b.id !== 2) b.potted = true; });
  stPlace(evSt.balls, 0, 1.72, 0.28);
  stPlace(evSt.balls, 2, 1.88, 0.12);
  const kinds = new Set<string>();
  simulate(evSt.balls, { angle: -45, power: 0.45 }, 1, undefined, (ev) => kinds.add(ev.kind));
  check("simulate observer reports ball & pocket events", kinds.has("ball") && kinds.has("pocket"), [...kinds].join(","));

  function stPlace(balls: typeof evSt.balls, id: number, x: number, y: number) {
    const b = balls.find((item) => item.id === id)!;
    b.x = x;
    b.y = y;
    b.vx = 0;
    b.vy = 0;
    b.potted = false;
  }

  // 8-ball potted on the break re-spots without ending the match (arcade rule)
  const brk8 = pool.init(4, { maxPower: 1 });
  brk8.balls.forEach((b) => { b.potted = true; });
  stPlace(brk8.balls, 0, 1.66, 0.34);
  stPlace(brk8.balls, 1, 1.77, 0.23);
  stPlace(brk8.balls, 8, 1.88, 0.12);
  pool.action(brk8, brk8.turn, actor(brk8.turn), { type: "shoot", angle: -45, power: 0.55 }, Date.now());
  const eightAfterBreak = brk8.balls.find((b) => b.id === 8)!;
  check("8-ball potted on break re-spots and game continues", brk8.result === null && !eightAfterBreak.potted && brk8.lastShot?.eightRespot === true && !brk8.pottedOrder.includes(8), JSON.stringify(brk8.lastShot?.potted));

  // 8-ball + scratch on break re-spots 8-ball and hands opponent ball-in-hand
  const brk8s = pool.init(4, { maxPower: 1 });
  const brk8Shooter = brk8s.turn;
  brk8s.balls.forEach((b) => { b.potted = true; });
  stPlace(brk8s.balls, 0, 1.74, 0.26);
  stPlace(brk8s.balls, 8, 1.88, 0.12);
  pool.action(brk8s, brk8Shooter, actor(brk8Shooter), { type: "shoot", angle: -45, power: 0.72, spinY: 0.9 }, Date.now());
  const eightAfterScratch = brk8s.balls.find((b) => b.id === 8)!;
  check("8-ball + foul on break re-spots 8 and awards opponent ball-in-hand", brk8s.result === null && !eightAfterScratch.potted && brk8s.turn !== brk8Shooter && brk8s.ballInHand[brk8s.turn]);

  // Early 8-ball pot AFTER break loses the match
  const early8 = pool.init(4, { maxPower: 1 });
  early8.breakDone = true;
  const shooterE8 = early8.turn;
  early8.balls.forEach((b) => { b.potted = true; });
  stPlace(early8.balls, 0, 1.72, 0.28);
  stPlace(early8.balls, 1, 0.4, 0.7);
  stPlace(early8.balls, 8, 1.88, 0.12);
  pool.action(early8, shooterE8, actor(shooterE8), { type: "shoot", angle: -45, power: 0.55 }, Date.now());
  check("early 8-ball after break loses the match", early8.result !== null && early8.result.winner === (shooterE8 === 0 ? 1 : 0));

  // Potted-ball order tracking & canRepositionCue + confirmSpot
  const ord = pool.init(4, { maxPower: 1 });
  ord.breakDone = true;
  ord.ballInHand[ord.turn] = true;
  // Raw shoot rejected while ballInHand is true unless confirmSpot: true
  let rawRejected = false;
  try {
    pool.action(ord, ord.turn, actor(ord.turn), { type: "shoot", angle: 0, power: 0.3 }, Date.now());
  } catch {
    rawRejected = true;
  }
  check("raw shoot rejected while ballInHand active", rawRejected);
  // Multi-reposition before firing
  pool.action(ord, ord.turn, actor(ord.turn), { type: "place", x: 0.45, y: 0.45 }, Date.now());
  check("canRepositionCue stays true after placing cue ball", ord.canRepositionCue === true);
  pool.action(ord, ord.turn, actor(ord.turn), { type: "place", x: 0.55, y: 0.52 }, Date.now());
  check("cue ball can be repositioned again before shooting", ord.balls[0].x === 0.55 && ord.balls[0].y === 0.52);
  // Atomic confirmSpot shoots cleanly while ballInHand is true
  ord.ballInHand[ord.turn] = true;
  ord.balls.forEach((b) => { b.potted = true; });
  stPlace(ord.balls, 0, 1.72, 0.28);
  stPlace(ord.balls, 3, 1.88, 0.12);
  stPlace(ord.balls, 8, 0.5, 0.8);
  pool.action(ord, ord.turn, actor(ord.turn), { type: "shoot", angle: -45, power: 0.45, confirmSpot: true }, Date.now());
  check("confirmSpot fires shot and records pottedOrder", ord.pottedOrder.includes(3) && ord.groups[0] !== null);

  // 15-second shot clock expiry triggers foul -> opponent ball-in-hand, NO forfeit even after repeated timeouts
  const clk = pool.init(2, { maxPower: 1, shotClockMs: 15_000 });
  const t0 = clk.turnStartsAt;
  const firstSeat = clk.turn;
  check("shot clock initializes to 15s", clk.turnExpiresAt - t0 === 15_000);
  // Tick before expiry does not switch turn
  pool.tick!(clk, t0 + 14_000);
  check("turn unchanged before 15s expiry", clk.turn === firstSeat && clk.result === null);
  // Tick past expiry switches turn and grants opponent ball-in-hand
  pool.tick!(clk, t0 + 15_100);
  check("15s timeout awards ball-in-hand to opponent", clk.turn !== firstSeat && clk.ballInHand[clk.turn] === true && clk.result === null);
  // Repeated timeouts never forfeit the match (foul-only rule)
  for (let k = 1; k <= 5; k++) {
    pool.tick!(clk, t0 + 15_100 + k * 15_100);
  }
  check("repeated shot-clock timeouts never forfeit match", clk.result === null && clk.turnSeq >= 6);
}

// ----------------------------------------------------------- PENALTY DUEL
console.log("\n=== PENALTY DUEL ===");
{
  const cfg = { kicksPerPlayer: PENALTY_KICKS_PER_PLAYER, turnMs: PENALTY_TURN_MS, suddenDeath: true };
  const s = penalty.init(2, { ...cfg, kicksPerPlayer: 10 });
  let clock = Date.now() + 1000;
  check("five kicks each by default with a 15-second aim clock", penalty.init(2, cfg).config.kicksPerPlayer === 5 && penalty.init(2, cfg).config.turnMs === 15_000);
  check("host kick counts snap to 3, 5 or 10", penalty.init(2, { ...cfg, kicksPerPlayer: 4 }).config.kicksPerPlayer === 5 && penalty.init(2, { ...cfg, kicksPerPlayer: 9 }).config.kicksPerPlayer === 10);
  check("seed assigns a balanced first shooter", s.firstShooter === 0 && penalty.init(3, cfg).firstShooter === 1);
  check("flight time shrinks as power rises", penaltyFlightMs(0) === 1700 && penaltyFlightMs(1) === 900);
  const ballStart = penaltyBallAt({ x: 0.1, y: 0.1 }, 0.8, 0);
  const ballEnd = penaltyBallAt({ x: 0.1, y: 0.1 }, 0.8, 1);
  check("shared ball flight runs spot -> target", ballStart.x === 0.5 && ballStart.z === 0 && Math.abs(ballEnd.x - 0.1) < 1e-9 && ballEnd.z === 1 && Math.abs(ballEnd.y - 0.1) < 1e-9);

  // Aim phase: nothing exists to leak, and the keeper cannot act early.
  check("aim views expose no shot target to anyone", !JSON.stringify(penaltyView(s, 0, clock)).includes('"target"') && !JSON.stringify(penaltyView(s, 1, clock)).includes('"target"') && !JSON.stringify(penaltyView(s, null, clock)).includes('"target"'));
  let earlySaveRejected = false;
  try {
    penalty.action(s, 1, actor(1), { type: "save", target: { x: 0.5, y: 0.5 }, effort: 0.8, kickIndex: 0 }, clock);
  } catch {
    earlySaveRejected = true;
  }
  check("the keeper cannot dive before the shot is taken", earlySaveRejected);
  check("the shootout opens with a keeper countdown phase", s.phase === "ready");
  let shooterGuardRejected = false;
  try {
    penalty.action(s, 0, actor(0), { type: "ready", target: { x: 0.2, y: 0.55 }, kickIndex: 0 }, clock);
  } catch {
    shooterGuardRejected = true;
  }
  check("the shooter cannot take guard", shooterGuardRejected);
  penalty.action(s, 1, actor(1), { type: "ready", target: { x: 0.15, y: 0.55 }, kickIndex: 0 }, clock);
  check("the keeper sets guard position during the countdown", s.keeperStart.x === 0.15);
  let keeperShotRejected = false;
  try {
    penalty.action(s, 1, actor(1), { type: "shoot", target: { x: 0.5, y: 0.5 }, power: 0.5, kickIndex: 0 }, clock);
  } catch {
    keeperShotRejected = true;
  }
  check("the keeper cannot take the shooter's action", keeperShotRejected);

  const playKick = (
    state: ReturnType<typeof penalty.init>,
    shotTarget: { x: number; y: number },
    power: number,
    saveTarget: { x: number; y: number } | null,
    effort = 0.85,
    saveDelay = 30,
  ) => {
    if (state.phase === "ready") {
      const readyEnd = state.deadlineAt;
      penalty.tick?.(state, readyEnd + 1);
      clock = readyEnd + 500;
    }
    const idx = state.kicksTaken[0] + state.kicksTaken[1];
    const kicker = (idx % 2 === 0 ? state.firstShooter : 1 - state.firstShooter) as Seat;
    const keeper = (1 - kicker) as Seat;
    penalty.action(state, kicker, actor(kicker), { type: "shoot", target: shotTarget, power, kickIndex: idx }, clock);
    const flightMs = state.flightMs;
    if (saveTarget) {
      penalty.action(state, keeper, actor(keeper), { type: "save", target: saveTarget, effort, kickIndex: idx }, clock + saveDelay);
    }
    penalty.tick?.(state, clock + flightMs + 401);
    const revealEnd = state.deadlineAt;
    penalty.tick?.(state, revealEnd + 1);
    clock = revealEnd + 500;
    return state.kicksLog[state.kicksLog.length - 1];
  };

  // Flight phase: the locked shot becomes public ball flight for everyone.
  const readyEndS = s.deadlineAt;
  penalty.tick?.(s, readyEndS + 1);
  clock = readyEndS + 500;
  penalty.action(s, 0, actor(0), { type: "shoot", target: { x: 0.08, y: 0.12 }, power: 0.75, kickIndex: 0 }, clock);
  check("shooting starts the flight phase", s.phase === "flight" && s.flightAt === clock && s.flightMs === penaltyFlightMs(0.75));
  const keeperFlightView = penaltyView(s, 1, clock + 40);
  const spectatorFlightView = penaltyView(s, null, clock + 40);
  check("the keeper sees the ball in flight and can dive", keeperFlightView.phase === "flight" && keeperFlightView.flight?.target.x === 0.08 && keeperFlightView.canSave === true);
  check("spectators see the same public flight", spectatorFlightView.flight?.target.x === 0.08 && spectatorFlightView.myRole === null);
  check("the shooter view never exposes the keeper's pending dive", !("save" in penaltyView(s, 0, clock + 40)) && !JSON.stringify(penaltyView(s, 0, clock + 40)).includes('"effort"'));
  let secondShotRejected = false;
  try {
    penalty.action(s, 0, actor(0), { type: "shoot", target: { x: 0.5, y: 0.5 }, power: 0.5, kickIndex: 0 }, clock + 10);
  } catch {
    secondShotRejected = true;
  }
  check("a second shot cannot be submitted during flight", secondShotRejected);

  penalty.action(s, 1, actor(1), { type: "save", target: { x: 0.92, y: 0.88 }, effort: 0.9, kickIndex: 0 }, clock + 30);
  let adjustmentAccepted = true;
  try {
    // Keeper reads the flight and corrects the dive mid-air.
    penalty.action(s, 1, actor(1), { type: "save", target: { x: 0.08, y: 0.12 }, effort: 0.9, kickIndex: 0 }, clock + 40);
  } catch {
    adjustmentAccepted = false;
  }
  check("the keeper may adjust the dive during flight", adjustmentAccepted);
  penalty.tick?.(s, clock + s.flightMs + 401);
  check("a keeper who reads the flight and reaches the ball saves it (+1 keeper point)", s.kicksLog[0]?.outcome === "saved" && s.points[1] === 1 && s.points[0] === 0);
  const revealEnd0 = s.deadlineAt;
  penalty.tick?.(s, revealEnd0 + 1);
  clock = revealEnd0 + 500;
  check("roles alternate after every kick", penaltyView(s, 1, clock).myRole === "shooter" && penaltyView(s, 0, clock).myRole === "keeper");

  // Wrong-way dive: goal, and the striker banks the point.
  const goalKick = playKick(s, { x: 0.9, y: 0.85 }, 0.6, { x: 0.08, y: 0.12 }, 0.85);
  check("diving the wrong way concedes (+1 striker point)", goalKick?.outcome === "goal" && s.points[1] === 2);

  // No dive at all: a central shot is saved by the standing keeper, a corner shot scores.
  const standingSave = playKick(s, { x: 0.5, y: 0.5 }, 0.4, null);
  check("a central shot is saved by a keeper who stands his ground", standingSave?.outcome === "saved" && standingSave?.save.timedOut === true && s.points[1] === 3);
  const cornerNoDive = playKick(s, { x: 0.06, y: 0.1 }, 0.6, null);
  check("a corner shot beats a keeper who never moves", cornerNoDive?.outcome === "goal" && s.points[1] === 4);

  // Late dive: submitted as the ball arrives, the glove has physically travelled nowhere.
  const lateKick = playKick(s, { x: 0.1, y: 0.15 }, 0.6, { x: 0.1, y: 0.15 }, 1, penaltyFlightMs(0.6));
  check("a dive submitted at ball arrival cannot teleport to the corner", lateKick?.outcome === "goal");

  // Fingertips on a rocket: touch is not a save when the ball spins in anyway.
  const deflected = playKick(s, { x: 0.12, y: 0.2 }, 0.92, { x: 0.25, y: 0.2 }, 0.5, 20);
  check("a weak fingertip touch on a powerful shot still ends in a goal", deflected?.outcome === "goal" && /deflected in/i.test(deflected?.reason ?? ""));

  // Continuous tracking: updates streamed during flight move the glove for real.
  {
    const track = penalty.init(2, { ...cfg, kicksPerPlayer: 10 });
    const trackReadyEnd = track.deadlineAt;
    penalty.tick?.(track, trackReadyEnd + 1);
    const t0 = trackReadyEnd + 500;
    penalty.action(track, 0, actor(0), { type: "shoot", target: { x: 0.08, y: 0.12 }, power: 0.5, kickIndex: 0 }, t0);
    penalty.action(track, 1, actor(1), { type: "save", target: { x: 0.5, y: 0.55 }, effort: 0.6, kickIndex: 0 }, t0 + 80);
    penalty.action(track, 1, actor(1), { type: "save", target: { x: 0.2, y: 0.3 }, effort: 0.8, kickIndex: 0 }, t0 + 250);
    penalty.action(track, 1, actor(1), { type: "save", target: { x: 0.08, y: 0.12 }, effort: 0.9, kickIndex: 0 }, t0 + 450);
    penalty.tick?.(track, t0 + penaltyFlightMs(0.5) + 401);
    check("tracking the ball through flight gets the keeper there in time", track.kicksLog[0]?.outcome === "saved" && track.points[1] === 1);
  }

  // Woodwork and misses score nothing for either player.
  const postKick = playKick(s, { x: -0.02, y: 0.45 }, 0.6, { x: 0.5, y: 0.55 }, 0.8);
  check("off the post scores nobody a point", postKick?.outcome === "post");
  const barKick = playKick(s, { x: 0.5, y: -0.02 }, 0.6, { x: 0.5, y: 0.55 }, 0.8);
  check("off the crossbar scores nobody a point", barKick?.outcome === "bar");
  const wideKick = playKick(s, { x: -0.18, y: 0.5 }, 0.5, { x: 0.5, y: 0.55 }, 0.8);
  check("wide of the post is a miss", wideKick?.outcome === "miss" && /wide left/i.test(wideKick?.reason ?? ""));

  const viewAfter = penaltyView(s, 0, clock);
  const goalsTotal = s.kicksLog.filter((k) => k.outcome === "goal").length;
  const savesTotal = s.kicksLog.filter((k) => k.outcome === "saved").length;
  check("stats split goals, saves and misses per player", viewAfter.stats[0].goals + viewAfter.stats[1].goals === goalsTotal && viewAfter.stats[0].saves + viewAfter.stats[1].saves === savesTotal && viewAfter.stats[0].attempts === s.kicksTaken[0]);

  // Strategy scores both ways over a full regulation.
  clock = Date.now() + 1000;
  const sweep = penalty.init(2, { kicksPerPlayer: 3, turnMs: PENALTY_TURN_MS, suddenDeath: true });
  const sweepGoal = (state: ReturnType<typeof penalty.init>) => {
    const idx = state.kicksTaken[0] + state.kicksTaken[1];
    const kicker = (idx % 2 === 0 ? state.firstShooter : 1 - state.firstShooter) as Seat;
    return kicker === 0
      ? playKick(state, { x: 0.08, y: 0.12 }, 0.7, { x: 0.92, y: 0.88 }, 0.8)
      : playKick(state, { x: 0.5, y: 0.5 }, 0.4, { x: 0.5, y: 0.52 }, 0.85);
  };
  for (let i = 0; i < 6 && !sweep.result; i++) sweepGoal(sweep);
  check("a player who scores and saves every kick ends the shootout early", sweep.result?.winner === 0 && sweep.kicksTaken[0] <= 3 && sweep.kicksTaken[1] <= 3, JSON.stringify(sweep.result));

  // Sudden death: pairs only, never a winner while level.
  clock = Date.now() + 1000;
  const sudden = penalty.init(2, { kicksPerPlayer: 3, turnMs: PENALTY_TURN_MS, suddenDeath: true });
  for (let i = 0; i < 6; i++) playKick(sudden, { x: 0.5, y: 0.5 }, 0.4, { x: 0.5, y: 0.52 }, 0.85);
  check("level after regulation continues with no winner declared", sudden.result === null && penaltyView(sudden, 0, clock).suddenDeath === true);
  playKick(sudden, { x: 0.08, y: 0.12 }, 0.7, { x: 0.92, y: 0.88 }, 0.8); // seat 0 scores
  check("sudden death waits for the paired kick before deciding", sudden.result === null);
  playKick(sudden, { x: 0.08, y: 0.12 }, 0.7, { x: 0.92, y: 0.88 }, 0.8); // seat 1 scores too
  check("a level sudden-death pair plays on, winner still null", sudden.result === null && sudden.points[0] === sudden.points[1]);
  playKick(sudden, { x: 0.08, y: 0.12 }, 0.7, { x: 0.92, y: 0.88 }, 0.8); // seat 0 scores
  playKick(sudden, { x: -0.18, y: 0.5 }, 0.6, { x: 0.5, y: 0.55 }, 0.8); // seat 1 misses
  check("the second sudden-death pair settles the match", sudden.result?.winner === 0 && /sudden death/i.test(sudden.result?.reason ?? ""));

  // Aim-clock expiry and stale intents.
  const timed = penalty.init(2, { kicksPerPlayer: 5, turnMs: 5_000, suddenDeath: true });
  penalty.tick?.(timed, timed.deadlineAt + 1); // countdown -> aim
  penalty.tick?.(timed, timed.deadlineAt + 1); // aim expiry
  check("an expired shooter is charged a miss by the server clock", timed.kicksLog[0]?.shot.timedOut === true && timed.kicksLog[0]?.outcome === "miss" && timed.phase === "reveal");
  const nextShooter = (1 - timed.firstShooter) as Seat;
  let staleRejected = false;
  try {
    penalty.action(timed, nextShooter, actor(nextShooter), { type: "shoot", target: { x: 0.4, y: 0.4 }, power: 0.5, kickIndex: 0 }, timed.deadlineAt + 1);
  } catch {
    staleRejected = true;
  }
  check("a swipe from an expired kick cannot play into the next kick", staleRejected && timed.pending.shot === null && timed.kicksLog.length === 1);

  // Guard positioning: taking guard on the shot side saves without a dive.
  {
    const guard = penalty.init(2, { ...cfg, kicksPerPlayer: 10 });
    const readyDeadline = guard.deadlineAt;
    penalty.action(guard, 1, actor(1), { type: "ready", target: { x: 0.12, y: 0.55 }, kickIndex: 0 }, readyDeadline - 1000);
    penalty.tick?.(guard, readyDeadline + 1);
    const shootAt = guard.deadlineAt - 1000;
    penalty.action(guard, 0, actor(0), { type: "shoot", target: { x: 0.12, y: 0.5 }, power: 0.4, kickIndex: 0 }, shootAt);
    penalty.tick?.(guard, shootAt + penaltyFlightMs(0.4) + 401);
    check("a keeper who takes guard on the shot side saves without diving", guard.kicksLog[0]?.outcome === "saved" && guard.points[1] === 1);
  }

  const resign = penalty.init(2, cfg);
  penalty.action(resign, 0, actor(0), { type: "resign" }, Date.now() + 100);
  check("resigning ends the match for the other seat", resign.result?.winner === 1);
}

// ---------------------------------------------------------------- FUZZ
console.log("\n=== FUZZ (robustness under random play) ===");
{
  // Chess: random legal games must never throw or corrupt the board
  let chessCrashes = 0;
  let chessMoves = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const s = chess.init(seed, { minutesPerSide: 0, incrementSeconds: 0 });
    for (let n = 0; n < 80 && !s.result; n++) {
      const seat: Seat = s.turn === "w" ? s.whiteSeat : ((s.whiteSeat === 0 ? 1 : 0) as Seat);
      const moves = legalMoves(s, s.turn);
      if (!moves.length) break;
      const m = moves[Math.floor(Math.random() * moves.length)];
      try {
        chess.action(s, seat, actor(seat), { from: m.from, to: m.to, promotion: m.promotion });
        chessMoves++;
      } catch {
        chessCrashes++;
        break;
      }
    }
    if (s.board.filter(Boolean).length < 2) chessCrashes++;
  }
  check("12 random chess games complete without errors", chessCrashes === 0, `${chessCrashes} errors over ${chessMoves} moves`);

  // Pool: random shots must never crash or let a ball escape the table
  let poolCrashes = 0;
  let poolShots = 0;
  let poolOOB = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const s = pool.init(seed, { maxPower: 1 });
    for (let n = 0; n < 40 && !s.result; n++) {
      const seat = s.turn;
      if (s.ballInHand[seat]) {
        let placed = false;
        for (let attempt = 0; attempt < 25 && !placed; attempt++) {
          try {
            pool.action(s, seat, actor(seat), { type: "place", x: 0.1 + Math.random() * 1.8, y: 0.05 + Math.random() * 0.9 }, Date.now());
            placed = !s.ballInHand[seat];
          } catch {
            /* occupied spot - try again */
          }
        }
        if (!placed) continue;
      }
      // Random play must follow the real rule: call a pocket before shooting at
      // the black once the shooter's group is cleared.
      const grp = s.groups[seat];
      const cleared =
        !!grp &&
        s.balls.filter((b) => !b.potted && (grp === "solid" ? b.id >= 1 && b.id <= 7 : b.id >= 9 && b.id <= 15)).length === 0;
      if (cleared && s.calledPocket?.seat !== seat) {
        pool.action(s, seat, actor(seat), { type: "call-pocket", pocket: Math.floor(Math.random() * 6) }, Date.now());
      }
      try {
        pool.action(
          s, seat, actor(seat),
          { type: "shoot", angle: Math.random() * 360, power: 0.3 + Math.random() * 0.7, spin: Math.random() * 2 - 1 },
          Date.now()
        );
        poolShots++;
      } catch {
        poolCrashes++;
        break;
      }
      for (const b of s.balls) {
        if (!b.potted && (b.x < -0.001 || b.x > TABLE_W + 0.001 || b.y < -0.001 || b.y > 1.001)) poolOOB++;
        if (!b.potted && !Number.isFinite(b.x + b.y + b.vx + b.vy)) poolOOB++;
      }
    }
  }
  check("10 random pool games run without errors", poolCrashes === 0, `${poolCrashes} errors over ${poolShots} shots`);
  check("no ball ever escapes the table", poolOOB === 0, `${poolOOB} bad balls`);

  // Match-3: random 12×8 score-attack sessions must never crash, leave a hole,
  // settle with a live run, end a swap deadlocked, or break the scoring formula.
  let m3Crashes = 0;
  let m3Swaps = 0;
  let m3Holes = 0;
  let m3RunOrDeadlock = 0;
  let m3ScoreMismatch = 0;
  let m3Reshuffles = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const s = m3Init(seed);
    s.deadline = Date.now() + 120_000;
    for (let n = 0; n < 60 && !s.result; n++) {
      const r = Math.floor(Math.random() * 12);
      const c = Math.floor(Math.random() * 8);
      const horizontal = Math.random() < 0.5;
      const beforeScore = s.scores[0];
      const beforeSeq = s.fxSeq;
      try {
        match3.action(
          s, 0, actor(0),
          { from: [r, c], to: [r + (horizontal ? 0 : 1), c + (horizontal ? 1 : 0)] },
          Date.now()
        );
        m3Swaps++;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!/no match|neighbour|off the board/i.test(msg)) m3Crashes++;
      }
      match3.tick?.(s, Date.now());
      if (s.boards[0].length !== 12 || s.boards[0].some((row) => row.length !== 8)) m3Holes++;
      const seenIds = new Set<number>();
      for (const row of s.boards[0]) {
        for (const cell of row) {
          if (!cell || !Number.isInteger(cell.c) || cell.c < 0 || cell.c > 5) m3Holes++;
          if (cell?.id != null) {
            if (seenIds.has(cell.id)) m3Holes++;
            seenIds.add(cell.id);
          }
        }
      }
      if (findRuns(s.boards[0]).length > 0 || (!s.result && !findPotentialSwap(s.boards[0]))) m3RunOrDeadlock++;
      if (s.fxSeq !== beforeSeq && s.fx) {
        if (s.fx.reshuffled) m3Reshuffles++;
        const formulaOk = s.fx.steps.every(
          (st) => st.gained === Math.max(0, st.cleared - 2) * 60 + (st.chain >= 2 ? 1000 : 0)
        );
        const sum = s.fx.steps.reduce((a, st) => a + st.gained, 0);
        if (!formulaOk || s.scores[0] - beforeScore !== sum || s.fx.totalGain !== sum) m3ScoreMismatch++;
        if (JSON.stringify(s.fx.stages[s.fx.stages.length - 1]) !== JSON.stringify(s.boards[0])) m3RunOrDeadlock++;
      }
    }
  }
  check("10 random 12×8 match-3 sessions run without unexpected errors", m3Crashes === 0, `${m3Crashes} errors`);
  check("board never develops a hole, duplicate tile id or invalid gem", m3Holes === 0, `${m3Holes} bad cells over ${m3Swaps} swaps`);
  check("every settled board is run-free, playable and matches its final replay stage", m3RunOrDeadlock === 0, `${m3RunOrDeadlock} violations (${m3Reshuffles} reshuffles)`);
  check("every fuzz swap obeys reference wave scoring", m3ScoreMismatch === 0, `${m3ScoreMismatch} mismatches`);

  // Quiz: shared attempts and rapid ticking must never throw.
  let quizCrashes = 0;
  {
    const bank: Question[] = Array.from({ length: 10 }, (_, i) => ({
      id: i + 1, category: "x", kind: "mcq", prompt: `Q${i}`, answer: `a${i}`,
      options: [`a${i}`, `b${i}`, `c${i}`, `d${i}`],
    }));
    const s = quiz.init(3, { maxRounds: 20, categories: [], bank } as any);
    for (let t = 0; t < 400; t++) {
      const now = 1_000_000 + t * 250;
      try {
        quiz.tick?.(s, now);
        const current = s.question;
        if (current?.q && current.outcome === null && current.answers[0] === null && t % 7 === 0) {
          const answer = t % 14 === 0 ? current.q.answer : current.q.options![1];
          quiz.action(s, 0, actor(0), { round: s.round, questionId: current.q.id, text: answer }, now);
        }
        const afterMine = s.question;
        if (afterMine?.q && afterMine.outcome === null && afterMine.answers[1] === null && t % 11 === 0) {
          const answer = t % 22 === 0 ? afterMine.q.answer : afterMine.q.options![2];
          quiz.action(s, 1, actor(1), { round: s.round, questionId: afterMine.q.id, text: answer }, now);
        }
      } catch {
        quizCrashes++;
      }
    }
  }
  check("400 quiz ticks never throw", quizCrashes === 0, `${quizCrashes} errors`);
}

// ---------------------------------------------------- CHESS UNDO (practice)
console.log("\n=== CHESS UNDO ===");
{
  const cfg = { minutesPerSide: 10, incrementSeconds: 5 };
  const startBoard = chess.init(2, cfg).board;

  // Nothing to undo on a fresh game.
  const u0 = chess.init(2, cfg);
  let threw = "";
  try {
    chessUndo(u0, 0);
  } catch (e: any) {
    threw = e.message;
  }
  check("undo on a fresh game is refused", /No moves to undo/.test(threw), threw);

  // One move, one snapshot, exact restore.
  const u1 = chess.init(2, cfg);
  chess.action(u1, 0, actor(0), { from: 53, to: 45 }); // 1. f3
  check("a move pushes one snapshot", u1.undoStack?.length === 1, String(u1.undoStack?.length));
  chessUndo(u1, 0);
  check("undo restores the opening board", JSON.stringify(u1.board) === JSON.stringify(startBoard));
  check("undo restores the move list", u1.moves.length === 0);
  check("undo hands the turn back", u1.turn === "w");
  check("undo bumps undoSeq", (u1.undoSeq ?? 0) === 1);
  check("view exposes undoCount", chessView(u1).undoCount === 0);

  // Pair rewind: white moves, black answers, white undoes BOTH.
  const u2 = chess.init(2, cfg);
  chess.action(u2, 0, actor(0), { from: 53, to: 45 }); // 1. f3   (white = seat 0)
  chess.action(u2, 1, actor(1), { from: 12, to: 28 }); // 1... e5 (black = seat 1)
  chessUndo(u2, 0); // white takes back: bot reply + own move
  check("pair rewind drops both moves", u2.moves.length === 0, u2.moves.join(","));
  check("pair rewind returns to the taker's turn", u2.turn === "w");
  check("pair rewind restores the board", JSON.stringify(u2.board) === JSON.stringify(startBoard));

  // The responder can also undo just their own reply.
  const u3 = chess.init(2, cfg);
  chess.action(u3, 0, actor(0), { from: 53, to: 45 });
  chess.action(u3, 1, actor(1), { from: 12, to: 28 });
  chessUndo(u3, 1); // black rewinds only e5
  check("responder undo keeps the opener", u3.moves.length === 1 && u3.moves[0] === "f3", u3.moves.join(","));
  check("responder undo returns the turn", u3.turn === "b");

  // Undoing through a finished game (checkmate) reopens it.
  const u4 = chess.init(2, cfg);
  for (const [from, to, seat] of [
    [53, 45, 0],
    [12, 28, 1],
    [54, 38, 0],
    [3, 39, 1],
  ] as const) {
    chess.action(u4, seat, actor(seat), { from, to });
  }
  check("fool's mate finishes the game", !!u4.result);
  chessUndo(u4, 1);
  check("undo clears the result", u4.result === null);
  check("undo leaves three moves on the board", u4.moves.length === 3, String(u4.moves.length));
  check("undo hands the mated side its move back", u4.turn === "b");

  // Resign, then undo: the resignation is void.
  const u5 = chess.init(2, cfg);
  chess.action(u5, 0, actor(0), { from: 53, to: 45 });
  chess.action(u5, 1, actor(1), { type: "resign" });
  check("resign ends the game", !!u5.result);
  chessUndo(u5, 1);
  check("undo voids a resignation", u5.result === null && u5.resigned === null);

  // State survives the JSON round-trip the database performs.
  const u6 = chess.init(2, cfg);
  chess.action(u6, 0, actor(0), { from: 53, to: 45 });
  chess.action(u6, 1, actor(1), { from: 12, to: 28 });
  const rt = JSON.parse(JSON.stringify(u6));
  chessUndo(rt, 0);
  check("undo works after a JSON round-trip", rt.moves.length === 0 && rt.turn === "w");

  // Repeated presses keep stepping back, one move at a time.
  const u7 = chess.init(2, cfg);
  for (const [from, to, seat] of [
    [53, 45, 0],
    [12, 28, 1],
    [54, 38, 0],
  ] as const) {
    chess.action(u7, seat, actor(seat), { from, to });
  }
  chessUndo(u7, 0); // white takes back g4 (the bot has not answered yet)
  const afterFirst = u7.moves.length;
  chessUndo(u7, 0);
  const afterSecond = u7.moves.length;
  check("repeated undo keeps rewinding", afterSecond < afterFirst, `${afterFirst} -> ${afterSecond}`);
  let threwAgain = "";
  while (true) {
    try {
      chessUndo(u7, 0);
    } catch (e: any) {
      threwAgain = e.message;
      break;
    }
  }
  check("undo eventually runs out", /No moves to undo/.test(threwAgain), threwAgain);
  check("full rewind lands on the opening", u7.moves.length === 0 && u7.turn === "w");
}

// ------------------------------------------------- MATCH-3 POWER-UPS (Gem Rush)
console.log("\n=== MATCH-3 POWER-UPS ===");
{
  const cfg = { size: 8, colours: 6, targetCount: 40, targetColour: 1, seconds: 90 };
  // Fixture helper: checkerboard of colours 4/5 everywhere (no runs, no 2x2
  // squares possible), then paint the fixture gems on top with 0-3.
  function fixture(): any {
    const s = match3.init(4242, cfg);
    s.deadline = Date.now() + 120_000;
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 8; c++) s.boards[0][r][c] = { c: 4 + ((r + c) % 2), s: null };
    return s;
  }
  const set = (s: any, r: number, c: number, colour: number, sp: any = null) => {
    s.boards[0][r][c] = { c: colour, s: sp };
  };
  const nulls = (stage: any[][]) => stage.flat().filter((x: any) => x === null).length;
  const act = (s: any, from: [number, number], to: [number, number]) =>
    match3.action(s, 0, actor(0), { from, to }, Date.now());

  // -- Rocket: horizontal 4-in-a-line spawns a row-blaster on the swap cell.
  {
    const s = fixture();
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 4, 3, 1); set(s, 3, 2, 1); set(s, 4, 2, 0);
    act(s, [3, 2], [4, 2]);
    check("4-in-line spawns a Rocket", s.fx?.stages[0]?.[4]?.[2]?.s === "row", JSON.stringify(s.fx?.stages?.[0]?.[4]));
    check("rocket blast cells were the match", nulls(s.fx.stages[0]) === 3, String(nulls(s.fx.stages[0])));
  }

  // -- Rocket: vertical 4-in-a-line clears a column.
  {
    const s = fixture();
    set(s, 2, 4, 1); set(s, 3, 4, 1); set(s, 5, 4, 1); set(s, 4, 3, 1); set(s, 4, 4, 0);
    act(s, [4, 3], [4, 4]);
    check("vertical 4 spawns a column Rocket", s.fx?.stages[0]?.[4]?.[4]?.s === "col");
  }

  // -- Light Ball: 5-in-a-line spawns a colour clearer on the swap cell.
  {
    const s = fixture();
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 4, 3, 1); set(s, 4, 4, 1); set(s, 3, 2, 1); set(s, 4, 2, 0);
    act(s, [3, 2], [4, 2]);
    check("5-in-line spawns a Light Ball", s.fx?.stages[0]?.[4]?.[2]?.s === "ball", JSON.stringify(s.fx?.stages?.[0]?.[4]));
    check("light ball match cleared 4 gems + host", nulls(s.fx.stages[0]) === 4, String(nulls(s.fx.stages[0])));
  }

  // -- Light Ball activation: caught in any clear, it wipes its whole colour.
  {
    const s = fixture();
    set(s, 4, 0, 1); set(s, 4, 1, 1, "ball"); set(s, 3, 2, 1); set(s, 4, 2, 0);
    act(s, [3, 2], [4, 2]); // completes a 3-run straight through the ball
    const st0 = s.fx.stages[0];
    check("light ball clear wiped every colour-1 gem", st0[4][0] === null && st0[4][1] === null && st0[4][2] === null);
    check("light ball clear counted toward the meter", s.meters[0] >= 3, String(s.meters[0]));
  }

  // -- TNT: an L/T intersection spawns a 3x3 blaster at the crossing.
  {
    const s = fixture();
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 5, 2, 1); set(s, 6, 2, 1); set(s, 3, 2, 1); set(s, 4, 2, 0);
    act(s, [3, 2], [4, 2]);
    check("L/T spawns TNT at the crossing", s.fx?.stages[0]?.[4]?.[2]?.s === "bomb");
    check("TNT match cleared 4 gems + host", nulls(s.fx.stages[0]) === 4, String(nulls(s.fx.stages[0])));
  }

  // -- Propeller: a swap-completed 2x2 square is a legal move and spawns it.
  {
    const s = fixture();
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 5, 0, 1); set(s, 5, 2, 1);
    set(s, 4, 2, 5); // break the checker parity so the displaced gem forms no run
    act(s, [5, 2], [5, 1]); // brings colour 1 into the square (no 3-run needed)
    const st0 = s.fx.stages[0];
    check("2x2 square spawns a Propeller", st0[5][1]?.s === "prop", JSON.stringify(st0[5][1]));
    check("square cleared around the propeller", nulls(st0) === 3, String(nulls(st0)));
    check("propeller square counted toward the meter", s.meters[0] >= 3, String(s.meters[0]));
  }

  // -- Propeller activation: hunts the densest single-colour 3×3 cluster.
  {
    const s = fixture();
    set(s, 4, 2, 1); set(s, 4, 3, 1, "prop"); set(s, 3, 4, 1); set(s, 4, 4, 0);
    // Plant a unique run-free 6-gem colour-2 cluster centred at (6,5).
    for (const [r, c] of [[5, 4], [5, 5], [6, 5], [6, 6], [7, 4], [7, 6]] as const) set(s, r, c, 2);
    check("densestClusterCenter picks the unique 6-gem cluster", densestClusterCenter(s.boards[0]).join() === "6,5", densestClusterCenter(s.boards[0]).join());
    act(s, [3, 4], [4, 4]); // completes a 3-run straight through the propeller
    const st0 = s.fx.stages[0];
    check("propeller fires inside the match", st0[4][3] === null);
    const windowGone =
      [5, 6, 7].every((r) => [4, 5, 6].every((c) => st0[r][c] === null));
    check("propeller blasts the 3×3 at the densest same-colour cluster", windowGone);
    check("propeller 3×3 + triggering 3-run clear exactly 12 gems", nulls(st0) === 12, String(nulls(st0)));
  }

  // -- Same-colour no-op swaps can never claim a pre-existing square.
  {
    const s = fixture();
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 5, 0, 1); set(s, 5, 1, 1); // a square already sits here
    let threw = "";
    try {
      act(s, [4, 0], [4, 1]); // same colour - no-op, must be rejected
    } catch (e: any) {
      threw = e.message;
    }
    check("no-op swaps cannot farm propellers", /no match/i.test(threw), threw);
  }
}

// --------------------------------------- MATCH-3 DIRECT SPECIAL-SWAP COMBOS
console.log("\n=== MATCH-3 DIRECT COMBOS ===");
{
  const ROWS = 12, COLS = 8;
  function comboFixture(): Match3State {
    const s = match3.init(9090, { ...match3.defaults, rows: ROWS, cols: COLS, colours: 6, seconds: 90 });
    s.deadline = Date.now() + 120_000;
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) s.boards[0][r][c] = { c: 4 + ((r + c) % 2), s: null, id: r * COLS + c + 1 };
    return s;
  }
  const put = (s: Match3State, r: number, c: number, colour: number, sp: Special | null = null) => {
    s.boards[0][r][c] = { ...s.boards[0][r][c], c: colour, s: sp };
  };
  const plantSix = (s: Match3State, cr: number, cc: number, colour: number) => {
    for (const [dr, dc] of [[-1, -1], [-1, 0], [0, 0], [0, 1], [1, -1], [1, 1]] as const) {
      put(s, cr + dr, cc + dc, colour);
    }
  };
  const swap = (s: Match3State, from: [number, number], to: [number, number]): Match3Fx => {
    match3.action(s, 0, actor(0), { from, to }, Date.now());
    if (!s.fx) throw new Error("Expected swap fx");
    return s.fx;
  };
  const nulls = (st: (Cell | null)[][]) => st.flat().filter((x) => x === null).length;
  const areaGone = (st: (Cell | null)[][], r0: number, c0: number, r1: number, c1: number) => {
    for (let r = Math.max(0, r0); r <= Math.min(ROWS - 1, r1); r++)
      for (let c = Math.max(0, c0); c <= Math.min(COLS - 1, c1); c++) if (st[r][c] !== null) return false;
    return true;
  };

  // -- A single special next to a non-matching plain gem is NOT a direct swap.
  {
    const s = comboFixture();
    put(s, 4, 3, 1, "row");
    put(s, 4, 4, 0, null); // checkerboard 4 at (4,4) -> changing to 0 makes no run
    check("rocket + plain non-matching gem is locally illegal", !isLegalSwap(s.boards[0], [4, 3], [4, 4]));
    let threw = false;
    try { swap(s, [4, 3], [4, 4]); } catch { threw = true; }
    check("server rejects rocket + plain non-matching swap", threw && s.fx === null);
  }

  // -- Light Ball + plain gem: legal anywhere adjacent, wipes that gem's colour.
  {
    const s = comboFixture();
    put(s, 4, 3, 1, "ball");
    put(s, 4, 4, 0, null);
    put(s, 1, 1, 0); put(s, 7, 5, 0);
    const hints = findValidSwaps(s.boards[0]);
    check("Light Ball + gem appears as a direct special hint", hints.some((h) => h.kind === "special" && h.from.join() === "4,3" && h.to.join() === "4,4"));
    const fx = swap(s, [4, 3], [4, 4]);
    const st0 = fx.stages[0];
    check("Light Ball + gem = COLOUR WIPE", fx.combo === "COLOUR WIPE", String(fx.combo));
    check("COLOUR WIPE removes every gem of the swapped colour + the ball", st0[1][1] === null && st0[7][5] === null && st0[4][3] === null && st0[4][4] === null && nulls(st0) === 4, `nulls=${nulls(st0)}`);
    check("COLOUR WIPE scores (4 - 2) × 60 = 120 on wave 1", fx.steps[0].gained === 120, String(fx.steps[0].gained));
  }

  // -- Light Ball + Light Ball: full-board wipeout.
  {
    const s = comboFixture();
    put(s, 5, 3, 1, "ball");
    put(s, 5, 4, 2, "ball");
    const fx = swap(s, [5, 3], [5, 4]);
    check("Light Ball + Light Ball = TOTAL WIPEOUT", fx.combo === "TOTAL WIPEOUT", String(fx.combo));
    check("TOTAL WIPEOUT clears all 96 cells and scores (96 - 2) × 60 = 5,640", nulls(fx.stages[0]) === 96 && fx.steps[0].gained === 5640, `nulls=${nulls(fx.stages[0])}, gain=${fx.steps[0].gained}`);
  }

  // -- Light Ball + TNT / Rocket / Propeller: converts the whole colour & detonates them.
  for (const [sp, label] of [["bomb", "PRISM TNT"], ["row", "PRISM ROCKETS"], ["prop", "PRISM FLEET"]] as const) {
    const s = comboFixture();
    put(s, 4, 3, 1, "ball");
    put(s, 4, 4, 2, sp);
    put(s, 1, 1, 2); put(s, 1, 3, 2); put(s, 8, 6, 2);
    check(`Light Ball + ${sp} fixture has no accidental pre-runs`, findRuns(s.boards[0]).length === 0);
    const fx = swap(s, [4, 3], [4, 4]);
    const st0 = fx.stages[0];
    check(`Light Ball + ${sp} = ${label}`, fx.combo === label, String(fx.combo));
    check(`${label} detonates every converted colour-2 gem plus the ball`, st0[1][1] === null && st0[1][3] === null && st0[8][6] === null && st0[4][3] === null && st0[4][4] === null && nulls(st0) >= 12, `nulls=${nulls(st0)}`);
    check(`${label} creates no bonus on a direct combo`, fx.steps[0].specialCreated === null);
  }

  // -- Rocket + Rocket: full row + full column through the drop cell.
  {
    const s = comboFixture();
    put(s, 6, 3, 1, "row");
    put(s, 6, 4, 2, "col");
    const fx = swap(s, [6, 3], [6, 4]); // dragged rocket lands at (6,4)
    const st0 = fx.stages[0];
    const crossGone = areaGone(st0, 6, 0, 6, 7) && areaGone(st0, 0, 4, 11, 4);
    check("Rocket + Rocket = CROSS BLAST", fx.combo === "CROSS BLAST", String(fx.combo));
    check("CROSS BLAST clears exactly row + column (8 + 12 - 1 = 19)", crossGone && nulls(st0) === 19, `nulls=${nulls(st0)}`);
  }

  // -- Rocket + TNT: 3 rows + 3 columns.
  {
    const s = comboFixture();
    put(s, 5, 3, 1, "row");
    put(s, 5, 4, 2, "bomb");
    const fx = swap(s, [5, 3], [5, 4]);
    const st0 = fx.stages[0];
    const gone = areaGone(st0, 4, 0, 6, 7) && areaGone(st0, 0, 3, 11, 5);
    check("Rocket + TNT = MEGA CROSS", fx.combo === "MEGA CROSS", String(fx.combo));
    check("MEGA CROSS clears 3 rows + 3 cols (24 + 36 - 9 = 51)", gone && nulls(st0) === 51, `nulls=${nulls(st0)}`);
  }

  // -- TNT + TNT: 5×5 blast around the drop cell (including edge clamping).
  {
    const s = comboFixture();
    put(s, 5, 3, 1, "bomb");
    put(s, 5, 4, 2, "bomb");
    const fx = swap(s, [5, 3], [5, 4]);
    check("TNT + TNT = MEGA TNT", fx.combo === "MEGA TNT", String(fx.combo));
    check("MEGA TNT clears exactly 5×5 = 25 cells", areaGone(fx.stages[0], 3, 2, 7, 6) && nulls(fx.stages[0]) === 25, `nulls=${nulls(fx.stages[0])}`);

    const edge = comboFixture();
    put(edge, 0, 0, 1, "bomb");
    put(edge, 0, 1, 2, "bomb");
    const edgeFx = swap(edge, [0, 0], [0, 1]);
    check("MEGA TNT clamps cleanly at the top-left corner (3×4 = 12)", areaGone(edgeFx.stages[0], 0, 0, 2, 3) && nulls(edgeFx.stages[0]) === 12, `nulls=${nulls(edgeFx.stages[0])}`);
  }

  // -- Propeller + Rocket / TNT / Propeller: carries the blast to the densest cluster(s).
  {
    const s = comboFixture();
    plantSix(s, 8, 6, 2);
    put(s, 3, 2, 1, "prop");
    put(s, 3, 3, 0, "row");
    const fx = swap(s, [3, 2], [3, 3]);
    const st0 = fx.stages[0];
    check("Propeller + Rocket = SKY CROSS at the densest cluster", fx.combo === "SKY CROSS" && areaGone(st0, 8, 0, 8, 7) && areaGone(st0, 0, 6, 11, 6), String(fx.combo));
    check("SKY CROSS clears row + col + both swapped specials (19 + 2 = 21)", nulls(st0) === 21, `nulls=${nulls(st0)}`);
  }
  {
    const s = comboFixture();
    plantSix(s, 8, 5, 2);
    put(s, 3, 2, 1, "prop");
    put(s, 3, 3, 0, "bomb");
    const fx = swap(s, [3, 2], [3, 3]);
    const st0 = fx.stages[0];
    check("Propeller + TNT = SKY NUKE (5×5 at cluster + swapped pair = 27)", fx.combo === "SKY NUKE" && areaGone(st0, 6, 3, 10, 7) && nulls(st0) === 27, `nulls=${nulls(st0)}, combo=${fx.combo}`);
  }
  {
    const s = comboFixture();
    plantSix(s, 2, 2, 2);
    plantSix(s, 9, 5, 3);
    put(s, 5, 3, 1, "prop");
    put(s, 5, 4, 0, "prop");
    const fx = swap(s, [5, 3], [5, 4]);
    const st0 = fx.stages[0];
    const both = areaGone(st0, 1, 1, 3, 3) && areaGone(st0, 8, 4, 10, 6);
    check("Propeller + Propeller = DOUBLE STRIKE on two non-overlapping clusters", fx.combo === "DOUBLE STRIKE" && both && nulls(st0) === 20, `nulls=${nulls(st0)}, combo=${fx.combo}`);
  }
}

// -------------------------- MATCH-3 INSTANT PREDICTION & BLAST FX METADATA
console.log("\n=== MATCH-3 INSTANT PREDICTION & BLAST FX ===");
{
  // 1. Bit-exact parity over many consecutive live swaps (cascades, spawns, refills).
  let movesChecked = 0;
  let multiWave = 0;
  for (const seed of [11, 42, 777, 2026, 9090]) {
    const s = match3.init(seed, { ...match3.defaults, seconds: 300 });
    const t0 = Date.now();
    s.startedAt = t0;
    s.deadline = t0 + 300_000;
    for (let step = 0; step < 8; step++) {
      const now = t0 + step * 900 + 120;
      const mv = findValidSwaps(s.boards[0])[step % 3 === 0 ? 0 : (step * 7) % findValidSwaps(s.boards[0]).length];
      if (!mv) break;
      // Detached JSON snapshot — exactly what the browser receives over HTTP
      // (in-process match3View shares `s.boards[0]`, which `action` then mutates).
      const viewBefore = JSON.stringify(match3View(s, 0, now));
      const detached = JSON.parse(viewBefore) as ReturnType<typeof match3View>;
      const pred = predictMatch3Swap(detached, mv.from, mv.to, now);
      match3.action(s, 0, actor(0), { from: mv.from, to: mv.to }, now);
      movesChecked++;
      if ((s.fx?.maxChain ?? 0) >= 2) multiWave++;
      const same =
        JSON.stringify(detached) === viewBefore && // prediction never mutates its input
        boardFingerprint(pred.board) === boardFingerprint(s.boards[0]) &&
        pred.scores[0] === s.scores[0] &&
        pred.randState === s.randStates[0] &&
        pred.nextId === s.nextIds![0] &&
        pred.fx?.seq === s.fx?.seq &&
        JSON.stringify(pred.fx?.stages) === JSON.stringify(s.fx?.stages) &&
        JSON.stringify(pred.fx?.steps) === JSON.stringify(s.fx?.steps);
      if (!same) {
        check(`prediction parity seed=${seed} step=${step}`, false, "predicted state diverged from server action");
        break;
      }
      // Every clear stage nulls exactly the gems listed in `popped`.
      for (let k = 0; k < s.fx!.steps.length; k++) {
        const nullCount = s.fx!.stages[k * 2].flat().filter((x) => x === null).length;
        if (s.fx!.steps[k].popped?.length !== nullCount) {
          check("step popped list matches nulled cells", false, `step ${k}: popped=${s.fx!.steps[k].popped?.length} nulls=${nullCount}`);
          break;
        }
      }
    }
  }
  check(`client prediction is bit-exact with server action (${movesChecked} swaps, ${multiWave} cascades)`, movesChecked >= 35);

  // 2. Concurrent opponent move between snapshot and commit: board/score/refill still match.
  {
    const now = Date.now();
    const s = match3.init(31337, { ...match3.defaults, seconds: 300 });
    s.deadline = now + 300_000;
    const view = match3View(s, 0, now);
    const mine = findValidSwaps(s.boards[0])[0];
    const pred = predictMatch3Swap(view, mine.from, mine.to, now + 10);
    const theirs = findValidSwaps(s.boards[1])[1] ?? findValidSwaps(s.boards[1])[0];
    match3.action(s, 1, actor(1), { from: theirs.from, to: theirs.to }, now + 5);
    match3.action(s, 0, actor(0), { from: mine.from, to: mine.to }, now + 10);
    check(
      "opponent move between predict & commit keeps my board/score/RNG identical",
      boardFingerprint(pred.board) === boardFingerprint(s.boards[0]) &&
        pred.scores[0] === s.scores[0] &&
        pred.randState === s.randStates[0] &&
        pred.nextId === s.nextIds![0] &&
        s.fx!.seq === pred.fx!.seq + 1
    );
  }

  // 3. Direct combos + blast descriptors & prediction parity on special boards.
  const checker = (): Match3State => {
    const st = match3.init(5150, { ...match3.defaults, seconds: 90 });
    st.deadline = Date.now() + 90_000;
    for (let r = 0; r < 12; r++)
      for (let c = 0; c < 8; c++) st.boards[0][r][c] = { c: 4 + ((r + c) % 2), s: null, id: r * 8 + c + 1 };
    return st;
  };
  const nulls = (b: (Cell | null)[][]) => b.flat().filter((x) => x === null).length;
  const parityCombo = (
    st: Match3State,
    from: [number, number],
    to: [number, number]
  ): Match3Fx => {
    const now = Date.now();
    const pred = predictMatch3Swap(JSON.parse(JSON.stringify(match3View(st, 0, now))), from, to, now);
    match3.action(st, 0, actor(0), { from, to }, now);
    check(
      `${st.fx?.combo}: direct combo prediction matches server`,
      boardFingerprint(pred.board) === boardFingerprint(st.boards[0]) &&
        pred.scores[0] === st.scores[0] &&
        JSON.stringify(pred.fx) === JSON.stringify(st.fx)
    );
    return st.fx!;
  };

  {
    const st = checker();
    st.boards[0][5][3] = { c: 1, s: "row", id: 900 };
    st.boards[0][5][4] = { c: 2, s: "bomb", id: 901 };
    const fx = parityCombo(st, [5, 3], [5, 4]);
    const b = fx.steps[0].blasts[0];
    check(
      "MEGA CROSS emits 3 swept rows + 3 swept cols",
      fx.combo === "MEGA CROSS" && b.rows?.join() === "4,5,6" && b.cols?.join() === "3,4,5" && fx.swap?.to.join() === "5,4"
    );
    check("MEGA CROSS popped list covers all 51 cleared gems", fx.steps[0].popped?.length === 51 && nulls(fx.stages[0]) === 51);
  }
  {
    const st = checker();
    st.boards[0][5][3] = { c: 1, s: "bomb", id: 900 };
    st.boards[0][5][4] = { c: 2, s: "bomb", id: 901 };
    const fx = parityCombo(st, [5, 3], [5, 4]);
    check("MEGA TNT emits true 5×5 radius=2 shockwave", fx.steps[0].blasts[0]?.radius === 2);
  }
  {
    const st = checker();
    st.boards[0][4][3] = { c: 1, s: "ball", id: 900 };
    st.boards[0][4][4] = { c: 0, s: null, id: 901 };
    st.boards[0][1][1] = { c: 0, s: null, id: 902 };
    st.boards[0][7][5] = { c: 0, s: null, id: 903 };
    const fx = parityCombo(st, [4, 3], [4, 4]);
    const b = fx.steps[0].blasts[0];
    check("COLOUR WIPE carries target colour + lightning arc targets", b.colour === 0 && (b.targets?.length ?? 0) >= 3);
  }
  {
    const st = checker();
    for (const [r, c] of [[5, 4], [5, 5], [6, 5], [6, 6], [7, 4], [7, 6]] as const) st.boards[0][r][c] = { c: 2, s: null, id: r * 8 + c + 1 };
    st.boards[0][3][2] = { c: 1, s: "prop", id: 900 };
    st.boards[0][3][3] = { c: 0, s: "bomb", id: 901 };
    const fx = parityCombo(st, [3, 2], [3, 3]);
    const propBlast = fx.steps[0].blasts.find((x) => x.kind === "prop");
    const nuke = fx.steps[0].blasts.find((x) => x.kind === "bomb");
    check(
      "Propeller flight starts at swap & impacts the target cluster (not its old cell)",
      propBlast?.from?.join() === "3,3" && propBlast.at.join() === "6,5" && nuke?.radius === 2 && nuke.at.join() === "6,5",
      JSON.stringify(fx.steps[0].blasts)
    );
  }

  // 4. Stale replay trimming: token & score remain, heavy stage snapshots drop after TTL.
  {
    const now = Date.now();
    const st = match3.init(8080, { ...match3.defaults, seconds: 300 });
    st.deadline = now + 300_000;
    const mv = findValidSwaps(st.boards[0])[0];
    match3.action(st, 0, actor(0), { from: mv.from, to: mv.to }, now);
    const fresh = match3View(st, 0, now + 500);
    const stale = match3View(st, 0, now + FX_STAGE_TTL_MS + 10);
    check(
      "view ships stages while fresh & trims them after TTL",
      (fresh.fx?.stages.length ?? 0) >= 2 &&
        stale.fx?.stages.length === 0 &&
        stale.fx?.seq === fresh.fx?.seq &&
        stale.fx?.totalGain === fresh.fx?.totalGain &&
        JSON.stringify(stale).length < JSON.stringify(fresh).length / 2
    );
  }

  // 5. Illegal prediction throws without touching the view.
  {
    const st = match3.init(4242, { ...match3.defaults, seconds: 90 });
    const view = match3View(st, 0, Date.now());
    const before = JSON.stringify(view);
    let bad: [number, number][] | null = null;
    for (let r = 0; r < 12 && !bad; r++)
      for (let c = 0; c < 7 && !bad; c++)
        if (!isLegalSwap(view.board, [r, c], [r, c + 1])) bad = [[r, c], [r, c + 1]];
    let threw = false;
    try {
      if (bad) predictMatch3Swap(view, bad[0] as [number, number], bad[1] as [number, number], Date.now());
    } catch {
      threw = true;
    }
    check("illegal prediction throws & leaves view untouched", threw && JSON.stringify(view) === before);
  }
}

// ------------------------------------------------ MATCH-3 ADVENTURE LEVELS
console.log("\n=== MATCH-3 LEVELS ===");
{
  type LDef = any;
  type LState = any;

  const def = (over: Partial<LDef> = {}): LDef => ({
    id: 900,
    title: "Test Level",
    chapter: 1,
    seed: 777,
    size: 8,
    colours: 5,
    moves: 20,
    goals: [{ type: "score", target: 500 }],
    crateCells: [],
    crateHp: 0,
    starScores: [400, 900, 1500],
    coinBase: 60,
    ...over,
  });

  // Hand-built state on a run-free (r*3+c) % colours pattern.
  const hand = (over: Partial<LDef> & { crates?: [number, number, number][] } = {}): LState => {
    const size = over.size ?? 8;
    const colours = over.colours ?? 6;
    const board: any[][] = [];
    for (let r = 0; r < size; r++) {
      const row: any[] = [];
      for (let c = 0; c < size; c++) row.push({ c: (r * 3 + c) % colours, s: null });
      board.push(row);
    }
    const crateGrid: number[][] = Array.from({ length: size }, () => new Array(size).fill(0));
    let total = 0;
    for (const [r, c, hp] of over.crates ?? []) {
      crateGrid[r][c] = hp;
      board[r][c] = null;
      total++;
    }
    return {
      def: def({ size, colours, ...over }),
      board,
      crates: crateGrid,
      movesLeft: over.moves ?? 20,
      score: 0,
      collected: new Array(colours).fill(0),
      cratesTotal: total,
      cratesLeft: total,
      randState: 987654321,
      fx: null,
      event: null,
      result: null,
    };
  };
  const set = (s: LState, r: number, c: number, colour: number, sp: any = null) => {
    s.board[r][c] = { c: colour, s: sp };
  };
  const nulls = (stage: any[][]) => stage.flat().filter((x: any) => x === null).length;

  // -- Determinism: same def => identical boards and refill streams.
  {
    const d = def({ crateCells: [[7, 1], [7, 6], [6, 3]], crateHp: 1 });
    const a = createAttempt(d);
    const b = createAttempt(d);
    check("levels are deterministic per seed", JSON.stringify(a.board) === JSON.stringify(b.board) && a.randState === b.randState);
    check("generated board has no instant matches", findRuns(a.board).length === 0);
    check("generated board is solvable", hasValidMove(a));
    check("crates placed and gem-free", a.cratesTotal === 3 && a.board[7][1] === null && a.crates[7][1] === 1);
    const other = createAttempt(def({ seed: 778 }));
    check("different seed -> different board", JSON.stringify(a.board) !== JSON.stringify(other.board));
  }

  // -- Move basics: valid swap consumes a move and scores; invalid ones do not.
  {
    const s = hand();
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 4, 3, 1); set(s, 3, 2, 1); set(s, 4, 2, 0);
    const bad = tryMove(s, [0, 0], [0, 2]);
    check("non-adjacent swap rejected", /neighbour/.test(bad.error ?? ""), bad.error);
    check("rejected swap costs no move", s.movesLeft === 20 && !bad.consumed);
    set(s, 0, 0, 5); set(s, 0, 1, 5);
    const same = tryMove(s, [0, 0], [0, 1]);
    check("same-colour swap rejected", /different gems/.test(same.error ?? ""), same.error);
    const off = tryMove(s, [0, 0], [8, 0]);
    check("off-board swap rejected", /off the board/.test(off.error ?? ""), off.error);

    const noop = tryMove(s, [1, 1], [1, 2]);
    check("noop swap makes no match", /no match/.test(noop.error ?? ""), noop.error);
    check("noop swap costs no move", s.movesLeft === 20);
    const good = tryMove(s, [3, 2], [4, 2]);
    check("valid swap consumes exactly one move", good.consumed === true && s.movesLeft === 19);
    check("valid swap scores", s.score >= 30, String(s.score));
    check("cascade stages recorded for replay", (s.fx?.stages?.length ?? 0) >= 2);
  }

  // -- Horizontal 4 in a level spawns a Rocket (shared power-up suite).
  {
    const s = hand();
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 4, 3, 1); set(s, 3, 2, 1); set(s, 4, 2, 0);
    tryMove(s, [3, 2], [4, 2]);
    check("level mode: 4-in-line spawns Rocket", s.fx?.stages?.[0]?.[4]?.[2]?.s === "row");
  }

  // -- 5-in-line spawns a Light Ball in level mode.
  {
    const s = hand();
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 4, 3, 1); set(s, 4, 4, 1); set(s, 3, 2, 1); set(s, 4, 2, 0);
    set(s, 5, 4, 2); // break the column-4 parity that would turn this into an L/T
    tryMove(s, [3, 2], [4, 2]);
    check("level mode: 5-in-line spawns Light Ball", s.fx?.stages?.[0]?.[4]?.[2]?.s === "ball", JSON.stringify(s.fx?.stages?.[0]?.[4]));
  }

  // -- 2x2 square swap is legal in levels and spawns a Propeller.
  {
    const s = hand();
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 5, 0, 1); set(s, 5, 2, 1); set(s, 4, 2, 5);
    const res = tryMove(s, [5, 2], [5, 1]);
    check("level mode: square swap accepted", !res.error, res.error);
    check("level mode: square spawns Propeller", s.fx?.stages?.[0]?.[5]?.[1]?.s === "prop");
  }

  // -- Crate goals: an adjacent clear breaks the crate and wins the level.
  {
    const s = hand({ goals: [{ type: "crates", target: 1 }], crates: [[4, 4, 1]] });
    set(s, 2, 3, 1); set(s, 3, 3, 1); set(s, 4, 2, 1); set(s, 4, 3, 0);
    const crateSwap = tryMove(s, [4, 3], [4, 4]);
    check("swapping with a crate rejected", /Crates cannot/.test(crateSwap.error ?? ""), crateSwap.error);
    const res = tryMove(s, [4, 2], [4, 3]);
    check("adjacent clear breaks the crate", s.crates[4][4] === 0 && s.cratesLeft === 0);
    check("crate goal wins the level", res.result?.won === true, JSON.stringify(res.result));
    check("win awards at least one star", (res.result?.stars ?? 0) >= 1);
  }

  // -- Crate gravity: gems stop on crates, holes stay under them, healing on break.
  {
    const s = hand({ crates: [[4, 3, 2]] });
    const before = s.movesLeft;
    const h1 = hammer(s, 7, 3);
    check("hammer on a gem is accepted", h1.error === undefined, h1.error);
    check("hammer costs no move", s.movesLeft === before);
    // After compaction the trapped cell (5,3) is an empty hole under the crate.
    check("hole stays under the crate (no refill)", s.board[5][3] === null, JSON.stringify(s.board[5][3]));
    check("gems above the hole compacted down", s.board[6][3] !== null);
    hammer(s, 4, 3); // hp 2 -> 1
    check("crate survives first hit", s.crates[4][3] === 1);
    check("hole still there while crate stands", s.board[5][3] === null);
    hammer(s, 4, 3); // hp 1 -> 0, breaks
    check("crate breaks on second hit", s.crates[4][3] === 0 && s.cratesLeft === 0);
    let colFull = true;
    for (let r = 0; r < 8; r++) if (s.board[r][3] === null) colFull = false;
    check("breaking the crate heals the hole (column refills)", colFull);
    check("hammering never consumed a move", s.movesLeft === before);
  }

  // -- Collect goal + Light Ball activation counting every gem of the colour.
  {
    const s = hand({ goals: [{ type: "collect", target: 10, colour: 2 }] });
    set(s, 2, 3, 2); set(s, 4, 3, 2); set(s, 3, 3, 2, "ball"); // pre-existing run through a ball
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 3, 2, 1); set(s, 4, 2, 0); // plus a fresh 3-run swap
    const res = tryMove(s, [3, 2], [4, 2]);
    check("light ball wiped the whole colour", (s.collected[2] ?? 0) >= 10, String(s.collected[2]));
    check("collect goal completes the level", res.result?.won === true, JSON.stringify(res.result));
    check("ball cell cleared", s.fx?.stages?.[0]?.[3]?.[3] === null || s.board[3][3] === null);
  }

  // -- Score goal, star thresholds and the view contract.
  {
    const d = def({ goals: [{ type: "score", target: 50 }], starScores: [100, 300, 600] });
    check("starsFor counts thresholds", starsFor(99, d) === 0 && starsFor(100, d) === 1 && starsFor(300, d) === 2 && starsFor(600, d) === 3);
    const s = hand({ goals: [{ type: "score", target: 50 }], starScores: [100, 300, 10000] });
    s.score = 350;
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 4, 3, 1); set(s, 3, 2, 1); set(s, 4, 2, 0);
    const res = tryMove(s, [3, 2], [4, 2]);
    check("score goal wins", res.result?.won === true);
    check("stars scale with score", res.result?.stars === 2, JSON.stringify(res.result));
    const v = levelView(s);
    check("view exposes goals progress", Array.isArray(v.goals) && v.goals[0].done === true);
    check("view exposes stars + movesLeft", v.stars === 2 && v.movesLeft === 19);
  }

  // -- Out of moves loses; extra-moves reopens the attempt.
  {
    const s = hand({ goals: [{ type: "score", target: 100000 }], moves: 1 });
    set(s, 4, 0, 1); set(s, 4, 1, 1); set(s, 4, 3, 1); set(s, 3, 2, 1); set(s, 4, 2, 0);
    const res = tryMove(s, [3, 2], [4, 2]);
    check("moves exhausted without goals -> lost", res.result?.won === false && /Out of moves/.test(res.result?.reason ?? ""), JSON.stringify(res.result));
    const again = tryMove(s, [3, 2], [4, 2]);
    check("finished attempt refuses further moves", !!again.error);
    addMoves(s, 5);
    check("extra moves reopen the attempt", s.result === null && s.movesLeft === 5);
    const hammerAfter = hammer(s, 0, 0);
    check("play resumes after extra moves", hammerAfter.error === undefined);
  }

  // -- Deadlock detection: a two-colour checkerboard has no productive swap.
  {
    const dead: LState = {
      ...hand({ colours: 2 }),
      board: Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => ({ c: (r + c) % 3, s: null }))),
    };
    check("stripe board is dead (deadlock detectable)", hasValidMove(dead) === false);
  }

  // -- Fuzz: random legal play over generated levels never corrupts state.
  {
    let fuzzErr = 0;
    let fuzzMoves = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const s = createAttempt(def({ seed, crateCells: seed % 2 ? [[7, 2], [6, 5], [7, 5]] : [], crateHp: seed % 2 ? 1 : 0, colours: 4 + (seed % 3) }));
      s.movesLeft = 10_000;
      for (let n = 0; n < 120 && !s.result; n++) {
        // find any productive swap by brute force on a copy
        let played = false;
        outer: for (let r = 0; r < 8 && !played; r++) {
          for (let c = 0; c < 8 && !played; c++) {
            for (const [dr, dc] of [[0, 1], [1, 0]] as const) {
              const r2 = r + dr, c2 = c + dc;
              if (r2 > 7 || c2 > 7) continue;
              const a = s.board[r][c], b = s.board[r2][c2];
              if (!a || !b || a.c === b.c) continue;
              const before = JSON.stringify(s.board);
              const res = tryMove(s, [r, c], [r2, c2]);
              if (res.error) {
                if (JSON.stringify(s.board) !== before) { fuzzErr++; console.log("    board mutated on rejected move!"); }
                continue;
              }
              fuzzMoves++;
              played = true;
              break outer;
            }
          }
        }
        if (!played) break;
        for (const row of s.board) for (const cell of row) {
          if (cell === null) continue;
          if (!Number.isInteger(cell.c) || cell.c < 0 || cell.c > 8) fuzzErr++;
        }
      }
    }
    check("level fuzz: no corruption across random play", fuzzErr === 0, `${fuzzErr} errors over ${fuzzMoves} moves`);
  }
}

// ---------------------------------------------------------------- LEADERBOARD MATH
console.log("\n=== LEADERBOARD MATH ===");
{
  check("points: 1 win = 100", pointsFor(1, 1) === 110);
  check("points: 3W/10M = 400", pointsFor(3, 10) === 400);
  check("points: negatives clamp to 0 inputs", pointsFor(-1, -5) === 0);
  check("level: 0 pts = Lv1", levelForPoints(0) === 1);
  check("level: 99 pts = Lv1", levelForPoints(99) === 1);
  check("level: 100 pts = Lv2", levelForPoints(100) === 2);
  check("level: 400 pts = Lv3", levelForPoints(400) === 3);
  check("level: 10000 pts = Lv11", levelForPoints(10000) === 11);
  check("match minutes clamp at 120", clampMatchMinutes(999) === 120);
  check("match minutes clamp at 0", clampMatchMinutes(-5) === 0 && clampMatchMinutes(NaN) === 0);
  check("hours: 90 min = 1.5h", hoursFromMinutes(90) === 1.5);
  check("winRate: 3/10 = 30", winRate(3, 10) === 30 && winRate(0, 0) === 0);
  const DAY = 86400000;
  const asOf = 1_800_000_000_000;
  const wk = periodWindow("week", asOf);
  check("week window is 7d with 7d previous", wk.to - (wk.from ?? 0) === 7 * DAY && wk.prevTo === wk.from && wk.to - wk.prevTo === 7 * DAY);
  const mo = periodWindow("month", asOf);
  check("month window is 30d", mo.to - (mo.from ?? 0) === 30 * DAY && mo.prevTo === mo.from);
  const all = periodWindow("all", asOf);
  check("all-time window open-ended, prev ends 7d ago", all.from === null && all.prevFrom === null && all.prevTo === asOf - 7 * DAY);
  check("badges: rookie has none", badgesFor({ wins: 0, matches: 0, gamesPlayed: 0, level: 1 }).length === 0);
  check(
    "badges: earned from stats only",
    badgesFor({ wins: 25, matches: 50, gamesPlayed: 3, level: 10 }).join(",") ===
      "First victory,10 wins,25 wins,50 matches,All-rounder,Level 5,Level 10"
  );
}

// ---------------------------------------------------------------- WORD FRENZY
console.log("\n=== WORD FRENZY ===");
{
  const wfActor = (seat: number) => ({ userId: seat + 1, name: `P${seat + 1}`, seat: seat as any });
  const s = wordfrenzy.init(4242, { seconds: 120, seats: 4 });
  const t0 = s.startedAt;
  check("7 letters generated", s.letters.length === 7);
  check("same seed = same letters", wordfrenzy.init(4242, { seconds: 120, seats: 4 }).letters.join("") === s.letters.join(""));
  check("different seed = different letters", wordfrenzy.init(4243, { seconds: 120, seats: 4 }).letters.join("") !== s.letters.join(""));
  let fair = true;
  for (const seed of [1, 2, 3, 42, 999, 7777]) {
    const st = wordfrenzy.init(seed, { seconds: 120, seats: 4 });
    const words = formableWords(st.letters);
    if (words.filter((w) => w.length >= 3).length < 12 || !words.some((w) => w.length >= 5)) fair = false;
  }
  check("letter sets are always playable (12+ words, one 5+)", fair);
  check("deadline is server-set from config", s.deadline - s.startedAt === 120000);
  const s60 = wordfrenzy.init(7, { seconds: 60, seats: 2 });
  check("60s config clamped into deadline", s60.deadline - s60.startedAt === 60000);

  const formable = formableWords(s.letters);
  const four = formable.find((w) => w.length === 4)!;
  const threeA = formable.find((w) => w.length === 3 && w !== four)!;
  const threeB = formable.filter((w) => w.length === 3 && w !== threeA && w !== four)[1] ?? formable.find((w) => w.length === 3)!;

  wordfrenzy.action(s, 0 as any, wfActor(0), { word: four.toUpperCase() }, t0);
  check("valid word scores by length table", s.scores[0] === SCORE_BY_LENGTH[4] && s.words[0].includes(four));

  let dupErr = "";
  try {
    wordfrenzy.action(s, 0 as any, wfActor(0), { word: four }, t0 + 1000);
  } catch (e: any) {
    dupErr = e.message;
  }
  check("duplicate submission rejected", /already/i.test(dupErr), dupErr);

  let lettersErr = "";
  try {
    wordfrenzy.action(s, 0 as any, wfActor(0), { word: "zzzz" }, t0 + 2000);
  } catch (e: any) {
    lettersErr = e.message;
  }
  check("unavailable letters rejected", /letters you don't have/i.test(lettersErr), lettersErr);

  // A 3-letter permutation of the set that is NOT in the dictionary.
  let nonsense = "";
  outer: for (const a of s.letters)
    for (const b of s.letters)
      for (const c of s.letters) {
        const w = a + b + c;
        if (canFormWord(w, s.letters) && !isDictionaryWord(w)) {
          nonsense = w;
          break outer;
        }
      }
  let dictErr = "";
  try {
    wordfrenzy.action(s, 0 as any, wfActor(0), { word: nonsense }, t0 + 3000);
  } catch (e: any) {
    dictErr = e.message;
  }
  check("non-dictionary word rejected", nonsense !== "" && /valid English/i.test(dictErr), dictErr || nonsense);

  let shortErr = "";
  try {
    wordfrenzy.action(s, 1 as any, wfActor(1), { word: "a" }, t0 + 3000);
  } catch (e: any) {
    shortErr = e.message;
  }
  check("1-letter word rejected", /at least 3/i.test(shortErr), shortErr);

  // Tiebreak: seat0 one 4-letter (4pts, best 4) vs seat1 two 3-letter (2+2=4pts, best 2)
  const s2 = wordfrenzy.init(4242, { seconds: 120, seats: 4 });
  wordfrenzy.action(s2, 0 as any, wfActor(0), { word: four }, t0);
  wordfrenzy.action(s2, 1 as any, wfActor(1), { word: threeA }, t0);
  wordfrenzy.action(s2, 1 as any, wfActor(1), { word: threeB }, t0 + 1000);
  check("tied points use best-word tiebreak setup", s2.scores[0] === 4 && s2.scores[1] === 4 && s2.bestWordPoints[0] === 4 && s2.bestWordPoints[1] === 2);
  wordfrenzy.tick?.(s2, t0 + 121000);
  check("longest word breaks the tie", s2.result?.winner === 0, JSON.stringify(s2.result));

  let lateErr = "";
  try {
    wordfrenzy.action(s2, 0 as any, wfActor(0), { word: threeA }, t0 + 122000);
  } catch (e: any) {
    lateErr = e.message;
  }
  check("submissions after time-up rejected", /time is up/i.test(lateErr), lateErr);
  check("finished state detected", wordfrenzy.isFinished(s2));
}

// ---------------------------------------------------------------- CURRENCY DISPLAY
console.log("\n=== CURRENCY ===");
{
  check("unknown currency falls back to NGN", currencyOption("XXX").code === "NGN" && currencyOption(null).code === "NGN");
  check("500 credits = ₦7,500 at reference rate", formatCreditValue(500, "NGN").includes("7,500"));
  check("500 credits = $5.00", formatCreditValue(500, "USD").includes("5.00"));
  check("zero balance formats cleanly", formatCreditValue(0, "USD").includes("0.00"));
}

// ---------------------------------------------------------------- ACHIEVEMENTS
console.log("\n=== ACHIEVEMENTS ===");
{
  const rookie = earnedAchievements({ wins: 0, matches: 0, points: 0, level: 1, gamesPlayed: 0, hours: 0 });
  check("rookie earns nothing", rookie.every((a) => !a.earned));
  const pro = earnedAchievements({ wins: 30, matches: 60, points: 1500, level: 12, gamesPlayed: 4, hours: 12 });
  const earnedIds = pro.filter((a) => a.earned).map((a) => a.id);
  check(
    "veteran earns the full set",
    ["first-victory", "ten-wins", "twentyfive-wins", "fifty-matches", "all-rounder", "rising-star", "pro-gamer", "centurion", "marathon"].every((id) => earnedIds.includes(id)),
    earnedIds.join(",")
  );
  check("level points curve matches levelForPoints", pointsForLevel(1) === 0 && pointsForLevel(2) === 100 && pointsForLevel(3) === 400 && pointsForLevel(11) === 10000);
  check("progress is 0 at level start, ~half mid-level", levelProgress(0, 1) === 0 && levelProgress(250, 2) === 0.5 && levelProgress(99999, 2) === 1);
  const mid = earnedAchievements({ wins: 7, matches: 20, points: 400, level: 3, gamesPlayed: 2, hours: 3 });
  const tenWins = mid.find((a) => a.id === "ten-wins")!;
  check("achievement progress tracks current/target", tenWins.progress.current === 7 && tenWins.progress.target === 10 && Math.abs(tenWins.progress.ratio - 0.7) < 1e-9 && !tenWins.earned);
  const firstWin = mid.find((a) => a.id === "first-victory")!;
  check("earned achievement progress is full", firstWin.earned && firstWin.progress.ratio === 1);
}

// ---------------------------------------------------------------- PRESENCE / LOBBY VISIBILITY
console.log("\n=== PRESENCE ===");
{
  const now = 1_800_000_000_000;
  check("host seen just now is online", isHostOnline(new Date(now - 1000), now));
  check("host at window edge is online", isHostOnline(new Date(now - HOST_ONLINE_WINDOW_MS), now));
  check("host unseen past window is offline", !isHostOnline(new Date(now - HOST_ONLINE_WINDOW_MS - 1), now));
  check("host never seen is offline", !isHostOnline(null, now) && !isHostOnline(undefined, now));
  check(
    "room with free seat + online host is joinable",
    roomIsJoinable({ playerCount: 1, maxPlayers: 2, hostLastSeenAt: new Date(now - 5000) }, now)
  );
  check(
    "full room is never joinable",
    !roomIsJoinable({ playerCount: 2, maxPlayers: 2, hostLastSeenAt: new Date(now - 5000) }, now)
  );
  check(
    "room with offline host is not joinable",
    !roomIsJoinable({ playerCount: 1, maxPlayers: 2, hostLastSeenAt: new Date(now - 300000) }, now)
  );
  check(
    "practice rooms ignore host presence but still respect seats",
    roomIsJoinable({ playerCount: 1, maxPlayers: 2, hostLastSeenAt: null, isPractice: true }, now) &&
      !roomIsJoinable({ playerCount: 2, maxPlayers: 2, hostLastSeenAt: null, isPractice: true }, now)
  );
}

// ---------------------------------------------------------------- CREDIT REVIEW POLICY
{
  const clean = assessCreditRisk({ amount: 160, expectedAmount: 160, accountAgeHours: 500, openReports: 0, creditsLastHour: 160, creditsLast24h: 160 });
  check("ordinary prize credits clean (instant to balance)", !clean.needsReview);
  check("large single credit is held for review", assessCreditRisk({ amount: CREDIT_REVIEW_LIMITS.largeCredit, expectedAmount: CREDIT_REVIEW_LIMITS.largeCredit }).needsReview);
  check("amount mismatch is held for review", assessCreditRisk({ amount: 999, expectedAmount: 160 }).reasons.includes("amount_mismatch"));
  check("restricted account prize is held", assessCreditRisk({ amount: 100, isRestricted: true }).reasons.includes("account_restricted"));
  check("two open reports held, one is not", assessCreditRisk({ amount: 100, openReports: 2 }).needsReview && !assessCreditRisk({ amount: 100, openReports: 1 }).needsReview);
  check("new account large win held", assessCreditRisk({ amount: 600, accountAgeHours: 2 }).reasons.includes("new_account_large_credit"));
  check("new account small win still instant", !assessCreditRisk({ amount: 100, accountAgeHours: 2 }).needsReview);
  check("heavy velocity held", assessCreditRisk({ amount: 2000, creditsLastHour: 4000, creditsLast24h: 4000 }).reasons.includes("velocity_1h"));
}

// ---------------------------------------------------------------- AVATAR COSMETICS
{
  check("starter avatars are free", avatarPrice("fox") === 0 && avatarPrice("dragon") === 0);
  check("cosmetic drops cost Style Points", avatarPrice("phoenix") > avatarPrice("frog") && avatarPrice("unicorn") > 0);
  const owned = parseOwnedAvatars("phoenix", "wolf");
  check("owned set = free + purchased + currently equipped (grandfathered)", owned.includes("fox") && owned.includes("phoenix") && owned.includes("wolf") && !owned.includes("unicorn"));
}

console.log(`\n================ ${pass} passed, ${fail} failed ================\n`);
process.exit(fail === 0 ? 0 : 1);
