"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { GameIcon } from "./GameIcon";
import { PlayerAvatar } from "./PlayerAvatar";
import { ChessBoard } from "./games/ChessBoard";
import { Match3Board } from "./games/Match3Board";
import { QuizBoard } from "./games/QuizBoard";
import { PoolTable } from "./games/PoolTable";
import { PenaltyBoard } from "./games/PenaltyBoard";
import { WordFrenzyBoard } from "./games/WordFrenzyBoard";
import { LoadingOverlay } from "./LoadingOverlay";
import { sfx, soundEnabled, setSoundEnabled } from "./games/sound";
import { PracticeDifficultyControl } from "./games/PracticeButton";

/** Keep opponent updates responsive without flooding the shared room API. */
const POLL_MS: Record<string, number> = {
  quiz: 650,
  match3: 650,
  chess: 600,
  pool: 950,
  penalty: 900,
  wordfrenzy: 1000,
};

type View = any;

/**
 * Chess views must never travel backwards: a late poll or out-of-order answer
 * carrying a pre-move board would snap a piece back to its origin square.
 * While the room is mid-game, keep the more advanced position. Legitimate
 * resets (rematch out of a finished game, leave, cancel) always pass.
 */
function chessViewForward(cur: View, next: View, forceAuthoritative = false): View {
  if (!cur || cur.game !== "chess" || next.game !== "chess") return next;
  if (cur.state !== "playing" || next.state !== "playing" || forceAuthoritative) return next;
  const cm = cur.gameState?.moves;
  const nm = next.gameState?.moves;
  if (!Array.isArray(cm) || !Array.isArray(nm)) return next;
  // A practice takeback legitimately shrinks the move list — detect it by the
  // monotonic undo counter instead of the move count.
  if ((next.gameState?.undoSeq ?? 0) > (cur.gameState?.undoSeq ?? 0)) return next;
  if (nm.length < cm.length) return cur; // stale snapshot — keep the truth
  if (nm.length === cm.length) {
    // Equal move counts: the optimistic board paints a pending move WITHOUT
    // appending to the list, so a poll that left before the action arrived
    // carries the same count but an older last move. Repainting over it snaps
    // the piece back — the twitch. Only accept a same-count snapshot whose
    // last move is at least as new as the one on screen.
    const ck = cur.gameState?.lastMove ? `${cur.gameState.lastMove.from}-${cur.gameState.lastMove.to}` : "";
    const nk = next.gameState?.lastMove ? `${next.gameState.lastMove.from}-${next.gameState.lastMove.to}` : "";
    if (nk !== ck) return cur;
  }
  return next;
}

/** Prevent stale/out-of-order pool polls from rewinding shots or turnSeq mid-animation. */
function poolViewForward(cur: View, next: View, forceAuthoritative = false): View {
  if (!cur || cur.game !== "pool" || next.game !== "pool") return next;
  if (cur.state !== "playing" || next.state !== "playing" || forceAuthoritative) return next;
  const curShots = Number(cur.gameState?.shots ?? 0);
  const nextShots = Number(next.gameState?.shots ?? 0);
  if (nextShots < curShots) return cur;
  const curSeq = Number(cur.gameState?.turnSeq ?? curShots);
  const nextSeq = Number(next.gameState?.turnSeq ?? nextShots);
  if (nextShots === curShots && nextSeq < curSeq) return cur;
  return next;
}

/**
 * Cheap content signature of a view. Polls return a fresh object every cycle
 * even when nothing moved; re-rendering 64 squares and their SVG pieces on a
 * no-op answer is wasted work on every device and reads as micro-jank. When
 * the signature of an incoming view equals the one on screen we keep the
 * current object and React skips the render entirely.
 */
function viewSig(v: View): string {
  const gs = v?.gameState;
  let stableGameState: any = null;
  if (gs && typeof gs === "object") {
    stableGameState = { ...gs };
    // Keep timed games visually fresh once per second without forcing a full
    // board/render pass on every sub-second poll.
    if (gs.clocks && typeof gs.clocks === "object") {
      stableGameState.clocks = {
        ...gs.clocks,
        w: Math.floor(Number(gs.clocks.w ?? 0) / 1000),
        b: Math.floor(Number(gs.clocks.b ?? 0) / 1000),
      };
    }
    for (const key of ["msLeft", "roundMsLeft", "sessionMsLeft", "countdownMsLeft", "feedbackMsLeft", "turnMsLeft", "settleMsLeft"] as const) {
      if (typeof gs[key] === "number") stableGameState[key] = Math.floor(gs[key] / 1000);
    }
    // Some views include a fresh `now` value on every read; it is not game
    // state and must not defeat the no-op poll optimization.
    delete stableGameState.now;
    if (v?.game === "match3") {
      // Replay boards (up to 40 snapshots) and the deterministic prediction
      // cursors never change what is on screen: the board animates its own
      // predicted scene and reconciles by fingerprint. Leaving them in the
      // signature made every poll serialize tens of thousands of cells.
      delete stableGameState.randState;
      delete stableGameState.nextId;
      const fx = stableGameState.fx;
      if (fx && typeof fx === "object") {
        stableGameState.fx = {
          seq: fx.seq,
          at: fx.at,
          seat: fx.seat,
          combo: fx.combo ?? null,
          totalGain: fx.totalGain ?? 0,
          maxChain: fx.maxChain ?? 0,
          reshuffled: !!fx.reshuffled,
          steps: fx.steps?.length ?? 0,
        };
      }
    }
  }

  const chat = Array.isArray(v?.chat) ? v.chat : [];
  const players = Array.isArray(v?.players)
    ? v.players.map((p: any) => [p.userId, p.seat, p.name, p.avatarKey, p.paid])
    : [];

  // Serialize the complete public game view, not just chess-shaped fields.
  // Pool balls, match-3 scores and other game-specific state
  // were previously omitted, causing accepted actions to look frozen.
  return JSON.stringify({
    state: v?.state,
    game: v?.game,
    isPractice: v?.isPractice,
    entryFee: v?.entryFee,
    gameState: stableGameState,
    players,
    you: v?.you?.userId ?? null,
    yourSeat: v?.yourSeat ?? null,
    canStart: v?.canStart,
    winnerUserId: v?.winnerUserId ?? null,
    result: v?.result ?? null,
    summary: v?.summary ?? null,
    rematch: v?.rematch ?? null,
    chatCount: chat.length,
    lastChat: chat[chat.length - 1] ?? null,
  });
}

/**
 * Optimistic chess application: move the piece on a copy of the view so the
 * board reacts on click instead of waiting for the serverless round-trip.
 * Handles promotion, the castling rook slide and en passant. The server's
 * answer (or the next poll) overwrites this with ground truth within ~300ms.
 */
function chessOptimistic(v: View, payload: any): View {
  const gs = v?.gameState;
  if (v?.game !== "chess" || !gs || v.state !== "playing") return v;
  const from = Number(payload?.from);
  const to = Number(payload?.to);
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from > 63 || to < 0 || to > 63) return v;
  // Defense in depth: only paint a move the server's legal list contains, so a
  // stale or illegal click can never visually stack a piece on another square.
  const legalOk = ((gs.legal ?? []) as any[]).some((m) => m.from === from && m.to === to);
  if (!legalOk) return v;
  const board: string[] = gs.board.slice();
  const piece = board[from];
  if (!piece) return v;
  const colour = piece[0];
  board[from] = "";
  board[to] = payload.promotion ? colour + String(payload.promotion).toUpperCase() : piece;
  // Castling: king hops two files, so the rook jumps too.
  if (piece[1] === "K" && Math.abs(to - from) === 2) {
    if (to === from + 2) {
      board[from + 1] = board[from + 3];
      board[from + 3] = "";
    } else {
      board[from - 1] = board[from - 4];
      board[from - 4] = "";
    }
  }
  // En passant: the captured pawn sits beside the origin, not on the target.
  // White captures onto rank 6, so the black pawn it took sits on rank 5 (one
  // row BELOW the target = +8). Black captures onto rank 3, the white pawn sits
  // one row ABOVE the target (= -8).
  if (piece[1] === "P" && !board[to] && from % 8 !== to % 8) {
    const epSq = colour === "w" ? to + 8 : to - 8;
    if (epSq >= 0 && epSq <= 63 && board[epSq] && board[epSq][0] !== colour) board[epSq] = "";
  }
  return {
    ...v,
    gameState: { ...gs, board, turn: gs.turn === "w" ? "b" : "w", lastMove: { from, to }, legal: [] },
  };
}

export function GameClient({
  roomId,
  initial,
  signedIn,
}: {
  roomId: number;
  initial: View;
  signedIn: boolean;
}) {
  const [view, setView] = useState<View>(initial);
  const [error, setError] = useState<string | null>(null);
  // Error popups auto-dismiss after 3 seconds so they never linger over the board.
  useEffect(() => {
    if (!error) return;
    const t = window.setTimeout(() => setError(null), 3000);
    return () => window.clearTimeout(t);
  }, [error]);
  // Pool wins: hold the board ~3s with falling ribbons before the result card.
  const [finishHold, setFinishHold] = useState(false);
  useEffect(() => {
    if (view.game !== "pool" || view.state !== "finished") {
      setFinishHold(false);
      return;
    }
    setFinishHold(true);
    const t = window.setTimeout(() => setFinishHold(false), 3000);
    return () => window.clearTimeout(t);
  }, [view.game, view.state]);
  const [chatBody, setChatBody] = useState("");
  const [sending, setSending] = useState(false);
  const [soundOn, setSoundOn] = useState(true);
  const [loadingLabel, setLoadingLabel] = useState<string | null>(null);
  const [reconnecting, setReconnecting] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [seenChatCount, setSeenChatCount] = useState<number>(() => (Array.isArray(initial?.chat) ? initial.chat.length : 0));
  const [resignConfirmOpen, setResignConfirmOpen] = useState(false);
  const [joinConfirmOpen, setJoinConfirmOpen] = useState(false);
  const failedPollsRef = useRef(0);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const flightRef = useRef(0);
  const pollingRef = useRef(false);
  const pollAbortRef = useRef<AbortController | null>(null);
  const pendingRequestsRef = useRef(0);
  /**
   * Monotonic action counter. Every user action bumps it, so any view that
   * was fetched BEFORE the action (a poll in flight, or an out-of-order POST
   * answer) is recognised as stale on arrival and dropped instead of
   * clobbering the optimistic board — the cause of forward/back/forward
   * jumps.
   */
  const actionSeq = useRef(0);
  // Word Frenzy submissions queue instead of being dropped: the next word can
  // go out while the previous one is still in flight, so the input and Submit
  // button are never disabled waiting on the network.
  const wordQueueRef = useRef<Promise<any>>(Promise.resolve());
  useEffect(() => setSoundOn(soundEnabled()), []);
  // A new game (fresh page, start, or rematch) must open at the top of the
  // arena, not scrolled down where the previous result/chat left off.
  const lastPhaseRef = useRef<string | null>(null);
  useEffect(() => {
    if (!view) return;
    const prev = lastPhaseRef.current;
    lastPhaseRef.current = view.state;
    if (prev === null || (view.state === "playing" && prev !== "playing")) {
      window.scrollTo({ top: 0, behavior: "auto" });
      document.documentElement.scrollTop = 0;
    }
  }, [view?.state, view?.gameState?.startedAt, roomId]);
  useEffect(() => {
    if (!resignConfirmOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !sending) setResignConfirmOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [resignConfirmOpen, sending]);

  useEffect(() => {
    if (!joinConfirmOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !sending) setJoinConfirmOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [joinConfirmOpen, sending]);

  const refresh = useCallback(async (forceAuthoritativeChess = false) => {
    if (document.visibilityState !== "visible" || flightRef.current > 0 || pollingRef.current) return;
    pollingRef.current = true;
    const controller = new AbortController();
    pollAbortRef.current = controller;
    const timeout = window.setTimeout(() => controller.abort(), 8_000);
    const seq = actionSeq.current;
    try {
      const res = await fetch(`/api/rooms/${roomId}`, {
        cache: "no-store",
        signal: controller.signal,
      });
      if (seq !== actionSeq.current) return;
      if (!res.ok) throw new Error(`Room refresh failed (${res.status}).`);
      const data = await res.json();
      if (!data || data.error) throw new Error("Room refresh returned no game state.");
      failedPollsRef.current = 0;
      setReconnecting(false);
      setView((cur: View) => {
        const next = poolViewForward(cur, chessViewForward(cur, data, forceAuthoritativeChess), forceAuthoritativeChess);
        if (next === cur || viewSig(next) === viewSig(cur)) return cur; // no-op poll
        return next;
      });
    } catch {
      // An action deliberately aborts its in-flight poll; only report actual
      // visible-tab failures, and keep retrying while preserving the last view.
      if (seq === actionSeq.current && document.visibilityState === "visible") {
        failedPollsRef.current += 1;
        if (failedPollsRef.current >= 2) setReconnecting(true);
      }
    } finally {
      window.clearTimeout(timeout);
      if (pollAbortRef.current === controller) pollAbortRef.current = null;
      pollingRef.current = false;
    }
  }, [roomId]);

  // Poll while the match is live; keep finished rooms brisk so rematch votes
  // land quickly; keep quiz lobbies faster so both players sync on the 3s start.
  // Penalty flight is the one genuinely real-time moment in the game: poll
  // fast while the ball is in the air so the keeper can react to the shot.
  useEffect(() => {
    const st = view?.state;
    const phase = view?.gameState?.phase;
    const ms =
      st === "playing"
        ? view?.game === "penalty"
          ? phase === "flight"
            ? 200
            : phase === "ready"
              ? 500
              : phase === "reveal"
                ? 600
                : 900
          : (POLL_MS[view.game] ?? 1500)
        : st === "finished"
          ? 1500
          : view?.game === "quiz"
            ? 1400
            : 3500;
    const t = setInterval(refresh, ms);
    return () => clearInterval(t);
  }, [refresh, view?.state, view?.game, view?.gameState?.phase]);

  useEffect(() => {
    // Scroll only the chat container — scrollIntoView here yanked the whole
    // page down to the chat on mount (games appeared to "start from down").
    let node: HTMLElement | null = chatEndRef.current?.parentElement ?? null;
    for (let i = 0; node && i < 5; i++, node = node.parentElement) {
      if (node.scrollHeight > node.clientHeight + 4) {
        node.scrollTop = node.scrollHeight;
        break;
      }
    }
    if (chatOpen) setSeenChatCount(view?.chat?.length ?? 0);
  }, [view?.chat?.length, chatOpen]);

  // Back/forward navigation must never leave a frozen snapshot of the board
  // on screen (bfcache restores the DOM as it was when the page was left):
  // refetch the live view on every restore and every history step.
  useEffect(() => {
    const onShow = () => refresh();
    const onPop = () => refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("pageshow", onShow);
    window.addEventListener("popstate", onPop);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("popstate", onPop);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  // Win/lose jingle when a match ends (players only, once).
  const prevFinished = useRef(false);
  useEffect(() => {
    const fin = view?.state === "finished";
    if (fin && !prevFinished.current && view?.you) {
      const won = view.winnerUserId != null && Number(view.winnerUserId) === Number(view.you.userId);
      if (won) sfx.win();
      else sfx.lose();
    }
    prevFinished.current = fin;
  }, [view?.state]);

  async function post(body: any, loading?: string) {
    pollAbortRef.current?.abort();
    actionSeq.current += 1;
    pendingRequestsRef.current += 1;
    setSending(true);
    if (loading) setLoadingLabel(loading);
    setError(null);
    const seq = actionSeq.current;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(`/api/rooms/${roomId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = await res.json();
      // Drop an answer if a newer action was issued while it was in flight.
      if (data?.view && seq === actionSeq.current) {
        failedPollsRef.current = 0;
        setReconnecting(false);
        setView((cur: View) => {
          // A failed action response is authoritative even when an optimistic
          // chess move left the history length unchanged; accept it so the
          // rejected board/turn can roll back instead of freezing in optimism.
          const next = poolViewForward(cur, chessViewForward(cur, data.view, data.ok === false), data.ok === false);
          if (next === cur || viewSig(next) === viewSig(cur)) return cur;
          return next;
        });
      }
      if (!data?.ok && data?.error) {
        setError(data.error);
        sfx.invalid();
      } else if (!res.ok) {
        setError(`The server could not complete that action (${res.status}).`);
        sfx.invalid();
      }
      return data;
    } catch (error) {
      const timedOut = error instanceof Error && error.name === "AbortError";
      setError(timedOut ? "That action took too long. Reconnecting to the match…" : "Network error — please try again.");
      sfx.invalid();
      return null;
    } finally {
      window.clearTimeout(timeout);
      pendingRequestsRef.current = Math.max(0, pendingRequestsRef.current - 1);
      setSending(pendingRequestsRef.current > 0);
      setLoadingLabel(null);
    }
  }

  /**
   * Send an action. When an `optimistic` transform is supplied, the new view
   * is applied locally before the request goes out, so the board reacts
   * instantly; a rejection or network failure triggers a refresh that snaps
   * back to the server's truth.
   */
  const act = async (payload: any, optimistic?: (v: View) => View) => {
    // Word Frenzy: words are independent, so send them one after another
    // instead of dropping a submission made while the previous one is in
    // flight. The board stays interactive the whole time.
    if (payload && typeof payload === "object" && typeof payload.word === "string") {
      const run = async () => {
        const data = await post({ op: "action", payload });
        if (!data || data.ok === false) refresh(true);
        return data;
      };
      const next = wordQueueRef.current.then(run, run);
      wordQueueRef.current = next.then(
        () => undefined,
        () => undefined
      );
      return next;
    }
    if (flightRef.current > 0) return null; // don't overlap game moves/actions
    pollAbortRef.current?.abort();
    actionSeq.current += 1; // marks every view fetched before this point as stale
    if (optimistic) {
      setView((v: View) => {
        try {
          const next = optimistic(v);
          return next && next !== v ? next : v;
        } catch {
          return v;
        }
      });
    }
    flightRef.current += 1;
    let data: any = null;
    try {
      data = await post({ op: "action", payload });
    } finally {
      flightRef.current -= 1;
    }
    if (!data || data.ok === false) refresh(true);
    return data;
  };

  /**
   * Practice chess: rewind the last move (and the bot's reply to it). The
   * server is authoritative — no optimistic transform — but we bump the action
   * seq first so an in-flight poll carrying the pre-undo board cannot land
   * after the answer and paint the moved position back over the rewind.
   */
  const undoChess = async () => {
    if (flightRef.current > 0) return;
    pollAbortRef.current?.abort();
    actionSeq.current += 1;
    flightRef.current += 1;
    try {
      await post({ op: "undo" });
    } finally {
      flightRef.current -= 1;
    }
  };

  if (!view) return null;
  if (view.unavailable) return <GameUnavailable name={view.gameName} reason={view.unavailable} />;

  const state = view.state as "lobby" | "playing" | "finished" | "cancelled";
  const me = view.you;
  const mySeat = view.yourSeat;
  const opponent = view.players?.find((p: any) => mySeat !== null && p.seat !== mySeat);
  const canJoin = state === "lobby" && signedIn && mySeat === null && view.players?.length < view.maxPlayers;
  const immersiveChess = view.game === "chess" && state === "playing";
  const immersiveQuiz = view.game === "quiz" && state === "playing";
  const immersivePool = view.game === "pool" && state === "playing";
  // Gem Rush gets a compact live shell (no tall header card, no ambient blurs
  // behind the board) while keeping the Circuit Club chrome around it.
  const compactMatch3 = view.game === "match3" && state === "playing";
  // Word Frenzy plays bare on phones: no outer frame, arena spans the viewport.
  const plainWord = view.game === "wordfrenzy" && state !== "lobby";
  const immersive = immersiveChess || immersiveQuiz || immersivePool;
  const unreadChat = chatOpen ? 0 : Math.max(0, (view.chat?.length ?? 0) - seenChatCount);
  const chessState = view.gameState;
  const practiceTurn = chessState?.turn === (mySeat === chessState?.whiteSeat ? "w" : "b");
  const chessPlayers: any[] = view.players ?? [];
  const oppPlayer = chessPlayers.find((p) => Number(p.seat) !== mySeat);
  const myPlayerChip = chessPlayers.find((p) => Number(p.seat) === mySeat) ?? me;
  const chessFinished = view.state === "finished";
  const oppIsWhite = chessState ? Number(oppPlayer?.seat) === Number(chessState.whiteSeat) : false;
  const myIsWhite = chessState ? mySeat !== null && Number(mySeat) === Number(chessState.whiteSeat) : false;

  return (
    <div
      className={
        immersivePool
          ? "fixed inset-0 z-50 flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden overscroll-none bg-[#07110d] text-[#f7f4e9]"
          : immersiveQuiz
            ? "fixed inset-0 z-50 flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden overscroll-none bg-[#060b14] text-[#f7f4e9]"
            : immersiveChess
              ? "fixed inset-0 z-50 flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden overscroll-none bg-[#061116] px-2 text-[#f7f4e9] sm:px-4"
              : compactMatch3
                ? "space-y-1.5"
                : "space-y-5"
      }
      style={
        // Fullscreen boards pad above the always-visible mobile bottom nav
        // (~62px + safe-area) so no board edge is covered by it.
        immersiveChess
          ? { paddingTop: "max(4px, env(safe-area-inset-top))", paddingBottom: "calc(62px + env(safe-area-inset-bottom))" }
          : immersiveQuiz
            ? { paddingTop: "env(safe-area-inset-top)", paddingBottom: "calc(62px + env(safe-area-inset-bottom))" }
            : immersivePool
              ? { paddingBottom: "calc(62px + env(safe-area-inset-bottom))" }
              : undefined
      }
    >
      {loadingLabel && <LoadingOverlay label={loadingLabel} />}
      {(error || reconnecting) && (
        <div className="pointer-events-none fixed inset-x-0 top-[max(10px,env(safe-area-inset-top))] z-[65] flex flex-col items-center gap-2 px-3">
          {error && (
            <HudToast tone="error" role="alert" onDismiss={() => setError(null)}>
              {error}
            </HudToast>
          )}
          {reconnecting && (
            <HudToast tone="warn" role="status">
              Connection interrupted — reconnecting to the match. Your last board state is preserved.
            </HudToast>
          )}
        </div>
      )}
      {immersiveQuiz || immersivePool ? null : immersiveChess ? (
        <header className="flex shrink-0 items-center gap-2 border-b border-white/10 px-1 py-1.5">
          {/* Opponent (left) */}
          <div className="flex min-w-0 flex-1 items-center gap-2">
            {oppPlayer && (
              <>
                <PlayerAvatar avatarKey={oppPlayer.avatarKey} userId={Number(oppPlayer.userId)} label={`${oppPlayer.name} avatar`} size={34} className="shrink-0 border border-white/20" />
                <span className="min-w-0">
                  <span className="block max-w-[110px] truncate text-xs font-bold text-white">{oppPlayer.name}</span>
                  <span className="block truncate text-[9px] font-semibold uppercase tracking-wider text-zinc-400">
                    {oppIsWhite ? "White" : "Black"} · {view.isPractice ? `House bot · ${view.practiceDifficulty ?? "medium"}` : "Opponent"}
                  </span>
                </span>
              </>
            )}
          </div>
          <div className="min-w-0 shrink text-center">
            <h1 className="truncate text-[10px] font-black uppercase tracking-[0.14em] text-zinc-400">
              {view.isPractice ? "Chess · Practice" : "Chess"}
            </h1>
            <p className={`truncate text-[11px] font-bold ${chessState?.check && !chessFinished ? "animate-pulse text-rose-300" : practiceTurn ? "text-[#7FE3FF]" : "text-zinc-400"}`}>
              {view.isPractice
                ? chessState?.check
                  ? "Check!"
                  : practiceTurn
                    ? "Your move"
                    : "Bot thinking…"
                : chessFinished
                  ? "Finished"
                  : practiceTurn
                    ? "Your move"
                    : "Opponent's move"}
            </p>
          </div>
          {/* You (right) */}
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
            {myPlayerChip && (
              <>
                <span className="min-w-0 text-right">
                  <span className="block max-w-[110px] truncate text-xs font-bold text-white">{myPlayerChip.name}</span>
                  <span className="block truncate text-[9px] font-semibold uppercase tracking-wider text-zinc-400">
                    {myIsWhite ? "White" : "Black"} · You
                  </span>
                </span>
                <PlayerAvatar avatarKey={myPlayerChip.avatarKey} userId={Number(myPlayerChip.userId)} label={`${myPlayerChip.name} avatar`} size={34} className="shrink-0 border border-[#2EC5FF]/50" />
              </>
            )}
          </div>
          <button
            type="button"
            onClick={() => {
              const next = !soundOn;
              setSoundOn(next);
              setSoundEnabled(next);
              if (next) sfx.tap();
            }}
            className={`press grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border transition-colors ${soundOn ? "border-[#2EC5FF]/60 bg-[#2EC5FF]/10 text-[#2EC5FF]" : "border-white/15 bg-[#18212C] text-[#93A1B3] hover:border-white/40 hover:text-white"}`}
            aria-label={soundOn ? "Sound on — tap to mute" : "Sound off — tap to unmute"}
            title={soundOn ? "Sound on" : "Sound off"}
          >
            {soundOn ? (
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M11 5 6 9H3v6h3l5 4Z" />
                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                <path d="M18.5 5.5a9 9 0 0 1 0 13" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M11 5 6 9H3v6h3l5 4Z" />
                <path d="m16 9 6 6M22 9l-6 6" />
              </svg>
            )}
          </button>
        </header>
      ) : compactMatch3 ? (
        <header className="flex items-center gap-1.5">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-zinc-800/80 text-emerald-300">
            <GameIcon slug={view.game} className="h-4 w-4" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[13px] font-black leading-tight text-white">
              {view.title}
              {view.isPractice ? <span className="ml-1.5 text-[10px] font-bold text-amber-300">Practice</span> : null}
            </h1>
            <p className="truncate text-[10px] leading-tight text-zinc-500">
              {view.isPractice ? "House bot" : view.entryFee > 0 ? `Live · ${view.entryFee} entry` : "Live match"} · 8×12
              score attack
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              const v = !soundOn;
              setSoundOn(v);
              setSoundEnabled(v);
              if (v) sfx.tap();
            }}
            className={`press grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border transition-colors ${soundOn ? "border-[#2EC5FF]/60 bg-[#2EC5FF]/10 text-[#2EC5FF]" : "border-white/15 bg-[#18212C] text-[#93A1B3] hover:border-white/40 hover:text-white"}`}
            aria-label={soundOn ? "Sound on — tap to mute" : "Sound off — tap to unmute"}
          >
            {soundOn ? (
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M11 5 6 9H3v6h3l5 4Z" />
                <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                <path d="M18.5 5.5a9 9 0 0 1 0 13" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M11 5 6 9H3v6h3l5 4Z" />
                <path d="m16 9 6 6M22 9l-6 6" />
              </svg>
            )}
          </button>
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="press relative grid h-8 w-8 shrink-0 place-items-center rounded-full border border-zinc-700 bg-zinc-900 text-zinc-300"
            aria-label="Open match chat"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z" />
            </svg>
            {unreadChat > 0 && (
              <span className="absolute -right-0.5 -top-0.5 grid h-3.5 min-w-3.5 place-items-center rounded-full bg-[#2EC5FF] px-0.5 text-[9px] font-black text-zinc-950">
                {unreadChat > 9 ? "9+" : unreadChat}
              </span>
            )}
          </button>
          {mySeat !== null ? (
            <button
              type="button"
              onClick={() => setResignConfirmOpen(true)}
              disabled={sending}
              className="press grid h-8 w-8 shrink-0 place-items-center rounded-full border border-rose-500/30 bg-rose-500/5 text-rose-300/90 hover:text-rose-200 disabled:opacity-50"
              aria-label="Resign match"
              title="Resign match"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 21V4" />
                <path d="M5 4h12l-2.5 4L17 12H5" />
              </svg>
            </button>
          ) : (
            <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2 py-1 text-[10px] font-semibold text-zinc-400">
              Spectating
            </span>
          )}
        </header>
      ) : view.game === "wordfrenzy" && state !== "lobby" ? (
        <WordSessionPanel view={view} me={me} />
      ) : (
        <>
      {/* Match header */}
      <header className="rounded-[8px] border border-zinc-800 bg-zinc-900/40 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[8px] bg-zinc-800 text-emerald-300">
            <GameIcon slug={view.game} className="h-6 w-6" />
          </span>
          <div className="min-w-0 flex-1 basis-[calc(100%-3.75rem)] sm:basis-auto">
            <h1 className="truncate text-lg font-bold text-white">{view.title}</h1>
            <p className="truncate text-xs text-zinc-500" title={`${view.gameName} · ${view.gameTagline}`}>
              {view.gameName} · {view.gameTagline}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              onClick={() => {
                const v = !soundOn;
                setSoundOn(v);
                setSoundEnabled(v);
                if (v) sfx.tap();
              }}
              className={`press grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border transition-colors ${soundOn ? "border-[#2EC5FF]/60 bg-[#2EC5FF]/10 text-[#2EC5FF]" : "border-white/15 bg-[#18212C] text-[#93A1B3] hover:border-white/40 hover:text-white"}`}
              aria-label={soundOn ? "Sound on — tap to mute" : "Sound off — tap to unmute"}
              title={soundOn ? "Sound on" : "Sound off"}
            >
              {soundOn ? (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M11 5 6 9H3v6h3l5 4Z" />
                  <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                  <path d="M18.5 5.5a9 9 0 0 1 0 13" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M11 5 6 9H3v6h3l5 4Z" />
                  <path d="m16 9 6 6M22 9l-6 6" />
                </svg>
              )}
            </button>
            <StatusPill state={state} />
            {view.isPractice ? (
              <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-3 py-1 text-[11px] font-semibold text-amber-300">
                Practice · house bot
              </span>
            ) : view.entryFee > 0 ? (
              <span className="rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 text-[11px] text-zinc-300">
                Entry {view.entryFee} ·{" "}
                {((view.prizeStructure ?? []) as any[])
                  .map((x) => `#${x.place} ${x.pct}%`)
                  .join(" · ") || "Winner takes all"}
              </span>
            ) : (
              <span className="rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1 text-[11px] text-zinc-400">
                Free match
              </span>
            )}
          </div>
        </div>

        {view.isPractice && state !== "finished" && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <span className="rounded-[8px] border border-white/15 bg-[#18212C] px-3 py-1.5 text-[11px] font-bold capitalize text-[#93A1B3]">
              Bot level: {view.practiceDifficulty ?? "medium"}
            </span>
            <span className="text-[11px] text-zinc-500">Chosen before the game — change it on the Games page.</span>
            {view.game === "chess" && (chessState?.moves?.length ?? 0) === 0 && mySeat !== null && (
              <span className="flex items-center gap-2" role="group" aria-label="Play as colour">
                <span className="text-[11px] font-semibold text-zinc-400">Play as</span>
                {(["w", "b"] as const).map((c) => {
                  const mine = (chessState?.whiteSeat === mySeat) === (c === "w");
                  return (
                    <button
                      key={c}
                      type="button"
                      disabled={sending}
                      aria-pressed={mine}
                      onClick={() => {
                        if (!mine) void post({ op: "set-color", color: c });
                      }}
                      className={`min-h-9 cursor-pointer rounded-[8px] border px-3 py-1.5 text-xs font-bold transition-all active:translate-y-px disabled:opacity-50 ${
                        mine
                          ? "border-[#2EC5FF] bg-[#2EC5FF] text-[#0B0F14]"
                          : "border-white/15 bg-white/[0.04] text-[#F5F7FA]/70 hover:border-[#2EC5FF]/60 hover:text-white"
                      }`}
                    >
                      {c === "w" ? "White" : "Black"}
                    </button>
                  );
                })}
              </span>
            )}
          </div>
        )}

        {state === "lobby" && (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {canJoin && (
              <button
                onClick={() => {
                  if (view.entryFee > 0) setJoinConfirmOpen(true);
                  else void post({ op: "join" }, "Joining match…");
                }}
                disabled={sending}
                className="press rounded-[8px] bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
              >
                {view.entryFee > 0 ? `Join for ${view.entryFee} credits` : "Join match"}
              </button>
            )}
            {view.canStart && (
              <button
                onClick={() => post({ op: "start" }, "Starting match…")}
                disabled={sending}
                className="press rounded-[8px] bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
              >
                Start match
              </button>
            )}
            {state === "lobby" && !canJoin && mySeat === null && (
              <p className="text-sm text-zinc-400">
                {signedIn ? "This match is full." : "Sign in to join this match."}
              </p>
            )}
            {mySeat !== null && !view.canStart && (
              <p className="text-sm text-zinc-400">
                {view.players.length >= view.maxPlayers ? "Full — starting…" : `Waiting for opponent · ${view.players.length}/${view.maxPlayers} players`}
              </p>
            )}
            {!signedIn && (
              <Link
                href="/login"
                className="rounded-[8px] border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-200 hover:border-emerald-400/50 hover:text-emerald-300"
              >
                Sign in
              </Link>
            )}
          </div>
        )}
      </header>
        </>
      )}

      <div
        className={
          immersive
            ? "flex min-h-0 w-full flex-1 items-center justify-center overflow-hidden"
            : compactMatch3
              ? "grid gap-3"
              : "grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]"
        }
      >
        {/* Board */}
        <div className={immersive ? "flex h-full min-h-0 w-full items-center justify-center" : "min-w-0"}>
          {state === "lobby" ? (
            <WaitingRoom view={view} />
          ) : (
            <div
              className={
                immersive
                  ? "relative flex h-full min-h-0 w-full items-center justify-center overflow-hidden"
                  : compactMatch3
                    ? "relative -mx-3 overflow-hidden rounded-[8px] border border-zinc-800/80 bg-zinc-900/30 p-1 sm:-mx-4 sm:p-1.5"
                    : plainWord
                      ? "relative overflow-hidden sm:rounded-[8px] sm:border sm:border-zinc-800 sm:bg-zinc-900/40 sm:p-6"
                      : "relative overflow-hidden rounded-[8px] border border-zinc-800 bg-zinc-900/40 p-4 sm:p-6"
              }
            >
              {/* Ambient drifting glows behind non-immersive boards (skipped for
                  Gem Rush: large blurs stall low-power GPUs mid-swipe). */}
              {!immersive && !compactMatch3 && !plainWord && <div aria-hidden className="pointer-events-none absolute inset-0 opacity-50">
                <div
                  className="absolute -left-16 -top-20 h-56 w-56 rounded-full bg-emerald-500/15 blur-3xl"
                  style={{ animation: "tp-ambient 11s ease-in-out infinite alternate" }}
                />
                <div
                  className="absolute -bottom-24 -right-10 h-64 w-64 rounded-full bg-sky-500/10 blur-3xl"
                  style={{ animation: "tp-ambient 13s ease-in-out infinite alternate-reverse" }}
                />
              </div>}
              <div className={immersive ? "relative flex h-full min-h-0 w-full items-center justify-center" : "relative"}>
              {view.game === "chess" && (
                <ChessBoard
                  view={view}
                  me={me}
                  busy={sending}
                  onAct={(p: any) => act(p, (v) => chessOptimistic(v, p))}
                  onUndo={view.isPractice ? undoChess : undefined}
                  onRequestExit={() => setResignConfirmOpen(true)}
                  chatMessages={view.chat ?? []}
                  onSendChat={(body: string) => void post({ op: "chat", body })}
                />
              )}
              {view.game === "match3" && (
                <Match3Board view={view} me={me} onAct={act} />
              )}
              {view.game === "quiz" && (
                <QuizBoard
                  view={view}
                  me={me}
                  onAct={act}
                  busy={sending}
                  immersive={immersiveQuiz}
                  soundOn={soundOn}
                  onToggleSound={() => {
                    const next = !soundOn;
                    setSoundOn(next);
                    setSoundEnabled(next);
                    if (next) sfx.tap();
                  }}
                  onOpenChat={() => {
                    setSeenChatCount(view?.chat?.length ?? 0);
                    setChatOpen(true);
                  }}
                  onRequestExit={() => setResignConfirmOpen(true)}
                  unreadChat={unreadChat}
                />
              )}
              {view.game === "pool" && (
                <PoolTable
                  view={view}
                  me={me}
                  onAct={act}
                  busy={sending}
                  immersive={immersivePool}
                  soundOn={soundOn}
                  onToggleSound={() => {
                    const next = !soundOn;
                    setSoundOn(next);
                    setSoundEnabled(next);
                    if (next) sfx.tap();
                  }}
                  onOpenChat={() => {
                    setSeenChatCount(view?.chat?.length ?? 0);
                    setChatOpen(true);
                  }}
                  onRequestExit={() => setResignConfirmOpen(true)}
                  onClockExpired={() => {
                    void refresh();
                  }}
                  unreadChat={unreadChat}
                />
              )}
              {view.game === "penalty" && (
                <PenaltyBoard view={view} me={me} onAct={act} busy={sending} />
              )}
              {view.game === "wordfrenzy" && (
                <WordFrenzyBoard
                  view={view}
                  me={me}
                  onAct={act}
                  soundOn={soundOn}
                  onToggleSound={() => {
                    const next = !soundOn;
                    setSoundOn(next);
                    setSoundEnabled(next);
                    if (next) sfx.tap();
                  }}
                />
              )}
              </div>
            </div>
          )}

          {view.game === "pool" && state === "finished" && finishHold && me && Number(view.winnerUserId) === Number(me.userId) && <VictoryRibbons />}
          {state === "finished" && !(view.game === "pool" && finishHold) && (
            <ResultBanner
              view={view}
              me={me}
              onRematch={() => {
                setChatOpen(false);
                setResignConfirmOpen(false);
                void post({ op: "rematch" }, "Rematching…");
              }}
            />
          )}
        </div>

        {!immersive && !compactMatch3 && (
          <aside className="space-y-4">
            {view.game !== "chess" && view.game !== "wordfrenzy" && (
              <section className="overflow-hidden rounded-[8px] border border-zinc-800 bg-zinc-900/40">
                <h2 className="flex items-center gap-2 border-b border-zinc-800/80 bg-zinc-950/70 px-4 py-2.5 text-[11px] font-black uppercase tracking-[0.16em] text-zinc-400">
                  <svg viewBox="0 0 24 24" className="h-4 w-4 text-emerald-400" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <circle cx="9" cy="8" r="3.2" />
                    <path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6S13.9 16 14.5 19" />
                    <circle cx="17" cy="9" r="2.4" />
                    <path d="M15.5 14.6c2.3.2 4.2 1.6 4.9 4.4" />
                  </svg>
                  Players
                </h2>
                <ul className="divide-y divide-zinc-800/60">
                  {view.players?.map((p: any, idx: number) => (
                    <li key={p.userId} className="flex items-center gap-3 px-4 py-2.5">
                      <PlayerAvatar
                        avatarKey={p.avatarKey}
                        userId={p.userId}
                        label={`${p.name} avatar`}
                        size={34}
                        className={p.userId === me?.userId ? "ring-2 ring-emerald-300/70" : "ring-1 ring-zinc-600"}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-zinc-100">{p.name}</span>
                        <span className="block text-[10px] uppercase tracking-wider text-zinc-500">
                          Seat {idx + 1}
                          {p.userId === me?.userId ? " · you" : ""}
                          {view.isPractice && p.userId !== me?.userId ? " · house bot" : ""}
                        </span>
                      </span>
                      {view.winnerUserId === p.userId && (
                        <span className="flex items-center gap-1 rounded-md bg-amber-400/15 px-1.5 py-0.5 text-[10px] font-black text-amber-300 ring-1 ring-amber-400/40">
                          <svg viewBox="0 0 24 24" className="h-3 w-3" fill="currentColor" aria-hidden>
                            <path d="M4 18h16v2H4Zm0-8 4 3 4-5 4 5 4-3v6H4Z" />
                          </svg>
                          WINNER
                        </span>
                      )}
                    </li>
                  ))}
                  {(!view.players || view.players.length === 0) && (
                    <li className="px-4 py-3 text-xs text-zinc-500">Waiting for players…</li>
                  )}
                </ul>
              </section>
            )}
  
            <ChatPanel
              messages={view.chat ?? []}
              myId={me?.userId}
              value={chatBody}
              onChange={setChatBody}
              onSend={async () => {
                if (!chatBody.trim()) return;
                const body = chatBody;
                setChatBody("");
                await post({ op: "chat", body });
              }}
              endRef={chatEndRef}
              disabled={!me}
            />
  
            {view.game !== "chess" && mySeat !== null && state === "playing" && (
              <button
                onClick={() => {
                  if (view.game === "chess" || view.game === "quiz" || view.game === "match3") {
                    setResignConfirmOpen(true);
                  } else {
                    void act({ type: "resign" });
                  }
                }}
                disabled={sending}
                className="press flex w-full items-center justify-center gap-2 rounded-[8px] border border-rose-500/30 bg-rose-500/5 px-4 py-2 text-xs font-bold uppercase tracking-wider text-rose-300/90 transition-colors hover:border-rose-400/60 hover:text-rose-200 disabled:opacity-50"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 21V4" />
                  <path d="M5 4h12l-2.5 4L17 12H5" />
                </svg>
                Resign match
              </button>
            )}
  
          </aside>
        )}
      </div>
      {(immersive || compactMatch3) && chatOpen && (
        <div
          className="fixed inset-0 z-[80] grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Match chat"
          onClick={() => setChatOpen(false)}
        >
          <div className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between px-1">
              <h2 className="text-sm font-black uppercase tracking-[0.16em] text-white">Match chat</h2>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                className="rounded-full border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-bold text-zinc-300 hover:text-white"
              >
                Close
              </button>
            </div>
            <ChatPanel
              messages={view.chat ?? []}
              myId={me?.userId}
              value={chatBody}
              onChange={setChatBody}
              onSend={async () => {
                if (!chatBody.trim()) return;
                const body = chatBody;
                setChatBody("");
                await post({ op: "chat", body });
              }}
              endRef={chatEndRef}
              disabled={!me}
            />
          </div>
        </div>
      )}
      {joinConfirmOpen && canJoin && view.entryFee > 0 && (
        <div
          className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget && !sending) setJoinConfirmOpen(false);
          }}
        >
          <section
            className="w-full max-w-md rounded-[8px] border border-amber-300/30 bg-[#11151d] p-5 text-center shadow-[0_28px_90px_rgba(0,0,0,0.7)] sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="join-confirm-title"
            aria-describedby="join-confirm-description"
          >
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full border border-amber-300/35 bg-amber-400/10 text-amber-200">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 3v18M17 7H9.5a3.5 3.5 0 0 0 0 7H14a3.5 3.5 0 0 1 0 7H6" />
              </svg>
            </div>
            <h2 id="join-confirm-title" className="text-xl font-black text-white">Confirm paid entry</h2>
            <p id="join-confirm-description" className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-zinc-300">
              The host set this room&apos;s fixed entry fee at <strong className="text-amber-200">{view.entryFee} credits</strong>.
              Joining will charge that exact amount to your account. The fee cannot be changed here.
            </p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={sending}
                onClick={() => setJoinConfirmOpen(false)}
                className="press rounded-[8px] border border-zinc-600 bg-zinc-800 px-4 py-3 text-sm font-black text-zinc-100 transition hover:bg-zinc-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  setJoinConfirmOpen(false);
                  void post({ op: "join", confirmedFee: Number(view.entryFee) }, "Joining match…");
                }}
                className="press rounded-[8px] border border-emerald-300/30 bg-emerald-500 px-4 py-3 text-sm font-black text-emerald-950 shadow-lg shadow-emerald-950/30 transition hover:bg-emerald-400 disabled:cursor-wait disabled:opacity-50"
              >
                Confirm &amp; join · {view.entryFee} credits
              </button>
            </div>
          </section>
        </div>
      )}
      {(view.game === "chess" || view.game === "quiz" || view.game === "match3" || view.game === "pool") && resignConfirmOpen && state === "playing" && (
        <div
          className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-4 backdrop-blur-sm"
          role="presentation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !sending) setResignConfirmOpen(false);
          }}
        >
          <section
            className="w-full max-w-md rounded-[8px] border border-rose-400/30 bg-[#11151d] p-5 text-center shadow-[0_28px_90px_rgba(0,0,0,0.7)] sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-labelledby="resign-title"
            aria-describedby="resign-warning"
          >
            <div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full border border-rose-400/35 bg-rose-500/10 text-rose-300">
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M5 21V4" />
                <path d="M5 4h12l-2.5 4L17 12H5" />
              </svg>
            </div>
            <h2 id="resign-title" className="text-xl font-black text-white">
              {view.isPractice ? "Resign from practice?" : "Resign and forfeit?"}
            </h2>
            <p id="resign-warning" className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-zinc-300">
              {view.isPractice
                ? "Practice has no points or credits at stake. Resigning ends this practice session as a loss."
                : "Resigning ends the match immediately as a loss. You will forfeit the points earned in this gaming session; this cannot be undone."}
            </p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={sending}
                onClick={() => {
                  setResignConfirmOpen(false);
                  void act({ type: "resign" });
                }}
                className="press rounded-[8px] border border-rose-300/30 bg-rose-600 px-4 py-3 text-sm font-black text-white shadow-lg shadow-rose-950/30 transition hover:bg-rose-500 disabled:cursor-wait disabled:opacity-50"
              >
                Resign
              </button>
              <button
                type="button"
                disabled={sending}
                onClick={() => setResignConfirmOpen(false)}
                className="press rounded-[8px] border border-emerald-300/30 bg-emerald-500 px-4 py-3 text-sm font-black text-emerald-950 shadow-lg shadow-emerald-950/30 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                Continue playing
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

/**
 * Floating alert popup (NUZEK alert style): tinted panel, glowing left
 * accent, solid circular icon badge, diagonal sheen — pops over the match
 * without shifting layout or scrolling the player off the board.
 */
function HudToast({
  tone,
  role,
  onDismiss,
  children,
}: {
  tone: "warn" | "error";
  role: "status" | "alert";
  onDismiss?: () => void;
  children: ReactNode;
}) {
  const warn = tone === "warn";
  return (
    <div
      role={role}
      className="animate-pop relative flex max-w-[92vw] items-center gap-3 overflow-hidden rounded-[14px] border px-4 py-3 shadow-[0_18px_40px_-16px_rgba(0,0,0,0.95)] sm:max-w-md"
      style={{
        borderColor: warn ? "rgba(245,158,11,0.45)" : "rgba(244,63,94,0.45)",
        background: warn
          ? "linear-gradient(90deg, rgba(245,158,11,0.28), rgba(245,158,11,0.10) 48%, rgba(11,15,20,0.88))"
          : "linear-gradient(90deg, rgba(244,63,94,0.28), rgba(244,63,94,0.10) 48%, rgba(11,15,20,0.88))",
      }}
    >
      <span aria-hidden className="absolute inset-y-0 left-0 w-[5px]" style={{ background: warn ? "#f59e0b" : "#f43f5e", boxShadow: `0 0 14px ${warn ? "#f59e0b" : "#f43f5e"}` }} />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 w-1/2"
        style={{
          backgroundImage: "repeating-linear-gradient(115deg, transparent 0, transparent 10px, rgba(255,255,255,0.07) 10px, rgba(255,255,255,0.07) 17px)",
          WebkitMaskImage: "linear-gradient(90deg, transparent, black 65%)",
          maskImage: "linear-gradient(90deg, transparent, black 65%)",
        }}
      />
      {warn ? (
        <span aria-hidden className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#f59e0b] text-[#201503]">
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
            <path d="M12 3 2.5 20h19L12 3Zm0 6.2c.6 0 1 .4 1 1v3.6c0 .6-.4 1-1 1s-1-.4-1-1v-3.6c0-.6.4-1 1-1Zm0 7.4a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Z" />
          </svg>
        </span>
      ) : (
        <span aria-hidden className="relative grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#f43f5e] text-xl font-black leading-none text-white">
          !
        </span>
      )}
      <p className="relative min-w-0 flex-1 text-[13px] font-semibold leading-snug text-white">{children}</p>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="pointer-events-auto relative grid h-8 w-8 shrink-0 place-items-center rounded-full text-lg leading-none text-white/70 transition-all hover:bg-white/10 hover:text-white active:scale-95"
        >
          ×
        </button>
      )}
    </div>
  );
}

function StatusPill({ state }: { state: string }) {
  const map: Record<string, string> = {
    lobby: "border-zinc-700 bg-zinc-800/60 text-zinc-300",
    playing: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
    finished: "border-amber-500/40 bg-amber-500/10 text-amber-300",
    cancelled: "border-zinc-700 bg-zinc-800/60 text-zinc-400",
  };
  const label: Record<string, string> = {
    lobby: "Waiting in lobby",
    playing: "Live",
    finished: "Finished",
    cancelled: "Cancelled",
  };
  return (
    <span className={`rounded-full border px-3 py-1 text-[11px] font-semibold ${map[state] ?? map.lobby}`}>
      {label[state] ?? state}
    </span>
  );
}

/** Unavailable game reached through an old room link: nothing to play right now. */
function GameUnavailable({ name, reason }: { name: string; reason: string }) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-[8px] border border-zinc-800 bg-[#0D1017] px-6 py-12 text-center text-[#f7f4e9] shadow-xl">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-emerald-400">
        {/paused/i.test(reason) ? "Paused" : "Coming soon"}
      </p>
      <h1 className="font-data text-3xl font-extrabold tracking-tight">{name}</h1>
      <p className="text-sm leading-relaxed text-zinc-400">{reason}</p>
      <Link
        href="/games"
        className="press rounded-[8px] bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 transition-colors hover:bg-emerald-400"
      >
        Back to games
      </Link>
    </div>
  );
}

/** Copyable invite link shown in the lobby so the host can send the room to an opponent. */
function InviteBox({ view }: { view: View }) {
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setOrigin(window.location.origin);
    setCanShare(typeof navigator !== "undefined" && "share" in navigator);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const link = origin ? `${origin}/play/${view.id}` : `/play/${view.id}`;

  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(link);
      ok = true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = link;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, link.length);
        ok = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        ok = false;
      }
    }
    if (ok) {
      setCopied(true);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 2000);
    } else {
      // Last resort: select the text so it can be copied by hand.
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    }
  };

  const share = async () => {
    try {
      await navigator.share({
        title: view.title || "NUZEK match",
        text: "Join my match on NUZEK GAMES",
        url: link,
      });
    } catch {
      /* user dismissed the share sheet */
    }
  };

  return (
    <div className="mx-auto mt-6 w-full max-w-md rounded-[8px] border border-[#2EC5FF]/40 bg-[#0D1620]/80 p-4 text-left">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#2EC5FF]">Invite link</p>
        <span className="rounded-[6px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2 py-0.5 font-data text-[11px] font-black tabular-nums text-[#2EC5FF]">
          Room #{view.id}
        </span>
      </div>
      <div className="mt-3 flex items-stretch gap-2">
        <input
          ref={inputRef}
          readOnly
          value={link}
          aria-label="Invite link for this room"
          onFocus={(e) => e.currentTarget.select()}
          className="min-w-0 flex-1 rounded-[6px] border border-white/15 bg-[#0B0F14] px-3 py-2 font-data text-xs text-zinc-200 outline-none focus:border-[#2EC5FF]/60"
        />
        <button
          type="button"
          onClick={() => void copy()}
          className="press shrink-0 rounded-[6px] bg-[#2EC5FF] px-4 py-2 text-xs font-black uppercase text-[#0B0F14] transition-all hover:bg-[#1FB6F2] active:scale-[0.98]"
        >
          {copied ? "Copied ✓" : "Copy link"}
        </button>
      </div>
      {canShare && (
        <button
          type="button"
          onClick={() => void share()}
          className="press mt-2 w-full rounded-[6px] border border-white/20 bg-transparent px-4 py-2 text-xs font-bold uppercase text-zinc-200 transition-all hover:border-[#2EC5FF]/60 hover:text-white active:scale-[0.98]"
        >
          Share invite
        </button>
      )}
      <p className="mt-3 text-[11px] leading-relaxed text-zinc-400">
        Send this link to your opponent — they open it, sign in, and take the open seat.
        {Number(view.entryFee ?? 0) > 0 ? ` Entry is ${view.entryFee} credits each.` : " Free match — no entry fee."}
      </p>
    </div>
  );
}

function WaitingRoom({ view }: { view: View }) {
  return (
    <div className="grid place-items-center rounded-[8px] border border-dashed border-zinc-800 bg-zinc-900/20 px-6 py-20 text-center">
      <div>
        <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-[8px] bg-zinc-800/70 text-zinc-500">
          <GameIcon slug={view.game} className="h-7 w-7" />
        </span>
        <h2 className="text-base font-bold text-white">Match lobby</h2>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-zinc-400">
          {view.players?.length ?? 0} of {view.maxPlayers} seats filled
          {view.players?.length < Math.min(2, view.maxPlayers)
            ? " · waiting for players"
            : " · waiting for the host to start"}
        </p>
        {view.players?.length > 0 && (
          <div className="mx-auto mt-4 flex max-w-sm flex-wrap justify-center gap-2">
            {view.players.map((p: any) => (
              <span key={p.userId} className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-900/80 py-1 pl-1 pr-2.5 text-xs font-semibold text-zinc-200">
                <PlayerAvatar avatarKey={p.avatarKey} userId={p.userId} label={`${p.name} avatar`} size={26} />
                {p.name}
              </span>
            ))}
          </div>
        )}
        {!view.isPractice && (view.players?.length ?? 0) < Number(view.maxPlayers ?? 2) && <InviteBox view={view} />}
      </div>
    </div>
  );
}

const CONFETTI_COLORS = ["#fbbf24", "#34d399", "#38bdf8", "#fb7185", "#a78bfa", "#f472b6"];

/** Falling victory ribbons shown ~3s over a finished pool board before the result card. */
function VictoryRibbons() {
  const colors = ["#2EC5FF", "#D7FF3F", "#f43f5e", "#f59e0b", "#a855f7", "#22c55e"];
  const pieces = Array.from({ length: 42 }, (_, i) => ({
    left: (i * 37.7) % 100,
    delay: (i % 9) * 0.28,
    dur: 2.1 + (i % 5) * 0.35,
    sway: ((i % 7) - 3) * 26,
    rot: (i * 53) % 360,
    color: colors[i % 6],
    round: i % 3 === 0,
  }));
  return (
    <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden" aria-hidden>
      {pieces.map((p, i) => (
        <span
          key={i}
          className={p.round ? "absolute top-0 rounded-full" : "absolute top-0 rounded-[2px]"}
          style={
            {
              left: `${p.left}%`,
              width: p.round ? 9 : 8,
              height: p.round ? 9 : 20,
              background: p.color,
              "--sway": `${p.sway}px`,
              "--rot": `${p.rot}deg`,
              animation: `gr-ribbon-fall ${p.dur}s linear ${p.delay}s both`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

const SESSION_DOT_COLORS = ["#2EC5FF", "#fb7185", "#f59e0b", "#34d399", "#a78bfa", "#22d3ee", "#f472b6", "#facc15"];

/**
 * Full-session word feed, presented above the board in place of the old match
 * header card. Every accepted word for the room, newest last, with the player
 * who played it. Sticks to the latest unless the reader scrolls back.
 */
function WordSessionPanel({ view, me }: { view: View; me: any }) {
  const recent: any[] = view.gameState?.recent ?? [];
  const players: any[] = view.players ?? [];
  const mySeat = view.yourSeat ?? players.find((p: any) => Number(p.userId) === Number(me?.userId))?.seat ?? null;
  const feedRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const [atBottom, setAtBottom] = useState(true);

  useEffect(() => {
    const el = feedRef.current;
    if (el && atBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [recent.length]);

  const onScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
    atBottomRef.current = atEnd;
    setAtBottom((prev) => (prev === atEnd ? prev : atEnd));
  };

  const nameFor = (seat: number) =>
    players.find((p: any) => Number(p.seat) === seat)?.name || `Player ${seat + 1}`;

  return (
    <section
      aria-label="Session words"
      className="overflow-hidden rounded-[16px] border border-white/10 shadow-[0_18px_50px_-30px_rgba(0,0,0,0.9)]"
      style={{
        background:
          "repeating-linear-gradient(115deg, transparent 0, transparent 46px, rgba(255,255,255,0.025) 46px, rgba(255,255,255,0.025) 47px), linear-gradient(160deg, #101a3d 0%, #0a1030 48%, #05081f 100%)",
      }}
    >
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.18em] text-[#AEB9C6]">
          <svg viewBox="0 0 24 24" className="h-4 w-4 text-[#2EC5FF]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M4 6h16M4 12h16M4 18h10" />
          </svg>
          Session words
        </h2>
        <span className="rounded-full border border-[#2EC5FF]/35 bg-[#2EC5FF]/10 px-2.5 py-0.5 font-data text-[10px] font-black tabular-nums text-[#2EC5FF]">
          {recent.length} total
        </span>
      </header>
      {recent.length === 0 ? (
        <p className="px-4 py-4 text-center text-sm font-semibold text-[#93A1B3]">No words yet — the first accepted word lands here.</p>
      ) : (
        <>
          <div
            ref={feedRef}
            onScroll={onScroll}
            tabIndex={0}
            aria-label="All accepted words this session"
            className="max-h-[168px] overflow-y-auto px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2EC5FF] sm:max-h-[196px]"
          >
            <ul className="space-y-0.5">
              {recent.map((r: any, i: number) => (
                <li key={`${r.at}-${i}`} className="flex items-center gap-2 rounded-[8px] px-2 py-1 even:bg-white/[0.03]">
                  <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: SESSION_DOT_COLORS[Number(r.seat) % SESSION_DOT_COLORS.length] ?? "#93A1B3" }} />
                  <span className="shrink-0 text-sm font-black uppercase tracking-wide text-[#F5F7FA]">{r.word}</span>
                  <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-[#93A1B3]">
                    {nameFor(Number(r.seat))}
                    {Number(r.seat) === Number(mySeat) ? " · you" : ""}
                  </span>
                  <span className="shrink-0 font-data text-xs font-black tabular-nums text-[#2EC5FF]">+{r.points}</span>
                </li>
              ))}
            </ul>
          </div>
          {!atBottom && (
            <button
              type="button"
              onClick={() => {
                const el = feedRef.current;
                if (el) el.scrollTop = el.scrollHeight;
                atBottomRef.current = true;
                setAtBottom(true);
              }}
              className="press w-full border-t border-white/10 bg-[#2EC5FF]/10 px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-[#2EC5FF]"
            >
              ↓ Jump to latest
            </button>
          )}
        </>
      )}
    </section>
  );
}

function ResultBanner({ view, me, onRematch }: { view: View; me: any; onRematch: () => void }) {
  const [open, setOpen] = useState(true);
  const result = view.result;
  const winner = view.players?.find((p: any) => p.userId === view.winnerUserId);
  const iWon = me && winner && winner.userId === me.userId;
  const draw = result?.winner === null;
  const gameSlug = String(view.game ?? "chess");
  const newGameHref = `/?play=${encodeURIComponent(gameSlug)}#game-card-${encodeURIComponent(gameSlug)}`;

  // Rematch voting: both seated players must agree within a 10s window.
  const rm = view.rematch;
  const myId = me?.userId != null ? String(me.userId) : null;
  const opp = view.players?.find((p: any) => p.userId !== me?.userId);
  const myVote = rm && myId ? rm.votes?.[myId] : undefined;
  const oppVote = rm && opp ? rm.votes?.[String(opp.userId)] : undefined;
  const [nowMs, setNowMs] = useState(() => Number(view.now ?? Date.now()));
  useEffect(() => {
    setNowMs(Number(view.now ?? Date.now()));
  }, [view.now]);
  useEffect(() => {
    if (!rm) return;
    const timer = window.setInterval(() => setNowMs((current) => current + 250), 250);
    return () => window.clearInterval(timer);
  }, [rm?.expiresAt]);
  const windowExpired = !!rm && nowMs >= rm.expiresAt;
  // Practice: the bot auto-accepts — a single tap restarts instantly, so the
  // vote window/countdown must never show (it previously looped on "expired").
  const isPractice = !!view.isPractice;
  const expired = !isPractice && !!myVote && !oppVote && windowExpired;
  const waiting = !isPractice && !!myVote && !oppVote && !windowExpired;
  const offered = !isPractice && !myVote && !!oppVote && !windowExpired;

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className={`press mt-5 flex w-full items-center gap-3 rounded-[14px] border p-4 text-left transition-colors ${
          draw
            ? "border-zinc-600 bg-zinc-900/85"
            : iWon
              ? "border-amber-400/45 bg-amber-400/[0.09] hover:bg-amber-400/[0.14]"
              : "border-rose-500/45 bg-rose-500/[0.10] hover:bg-rose-500/[0.16]"
        }`}
        style={{
          boxShadow: iWon
            ? "0 14px 40px -24px rgba(251,191,36,0.55)"
            : "0 14px 40px -24px rgba(244,63,94,0.5)",
        }}
      >
        <span
          aria-hidden
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full text-lg font-black ${
            draw ? "bg-zinc-700 text-zinc-200" : iWon ? "bg-amber-400 text-[#201503]" : "bg-rose-500 text-white"
          }`}
        >
          {draw ? "–" : iWon ? "★" : "✕"}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[10px] font-black uppercase tracking-[0.2em] text-zinc-400">Match result</span>
          <span className={`block text-lg font-black tracking-wide ${draw ? "text-zinc-200" : iWon ? "text-amber-300" : "text-rose-300"}`}>
            {draw ? "DRAW" : iWon ? "VICTORY" : "DEFEAT"}
          </span>
        </span>
        <span className="shrink-0 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1.5 text-[11px] font-black uppercase tracking-wider text-white">
          View result
        </span>
      </button>
    );
  }

  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-black/65 p-4 backdrop-blur-[3px]">
      {iWon && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden>
          {Array.from({ length: 18 }).map((_, i) => {
            const st: any = {
              left: `${(i * 53) % 100}%`,
              background: CONFETTI_COLORS[i % 6],
              "--delay": `${(i % 9) * 0.3}s`,
              "--dur": `${2.2 + (i % 5) * 0.45}s`,
            };
            return (
              <span
                key={i}
                className="animate-confetti absolute top-0 block h-3 w-2 rounded-[2px]"
                style={st}
              />
            );
          })}
        </div>
      )}
      <div
        className={`animate-pop relative w-full max-w-sm rounded-[14px] border p-7 text-center ${
          draw ? "border-zinc-600" : iWon ? "border-amber-400/50" : "border-rose-500/45"
        }`}
        style={{
          background: draw
            ? "linear-gradient(180deg, #1a2130 0%, #0b1120 100%)"
            : iWon
              ? "radial-gradient(120% 95% at 50% 0%, rgba(251,191,36,0.20) 0%, #0b1120 58%)"
              : "radial-gradient(120% 95% at 50% 0%, rgba(244,63,94,0.20) 0%, #0b1120 58%)",
          boxShadow: iWon
            ? "0 0 70px -12px rgba(251,191,36,0.4), 0 30px 60px -20px rgba(0,0,0,0.85)"
            : "0 0 70px -18px rgba(244,63,94,0.35), 0 30px 60px -20px rgba(0,0,0,0.85)",
        }}
      >
        <button
          onClick={() => setOpen(false)}
          aria-label="Close result"
          className="press absolute right-3 top-3 grid h-8 w-8 place-items-center rounded-full text-zinc-500 hover:text-white"
        >
          ✕
        </button>
        <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-zinc-500">Match result</p>
        {iWon ? (
          <h2 className="animate-shimmer mt-2 bg-gradient-to-r from-amber-200 via-yellow-400 to-amber-200 bg-[length:200%_auto] bg-clip-text text-4xl font-black tracking-wide text-transparent">
            VICTORY
          </h2>
        ) : draw ? (
          <h2 className="mt-2 text-3xl font-black tracking-wide text-sky-300">DRAW</h2>
        ) : (
          <h2 className="mt-2 text-3xl font-black tracking-wide text-rose-200">DEFEAT</h2>
        )}
        {!iWon && !draw && winner && (
          <div className="mt-3 flex items-center justify-center gap-2 text-xs text-zinc-400">
            <PlayerAvatar avatarKey={winner.avatarKey} userId={winner.userId} label={`${winner.name} avatar`} size={30} />
            <span>{winner.name} takes it</span>
          </div>
        )}
        <p className="mt-3 text-sm text-zinc-400">{view.summary}</p>
        {view.entryFee > 0 && !draw && (
          <p className="mt-3 text-xs text-zinc-500">
            Prize is held as Pending Credits until the confirmation window closes, then moves to Prize Coins.
          </p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          {expired ? (
            <>
              <button
                onClick={onRematch}
                className="press rounded-[8px] bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
              >
                Offer rematch
              </button>
              <p className="w-full text-center text-xs font-semibold text-rose-300">
                The rematch offer expired. You can start a new 10-second window.
              </p>
            </>
          ) : waiting ? (
            <button
              disabled
              className="rounded-[8px] border border-zinc-700 bg-zinc-900 px-5 py-2.5 text-sm font-semibold text-zinc-400"
            >
              Waiting for opponent… {Math.max(1, Math.ceil((rm!.expiresAt - nowMs) / 1000))}s
            </button>
          ) : (
            <button
              onClick={onRematch}
              className="press rounded-[8px] bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
            >
              {offered ? "Accept rematch" : "Rematch"}
            </button>
          )}
          <Link
            href={newGameHref}
            className="min-w-[112px] rounded-[8px] border border-[#1FB6F2] bg-[#2EC5FF] px-5 py-2.5 text-center text-sm font-bold text-[#0B0F14] transition-colors hover:bg-[#1FB6F2]"
          >
            New game
          </Link>
          <Link
            href="/"
            className="press rounded-[8px] border border-zinc-700 px-5 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-900"
          >
            Exit
          </Link>
        </div>
        {isPractice && (
          <p className="mt-2 text-center text-xs font-semibold text-zinc-400">
            Practice rematch starts instantly — no waiting on the bot.
          </p>
        )}
        {offered && !expired && !waiting && (
          <p className="mt-2 text-center text-xs font-semibold text-amber-300">
            Opponent wants a rematch — accept within the window.
          </p>
        )}
      </div>
    </div>
  );
}

function ChatPanel({
  messages,
  myId,
  value,
  onChange,
  onSend,
  endRef,
  disabled,
}: {
  messages: any[];
  myId?: number;
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  endRef: React.RefObject<HTMLDivElement | null>;
  disabled: boolean;
}) {
  return (
    <section className="rounded-[8px] border border-zinc-800 bg-zinc-900/40 p-4">
      <h2 className="mb-3 flex items-center gap-2 border-b border-zinc-800/80 pb-2 text-[11px] font-black uppercase tracking-[0.16em] text-zinc-400">
        <svg viewBox="0 0 24 24" className="h-4 w-4 text-sky-400" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5Z" />
        </svg>
        Match chat
      </h2>
      <div className="mb-3 max-h-56 space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 && <p className="text-xs text-zinc-600">No messages yet.</p>}
        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex max-w-[92%] items-start gap-2 rounded-[8px] px-2.5 py-2 text-xs leading-relaxed ${
              m.user_id === myId
                ? "ml-auto bg-emerald-500/15 text-emerald-100 ring-1 ring-emerald-400/30"
                : "bg-zinc-800/70 text-zinc-200"
            }`}
          >
            <PlayerAvatar
              avatarKey={m.avatarKey}
              userId={m.user_id}
              label={`${m.display_name || m.username} avatar`}
              size={25}
              className="mt-0.5"
            />
            <span className="min-w-0 break-words">
              <span className={`mb-0.5 block truncate font-bold ${m.user_id === myId ? "text-emerald-300" : "text-zinc-400"}`}>
                {m.display_name || m.username}
              </span>
              {m.body}
            </span>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {disabled ? (
        <p className="text-[11px] text-zinc-600">Sign in and join to chat.</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSend();
          }}
          className="flex gap-2"
        >
          <input
            value={value}
            onChange={(e) => onChange(e.target.value)}
            maxLength={300}
            placeholder="Say something…"
            className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white placeholder-zinc-600 outline-none focus:border-emerald-400/60"
          />
          <button
            type="submit"
            aria-label="Send message"
            className="press grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/40 transition hover:bg-emerald-500/30"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d="m22 2-7 20-4-9-9-4Z" />
              <path d="M22 2 11 13" />
            </svg>
          </button>
        </form>
      )}
    </section>
  );
}
