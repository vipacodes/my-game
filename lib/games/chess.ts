import { GameModule, PlayerInfo, Seat } from "./types";

/**
 * Chess - full rules, server-authoritative.
 *
 * Board is 64 squares, index 0 = a8 ... 63 = h1.
 * Pieces are two-char strings: colour ('w'|'b') + type ('P','N','B','R','Q','K').
 * Empty square = "".
 */

export type Board = string[];
export type Colour = "w" | "b";

export interface ChessConfig {
  minutesPerSide: number; // 0 = untimed
  incrementSeconds: number;
}

export interface ChessState {
  board: Board;
  turn: Colour;
  castling: { wK: boolean; wQ: boolean; bK: boolean; bQ: boolean };
  ep: number; // en-passant target square, -1 if none
  halfmove: number;
  fullmove: number;
  moves: string[];
  clocks: { w: number; b: number }; // milliseconds remaining
  incrementMs: number; // Fischer increment applied after each move
  timed: boolean;
  /** Which seat plays White - derived from the match seed so colour choice is fair. */
  whiteSeat: Seat;
  lastMove: { from: number; to: number } | null;
  /** Captured pieces grouped by the side that took them, for material UI. */
  captures?: { w: string[]; b: string[] };
  lastTick: number;
  result: { winner: Seat | null; reason: string } | null;
  resigned: { seat: Seat; by: number } | null;
  /** Practice-only: per-move snapshots so a player can take moves back. */
  undoStack?: string[];
  /** Recent position keys for claimable and automatic repetition draws. */
  positionHistory?: string[];
  /** Monotonic counter bumped on every takeback, so clients can tell an
   *  intentional rewind (moves shrink) from a stale out-of-order view. */
  undoSeq?: number;
}

const START_FEN_ROWS = ["rnbqkbnr", "pppppppp", "........", "........", "........", "........", "PPPPPPPP", "RNBQKBNR"];

function startBoard(): Board {
  const b: Board = new Array(64).fill("");
  START_FEN_ROWS.forEach((row, r) => {
    for (let c = 0; c < 8; c++) {
      const ch = row[c];
      b[r * 8 + c] = ch === "." ? "" : (r < 4 ? "b" : "w") + ch.toUpperCase();
    }
  });
  return b;
}

const KNIGHT = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
];
const KING = [
  [-1, -1], [-1, 0], [-1, 1], [0, -1],
  [0, 1], [1, -1], [1, 0], [1, 1],
];
const BISHOP_DIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ROOK_DIRS = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const QUEEN_DIRS = [...BISHOP_DIRS, ...ROOK_DIRS];

const inBoard = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const sq = (r: number, c: number) => r * 8 + c;
const rc = (i: number) => [i >> 3, i & 7] as const;

export function squareName(i: number): string {
  const [r, c] = rc(i);
  return "abcdefgh"[c] + (8 - r);
}

function at(b: Board, r: number, c: number): string {
  return inBoard(r, c) ? b[sq(r, c)] : "";
}

/** Is square (r,c) attacked by `by`? */
function attacked(b: Board, r: number, c: number, by: Colour): boolean {
  // Pawns
  const pd = by === "w" ? 1 : -1; // white pawns attack "upward" (toward row 0)
  for (const dc of [-1, 1]) {
    const pr = r + pd;
    if (inBoard(pr, c + dc) && b[sq(pr, c + dc)] === by + "P") return true;
  }
  // Knights
  for (const [dr, dc] of KNIGHT) {
    if (at(b, r + dr, c + dc) === by + "N") return true;
  }
  // King
  for (const [dr, dc] of KING) {
    if (at(b, r + dr, c + dc) === by + "K") return true;
  }
  // Sliders
  for (const [dr, dc] of BISHOP_DIRS) {
    let nr = r + dr, nc = c + dc;
    while (inBoard(nr, nc)) {
      const p = b[sq(nr, nc)];
      if (p) {
        if (p[0] === by && (p[1] === "B" || p[1] === "Q")) return true;
        break;
      }
      nr += dr; nc += dc;
    }
  }
  for (const [dr, dc] of ROOK_DIRS) {
    let nr = r + dr, nc = c + dc;
    while (inBoard(nr, nc)) {
      const p = b[sq(nr, nc)];
      if (p) {
        if (p[0] === by && (p[1] === "R" || p[1] === "Q")) return true;
        break;
      }
      nr += dr; nc += dc;
    }
  }
  return false;
}

function kingSquare(b: Board, colour: Colour): number {
  const k = colour + "K";
  return b.indexOf(k);
}

export function inCheck(b: Board, colour: Colour): boolean {
  const ks = kingSquare(b, colour);
  if (ks < 0) return false;
  const [r, c] = rc(ks);
  return attacked(b, r, c, colour === "w" ? "b" : "w");
}

export interface Move {
  from: number;
  to: number;
  promotion?: "q" | "r" | "b" | "n";
  castle?: "K" | "Q";
  ep?: boolean;
}

/** Pseudo-legal moves for the side to move (may leave own king in check). */
function pseudoMoves(s: ChessState, colour: Colour): Move[] {
  const b = s.board;
  const out: Move[] = [];
  for (let i = 0; i < 64; i++) {
    const p = b[i];
    if (!p || p[0] !== colour) continue;
    const type = p[1];
    const [r, c] = rc(i);

    if (type === "P") {
      const dir = colour === "w" ? -1 : 1;
      const startRow = colour === "w" ? 6 : 1;
      const promoRow = colour === "w" ? 0 : 7;
      const oneR = r + dir;
      // A quiet push is ONE move; promotion options only exist on the last rank.
      if (inBoard(oneR, c) && !b[sq(oneR, c)]) {
        if (oneR === promoRow) {
          for (const promo of ["q", "r", "b", "n"] as const) {
            out.push({ from: i, to: sq(oneR, c), promotion: promo });
          }
        } else {
          out.push({ from: i, to: sq(oneR, c) });
          const twoR = r + dir * 2;
          if (r === startRow && inBoard(twoR, c) && !b[sq(twoR, c)]) {
            out.push({ from: i, to: sq(twoR, c) });
          }
        }
      }
      for (const dc of [-1, 1]) {
        const nc = c + dc;
        if (!inBoard(oneR, nc)) continue;
        const target = b[sq(oneR, nc)];
        if (target && target[0] !== colour && target[1] !== "K") {
          if (oneR === promoRow) {
            for (const promo of ["q", "r", "b", "n"] as const) {
              out.push({ from: i, to: sq(oneR, nc), promotion: promo });
            }
          } else {
            out.push({ from: i, to: sq(oneR, nc) });
          }
        } else if (!target && s.ep === sq(oneR, nc)) {
          out.push({ from: i, to: sq(oneR, nc), ep: true });
        }
      }
      continue;
    }

    if (type === "N" || type === "K") {
      const offs = type === "N" ? KNIGHT : KING;
      for (const [dr, dc] of offs) {
        const nr = r + dr, nc = c + dc;
        if (!inBoard(nr, nc)) continue;
        const t = b[sq(nr, nc)];
        if (!t || (t[0] !== colour && t[1] !== "K")) out.push({ from: i, to: sq(nr, nc) });
      }
      if (type === "K") {
        // Castling
        const home = colour === "w" ? 7 : 0;
        const rights = s.castling;
        const canK = colour === "w" ? rights.wK : rights.bK;
        const canQ = colour === "w" ? rights.wQ : rights.bQ;
        const enemy: Colour = colour === "w" ? "b" : "w";
        if (r === home && c === 4 && !inCheck(b, colour)) {
          if (canK && b[sq(home, 7)] === colour + "R" && !b[sq(home, 5)] && !b[sq(home, 6)]
            && !attacked(b, home, 5, enemy) && !attacked(b, home, 6, enemy)) {
            out.push({ from: i, to: sq(home, 6), castle: "K" });
          }
          if (canQ && b[sq(home, 0)] === colour + "R" && !b[sq(home, 1)] && !b[sq(home, 2)] && !b[sq(home, 3)]
            && !attacked(b, home, 2, enemy) && !attacked(b, home, 3, enemy)) {
            out.push({ from: i, to: sq(home, 2), castle: "Q" });
          }
        }
      }
      continue;
    }

    const dirs = type === "B" ? BISHOP_DIRS : type === "R" ? ROOK_DIRS : QUEEN_DIRS;
    for (const [dr, dc] of dirs) {
      let nr = r + dr, nc = c + dc;
      while (inBoard(nr, nc)) {
        const t = b[sq(nr, nc)];
        if (!t) {
          out.push({ from: i, to: sq(nr, nc) });
        } else {
          if (t[0] !== colour && t[1] !== "K") out.push({ from: i, to: sq(nr, nc) });
          break;
        }
        nr += dr; nc += dc;
      }
    }
  }
  return out;
}

function applyMove(s: ChessState, m: Move): ChessState {
  const b = s.board.slice();
  const piece = b[m.from];
  const colour = piece[0] as Colour;
  const captured = b[m.to];

  b[m.to] = piece;
  b[m.from] = "";

  if (m.ep) {
    const [r, c] = rc(m.to);
    b[sq(r + (colour === "w" ? 1 : -1), c)] = "";
  }
  if (m.promotion) {
    b[m.to] = colour + m.promotion.toUpperCase();
  }
  if (m.castle) {
    const home = colour === "w" ? 7 : 0;
    if (m.castle === "K") {
      b[sq(home, 5)] = b[sq(home, 7)];
      b[sq(home, 7)] = "";
    } else {
      b[sq(home, 3)] = b[sq(home, 0)];
      b[sq(home, 0)] = "";
    }
  }

  const castling = { ...s.castling };
  if (piece === "wK") { castling.wK = false; castling.wQ = false; }
  if (piece === "bK") { castling.bK = false; castling.bQ = false; }
  if (m.from === 63 || m.to === 63) castling.wK = false;
  if (m.from === 56 || m.to === 56) castling.wQ = false;
  if (m.from === 7 || m.to === 7) castling.bK = false;
  if (m.from === 0 || m.to === 0) castling.bQ = false;

  // A pawn's double-step creates a fresh en-passant target regardless of
  // whether the previous position had one. Every other move clears it.
  const ep = piece[1] === "P" && Math.abs((m.to >> 3) - (m.from >> 3)) === 2
    ? (m.from + m.to) / 2
    : -1;

  return {
    ...s,
    board: b,
    turn: colour === "w" ? "b" : "w",
    castling,
    ep,
    halfmove: piece[1] === "P" || captured ? 0 : s.halfmove + 1,
    fullmove: colour === "b" ? s.fullmove + 1 : s.fullmove,
  };
}

export function legalMoves(s: ChessState, colour: Colour = s.turn): Move[] {
  return pseudoMoves(s, colour).filter((m) => {
    const next = applyMove(s, m);
    return !inCheck(next.board, colour);
  });
}

function insufficientMaterial(b: Board): boolean {
  const pieces = b
    .map((piece, index) => (piece ? { piece, index } : null))
    .filter((entry): entry is { piece: string; index: number } => entry !== null);
  const material = pieces.filter(({ piece }) => piece[1] !== "K");
  if (material.length === 0) return true; // K vs K
  if (material.length === 1) return material[0].piece[1] === "B" || material[0].piece[1] === "N";

  // K+B vs K+B is dead only when both bishops are confined to the same
  // square colour. The old check looked for four bishops on a four-piece
  // board, which can never happen because the two kings are also present.
  if (material.length === 2 && material.every(({ piece }) => piece[1] === "B")) {
    const [first, second] = material;
    const bothOwnersHaveBishops = first.piece[0] !== second.piece[0];
    const squareColour = (index: number) => ((index >> 3) + (index & 7)) % 2;
    return bothOwnersHaveBishops && squareColour(first.index) === squareColour(second.index);
  }
  return false;
}

function notation(s: ChessState, m: Move): string {
  const piece = s.board[m.from];
  const type = piece[1];
  let san: string;

  if (m.castle) {
    san = m.castle === "K" ? "O-O" : "O-O-O";
  } else {
    const capture = !!s.board[m.to] || !!m.ep;
    let prefix = type === "P" ? "" : type;
    if (type === "P" && capture) prefix += "abcdefgh"[m.from & 7];

    if (type !== "P") {
      const competitors = legalMoves(s, s.turn).filter((other) =>
        other.from !== m.from &&
        other.to === m.to &&
        s.board[other.from]?.[1] === type
      );
      if (competitors.length > 0) {
        const sameFile = competitors.some((other) => (other.from & 7) === (m.from & 7));
        const sameRank = competitors.some((other) => (other.from >> 3) === (m.from >> 3));
        if (!sameFile) prefix += "abcdefgh"[m.from & 7];
        else if (!sameRank) prefix += String(8 - (m.from >> 3));
        else prefix += squareName(m.from);
      }
    }

    san = `${prefix}${capture ? "x" : ""}${squareName(m.to)}`;
    if (m.promotion) san += `=${m.promotion.toUpperCase()}`;
  }

  // Castling, like every other move, can give check or checkmate.
  const next = applyMove(s, m);
  if (inCheck(next.board, next.turn)) {
    san += legalMoves(next, next.turn).length === 0 ? "#" : "+";
  }
  return san;
}

/** Fixed-width board encoding keeps empty-square placement in position/cache keys. */
function boardKey(board: Board): string {
  return board.map((piece) => piece || "--").join("");
}

/** FIDE position identity: side to move, board, castling rights and legal EP. */
function positionKey(s: ChessState): string {
  const rights = `${s.castling.wK ? "K" : ""}${s.castling.wQ ? "Q" : ""}${s.castling.bK ? "k" : ""}${s.castling.bQ ? "q" : ""}` || "-";
  const ep = s.ep >= 0 && legalMoves(s, s.turn).some((move) => move.ep) ? s.ep : -1;
  return `${boardKey(s.board)}|${s.turn}|${rights}|${ep}`;
}

function positionOccurrences(s: ChessState): number {
  const key = positionKey(s);
  const history = s.positionHistory?.length ? s.positionHistory : [key];
  return history.reduce((count, position) => count + Number(position === key), 0);
}

/** A player to move may claim on threefold repetition or the 50-move rule. */
export function canClaimDraw(s: ChessState): boolean {
  return !s.result && (s.halfmove >= 100 || positionOccurrences(s) >= 3);
}

function seatForColour(state: ChessState, colour: Colour): Seat {
  if (colour === "w") return state.whiteSeat;
  return (state.whiteSeat === 0 ? 1 : 0) as Seat;
}

function otherSeat(seat: Seat): Seat {
  return (seat === 0 ? 1 : 0) as Seat;
}

/** Detect a settled outcome. Mutates `s.result` when found. */
function detectEnd(s: ChessState): void {
  if (s.result) return;
  const colour = s.turn;
  const moves = legalMoves(s, colour);
  if (moves.length === 0) {
    if (inCheck(s.board, colour)) {
      const winner = otherSeat(seatForColour(s, colour));
      s.result = { winner, reason: `Checkmate - ${colour === "w" ? "Black" : "White"} wins` };
    } else {
      s.result = { winner: null, reason: "Stalemate - draw" };
    }
    return;
  }
  // FIDE's 50-move rule is claimable; it becomes automatic after 75 moves.
  if (s.halfmove >= 150) {
    s.result = { winner: null, reason: "Draw - 75-move rule" };
    return;
  }
  if (positionOccurrences(s) >= 5) {
    s.result = { winner: null, reason: "Draw - fivefold repetition" };
    return;
  }
  if (insufficientMaterial(s.board)) {
    s.result = { winner: null, reason: "Draw - insufficient material" };
  }
}

/**
 * Re-evaluate a persisted checkmate before presenting it. Older builds mapped
 * the winning colour to a fixed seat, so valid mate records can have a winner
 * seat that contradicts `whiteSeat`. Only return a correction when the board
 * itself confirms checkmate; this never upgrades a non-mating position.
 */
export function verifiedCheckmateResult(state: ChessState): ChessState["result"] | null {
  if (!state || !Array.isArray(state.board) || state.board.length !== 64) return null;
  if (state.turn !== "w" && state.turn !== "b") return null;
  if (!/^checkmate\b/i.test(state.result?.reason ?? "")) return null;
  if (state.whiteSeat !== 0 && state.whiteSeat !== 1) return null;
  if (!inCheck(state.board, state.turn) || legalMoves(state, state.turn).length !== 0) return null;

  const winnerColour: Colour = state.turn === "w" ? "b" : "w";
  return {
    winner: seatForColour(state, winnerColour),
    reason: `Checkmate - ${winnerColour === "w" ? "White" : "Black"} wins`,
  };
}

const DEFAULT_CONFIG: ChessConfig = { minutesPerSide: 10, incrementSeconds: 5 };

export const chess: GameModule<ChessConfig, ChessState> = {
  slug: "chess",
  name: "Chess",
  tagline: "Classical 1v1 chess",
  maxPlayers: 2,
  defaults: DEFAULT_CONFIG,

  init(seed: number, config: ChessConfig): ChessState {
    const cfg = { ...DEFAULT_CONFIG, ...config };
    const ms = Math.max(0, cfg.minutesPerSide) * 60_000;
    // Seed decides who plays White, so neither player can always pick the advantage.
    const whiteSeat: Seat = (seed % 2 === 0 ? 0 : 1) as Seat;
    const state: ChessState = {
      board: startBoard(),
      turn: "w",
      castling: { wK: true, wQ: true, bK: true, bQ: true },
      ep: -1,
      halfmove: 0,
      fullmove: 1,
      moves: [],
      clocks: { w: ms, b: ms },
      incrementMs: Math.max(0, cfg.incrementSeconds) * 1000,
      timed: ms > 0,
      whiteSeat,
      lastMove: null,
      captures: { w: [], b: [] },
      lastTick: Date.now(),
      result: null,
      resigned: null,
      undoStack: [],
      positionHistory: [],
    };
    state.positionHistory = [positionKey(state)];
    return state;
  },

  action(state: ChessState, seat: Seat, actor: PlayerInfo, payload: any): void {
    if (state.result) throw new Error("This match is already finished.");
    const colour: Colour = seat === state.whiteSeat ? "w" : "b";
    if (payload?.type === "resign") {
      state.resigned = { seat, by: actor.userId };
      state.result = {
        winner: otherSeat(seat),
        reason: `${actor.name} resigned`,
      };
      return;
    }
    if (payload?.type === "claim-draw") {
      if (state.turn !== colour) throw new Error("Only the player to move may claim a draw.");
      if (!canClaimDraw(state)) throw new Error("A draw cannot be claimed from this position.");
      state.result = {
        winner: null,
        reason: state.halfmove >= 100 ? "Draw claimed - 50-move rule" : "Draw claimed - threefold repetition",
      };
      return;
    }
    if (state.turn !== colour) throw new Error("It is not your turn.");

    const from = Number(payload?.from);
    const to = Number(payload?.to);
    if (!Number.isInteger(from) || !Number.isInteger(to)) throw new Error("Malformed move.");

    const moves = legalMoves(state, colour);
    const match = moves.find(
      (m) => m.from === from && m.to === to && (m.promotion ?? "q") === (payload?.promotion ?? "q")
    );
    if (!match) throw new Error("Illegal move.");

    const piece = state.board[match.from];
    const san = notation(state, match);
    const next = applyMove(state, match);
    const historyBefore = state.positionHistory?.length ? state.positionHistory.slice() : [positionKey(state)];
    const capturesBefore = {
      w: [...(state.captures?.w ?? [])],
      b: [...(state.captures?.b ?? [])],
    };
    const capturedPiece = match.ep ? (colour === "w" ? "bP" : "wP") : state.board[match.to];
    const irreversible = piece[1] === "P" || !!state.board[match.to] || !!match.ep;

    // Snapshot the position BEFORE this move so practice rooms can undo it.
    // Only the fields the takeback restores are kept, and the stack is capped
    // so a long game cannot grow the stored JSON without bound.
    if (state.undoStack !== undefined) {
      state.undoStack.push(
        JSON.stringify({
          board: state.board,
          turn: state.turn,
          clocks: state.clocks,
          castling: state.castling,
          ep: state.ep,
          halfmove: state.halfmove,
          fullmove: state.fullmove,
          moves: state.moves,
          whiteSeat: state.whiteSeat,
          lastMove: state.lastMove,
          captures: capturesBefore,
          positionHistory: historyBefore,
        })
      );
      if (state.undoStack.length > 240) state.undoStack.shift();
    }

    // Commit the new position in place (the runtime stores this object by reference).
    state.board = next.board;
    state.turn = next.turn;
    state.castling = next.castling;
    state.ep = next.ep;
    state.halfmove = next.halfmove;
    state.fullmove = next.fullmove;
    state.moves.push(san);
    state.lastMove = { from: match.from, to: match.to };
    if (capturedPiece) capturesBefore[colour].push(capturedPiece);
    state.captures = capturesBefore;
    state.positionHistory = irreversible
      ? [positionKey(state)]
      : [...historyBefore, positionKey(state)].slice(-512);

    // Fischer increment: credited to the player who just moved.
    if (state.timed && state.incrementMs > 0) {
      state.clocks[colour] += state.incrementMs;
    }

    detectEnd(state);
  },

  tick(state: ChessState, nowMs: number): void {
    if (state.result) return;
    const elapsed = Math.max(0, nowMs - state.lastTick);
    state.lastTick = nowMs;
    if (state.clocks.w === 0 && state.clocks.b === 0) return; // untimed
    if (elapsed <= 0) return;
    state.clocks[state.turn] = Math.max(0, state.clocks[state.turn] - elapsed);
    if (state.clocks[state.turn] === 0) {
      const winner = otherSeat(seatForColour(state, state.turn));
      state.result = { winner, reason: `${state.turn === "w" ? "White" : "Black"} flagged - time out` };
    }
  },

  isFinished(state: ChessState): boolean {
    return !!state.result;
  },

  result(state: ChessState) {
    return state.result ?? { winner: null, reason: "In progress" };
  },

  summary(state: ChessState): string {
    return state.result?.reason ?? "Match in progress";
  },

  view: chessView,
};

/**
 * Take moves back — practice rooms only (the API gates this).
 *
 * Rewinds snapshots until the restored position is on the requester's turn,
 * so one press reverses the player's move AND the bot's answer to it (otherwise
 * the bot would simply replay the same reply). At most two snapshots pop per
 * call (one human move + one bot reply), so repeated presses keep stepping back
 * one move at a time until nothing is left to undo.
 */
export function undo(state: ChessState, seat: Seat): void {
  const stack = state.undoStack ?? [];
  if (!stack.length) throw new Error("No moves to undo.");
  const colour: Colour = seat === state.whiteSeat ? "w" : "b";
  let popped = 0;
  while (stack.length && popped < 2) {
    const prev = JSON.parse(stack.pop()!) as Partial<ChessState>;
    state.board = prev.board!;
    state.turn = prev.turn!;
    state.clocks = prev.clocks!;
    state.castling = prev.castling!;
    state.ep = prev.ep!;
    state.halfmove = prev.halfmove!;
    state.fullmove = prev.fullmove!;
    state.moves = prev.moves!;
    state.whiteSeat = prev.whiteSeat!;
    state.lastMove = prev.lastMove ?? null;
    state.captures = prev.captures ?? { w: [], b: [] };
    state.positionHistory = prev.positionHistory ?? [positionKey(state)];
    popped++;
    if (state.turn === colour) break;
  }
  state.result = null;
  state.resigned = null;
  state.lastTick = Date.now();
  state.undoSeq = (state.undoSeq ?? 0) + 1;
}

/** Public per-seat view. Chess is fully open, so both seats see everything. */
// Poll views repeat the same position between moves; at scale (thousands of
// concurrent rooms) recomputing the legal-move list on every poll is wasted
// CPU. Board + side-to-move fully determines the list, so memoise it.
const legalViewCache = new Map<string, { from: number; to: number }[]>();

function legalForView(state: ChessState): { from: number; to: number }[] {
  // The legal list depends on side to move, board, castling rights and the
  // en-passant target — include them all so a stale cache never hands out a
  // list that offers an illegal move (or hides a legal one).
    const key = `${state.turn}:${boardKey(state.board)}:${JSON.stringify(state.castling)}:${state.ep}`;
  const hit = legalViewCache.get(key);
  if (hit) return hit;
  const legal = legalMoves(state, state.turn).map((m) => ({ from: m.from, to: m.to }));
  if (legalViewCache.size > 4000) legalViewCache.clear();
  legalViewCache.set(key, legal);
  return legal;
}

export function chessView(state: ChessState) {
  const legal = legalForView(state);
  return {
    board: state.board,
    turn: state.turn,
    whiteSeat: state.whiteSeat,
    moves: state.moves,
    lastMove: state.lastMove,
    captures: state.captures ?? { w: [], b: [] },
    clocks: state.clocks,
    timed: state.timed,
    check: inCheck(state.board, state.turn),
    legalCount: legal.length,
    // Destination squares the side-to-move can play, so the UI can show dots.
    legal,
    canClaimDraw: canClaimDraw(state),
    // How many moves a practice takeback can rewind (UI shows/hides the button).
    undoCount: state.undoStack?.length ?? 0,
    undoSeq: state.undoSeq ?? 0,
  };
}
