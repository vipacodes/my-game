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
  lastTick: number;
  result: { winner: Seat | null; reason: string } | null;
  resigned: { seat: Seat; by: number } | null;
  /** Practice-only: per-move snapshots so a player can take moves back. */
  undoStack?: string[];
  /** Position keys after every move (including the start) for threefold draws. */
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
        if (target && target[0] !== colour) {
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
        if (!t || t[0] !== colour) out.push({ from: i, to: sq(nr, nc) });
      }
      if (type === "K") {
        // Castling
        const home = colour === "w" ? 7 : 0;
        const rights = s.castling;
        const canK = colour === "w" ? rights.wK : rights.bK;
        const canQ = colour === "w" ? rights.wQ : rights.bQ;
        const enemy: Colour = colour === "w" ? "b" : "w";
        if (r === home && c === 4 && !inCheck(b, colour)) {
          if (canK && !b[sq(home, 5)] && !b[sq(home, 6)]
            && !attacked(b, home, 5, enemy) && !attacked(b, home, 6, enemy)) {
            out.push({ from: i, to: sq(home, 6), castle: "K" });
          }
          if (canQ && !b[sq(home, 1)] && !b[sq(home, 2)] && !b[sq(home, 3)]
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
          if (t[0] !== colour) out.push({ from: i, to: sq(nr, nc) });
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

  // En-passant target exists only immediately after a double push. (ep is a
  // square index or -1; -1 is truthy, so this must test < 0, not !s.ep.)
  const ep = s.ep < 0 && Math.abs((m.to >> 3) - (m.from >> 3)) === 2 && piece[1] === "P"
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
  const pieces: { p: string; i: number }[] = [];
  b.forEach((p, i) => {
    if (p) pieces.push({ p, i });
  });
  if (pieces.length === 2) return true; // K vs K
  if (pieces.some(({ p }) => p[1] === "P" || p[1] === "R" || p[1] === "Q")) return false;
  const knights = pieces.filter(({ p }) => p[1] === "N");
  const bishops = pieces.filter(({ p }) => p[1] === "B");
  if (knights.length === 0) {
    // Only kings and bishops remain: dead when every bishop lives on the
    // same colour complex (no mate position exists).
    const colours = new Set(bishops.map(({ i }) => ((i >> 3) + (i & 7)) % 2));
    return colours.size <= 1;
  }
  // A lone knight against a lone king can never mate; every other knight
  // mixture (K+N vs K+N, K+2N, K+B vs K+N…) has a mate position.
  return pieces.length === 3 && knights.length === 1 && bishops.length === 0;
}

/** Seat that plays a given colour (seats are 0/1; whiteSeat picks who is White). */
function seatForColour(s: ChessState, colour: Colour): Seat {
  return (colour === "w" ? s.whiteSeat : 1 - s.whiteSeat) as Seat;
}

/** Repetition identity: placement, side to move, castling rights, EP target. */
function positionKey(s: ChessState): string {
  return `${s.board.join(",")}|${s.turn}|${s.castling.wK ? 1 : 0}${s.castling.wQ ? 1 : 0}${s.castling.bK ? 1 : 0}${s.castling.bQ ? 1 : 0}|${s.ep}`;
}

function notation(s: ChessState, m: Move): string {
  const piece = s.board[m.from];
  const type = piece[1];
  const colour = piece[0] as Colour;
  const cap = s.board[m.to] || m.ep ? "x" : "";
  if (m.castle) return m.castle === "K" ? "O-O" : "O-O-O";
  let body: string;
  if (type === "P") {
    body = cap ? `${"abcdefgh"[m.from & 7]}x${squareName(m.to)}` : squareName(m.to);
  } else {
    // Disambiguate when another piece of the same type can reach the target.
    const rivals = legalMoves(s, colour).filter(
      (o) => o.to === m.to && o.from !== m.from && s.board[o.from]?.[1] === type
    );
    let dis = "";
    if (rivals.length > 0) {
      const sameFile = rivals.some((o) => (o.from & 7) === (m.from & 7));
      const sameRank = rivals.some((o) => (o.from >> 3) === (m.from >> 3));
      if (!sameFile) dis = "abcdefgh"[m.from & 7];
      else if (!sameRank) dis = String(8 - (m.from >> 3));
      else dis = squareName(m.from);
    }
    body = `${type}${dis}${cap}${squareName(m.to)}`;
  }
  return m.promotion ? `${body}=${m.promotion.toUpperCase()}` : body;
}

/** Detect a settled outcome. Mutates `s.result` when found. */
function detectEnd(s: ChessState): void {
  if (s.result) return;
  const colour = s.turn;
  const moves = legalMoves(s, colour);
  if (moves.length === 0) {
    if (inCheck(s.board, colour)) {
      const winner = seatForColour(s, colour === "w" ? "b" : "w");
      s.result = { winner, reason: `Checkmate - ${colour === "w" ? "Black" : "White"} wins` };
    } else {
      s.result = { winner: null, reason: "Stalemate - draw" };
    }
    return;
  }
  if (s.halfmove >= 100) {
    s.result = { winner: null, reason: "Draw - 50-move rule" };
    return;
  }
  if (insufficientMaterial(s.board)) {
    s.result = { winner: null, reason: "Draw - insufficient material" };
    return;
  }
  if (s.positionHistory) {
    const key = positionKey(s);
    let occurrences = 0;
    for (const entry of s.positionHistory) if (entry === key) occurrences++;
    if (occurrences >= 3) {
      s.result = { winner: null, reason: "Draw - threefold repetition" };
    }
  }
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
    return {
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
      lastTick: Date.now(),
      result: null,
      resigned: null,
      undoStack: [],
      positionHistory: [],
    };
  },

  action(state: ChessState, seat: Seat, actor: PlayerInfo, payload: any): void {
    if (state.result) throw new Error("This match is already finished.");
    const colour: Colour = seat === state.whiteSeat ? "w" : "b";
    if (payload?.type === "resign") {
      state.resigned = { seat, by: actor.userId };
      state.result = {
        // The OTHER seat wins — independent of who holds White (the old
        // `seat === whiteSeat ? 1 : 0` awarded the win to a resigning
        // Black player whenever White belonged to seat 1).
        winner: (1 - seat) as Seat,
        reason: `${actor.name} resigned`,
      };
      return;
    }
    if (state.turn !== colour) throw new Error("It is not your turn.");

    const from = Number(payload?.from);
    const to = Number(payload?.to);
    if (!Number.isInteger(from) || !Number.isInteger(to)) throw new Error("Malformed move.");

    const moves = legalMoves(state, colour);
    const promoWanted = String(payload?.promotion ?? "q").toLowerCase();
    const match = moves.find(
      (m) => m.from === from && m.to === to && (m.promotion ?? "q") === promoWanted
    );
    if (!match) throw new Error("Illegal move.");

    const san = notation(state, match);
    const next = applyMove(state, match);

    if (!state.positionHistory || state.positionHistory.length === 0) {
      state.positionHistory = [positionKey(state)];
    }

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
          positionHistory: state.positionHistory,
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
    state.lastMove = { from: match.from, to: match.to };
    state.positionHistory = [...(state.positionHistory ?? []), positionKey(state)];

    // SAN check/checkmate suffix from the resulting position.
    let sanText = san;
    if (inCheck(state.board, state.turn)) {
      sanText += legalMoves(state).length === 0 ? "#" : "+";
    }
    state.moves.push(sanText);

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
      const winner = seatForColour(state, state.turn === "w" ? "b" : "w");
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
  // list that offers an illegal move (or hides a legal one). The board must
  // be encoded WITH its empty squares (comma-joined): a bare join("") drops
  // the gaps, so different positions with the same piece sequence collided
  // and the UI hid legal moves / offered illegal ones.
  const key = `${state.turn}:${state.board.join(",")}:${JSON.stringify(state.castling)}:${state.ep}`;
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
    clocks: state.clocks,
    timed: state.timed,
    check: inCheck(state.board, state.turn),
    legalCount: legal.length,
    // Destination squares the side-to-move can play, so the UI can show dots.
    legal,
    // How many moves a practice takeback can rewind (UI shows/hides the button).
    undoCount: state.undoStack?.length ?? 0,
    undoSeq: state.undoSeq ?? 0,
  };
}
