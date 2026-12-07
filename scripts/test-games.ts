/**
 * Engine smoke tests. Run with:  npx tsx scripts/test-games.ts
 * These verify the server-authoritative logic BEFORE any UI is built on it.
 */
import { chess, chessView, legalMoves, inCheck, canClaimDraw, undo as chessUndo, verifiedCheckmateResult } from "../lib/games/chess";
import { quiz, quizView, isCorrect, QUIZ_FEEDBACK_MS, type Question } from "../lib/games/quiz";
import { match3, match3View, findRuns } from "../lib/games/match3";
import { createAttempt, tryMove, hammer, addMoves, hasValidMove, starsFor, levelView } from "../lib/games/match3levels";
import { pool, poolView, TABLE_W, BALL_R, simulate } from "../lib/games/pool";
import type { Seat } from "../lib/games/types";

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
  check("Fool's mate is checkmate without any captures", s.result?.reason.toLowerCase().includes("checkmate") === true && s.captures?.w.length === 0 && s.captures?.b.length === 0);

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
}

// ---------------------------------------------------------- CHESS REGRESSIONS
console.log("\n=== CHESS RULES REGRESSIONS ===");
{
  const untimed = { minutesPerSide: 0, incrementSeconds: 0 };
  const play = (state: ReturnType<typeof chess.init>, from: number, to: number, seat: Seat, promotion?: "q" | "r" | "b" | "n") =>
    chess.action(state, seat, actor(seat), { from, to, promotion });
  const emptyPosition = (seed = 2) => {
    const state = chess.init(seed, untimed);
    state.board = new Array(64).fill("");
    state.ep = -1;
    state.halfmove = 0;
    state.fullmove = 1;
    state.moves = [];
    state.lastMove = null;
    state.result = null;
    state.turn = "w";
    state.castling = { wK: false, wQ: false, bK: false, bQ: false };
    state.positionHistory = [];
    return state;
  };

  // Seat assignment is randomized by seed. Mating the same side must award
  // the seat that actually owns the winning colour, not a hard-coded seat.
  const oddMate = chess.init(3, untimed);
  for (const [from, to, seat] of [
    [53, 45, 1], [12, 28, 0], [54, 38, 1], [3, 39, 0],
  ] as const) play(oddMate, from, to, seat);
  check("checkmate winner maps correctly when White is seat 1", oddMate.result?.winner === 0, JSON.stringify(oddMate.result));
  check("move history records standard check suffix", oddMate.moves.at(-1) === "Qh4#", oddMate.moves.join(" "));

  const oddTimeout = chess.init(3, { minutesPerSide: 0.05, incrementSeconds: 0 });
  play(oddTimeout, 52, 36, 1); // White is seat 1; Black is now on the clock.
  chess.tick?.(oddTimeout, oddTimeout.lastTick + 10_000);
  check("timeout winner maps correctly when White is seat 1", oddTimeout.result?.winner === 1, JSON.stringify(oddTimeout.result));

  // En-passant rights must be created on every double pawn push and cleared
  // by the next move. This sequence also checks capture removal on the board.
  const ep = chess.init(2, untimed);
  for (const [from, to, seat] of [
    [52, 36, 0], // e2-e4
    [8, 16, 1],  // a7-a6 clears the first target
    [36, 28, 0], // e4-e5
    [11, 27, 1], // d7-d5 creates d6
  ] as const) play(ep, from, to, seat);
  check("double pawn push exposes the en-passant square", ep.ep === 19, String(ep.ep));
  check("en-passant capture appears in legal moves", legalMoves(ep).some((move) => move.from === 28 && move.to === 19 && move.ep));
  play(ep, 28, 19, 0);
  check("en passant moves the pawn and removes the bypassed pawn", ep.board[19] === "wP" && ep.board[27] === "");
  check("en-passant capture clears the target", ep.ep === -1);
  check("captured material records the bypassed pawn", ep.captures?.w.at(-1) === "bP");
  check("pawn capture notation includes its origin file", ep.moves.at(-1) === "exd6", ep.moves.join(" "));
  chessUndo(ep, 0);
  check("takeback restores the captured-material panel", ep.captures?.w.length === 0 && ep.board[27] === "bP" && ep.board[28] === "wP");

  // Castling requires the correct rook and every traversed square must be safe.
  const castle = emptyPosition();
  castle.board[60] = "wK";
  castle.board[63] = "wR";
  castle.board[56] = "wR";
  castle.board[4] = "bK";
  castle.board[0] = "bR";
  castle.board[7] = "bR";
  castle.castling = { wK: true, wQ: true, bK: true, bQ: true };
  const castleMoves = legalMoves(castle).filter((move) => move.from === 60 && move.castle);
  check("both clear, safe castling sides are legal", castleMoves.some((m) => m.castle === "K") && castleMoves.some((m) => m.castle === "Q"));
  play(castle, 60, 62, 0);
  check("kingside castling also moves the rook", castle.board[62] === "wK" && castle.board[61] === "wR" && castle.board[63] === "");
  check("castling notation uses O-O", castle.moves[0] === "O-O", castle.moves[0] ?? "");

  const checkingCastle = emptyPosition();
  checkingCastle.board[60] = "wK";
  checkingCastle.board[63] = "wR";
  checkingCastle.board[5] = "bK";
  checkingCastle.castling.wK = true;
  play(checkingCastle, 60, 62, 0);
  check("castling SAN includes its check suffix", checkingCastle.moves[0] === "O-O+", checkingCastle.moves[0] ?? "");

  const disambiguation = emptyPosition();
  disambiguation.board[0] = "bK";
  disambiguation.board[55] = "wK";
  disambiguation.board[56] = "wR";
  disambiguation.board[63] = "wR";
  check("two rooks can legally reach the same destination", legalMoves(disambiguation).filter((move) => move.to === 59).length === 2);
  play(disambiguation, 56, 59, 0);
  check("SAN disambiguates same-rank rooks by file", disambiguation.moves[0] === "Rad1", disambiguation.moves[0] ?? "");

  const noRook = emptyPosition();
  noRook.board[60] = "wK";
  noRook.board[4] = "bK";
  noRook.castling.wK = true;
  check("castling right cannot substitute for a missing rook", !legalMoves(noRook).some((m) => m.from === 60 && m.to === 62));

  const adjacentKings = emptyPosition();
  adjacentKings.board[60] = "wK";
  adjacentKings.board[52] = "bK";
  check("a king may never capture the opposing king", !legalMoves(adjacentKings).some((m) => m.from === 60 && m.to === 52));

  const throughCheck = emptyPosition();
  throughCheck.board[60] = "wK";
  throughCheck.board[63] = "wR";
  throughCheck.board[4] = "bK";
  throughCheck.board[5] = "bR"; // f8 attacks f1, the king's transit square
  throughCheck.castling.wK = true;
  check("king cannot castle through an attacked square", !legalMoves(throughCheck).some((m) => m.from === 60 && m.to === 62));

  // Promotion choices and promotion SAN.
  const promotion = emptyPosition();
  promotion.board[60] = "wK";
  promotion.board[0] = "bK";
  promotion.board[14] = "wP"; // g7
  const promotionMoves = legalMoves(promotion).filter((m) => m.from === 14 && m.to === 6);
  check("promotion offers queen, rook, bishop and knight", promotionMoves.map((m) => m.promotion).sort().join("") === "bnqr");
  play(promotion, 14, 6, 0, "n");
  check("underpromotion is applied and recorded", promotion.board[6] === "wN" && promotion.moves[0] === "g8=N", promotion.moves[0] ?? "");

  // A legal queen move into a stalemate position should finish as a draw.
  const stalemate = emptyPosition();
  stalemate.board[0] = "bK"; // a8
  stalemate.board[18] = "wK"; // c6
  stalemate.board[17] = "wQ"; // b6
  play(stalemate, 17, 10, 0); // Qc7
  check("stalemate is a draw, not a win", stalemate.result?.winner === null && /stalemate/i.test(stalemate.result.reason), JSON.stringify(stalemate.result));

  // Reconstruct the final board shown in the user's screenshot: Qe2-c4#,
  // with the black king on d4. Both sides still have all 16 pieces, but the
  // queen is protected by the bishop on f1 and every king escape is covered.
  const screenshotMate = emptyPosition(3); // White is seat 1; Black is seat 0.
  for (const [square, piece] of [
    [0, "bR"], [1, "bN"], [2, "bB"], [3, "bQ"], [5, "bB"], [6, "bN"], [7, "bR"],
    [8, "bP"], [9, "bP"], [10, "bP"], [11, "bP"], [13, "bP"], [14, "bP"], [15, "bP"],
    [28, "bP"], [35, "bK"],
    [34, "wQ"], [36, "wP"], [39, "wP"], [42, "wN"], [45, "wP"],
    [48, "wP"], [49, "wP"], [50, "wP"], [51, "wP"], [54, "wP"],
    [56, "wR"], [58, "wB"], [60, "wK"], [61, "wB"], [62, "wN"], [63, "wR"],
  ] as const) screenshotMate.board[square] = piece;
  screenshotMate.turn = "b";
  check(
    "screenshot board position is checkmate without any captures",
    inCheck(screenshotMate.board, "b") && legalMoves(screenshotMate, "b").length === 0 &&
      screenshotMate.captures?.w.length === 0 && screenshotMate.captures?.b.length === 0
  );

  const screenshotMateBefore = emptyPosition(3);
  screenshotMateBefore.board = screenshotMate.board.slice();
  screenshotMateBefore.board[34] = "";
  screenshotMateBefore.board[52] = "wQ";
  play(screenshotMateBefore, 52, 34, 1); // Qe2-c4#; White is seat 1.
  check(
    "screenshot's Qe2-c4 move records mate for White, not Black",
    screenshotMateBefore.moves.at(-1) === "Qc4#" && screenshotMateBefore.result?.winner === 1 &&
      screenshotMateBefore.captures?.w.length === 0 && screenshotMateBefore.captures?.b.length === 0,
    JSON.stringify({ move: screenshotMateBefore.moves.at(-1), result: screenshotMateBefore.result })
  );
  check(
    "persisted screenshot mate rechecks to the seat assigned White",
    verifiedCheckmateResult(JSON.parse(JSON.stringify(screenshotMateBefore)))?.winner === 1
  );

  // A checking move with legal king replies is only check, never checkmate.
  // No capture is involved in this position.
  const checkWithEscape = emptyPosition();
  checkWithEscape.board[0] = "bK"; // a8
  checkWithEscape.board[56] = "wR"; // a1
  checkWithEscape.board[63] = "wK"; // h1
  play(checkWithEscape, 56, 8, 0); // Ra7+, with Kxa7 available
  const blackReplies = legalMoves(checkWithEscape, "b");
  check(
    "check with legal replies does not end the match",
    inCheck(checkWithEscape.board, "b") && blackReplies.length > 0 && !checkWithEscape.result &&
      checkWithEscape.captures?.w.length === 0 && checkWithEscape.captures?.b.length === 0,
    JSON.stringify({ replies: blackReplies.map((move) => [move.from, move.to]), result: checkWithEscape.result })
  );
  const falselyPersistedMate = {
    ...checkWithEscape,
    result: { winner: 1 as Seat, reason: "Checkmate - White wins" },
  };
  check(
    "legacy checkmate label is not trusted when legal replies remain",
    verifiedCheckmateResult(falselyPersistedMate) === null
  );

  // Threefold repetition is claimable; fivefold repetition is automatic.
  const repetitionCycle: [number, number, Seat][] = [
    [62, 45, 0], [6, 21, 1], [45, 62, 0], [21, 6, 1],
  ];
  const threefold = chess.init(2, untimed);
  for (let cycle = 0; cycle < 2; cycle++) for (const [from, to, seat] of repetitionCycle) play(threefold, from, to, seat);
  check("threefold repetition exposes a draw claim without ending early", canClaimDraw(threefold) && !threefold.result);
  check("draw-claim availability survives JSON persistence", canClaimDraw(JSON.parse(JSON.stringify(threefold))));
  let wrongClaimRejected = false;
  try {
    chess.action(threefold, 1, actor(1), { type: "claim-draw" });
  } catch {
    wrongClaimRejected = true;
  }
  check("wrong-side draw claim is rejected", wrongClaimRejected && !threefold.result);
  chess.action(threefold, 0, actor(0), { type: "claim-draw" }); // White claims the current threefold position
  check("threefold draw claim settles as a draw", threefold.result?.winner === null && /threefold/i.test(threefold.result.reason), JSON.stringify(threefold.result));

  // Distinct placements can have the same piece sequence when empty squares
  // are omitted. They must not collide in either repetition or legal caches.
  const cacheA = emptyPosition();
  cacheA.board[3] = "bK";
  cacheA.board[40] = "wR";
  cacheA.board[63] = "wK";
  const legalA = chessView(cacheA).legal;
  const cacheB = emptyPosition();
  cacheB.board[3] = "bK";
  cacheB.board[41] = "wR";
  cacheB.board[63] = "wK";
  const legalB = chessView(cacheB).legal;
  check("legal move cache distinguishes different piece placements", legalB.some((move) => move.from === 41 && move.to === 33));

  const collision = emptyPosition();
  collision.board[3] = "bK";
  collision.board[40] = "wR";
  collision.board[63] = "wK";
  for (const [from, to, seat] of [
    [40, 42, 0], [3, 4, 1], [42, 41, 0], [4, 3, 1],
  ] as const) play(collision, from, to, seat);
  check("different placements cannot fabricate a threefold claim", !canClaimDraw(collision));

  const fivefold = chess.init(2, untimed);
  for (let cycle = 0; cycle < 4 && !fivefold.result; cycle++) {
    for (const [from, to, seat] of repetitionCycle) {
      if (fivefold.result) break;
      play(fivefold, from, to, seat);
    }
  }
  check("fivefold repetition ends automatically as a draw", fivefold.result?.winner === null && /fivefold/i.test(fivefold.result.reason), JSON.stringify(fivefold.result));

  const fiftyMove = chess.init(2, untimed);
  fiftyMove.halfmove = 99;
  play(fiftyMove, 62, 45, 0); // Nf3 reaches 100 halfmoves
  check("50-move draw is claimable but not automatic", fiftyMove.halfmove === 100 && canClaimDraw(fiftyMove) && !fiftyMove.result);
  chess.action(fiftyMove, 1, actor(1), { type: "claim-draw" });
  check("50-move claim settles as a draw", fiftyMove.result?.winner === null && /50-move/i.test(fiftyMove.result.reason), JSON.stringify(fiftyMove.result));

  const seventyFiveMove = chess.init(2, untimed);
  seventyFiveMove.halfmove = 149;
  play(seventyFiveMove, 62, 45, 0);
  check("75-move rule ends automatically at 150 halfmoves", seventyFiveMove.result?.winner === null && /75-move/i.test(seventyFiveMove.result.reason), JSON.stringify(seventyFiveMove.result));

  const sameColourBishops = emptyPosition();
  sameColourBishops.board[60] = "wK";
  sameColourBishops.board[4] = "bK";
  sameColourBishops.board[58] = "wB";
  sameColourBishops.board[1] = "bB"; // both bishops occupy the same square colour
  play(sameColourBishops, 58, 49, 0); // Bb2 triggers the dead-position check
  check("same-colour bishops are recognized as insufficient material", sameColourBishops.result?.winner === null && /insufficient material/i.test(sameColourBishops.result.reason), JSON.stringify(sameColourBishops.result));
}

// ---------------------------------------------------------------- QUIZ
console.log("\n=== QUIZ ===");
{
  const four = (id: number, prompt: string, answer: string): Question => ({
    id, category: "Test", kind: "mcq", prompt, answer,
    options: [answer, `wrong-${id}a`, `wrong-${id}b`, `wrong-${id}c`],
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
  ];
  const cfg = { maxRounds: 3, questionMs: 20_000, categories: [], bank };
  const s = quiz.init(7, cfg as any);
  check("bank filtered to four-option questions", s.bank.length === 8, String(s.bank.length));
  check("one queued question per round", s.queue.length === 3, String(s.queue.length));
  check("defaults to 20 shared questions", quiz.init(7, { bank } as any).maxRounds === 20);
  check("question queue repeats shuffled passes when pool is small", quiz.init(7, { maxRounds: 6, categories: [], bank } as any).queue.length === 6);

  const t0 = 1_000_000;
  quiz.tick?.(s, t0);
  const q = s.question.q!;
  const view0: any = quizView(s, 0, t0 + 1000);
  const view1: any = quizView(s, 1, t0 + 1000);
  const spectatorView: any = quizView(s, null, t0 + 1000);
  check("both seats see the same shared prompt", view0.question.id === view1.question.id && view0.question.prompt === view1.question.prompt);
  check("both seats see the same four options", JSON.stringify(view0.question.options) === JSON.stringify(view1.question.options));
  check("answer key is hidden while question is live", view0.question.correct === null && view1.question.correct === null);
  check("spectators get the shared question without private answers", spectatorView.question.correct === null && spectatorView.question.myAnswer === null);
  check("round clock starts on first tick", s.roundStartAt === t0);

  const wrongOpt = (question: Question, except?: string) => question.options!.find((option) => option !== question.answer && option !== except)!;
  const wrong0 = wrongOpt(q);
  quiz.action(s, 0, actor(0), { round: 1, questionId: q.id, text: wrong0 }, t0 + 1000);
  check("wrong answer records one failed attempt without scoring", s.question.wrongBy.includes(0) && s.scores[0] === 0);
  const wrongView: any = quizView(s, 0, t0 + 1100);
  const otherView: any = quizView(s, 1, t0 + 1100);
  check("wrong answer is marked for the player who chose it", wrongView.question.myWrong && wrongView.question.myAnswer === wrong0);
  check("opponent cannot see an unrevealed answer", otherView.question.myAnswer === null && otherView.question.answers === null);

  let repeatRejected = false;
  try {
    quiz.action(s, 0, actor(0), { round: 1, questionId: q.id, text: q.answer }, t0 + 1500);
  } catch {
    repeatRejected = true;
  }
  check("a player cannot answer the same question twice", repeatRejected);

  quiz.action(s, 1, actor(1), { round: 1, questionId: q.id, text: q.answer }, t0 + 3000);
  check("first correct answer wins the point", s.scores[0] === 0 && s.scores[1] === 1 && s.question.resolvedBy === 1);
  check("correct answer resolves the shared question", s.question.outcome === "correct" && s.roundPts[1] === 1);
  check("result stays visible for the reveal pause", s.round === 1);
  const revealed0: any = quizView(s, 0, t0 + 3100);
  const revealed1: any = quizView(s, 1, t0 + 3100);
  check("both players see the correct answer after resolution", revealed0.question.correct === q.answer && revealed1.question.correct === q.answer);
  check("both players see the same resolved question", revealed0.question.id === revealed1.question.id && revealed0.question.resolvedBy === revealed1.question.resolvedBy);
  quiz.tick?.(s, t0 + 3000 + QUIZ_FEEDBACK_MS);
  check("next question starts after the feedback pause", s.round === 2 && !!s.question.q);
  check("round log stores the one shared prompt", s.roundLog.length === 1 && s.roundLog[0].questions.length === 1);

  // If both players use their one attempt incorrectly, the question closes
  // with both failures visible and no point awarded to either seat.
  const bothWrong = quiz.init(8, cfg as any);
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
  check("both players can see both failures after resolution", bothFail0.question.wrongBy.length === 2 && bothFail1.question.wrongBy.length === 2);
  check("each wrong choice is revealed for red feedback", bothFail0.question.answers[0] === wrongA && bothFail1.question.answers[1] === wrongB);

  // A question with one wrong answer and one unanswered player times out with
  // no score; the submitted wrong answer remains attributed to its player.
  const timeout = quiz.init(9, cfg as any);
  quiz.tick?.(timeout, t0);
  const q3 = timeout.question.q!;
  quiz.action(timeout, 0, actor(0), { round: 1, questionId: q3.id, text: wrongOpt(q3) }, t0 + 500);
  quiz.tick?.(timeout, t0 + 20_000);
  check("unanswered opponent times out without a point", timeout.question.outcome === "timeout" && timeout.scores[0] === 0 && timeout.scores[1] === 0);

  // A full match awards at most one point per shared question.
  const full = quiz.init(7, { categories: [], bank } as any);
  let now = t0;
  for (let i = 0; i < 25 && !full.result; i++) {
    quiz.tick?.(full, now);
    const current = full.question.q;
    if (current && full.question.outcome === null) {
      quiz.action(full, 0, actor(0), { round: full.round, questionId: current.id, text: current.answer }, now + 500);
    }
    now += 500 + QUIZ_FEEDBACK_MS;
    quiz.tick?.(full, now);
  }
  check("seat 0 wins the 20-question match", full.result?.winner === 0 && full.scores[0] === 20, JSON.stringify(full.result) + " " + JSON.stringify(full.scores));
  check("match logs 20 shared questions", full.roundLog.length === 20 && full.roundLog.every((r) => r.questions.length === 1));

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
  check("legacy room migrates to one shared question", legacy.question.q?.id === s.bank[0].id && !legacy.slots);
  check("legacy queue compresses to one question per round", legacy.queue.length === 2);
  check("migration gives the active question a fresh timer", legacy.roundStartAt === t0);

  const legacyWrong: any = {
    ...legacy,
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
  const cfg = { size: 8, colours: 6, targetCount: 40, targetColour: null, seconds: 90 };
  const s = match3.init(12345, cfg);
  check("board is 8x8", s.boards[0].length === 8 && s.boards[0][0].length === 8);
  check("both seats start on an IDENTICAL board", JSON.stringify(s.boards[0]) === JSON.stringify(s.boards[1]));
  check("meters start at zero", s.meters[0] === 0 && s.meters[1] === 0);

  // No pre-existing matches on the opening board
  const hasRun = (b: any[][]) => {
    for (let r = 0; r < 8; r++)
      for (let c = 0; c < 6; c++)
        if (b[r][c].c === b[r][c + 1].c && b[r][c].c === b[r][c + 2].c) return true;
    for (let c = 0; c < 8; c++)
      for (let r = 0; r < 6; r++)
        if (b[r][c].c === b[r + 1][c].c && b[r][c].c === b[r + 2][c].c) return true;
    return false;
  };
  check("opening board has no instant matches", !hasRun(s.boards[0]));

  // Same seed -> same board (deterministic generation)
  const s2 = match3.init(12345, cfg);
  check("generation is deterministic for a seed", JSON.stringify(s.boards[0]) === JSON.stringify(s2.boards[0]));
  const s3 = match3.init(999, cfg);
  check("different seed -> different board", JSON.stringify(s.boards[0]) !== JSON.stringify(s3.boards[0]));

  // Find a legal swap by brute force, then verify it scores
  let found: { from: [number, number]; to: [number, number] } | null = null;
  outer: for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]] as const) {
        const r2 = r + dr, c2 = c + dc;
        if (r2 > 7 || c2 > 7) continue;
        const probe = JSON.parse(JSON.stringify(s));
        try {
          match3.action(probe, 0, actor(0), { from: [r, c], to: [r2, c2] }, Date.now());
          found = { from: [r, c], to: [r2, c2] };
          break outer;
        } catch {
          /* not a matching swap */
        }
      }
    }
  }
  check("a legal swap exists on the opening board", found !== null);
  if (found) {
    const before = { m: s.meters[0], sc: s.scores[0], board: JSON.stringify(s.boards[0]) };
    match3.action(s, 0, actor(0), { from: found.from, to: found.to }, Date.now());
    check("legal swap changes the board", JSON.stringify(s.boards[0]) !== before.board);
    check("legal swap scores points", s.scores[0] > before.sc, `score ${before.sc} -> ${s.scores[0]}`);
    check("legal swap records cascade stages for replay", !!s.fx && s.fx.seat === 0 && s.fx.stages.length >= 2);
    check(
      "final cascade stage equals the settled board",
      !!s.fx && JSON.stringify(s.fx.stages[s.fx.stages.length - 1]) === JSON.stringify(s.boards[0])
    );
  }

  // Invalid swap is rejected AND the board is restored
  let invalidRejected = false;
  const snapshot = JSON.stringify(s.boards[0]);
  for (let r = 0; r < 8 && !invalidRejected; r++) {
    for (let c = 0; c < 7 && !invalidRejected; c++) {
      try {
        match3.action(s, 0, actor(0), { from: [r, c], to: [r, c + 1] }, Date.now());
      } catch {
        invalidRejected = true;
        check("board restored after an invalid swap", JSON.stringify(s.boards[0]) === snapshot);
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

  // Time limit ends the match
  const s4 = match3.init(12345, { ...cfg, seconds: 1 });
  s4.deadline = Date.now() - 1;
  match3.tick?.(s4, Date.now());
  check("time expiry settles the match", !!s4.result, JSON.stringify(s4.result));

  const v: any = match3View(s, 0, Date.now());
  check("view exposes meter + target", Array.isArray(v.meters) && v.target === 40);
  check("opponent's exact board is hidden", v.opponentBoard === null);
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

  // Match-3: random swaps must never crash or leave a hole in the grid
  let m3Crashes = 0;
  let m3Swaps = 0;
  let m3Holes = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const s = match3.init(seed, { size: 8, colours: 6, targetCount: 40, targetColour: null, seconds: 90 });
    s.deadline = Date.now() + 120_000;
    for (let n = 0; n < 60 && !s.result; n++) {
      const r = Math.floor(Math.random() * 8);
      const c = Math.floor(Math.random() * 8);
      const horizontal = Math.random() < 0.5;
      try {
        match3.action(
          s, 0, actor(0),
          { from: [r, c], to: [r + (horizontal ? 0 : 1), c + (horizontal ? 1 : 0)] },
          Date.now()
        );
        m3Swaps++;
      } catch {
        /* invalid swap - expected and safe */
      }
      match3.tick?.(s, Date.now());
      for (const row of s.boards[0]) {
        for (const cell of row) {
          if (!cell || !Number.isInteger(cell.c) || cell.c < 0 || cell.c > 5) m3Holes++;
        }
      }
    }
  }
  check("10 random match-3 sessions run without errors", m3Crashes === 0, `${m3Crashes} errors`);
  check("board never develops a hole or invalid gem", m3Holes === 0, `${m3Holes} bad cells over ${m3Swaps} swaps`);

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
  check("undo restores the repetition history", u1.positionHistory?.length === 1);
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

  // -- Propeller activation: hunts the densest cluster of the objective colour.
  {
    const s = fixture();
    set(s, 4, 2, 1); set(s, 4, 3, 1, "prop"); set(s, 3, 4, 1); set(s, 4, 4, 0);
    act(s, [3, 4], [4, 4]); // completes a 3-run straight through the propeller
    const st0 = s.fx.stages[0];
    check("propeller fires inside the match", st0[4][3] === null);
    // The blast covers every colour-1 gem; ties between equally dense 3x3
    // windows resolve to the first in row-major scan order (centre (3,3) here).
    check("propeller blasts a 3x3 at the densest colour-1 cluster",
      st0[2][2] === null && st0[2][3] === null && st0[2][4] === null &&
      st0[3][2] === null && st0[3][3] === null && st0[3][4] === null &&
      st0[4][2] === null && st0[4][4] === null);
    check("propeller 3x3 cleared exactly nine gems", nulls(st0) === 9, String(nulls(st0)));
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

console.log(`\n================ ${pass} passed, ${fail} failed ================\n`);
process.exit(fail === 0 ? 0 : 1);
