"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { sfx, unlockSound } from "./sound";
import { PieceSvg } from "./pieces";
import { PlayerAvatar } from "@/components/PlayerAvatar";

const FILES = "abcdefgh";
const useBrowserLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

function fmtClock(ms: number): string {
  if (ms <= 0) return "0:00";
  const total = Math.floor(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

const LIGHT_SQ = "linear-gradient(145deg,#fff9ed 0%,#f2e5d0 46%,#dcc39d 100%)"; // polished maple
const DARK_SQ = "linear-gradient(145deg,#354346 0%,#1b2729 48%,#0b1113 100%)"; // deep green-black
const WOOD_FRAME = "linear-gradient(145deg,#bb8150 0%,#7b4d2b 18%,#3c2415 55%,#87552f 82%,#29190f 100%)";

const PIECE_VALUE: Record<string, number> = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 };
const PIECE_NAMES: Record<string, string> = { P: "pawn", N: "knight", B: "bishop", R: "rook", Q: "queen", K: "king" };

type PendingChessSounds = { count: number; turn: string | null };

function playChessMoveSound(position: string[], from: number, to: number) {
  const moving = position[from] ?? "";
  const target = position[to] ?? "";
  const enPassant = moving[1] === "P" && from % 8 !== to % 8 && !target;
  if (target || enPassant) sfx.chessCapture();
  else sfx.chessMove();
}

function rememberLocalMoveSound(pending: PendingChessSounds, turn: string | null) {
  if (pending.count === 0) pending.turn = turn;
  pending.count += 1;
}

/** Round wooden action-bar button with a gold rim and optional red badge. */
function ActionButton({
  label,
  badge,
  disabled,
  onClick,
  children,
}: {
  label: string;
  badge?: number;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="flex min-w-0 flex-col items-center gap-1 disabled:cursor-not-allowed"
    >
      <span
        className={`press relative grid h-10 w-10 place-items-center rounded-full sm:h-14 sm:w-14 ${disabled ? "opacity-40" : ""}`}
        style={{
          background: "radial-gradient(120% 120% at 32% 26%, #8a5f34 0%, #5c3d1e 55%, #38240f 100%)",
          boxShadow:
            "0 0 0 2.5px #d9a441, 0 0 0 4px rgba(0,0,0,0.55), inset 0 2px 3px rgba(255,255,255,0.35), inset 0 -4px 8px rgba(0,0,0,0.5), 0 8px 16px -6px rgba(0,0,0,0.8)",
        }}
      >
        {children}
        {badge !== undefined && badge > 0 && (
          <span className="absolute -right-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full border border-rose-300/60 bg-rose-600 px-1 text-[10px] font-black text-white shadow">
            {badge}
          </span>
        )}
      </span>
      <span className="text-center text-[9px] font-bold uppercase leading-tight tracking-wider text-amber-100/80 sm:text-[10px]">{label}</span>
    </button>
  );
}

export function ChessBoard({
  view,
  me,
  onAct,
  onUndo,
  onRequestExit,
  chatPanel,
  busy,
}: {
  view: any;
  me: any;
  onAct: (payload: any) => void;
  /** Practice rooms only: rewind the last move (and the bot's reply). */
  onUndo?: () => void;
  onRequestExit: () => void;
  chatPanel?: React.ReactNode;
  busy: boolean;
}) {
  const gs = view.gameState;
  const [selected, setSelected] = useState<number | null>(null);
  const [promo, setPromo] = useState<{ from: number; to: number } | null>(null);
  // FLIP slide: when a move lands, the piece animates from its old square.
  const [slides, setSlides] = useState<{ to: number; fx: string; fy: string; id: number }[]>([]);
  const prevMoves = useRef<number | null>(null);
  // Board as of the previous commit — lets the slide effect detect moves the
  // optimistic layer already displayed (so it never replays them backwards).
  const prevBoardRef = useRef<string[] | null>(null);
  // Drag-to-move (mouse + touch): a floating ghost follows the pointer.
  const [ghost, setGhost] = useState<{ piece: string; from: number; x: number; y: number; over: number | null } | null>(null);
  // Practice chrome: client-side hints and captured-material overlay.
  const [hint, setHint] = useState<{ from: number; to: number } | null>(null);
  const [hintsLeft, setHintsLeft] = useState(5);
  const [showPieces, setShowPieces] = useState(false);
  const [showMoves, setShowMoves] = useState(false);
  const movesEndRef = useRef<HTMLDivElement | null>(null);
  // Last slide id: the piece span keeps this key after the slide ends so the
  // span never remounts mid-interaction (a remount read as a twitch).
  const lastSlideId = useRef(0);
  const [dragActive, setDragActive] = useState(false);
  const drag = useRef<{ from: number; x: number; y: number; moved: boolean } | null>(null);
  const ghostRef = useRef(ghost);
  ghostRef.current = ghost;
  const suppressClick = useRef(false);

  // Sound cursor tracks authoritative history separately from the optimistic
  // board. A move is heard on input; its server acknowledgement consumes the
  // pending token instead of playing a second time.
  const soundCursor = useRef<{ moves: number | null; turn: string | null; undoSeq: number; check: boolean }>({
    moves: null,
    turn: null,
    undoSeq: 0,
    check: false,
  });
  const pendingLocalSounds = useRef<PendingChessSounds>({ count: 0, turn: null });

  useBrowserLayoutEffect(() => {
    if (!gs) return;
    const moves: string[] = Array.isArray(gs.moves) ? gs.moves : [];
    const count = moves.length;
    const undoSeq = Number(gs.undoSeq ?? 0);
    const previous = soundCursor.current;
    const previousCount = previous.moves;

    // The first view is a baseline, not a new move. Reconnects and undo must
    // likewise never replay old history or leave a stale optimistic sound token.
    if (previousCount === null) {
      soundCursor.current = { moves: count, turn: gs.turn ?? null, undoSeq, check: !!gs.check };
      return;
    }

    const rewound = undoSeq !== previous.undoSeq || count < previousCount;
    if (rewound) {
      pendingLocalSounds.current = { count: 0, turn: null };
    } else if (count > previousCount) {
      const added = moves.slice(previousCount, count);
      const pending = pendingLocalSounds.current;
      const alreadyHeard = Math.min(pending.count, added.length);
      pending.count -= alreadyHeard;
      if (pending.count === 0) pending.turn = null;

      let heardCheck = false;
      added.forEach((entry, index) => {
        const san = String(entry ?? "");
        if (index >= alreadyHeard) {
          if (/x/.test(san)) sfx.chessCapture();
          else sfx.chessMove();
        }
        if (/[+#]$/.test(san)) {
          sfx.check();
          heardCheck = true;
        }
      });
      if (!heardCheck && gs.check && !previous.check) sfx.check();
    } else if (pendingLocalSounds.current.count > 0 && pendingLocalSounds.current.turn === gs.turn) {
      // The optimistic move was rejected and the server restored the mover's
      // turn. Do not let its token silence the next genuine opponent move.
      pendingLocalSounds.current = { count: 0, turn: null };
    }

    soundCursor.current = { moves: count, turn: gs.turn ?? null, undoSeq, check: !!gs.check };
  }, [gs?.moves?.length, gs?.turn, gs?.undoSeq, gs?.check]);

  // Slide animation on every new move (castling slides the rook too).
  // Layout phase, not passive: the FLIP transform must exist before the first
  // paint of the new position, otherwise the piece shows one frame at its
  // destination square before snapping back to the origin and sliding — the
  // twitch players see on every server-side move.
  const useSlideEffect = useBrowserLayoutEffect;
  useSlideEffect(() => {
    if (!gs) return;
    const len: number = gs.moves?.length ?? 0;
    const prev = prevMoves.current;
    prevMoves.current = len;
    if (prev === null || len !== prev + 1) return; // first paint or a reconnect jump
    const lm = gs.lastMove;
    if (!lm || typeof lm.from !== "number") return;
    // The piece is already on its destination square (optimistic update
    // applied this move before the server answered): skip the slide instead
    // of snapping it back and replaying it.
    const prevBoard = prevBoardRef.current;
    const board: string[] = gs.board ?? [];
    if (
      prevBoard &&
      prevBoard.length === board.length &&
      prevBoard[lm.from] === board[lm.from] &&
      prevBoard[lm.to] === board[lm.to]
    ) {
      return;
    }
    const iAmW = view.yourSeat === gs.whiteSeat;
    const sr = (i: number) => (iAmW ? i >> 3 : 7 - (i >> 3));
    const sc = (i: number) => (iAmW ? i & 7 : 7 - (i & 7));
    const PCT = 106.383; // the piece span is 94% of a square
    const mk = (from: number, to: number) => ({
      to,
      fx: `${(sc(from) - sc(to)) * PCT}%`,
      fy: `${(sr(from) - sr(to)) * PCT}%`,
      id: len,
    });
    const arr = [mk(lm.from, lm.to)];
    const san = String(gs.moves[len - 1] ?? "");
    const color = String(gs.board?.[lm.to] ?? "")[0];
    if (color === "w" || color === "b") {
      if (/O-O-O/.test(san)) arr.push(mk(color === "w" ? 56 : 0, color === "w" ? 59 : 3));
      else if (/O-O/.test(san)) arr.push(mk(color === "w" ? 63 : 7, color === "w" ? 61 : 5));
    }
    lastSlideId.current = len;
    setSlides(arr);
    const t = setTimeout(() => setSlides([]), 280);
    return () => clearTimeout(t);
  }, [gs?.moves?.length]);

  // Record the board after every commit. Declared AFTER the slide effect:
  // React runs effects in order within a commit, so the slide effect above
  // still sees the previous board when it runs.
  useEffect(() => {
    prevBoardRef.current = gs?.board ?? null;
  });

  // A fresh board (new match, rematch, reconnect) must not keep a stale
  // selection or an open promotion picker pointing at old squares.
  useEffect(() => {
    if ((gs?.moves?.length ?? 0) === 0) {
      setSelected(null);
      setPromo(null);
      setHint(null);
      setHintsLeft(5);
    }
  }, [gs?.moves?.length]);

  // A takeback restores a different position — drop any selection/picker so it
  // can never point at a square that no longer holds the same piece.
  useEffect(() => {
    setSelected(null);
    setPromo(null);
    setSlides([]);
    setHint(null);
  }, [gs?.undoSeq]);

  useEffect(() => {
    if (showMoves) movesEndRef.current?.scrollIntoView({ block: "nearest" });
  }, [showMoves, gs?.moves?.length]);

  useEffect(() => {
    if (!showMoves && !showPieces) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setShowMoves(false);
      setShowPieces(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [showMoves, showPieces]);

  // Global pointer tracking for drag-to-move.
  useEffect(() => {
    if (!dragActive || !gs) return;
    const legal = new Set<string>(((gs.legal ?? []) as any[]).map((m) => `${m.from}-${m.to}`));
    const boardArr: string[] = gs.board;
    const iAmW = view.yourSeat === gs.whiteSeat;
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      if (!d.moved) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 10) return;
        d.moved = true;
        setSelected(d.from);
        setGhost({ piece: boardArr[d.from], from: d.from, x: e.clientX, y: e.clientY, over: null });
        return;
      }
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const sq = el?.closest("[data-sq]") as HTMLElement | null;
      const overN = sq && sq.dataset.sq !== undefined ? Number(sq.dataset.sq) : null;
      setGhost((g) => (g ? { ...g, x: e.clientX, y: e.clientY, over: Number.isInteger(overN) ? overN : null } : g));
    };
    const up = () => {
      const d = drag.current;
      const g = ghostRef.current;
      drag.current = null;
      setDragActive(false);
      setGhost(null);
      if (!g || !d || !d.moved) return;
      suppressClick.current = true;
      setTimeout(() => {
        suppressClick.current = false;
      }, 400);
      const over = g.over;
      if (over === null || over === d.from) return;
      const piece = boardArr[d.from] ?? "";
      const promoRow = iAmW ? 0 : 7;
      const sr2 = d.from >> 3;
      const tr2 = over >> 3;
      // Legality first: a blocked pawn dragged to the promotion rank must not
      // open the picker for a move the server would reject.
      if (!legal.has(`${d.from}-${over}`)) {
        sfx.invalid();
        return;
      }
      if (piece[1] === "P" && tr2 === promoRow && Math.abs(tr2 - sr2) === 1) {
        sfx.select();
        setPromo({ from: d.from, to: over });
        setSelected(null);
        return;
      }
      playChessMoveSound(boardArr, d.from, over);
      rememberLocalMoveSound(pendingLocalSounds.current, gs.turn ?? null);
      onAct({ from: d.from, to: over });
      setSelected(null);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [dragActive]);

  if (!gs) return <p className="py-10 text-center text-sm text-zinc-500">Loading board…</p>;

  const board: string[] = gs.board;
  const mySeat: number | null = view.yourSeat;
  const hasSeat = mySeat === 0 || mySeat === 1;
  const whiteSeat: number = gs.whiteSeat;
  const whitePlayer = view.players?.find((player: any) => Number(player.seat) === whiteSeat);
  const blackPlayer = view.players?.find((player: any) => Number(player.seat) !== whiteSeat);
  // A spectator always gets the standard White-at-bottom orientation and no
  // move affordances; treating a null seat as Black used to let them send moves.
  const iAmWhite = hasSeat ? mySeat === whiteSeat : true;
  const myTurn = hasSeat && gs.turn === (iAmWhite ? "w" : "b");
  const finished = view.state === "finished";

  const legalSet = new Set<string>((gs.legal ?? []).map((m: any) => `${m.from}-${m.to}`));
  const movable = new Set<number>((gs.legal ?? []).map((m: any) => m.from));

  // Which square glows red while in check: the king of the side to move.
  let checkSq = -1;
  if (gs.check && !finished) {
    const side = gs.turn;
    for (let i = 0; i < 64; i++) if (board[i] === side + "K") checkSq = i;
  }

  // Keep each player's pieces oriented from their own side of the board;
  // unseated viewers use the standard White-at-bottom perspective.
  const whiteDown = iAmWhite;
  const fullscreen = view.state === "playing";
  const showPracticePlayerStrip = view.isPractice && (fullscreen || finished);
  const canResign = hasSeat && view.state === "playing";
  const moveHistory: string[] = Array.isArray(gs.moves) ? gs.moves : [];
  const myColour = iAmWhite ? "w" : "b";
  const opponentColour = iAmWhite ? "b" : "w";
  const playerFor = (colour: string) => colour === "w" ? whitePlayer : blackPlayer;
  const colourLabel = (colour: string) => colour === "w" ? "White" : "Black";
  const seatLabel = (colour: string) => !hasSeat
    ? colourLabel(colour)
    : `${colourLabel(colour)} · ${colour === myColour ? "you" : "opponent"}`;
  const turnStatus = finished
    ? "Match finished"
    : !hasSeat
      ? `${colourLabel(gs.turn)} to move`
      : myTurn ? "Your move" : "Opponent's move";
  const actionCount = (view.isPractice && hasSeat ? 2 : 0) + 2 + (canResign ? 1 : 0);
  const order: number[] = [];
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) order.push(whiteDown ? r * 8 + c : (7 - r) * 8 + (7 - c));

  function useHintMove() {
    const legalArr = (gs?.legal ?? []) as any[];
    if (!legalArr.length || finished) return;
    const meC = iAmWhite ? "w" : "b";
    const caps = legalArr.filter((m) => {
      const d = board[m.to];
      return d && d[0] !== meC;
    });
    const pool = caps.length ? caps : legalArr;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    setHint({ from: pick.from, to: pick.to });
    setHintsLeft((n) => Math.max(0, n - 1));
    sfx.select();
    window.setTimeout(() => setHint(null), 2600);
  }

  function clickSquare(index: number) {
    unlockSound();
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (finished || busy || !myTurn) return;
    if (selected === null) {
      if (board[index]) {
        sfx.select();
        setSelected(index);
      }
      return;
    }
    if (selected === index) {
      sfx.tap();
      setSelected(null);
      return;
    }
    // Changed mind: clicking another of your own pieces re-selects it instead
    // of firing a move the server would reject.
    const target = board[index];
    if (target && target[0] === (iAmWhite ? "w" : "b")) {
      sfx.select();
      setSelected(index);
      return;
    }
    // Never send a move the server's legal list doesn't contain — an illegal
    // click used to reach the optimistic layer and stack the piece on the
    // target square until the rejection snapped it back.
    if (!legalSet.has(`${selected}-${index}`)) {
      sfx.invalid();
      setSelected(null);
      return;
    }
    const piece = board[selected];
    const sr = selected >> 3;
    const tr = index >> 3;
    const isPawn = piece?.[1] === "P";
    const promoRow = iAmWhite ? 0 : 7;
    if (isPawn && tr === promoRow && Math.abs(tr - sr) === 1) {
      sfx.select();
      setPromo({ from: selected, to: index });
      return;
    }
    playChessMoveSound(board, selected, index);
    rememberLocalMoveSound(pendingLocalSounds.current, gs.turn ?? null);
    onAct({ from: selected, to: index });
    setSelected(null);
  }

  function pointerDown(index: number, e: React.PointerEvent) {
    unlockSound();
    if (finished || busy || !myTurn) return;
    const p = board[index];
    if (!p || p[0] !== (iAmWhite ? "w" : "b")) return;
    drag.current = { from: index, x: e.clientX, y: e.clientY, moved: false };
    setDragActive(true);
  }

  // Captures are recorded by the authoritative engine, so promotions and
  // en-passant captures remain accurate instead of being inferred from counts.
  const captures = gs.captures ?? { w: [], b: [] };
  const byWhite: string[] = Array.isArray(captures.w) ? captures.w : [];
  const byBlack: string[] = Array.isArray(captures.b) ? captures.b : [];
  const materialValue = (pieces: string[]) => pieces.reduce((total, piece) => total + (PIECE_VALUE[piece[1]] ?? 0), 0);
  const valW = materialValue(byWhite);
  const valB = materialValue(byBlack);
  const myCaptures = iAmWhite ? byWhite : byBlack;
  const theirCaptures = iAmWhite ? byBlack : byWhite;
  const myMaterialEdge = iAmWhite ? valW - valB : valB - valW;
  const theirMaterialEdge = -myMaterialEdge;

  const capturedRow = (label: string, pieces: string[], diff: number) => (
    <div className="flex items-start gap-3">
      <span className="w-24 shrink-0 pt-1 text-[10px] font-black uppercase tracking-wider text-amber-200/70">{label}</span>
      <span className="flex min-h-7 flex-1 flex-wrap items-center gap-0.5">
        {pieces.length === 0 && <span className="text-xs text-zinc-600">Nothing yet</span>}
        {pieces.map((piece, index) => (
          <PieceSvg key={`${piece}-${index}`} piece={piece} className="h-7 w-7" />
        ))}
        {diff > 0 && (
          <span className="ml-1 rounded-md bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-black text-emerald-300 ring-1 ring-emerald-400/40">
            +{diff}
          </span>
        )}
      </span>
    </div>
  );

  return (
    <div
      className={
        fullscreen
          ? "relative flex h-full min-h-0 w-full flex-col items-center gap-1.5 overflow-hidden rounded-3xl p-1 sm:gap-2 sm:p-3"
          : view.isPractice
            ? "relative space-y-4 rounded-3xl p-3 sm:p-4"
            : "space-y-4"
      }
      style={
        view.isPractice
          ? {
              background: "linear-gradient(180deg,#0d3338 0%,#082228 45%,#05161d 100%)",
              boxShadow: "inset 0 0 0 1px rgba(125,211,252,0.10), 0 30px 70px -35px rgba(0,0,0,0.95)",
            }
          : undefined
      }
    >
      {/* Practice chrome header, or clocks for hosted/ranked rooms */}
      {view.isPractice ? (
        fullscreen || finished ? null : (
          <PracticeHeader
            difficulty={view.practiceDifficulty ?? "medium"}
            myTurn={myTurn}
            finished={finished}
            check={!!gs.check}
          />
        )
      ) : (
        <div className="flex w-full items-center justify-between gap-2 sm:gap-3">
          <Clock
            label={seatLabel(opponentColour)}
            name={playerFor(opponentColour)?.name ?? "Player"}
            avatarKey={playerFor(opponentColour)?.avatarKey}
            userId={playerFor(opponentColour)?.userId}
            ms={gs.timed ? gs.clocks[opponentColour] : null}
            active={gs.turn === opponentColour}
          />
          <div className="min-w-0 flex-1 text-center" role="status" aria-live="polite" aria-atomic="true">
            <p className="truncate text-[10px] font-black uppercase tracking-wider text-zinc-300 sm:text-[11px]">
              {turnStatus}
            </p>
            {gs.check && !finished && <p className="mt-1 animate-pulse text-xs font-bold text-rose-400">Check!</p>}
            {onUndo && !finished && (
              <button
                onClick={() => {
                  sfx.tap();
                  onUndo();
                }}
                disabled={busy || (gs.undoCount ?? 0) === 0}
                title="Take back your last move (practice only)"
                className="press mt-1 rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-300 transition disabled:cursor-not-allowed disabled:opacity-40 sm:px-3 sm:py-1 sm:text-[11px]"
              >
                ↩ Undo{gs.undoCount > 0 ? ` (${gs.undoCount})` : ""}
              </button>
            )}
          </div>
          <Clock
            label={seatLabel(myColour)}
            name={playerFor(myColour)?.name ?? "Player"}
            avatarKey={playerFor(myColour)?.avatarKey}
            userId={playerFor(myColour)?.userId}
            ms={gs.timed ? gs.clocks[myColour] : null}
            active={gs.turn === myColour}
          />
        </div>
      )}

      {showPracticePlayerStrip && (
        <div
          className={`mx-auto flex w-full items-center justify-center ${fullscreen ? "max-w-[720px] flex-1" : "max-w-[540px]"}`}
          style={{ minHeight: 72, maxHeight: "min(24dvh, 300px)" }}
        >
          <PracticePlayerStrip
            whitePlayer={whitePlayer}
            blackPlayer={blackPlayer}
            myUserId={me?.userId}
            turn={gs.turn}
            check={!!gs.check}
            finished={finished}
          />
        </div>
      )}

      {/* The square board expands to the available viewport height on live chess screens. */}
      <div
        className={fullscreen ? "mx-auto aspect-square w-full shrink-0" : "mx-auto w-full max-w-[540px]"}
        style={fullscreen ? { width: "min(100%, 720px, max(150px, calc(100dvh - 400px)))" } : undefined}
      >
        <div
          className="rounded-[20px] p-[7px] sm:p-[9px]"
          style={{
            background: WOOD_FRAME,
            boxShadow:
              "inset 0 1px 0 rgba(255,255,255,0.3), inset 0 -3px 7px rgba(0,0,0,0.52), inset 0 0 0 1px rgba(255,220,166,0.34), 0 20px 38px -14px rgba(0,0,0,0.78)",
          }}
        >
          <div
            className="grid aspect-square overflow-hidden rounded-[7px] border border-black/70"
            style={{
              /* Lock BOTH axes to equal fractions: without explicit rows the
                 empty squares (no in-flow content) collapsed their rows while
                 piece rows stayed tall, so the board rendered with squashed
                 boxes. 1fr x 1fr on a square container = 64 identical squares. */
              gridTemplateColumns: "repeat(8, minmax(0, 1fr))",
              gridTemplateRows: "repeat(8, minmax(0, 1fr))",
              boxShadow:
                "inset 0 0 0 2px rgba(0,0,0,0.62), inset 0 0 24px rgba(0,0,0,0.36), 0 0 0 1px rgba(255,231,190,0.16)",
            }}
          >
            {order.map((index, i) => {
              const piece = board[index];
              const r = index >> 3;
              const c = index & 7;
              const dark = (r + c) % 2 === 1;
              const isSel = selected === index;
              const isLast = !!gs.lastMove && (index === gs.lastMove.from || index === gs.lastMove.to);
              const dot = selected !== null && legalSet.has(`${selected}-${index}`);
              const canMove = myTurn && movable.has(index) && !isSel;
              return (
                <button
                  key={index}
                  type="button"
                  data-sq={index}
                  onPointerDown={(e) => pointerDown(index, e)}
                  onClick={() => clickSquare(index)}
                  disabled={finished || busy || !hasSeat}
                  aria-label={`${FILES[c]}${8 - r}${piece ? `, ${piece[0] === "w" ? "White" : "Black"} ${PIECE_NAMES[piece[1]] ?? "piece"}` : ", empty"}${isSel ? ", selected" : ""}${dot ? ", legal destination" : ""}`}
                  aria-pressed={isSel}
                  className={`relative grid touch-none place-items-center ${piece || canMove ? "cursor-pointer" : "cursor-default"}`}
                  style={{
                    background: dark ? DARK_SQ : LIGHT_SQ,
                    boxShadow: dark
                      ? "inset 1px 1px 0 rgba(255,255,255,0.08), inset -1px -1px 0 rgba(0,0,0,0.58)"
                      : "inset 1px 1px 0 rgba(255,255,255,0.48), inset -1px -1px 0 rgba(112,78,40,0.18)",
                  }}
                >
                  <span className="wood-grain pointer-events-none absolute inset-0" />
                  {ghost?.over === index && (
                    <span
                      className={`pointer-events-none absolute inset-0 ring-2 ring-inset ${
                        legalSet.has(`${ghost.from}-${index}`) ? "ring-amber-300/90" : "ring-rose-400/70"
                      }`}
                    />
                  )}
                  {/* tints */}
                  {isLast && <span className="pointer-events-none absolute inset-0 bg-amber-400/35" />}
                  {isSel && <span className="pointer-events-none absolute inset-0 bg-yellow-300/60 ring-2 ring-inset ring-yellow-50/80" />}
                  {hint && (index === hint.from || index === hint.to) && (
                    <span className="animate-pulse-soft pointer-events-none absolute inset-0 bg-yellow-200/45 ring-2 ring-inset ring-yellow-300" />
                  )}
                  {index === checkSq && (
                    <span
                      className="pointer-events-none absolute inset-0 animate-pulse"
                      style={{ background: "radial-gradient(circle, rgba(244,63,94,0.75) 15%, rgba(244,63,94,0.15) 75%)" }}
                    />
                  )}

                  {piece &&
                    (() => {
                      const sl = slides.find((s) => s.to === index);
                      const dimmed = ghost?.from === index;
                      return (
                        <span
                          key={`pc-${sl ? sl.id : lastSlideId.current}`}
                          className={`relative grid h-full w-full place-items-center ${
                            sl ? "animate-slide" : "transition-transform duration-150"
                          } ${isSel ? "scale-110" : canMove ? "sq-hover" : ""} ${dimmed ? "opacity-40" : ""}`}
                          style={sl ? ({ "--fx": sl.fx, "--fy": sl.fy } as any) : undefined}
                        >
                          <PieceSvg piece={piece} className="h-full w-full" />
                        </span>
                      );
                    })()}

                  {dot && (
                    <span
                      className={`pointer-events-none absolute ${
                        board[index]
                          ? "inset-[6%] rounded-md ring-[3px] ring-amber-300/90"
                          : "h-[30%] w-[30%] rounded-full bg-amber-400/75 ring-1 ring-black/25 shadow-[0_0_10px_rgba(251,191,36,0.28),inset_0_1px_2px_rgba(255,255,255,0.75)]"
                      }`}
                    />
                  )}

                  {(i & 7) === 0 && (
                    <span className={`absolute left-1 top-0.5 text-[9px] font-bold ${dark ? "text-amber-50/60" : "text-amber-950/50"}`}>
                      {8 - r}
                    </span>
                  )}
                  {(i >> 3) === 7 && (
                    <span className={`absolute bottom-0.5 right-1 text-[9px] font-bold ${dark ? "text-amber-50/60" : "text-amber-950/50"}`}>
                      {FILES[c]}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Compact live-game controls; the removed Flip control is intentionally absent. */}
      {!finished && (
        <div
          className={`mx-auto grid w-full shrink-0 gap-1 pt-0.5 sm:gap-2 ${fullscreen ? "max-w-[720px]" : "max-w-[540px]"}`}
          style={{ gridTemplateColumns: `repeat(${actionCount}, minmax(0, 1fr))` }}
        >
          {view.isPractice && hasSeat && (
            <>
              <ActionButton
                label="Undo"
                badge={gs.undoCount ?? 0}
                disabled={busy || (gs.undoCount ?? 0) === 0}
                onClick={() => {
                  sfx.tap();
                  onUndo?.();
                }}
              >
                <svg viewBox="0 0 24 24" className="h-7 w-7 text-amber-200" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 14 4 9l5-5" />
                  <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                </svg>
              </ActionButton>
              <ActionButton label="Hint" badge={hintsLeft} disabled={finished || !myTurn || hintsLeft === 0} onClick={useHintMove}>
                <svg viewBox="0 0 24 24" className="h-7 w-7 text-amber-200" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 18h6" />
                  <path d="M10 21h4" />
                  <path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2h5c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3Z" />
                </svg>
              </ActionButton>
            </>
          )}
          <ActionButton
            label="Pieces"
            onClick={() => {
              sfx.tap();
              setShowPieces((v) => !v);
            }}
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6 text-amber-200" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <rect x="4" y="4" width="7" height="7" rx="1.5" />
              <rect x="13" y="4" width="7" height="7" rx="1.5" />
              <rect x="4" y="13" width="7" height="7" rx="1.5" />
              <rect x="13" y="13" width="7" height="7" rx="1.5" />
            </svg>
          </ActionButton>
          <ActionButton
            label="Moves"
            onClick={() => {
              sfx.tap();
              setShowMoves(true);
            }}
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6 text-amber-200" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M8 6h13M8 12h13M8 18h13" />
              <path d="M3 6h.01M3 12h.01M3 18h.01" />
            </svg>
          </ActionButton>
          {canResign && (
            <ActionButton
              label={view.isPractice ? "Exit" : "Resign"}
              onClick={() => {
                sfx.tap();
                onRequestExit();
              }}
            >
              <svg viewBox="0 0 24 24" className="h-7 w-7 text-amber-200" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <path d="m16 17 5-5-5-5" />
                <path d="M21 12H9" />
              </svg>
            </ActionButton>
          )}
        </div>
      )}

      {fullscreen && chatPanel && (
        <div
          className="flex w-full max-w-[720px] flex-1 items-stretch justify-center"
          style={{ minHeight: "min(112px, 18dvh)", maxHeight: "min(28dvh, 320px)" }}
        >
          {chatPanel}
        </div>
      )}

      {showMoves && (
        <div
          className="fixed inset-0 z-[82] grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="chess-moves-title"
          onClick={() => setShowMoves(false)}
        >
          <section
            className="flex max-h-[min(78dvh,640px)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-amber-400/25 bg-[#0b1218] shadow-[0_28px_90px_rgba(0,0,0,0.75)]"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-4 py-3">
              <div>
                <h2 id="chess-moves-title" className="text-sm font-black uppercase tracking-[0.16em] text-white">Move history</h2>
                <p className="mt-0.5 text-[10px] text-zinc-500">{moveHistory.length} half-move{moveHistory.length === 1 ? "" : "s"}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowMoves(false)}
                className="grid h-9 w-9 place-items-center rounded-full border border-zinc-700 bg-zinc-900 text-zinc-300 transition hover:border-amber-300/50 hover:text-white"
                aria-label="Close move history"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </header>
            <div className="grid grid-cols-[44px_minmax(0,1fr)_minmax(0,1fr)] gap-2 border-b border-white/10 px-4 py-2 text-[9px] font-black uppercase tracking-[0.16em] text-zinc-500">
              <span>#</span><span>White</span><span>Black</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-2" role="list">
              {moveHistory.length === 0 ? (
                <p className="px-3 py-8 text-center text-sm text-zinc-500">The first move will appear here.</p>
              ) : (
                Array.from({ length: Math.ceil(moveHistory.length / 2) }, (_, row) => {
                  const whiteIndex = row * 2;
                  const blackIndex = whiteIndex + 1;
                  const isLatest = blackIndex >= moveHistory.length - 1;
                  return (
                    <div
                      key={row}
                      role="listitem"
                      aria-label={`Move ${row + 1}`}
                      className={`grid grid-cols-[44px_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2 rounded-lg px-3 py-2 text-sm ${
                        isLatest ? "bg-amber-300/10 text-amber-100" : row % 2 === 0 ? "bg-white/[0.02] text-zinc-200" : "text-zinc-300"
                      }`}
                    >
                      <span className="font-mono text-[10px] text-zinc-500">{row + 1}.</span>
                      <span className="truncate font-semibold" title={moveHistory[whiteIndex]}>{moveHistory[whiteIndex]}</span>
                      <span className="truncate font-semibold" title={moveHistory[blackIndex]}>{moveHistory[blackIndex] ?? "—"}</span>
                    </div>
                  );
                })
              )}
              <div ref={movesEndRef} />
            </div>
            <p className="border-t border-white/10 px-4 py-2 text-[10px] text-zinc-500">Standard algebraic notation · Escape to close</p>
          </section>
        </div>
      )}

      {/* Promotion choices float over the board in fullscreen to avoid page growth. */}
      {promo && (
        <div
          className={fullscreen ? "fixed inset-0 z-[80] grid place-items-center bg-black/75 p-4" : ""}
          role={fullscreen ? "dialog" : undefined}
          aria-modal={fullscreen ? true : undefined}
        >
          <div className={`rounded-xl border border-emerald-500/40 bg-[#071116] p-4 shadow-2xl ${fullscreen ? "w-full max-w-sm" : ""}`}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="text-sm font-semibold text-emerald-200">Promote your pawn to:</p>
              {fullscreen && (
                <button onClick={() => setPromo(null)} className="rounded-lg px-2 py-1 text-sm text-zinc-400 hover:text-white" aria-label="Close promotion picker">
                  ✕
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              {(["q", "r", "b", "n"] as const).map((p) => (
                <button
                  key={p}
                  onClick={() => {
                    playChessMoveSound(board, promo.from, promo.to);
                    rememberLocalMoveSound(pendingLocalSounds.current, gs.turn ?? null);
                    onAct({ from: promo.from, to: promo.to, promotion: p });
                    setPromo(null);
                    setSelected(null);
                  }}
                  className="press grid flex-1 place-items-center rounded-lg bg-zinc-900 py-2.5 ring-1 ring-zinc-700 transition-colors hover:bg-emerald-500/20 hover:ring-emerald-400"
                >
                  <PieceSvg piece={(iAmWhite ? "w" : "b") + p.toUpperCase()} className="h-10 w-10" />
                </button>
              ))}
              {!fullscreen && (
                <button
                  onClick={() => {
                    setPromo(null);
                    setSelected(null);
                  }}
                  className="press rounded-lg px-3 py-2 text-sm text-zinc-400 hover:text-white"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Captured pieces are a modal in fullscreen so this panel never creates page scroll. */}
      {showPieces && (
        <div
          className={fullscreen ? "fixed inset-0 z-[75] grid place-items-center overflow-y-auto bg-black/75 p-4" : "mx-auto w-full max-w-[540px] overflow-hidden rounded-2xl border border-amber-500/25 bg-[#191106]/95"}
          role={fullscreen ? "dialog" : undefined}
          aria-modal={fullscreen ? true : undefined}
          onClick={fullscreen ? () => setShowPieces(false) : undefined}
        >
          <section
            className={fullscreen ? "w-full max-w-lg overflow-hidden rounded-2xl border border-amber-500/25 bg-[#191106]/95 shadow-2xl" : ""}
            onClick={fullscreen ? (e) => e.stopPropagation() : undefined}
          >
            <h3 className="flex items-center justify-between gap-3 border-b border-amber-500/20 bg-black/40 px-4 py-2 text-[10px] font-black uppercase tracking-[0.18em] text-amber-200/80">
              <span className="flex items-center gap-2">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M12 4v16m-6 0h12M12 6 5.5 8m6.5-2 6.5 2" />
                  <path d="M5.5 8 3.5 13a2.8 2.8 0 0 0 4 0Zm13 0-2 5a2.8 2.8 0 0 0 4 0Z" />
                </svg>
                Captured material
              </span>
              {fullscreen && (
                <button onClick={() => setShowPieces(false)} className="rounded-lg px-2 py-1 text-sm text-zinc-400 hover:text-white" aria-label="Close captured material">
                  ✕
                </button>
              )}
            </h3>
            <div className="space-y-3 p-4">
              {capturedRow(
                hasSeat ? "Captured by you" : "Captured by White",
                hasSeat ? myCaptures : byWhite,
                hasSeat ? myMaterialEdge : valW - valB
              )}
              {capturedRow(
                hasSeat ? "Captured by them" : "Captured by Black",
                hasSeat ? theirCaptures : byBlack,
                hasSeat ? theirMaterialEdge : valB - valW
              )}
            </div>
          </section>
        </div>
      )}

      {!fullscreen && !myTurn && !finished && (
        <p className="text-center text-xs text-zinc-500">Waiting for your opponent — the server clock is running.</p>
      )}

      {/* Floating drag ghost */}
      {ghost && (
        <div
          className="pointer-events-none fixed z-50"
          style={{ left: ghost.x, top: ghost.y, transform: "translate(-50%, -55%) scale(1.12)" }}
        >
          <PieceSvg piece={ghost.piece} className="h-14 w-14" />
        </div>
      )}
    </div>
  );
}

/** Practice-mode result header: knight medallion, difficulty, and turn status. */
function PracticeHeader({
  difficulty,
  myTurn,
  finished,
  check,
}: {
  difficulty: string;
  myTurn: boolean;
  finished: boolean;
  check: boolean;
}) {
  const status = finished ? "Match finished" : check ? "Check!" : myTurn ? "Your move" : "House bot thinking…";
  return (
    <div
      className="relative flex items-center gap-3 rounded-2xl px-3 py-2.5"
      style={{
        background: "linear-gradient(180deg,#7a4f28,#543317 60%,#3a2410)",
        boxShadow:
          "inset 0 1px 0 rgba(255,255,255,0.25), inset 0 -2px 6px rgba(0,0,0,0.5), 0 0 0 1px rgba(0,0,0,0.6)",
      }}
    >
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full border-2 border-amber-400/80 bg-zinc-900 shadow-[0_0_0_2px_rgba(0,0,0,0.6)]">
        <PieceSvg piece="wN" className="h-8 w-8" />
      </span>
      <div className="min-w-0 flex-1 text-center">
        <p className="text-[9px] font-black uppercase tracking-[0.22em] text-amber-200/80">Practice — house bot</p>
        <p className="font-display truncate text-sm font-black uppercase tracking-widest text-white">{difficulty}</p>
        <p className={`text-[10px] font-bold ${check && !finished ? "animate-pulse text-rose-400" : "text-amber-100/70"}`}>{status}</p>
      </div>
      {/* Decorative banner — sound control lives in the room top bar only,
          so the same switch never appears twice on one screen. */}
      <span
        className="absolute -top-1.5 right-5 grid h-12 w-8 place-items-center text-amber-100"
        style={{
          background: "linear-gradient(180deg,#dc2626,#991b1b)",
          clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% 80%, 0 100%)",
          boxShadow: "0 4px 10px -4px rgba(0,0,0,0.7)",
        }}
        aria-hidden
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <rect x="5" y="8" width="14" height="10" rx="2" />
          <path d="M12 8V5m-3 7h.01M15 12h.01M9 16h6" />
        </svg>
      </span>
    </div>
  );
}

function PracticePlayerStrip({
  whitePlayer,
  blackPlayer,
  myUserId,
  turn,
  check,
  finished,
}: {
  whitePlayer: any;
  blackPlayer: any;
  myUserId?: number | string | null;
  turn: "w" | "b";
  check: boolean;
  finished: boolean;
}) {
  const players = [
    { color: "w" as const, label: "White", player: whitePlayer },
    { color: "b" as const, label: "Black", player: blackPlayer },
  ];

  return (
    <div className="grid w-full grid-cols-2 gap-2">
      {players.map(({ color, label, player }) => {
        const name = player?.name || (player?.username === "practice_bot" ? "Practice Bot" : "Waiting for player");
        const isYou = player && myUserId != null && Number(player.userId) === Number(myUserId);
        const isBot = player?.username === "practice_bot";
        const active = !finished && turn === color;
        const status = finished ? "Match finished" : active ? (check ? "In check · to move" : "To move") : "Waiting";

        return (
          <div
            key={color}
            aria-current={active ? "step" : undefined}
            className={`flex min-w-0 items-center gap-2 rounded-2xl border px-2.5 py-2 sm:gap-3 sm:px-3 ${
              active
                ? "border-amber-300/50 bg-amber-300/10 shadow-[0_0_24px_-16px_rgba(251,191,36,0.8)]"
                : "border-white/10 bg-black/15"
            }`}
          >
            <PlayerAvatar
              avatarKey={player?.avatarKey}
              userId={player?.userId}
              label={`${name} avatar`}
              size={40}
              className={active ? "ring-2 ring-amber-200/60" : "ring-1 ring-white/15"}
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[8px] font-black uppercase tracking-[0.14em] text-amber-200/75 sm:text-[9px]">
                {label}{isYou ? " · You" : isBot ? " · House bot" : ""}
              </p>
              <p className="truncate text-[10px] font-bold text-white sm:text-xs" title={name}>{name}</p>
              <p className={`truncate text-[9px] font-semibold sm:text-[10px] ${active ? "text-amber-100" : "text-zinc-500"}`}>
                {status}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Clock({ label, name, avatarKey, userId, ms, active }: {
  label: string;
  name: string;
  avatarKey?: string | null;
  userId?: number | string | null;
  ms: number | null;
  active: boolean;
}) {
  const low = ms !== null && ms < 30_000;
  return (
    <div
      className={`w-[104px] shrink-0 rounded-xl border px-2 py-1.5 text-center transition-colors sm:w-[140px] sm:px-3 sm:py-2 ${
        active ? "border-amber-400/60 bg-amber-400/10" : "border-zinc-800 bg-zinc-900/50"
      }`}
    >
      <div className="flex min-w-0 items-center justify-center gap-1.5">
        <PlayerAvatar avatarKey={avatarKey} userId={userId} label={`${name} avatar`} size={22} />
        <div className="min-w-0 text-left">
          <p className="truncate text-[9px] font-black uppercase tracking-wider text-zinc-400 sm:text-[10px]">{label}</p>
          <p className="truncate text-[10px] font-semibold text-zinc-200" title={name}>{name}</p>
        </div>
      </div>
      <p
        aria-label={ms === null ? `${name}, ${label}, untimed` : `${name}, ${label}, ${fmtClock(ms)} remaining`}
        className={`font-mono text-lg font-bold tabular-nums sm:text-xl ${low && active ? "animate-pulse text-rose-400" : active ? "text-amber-200" : "text-zinc-300"}`}
      >
        {ms === null ? <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Untimed</span> : fmtClock(ms)}
      </p>
    </div>
  );
}