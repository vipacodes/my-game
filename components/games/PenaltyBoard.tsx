"use client";

import { useEffect, useRef, useState } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { useCountdown } from "./useCountdown";
import { sfx } from "./sound";

const WIDTH = 1000;
const HEIGHT = 760;
const GOAL = { left: 265, right: 735, top: 110, bottom: 300 };
const BALL = { x: 500, y: 674 };
const KEEPER = { x: 500, y: 247 };

type Role = "shooter" | "keeper";
type Point = { x: number; y: number };
type Draft = { role: Role; origin: Point; point: Point; kickIndex: number };
type PenaltyAction =
  | { type: "shoot"; target: Point; power: number; kickIndex: number }
  | { type: "save"; target: Point; effort: number; kickIndex: number }
  | { type: "resign" };
type Player = { seat: number; userId?: number | string; name?: string; avatarKey?: string | null };
type Kick = {
  number: number;
  kicker: number;
  keeper: number;
  suddenDeath: boolean;
  shot: { target: Point; power: number; timedOut?: boolean };
  save: { target: Point; effort: number; timedOut?: boolean };
  outcome: "goal" | "saved" | "miss";
  reason: string;
};

type RoomView = {
  state: string;
  yourSeat: number | null;
  isPractice?: boolean;
  players?: Player[];
  gameState?: {
    kicksPerPlayer: number;
    turnMs: number;
    turnMsLeft: number;
    kickIndex: number;
    kickNumber: number;
    suddenDeath: boolean;
    kicker: number | null;
    keeper: number | null;
    myRole: Role | null;
    mySubmitted: boolean | null;
    opponentSubmitted: boolean | null;
    canAct: boolean;
    scores: [number, number];
    kicksTaken: [number, number];
    kicksLog: Kick[];
    lastKick: Kick | null;
    result: { winner: number | null; reason: string } | null;
    yourSeat: number | null;
  } | null;
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function scenePoint(event: React.PointerEvent<SVGSVGElement>): Point {
  const rect = event.currentTarget.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / Math.max(1, rect.width)) * WIDTH,
    y: ((event.clientY - rect.top) / Math.max(1, rect.height)) * HEIGHT,
  };
}

function targetPoint(point: Point): Point {
  return {
    x: clamp((point.x - GOAL.left) / (GOAL.right - GOAL.left), -1.2, 2.2),
    y: clamp((point.y - GOAL.top) / (GOAL.bottom - GOAL.top), -1, 3.6),
  };
}

function fromTarget(target: Point): Point {
  return {
    x: GOAL.left + target.x * (GOAL.right - GOAL.left),
    y: GOAL.top + target.y * (GOAL.bottom - GOAL.top),
  };
}

function scoreName(outcome: Kick["outcome"]): string {
  return outcome === "goal" ? "GOAL" : outcome === "saved" ? "SAVED" : "MISS";
}

function playerAt(players: Player[] | undefined, seat: number | null): Player | null {
  if (seat === null || !players) return null;
  return players.find((player) => Number(player.seat) === seat) ?? null;
}

export function PenaltyBoard({
  view,
  me,
  onAct,
  busy,
}: {
  view: RoomView;
  me: Player | null;
  onAct: (payload: PenaltyAction) => unknown;
  busy: boolean;
}) {
  const game = view.gameState;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<{ pointerId: number; role: Role; startClient: Point; startedAt: number; kickIndex: number } | null>(null);
  const lastLogLength = useRef(game?.kicksLog?.length ?? 0);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [localNote, setLocalNote] = useState<string | null>(null);
  const [newKick, setNewKick] = useState<Kick | null>(null);
  const [kickFlash, setKickFlash] = useState(false);
  const seat = view.yourSeat === null ? null : Number(view.yourSeat);
  const shooter = playerAt(view.players, game?.kicker ?? null);
  const keeper = playerAt(view.players, game?.keeper ?? null);
  const first = playerAt(view.players, 0) ?? (me && Number(me.seat) === 0 ? me : null);
  const second = playerAt(view.players, 1) ?? (me && Number(me.seat) === 1 ? me : null);
  const finished = view.state === "finished";
  const canSwipe = view.state === "playing" && !!game?.canAct && !busy && seat !== null;
  const role = game?.myRole ?? null;
  const token = game?.kickIndex ?? 0;
  const timerToken = `${token}:${game?.mySubmitted ?? "no-role"}:${game?.opponentSubmitted ?? "no-role"}`;
  const timeLeft = useCountdown(game?.turnMsLeft, timerToken);
  const urgent = timeLeft <= 8_000;

  const logLength = game?.kicksLog?.length ?? 0;
  const currentLastKick = game?.lastKick ?? null;
  useEffect(() => {
    if (logLength > lastLogLength.current && currentLastKick) {
      setNewKick(currentLastKick);
      setKickFlash(true);
      sfx.kick();
      if (currentLastKick.outcome === "goal") sfx.goal();
      else if (currentLastKick.outcome === "saved") sfx.saveSfx();
      else sfx.wrong();
      const timer = window.setTimeout(() => setKickFlash(false), 1450);
      lastLogLength.current = logLength;
      return () => window.clearTimeout(timer);
    }
    lastLogLength.current = logLength;
  }, [currentLastKick, logLength]);

  useEffect(() => {
    // A stale pointer capture must not survive a submitted action, role change, or new kick.
    dragRef.current = null;
  }, [canSwipe, role, token]);

  function handlePointerDown(event: React.PointerEvent<SVGSVGElement>) {
    if (!canSwipe || !role) return;
    const target = event.target as Element;
    const marked = target.closest("[data-swipe-origin]")?.getAttribute("data-swipe-origin");
    if ((role === "shooter" && marked !== "ball") || (role === "keeper" && marked !== "keeper")) return;
    event.preventDefault();
    const origin = role === "shooter" ? BALL : KEEPER;
    const point = scenePoint(event);
    dragRef.current = {
      pointerId: event.pointerId,
      role,
      startClient: { x: event.clientX, y: event.clientY },
      startedAt: performance.now(),
      kickIndex: token,
    };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is best-effort on older mobile browsers.
    }
    setLocalNote(null);
    setDraft({ role, origin, point, kickIndex: token });
    sfx.tap();
  }

  function handlePointerMove(event: React.PointerEvent<SVGSVGElement>) {
    const active = dragRef.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    setDraft({
      role: active.role,
      origin: active.role === "shooter" ? BALL : KEEPER,
      point: scenePoint(event),
      kickIndex: active.kickIndex,
    });
  }

  function handlePointerUp(event: React.PointerEvent<SVGSVGElement>) {
    const active = dragRef.current;
    if (!active || active.pointerId !== event.pointerId) return;
    event.preventDefault();
    dragRef.current = null;
    setDraft(null);
    if (!canSwipe || role !== active.role) return;

    const distance = Math.hypot(event.clientX - active.startClient.x, event.clientY - active.startClient.y);
    if (distance < 32) {
      setLocalNote("Swipe farther to make your play.");
      sfx.invalid();
      return;
    }

    const elapsedMs = Math.max(65, performance.now() - active.startedAt);
    const speed = distance / elapsedMs; // CSS pixels per millisecond
    const target = targetPoint(scenePoint(event));
    if (active.role === "shooter") {
      const power = clamp(0.18 + speed * 0.68, 0.12, 1);
      void onAct({ type: "shoot", target, power, kickIndex: active.kickIndex });
    } else {
      const effort = clamp(0.18 + speed * 0.68, 0.12, 1);
      void onAct({ type: "save", target, effort, kickIndex: active.kickIndex });
    }
  }

  function cancelPointer(event: React.PointerEvent<SVGSVGElement>) {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setDraft(null);
  }

  if (!game) {
    return <div className="mx-auto grid min-h-64 max-w-3xl place-items-center rounded-2xl border border-zinc-800 bg-zinc-950/60 text-sm text-zinc-500">Preparing the pitch…</div>;
  }

  const scoreRows = [0, 1].map((rowSeat) => ({
    seat: rowSeat,
    player: rowSeat === 0 ? first : second,
    marks: game.kicksLog.filter((kick) => kick.kicker === rowSeat),
  }));
  const visibleLastKick = newKick ?? game.lastKick;
  const resultText = visibleLastKick ? scoreName(visibleLastKick.outcome) : null;
  const shotScene = visibleLastKick ? fromTarget(visibleLastKick.shot.target) : null;
  const saveScene = visibleLastKick ? fromTarget(visibleLastKick.save.target) : null;
  const draftOrigin = draft?.role === "shooter" ? BALL : KEEPER;
  const draftColour = draft?.role === "shooter" ? "#f8d56a" : "#6fe1fa";

  let instruction = "Watch the duel unfold.";
  if (view.state === "playing" && seat === null) {
    instruction = `${shooter?.name ?? "The shooter"} is on the spot · ${keeper?.name ?? "The keeper"} is in goal.`;
  } else if (view.state === "playing" && game.mySubmitted) {
    instruction = `Your swipe is locked and stays hidden. The other player now has ${Math.ceil(game.turnMs / 1000)} seconds to respond.`;
  } else if (view.state === "playing" && game.opponentSubmitted) {
    instruction = role === "shooter"
      ? "The keeper has made their read. Pick your shot."
      : "The shooter is ready. Read the flight and make your dive.";
  } else if (view.state === "playing" && role === "shooter") {
    instruction = "Swipe from the ball to the exact point you want it to hit. A faster swipe strikes harder.";
  } else if (view.state === "playing" && role === "keeper") {
    instruction = "Read the shot. Swipe from the keeper toward where you think the ball will arrive.";
  } else if (finished) {
    instruction = game.result?.reason ?? "The shootout is over.";
  }

  return (
    <div className="mx-auto w-full max-w-[820px] space-y-3">
      <div className="overflow-hidden rounded-2xl border border-emerald-300/20 bg-[#0c1716] shadow-[0_18px_48px_-24px_rgba(0,0,0,0.8)]">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-gradient-to-r from-[#111e1c] via-[#17201d] to-[#111e1c] px-3 py-3 sm:px-5">
          <ScorePlayer player={first} name="Player 1" score={game.scores[0]} active={game.kicker === 0 || game.keeper === 0} />
          <div className="flex shrink-0 flex-col items-center px-1 text-center">
            <span className="rounded-md border border-amber-200/20 bg-amber-300/10 px-2 py-1 text-[9px] font-black uppercase tracking-[0.16em] text-amber-100 sm:text-[10px]">
              {game.suddenDeath ? "Sudden death" : `Kick ${Math.min(game.kickNumber, game.kicksPerPlayer * 2)} · ${game.kicksPerPlayer} each`}
            </span>
            <span className="mt-1 font-mono text-[11px] font-black tabular-nums text-white sm:text-xs">
              {String(game.scores[0]).padStart(2, "0")} <span className="text-zinc-500">—</span> {String(game.scores[1]).padStart(2, "0")}
            </span>
          </div>
          <ScorePlayer player={second} name="Player 2" score={game.scores[1]} active={game.kicker === 1 || game.keeper === 1} right />
        </div>

        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-white/5 bg-black/10 px-3 py-2.5 sm:px-5">
          {scoreRows.map(({ seat: rowSeat, player, marks }) => (
            <div key={rowSeat} className={rowSeat === 1 ? "col-span-3 grid grid-cols-subgrid items-center gap-3" : "contents"}>
              <span className={`text-[9px] font-black uppercase tracking-[0.14em] ${rowSeat === 0 ? "text-emerald-300" : "text-sky-300"}`}>
                {player?.name ?? `P${rowSeat + 1}`}
              </span>
              <div className="flex min-w-0 items-center justify-center gap-1.5">
                {Array.from({ length: game.kicksPerPlayer }).map((_, i) => {
                  const attempt = marks[i];
                  const cls = !attempt
                    ? "border-white/15 bg-white/[0.035] text-zinc-600"
                    : attempt.outcome === "goal"
                      ? "border-emerald-300/60 bg-emerald-400/20 text-emerald-200"
                      : attempt.outcome === "saved"
                        ? "border-sky-300/50 bg-sky-400/15 text-sky-200"
                        : "border-rose-300/50 bg-rose-400/15 text-rose-200";
                  return (
                    <span key={i} title={attempt ? `${attempt.reason} · kick ${attempt.number}` : `Kick ${i + 1} pending`} className={`grid h-5 w-5 place-items-center rounded-full border text-[8px] font-black ${cls}`}>
                      {attempt?.outcome === "goal" ? "G" : attempt?.outcome === "saved" ? "S" : attempt ? "M" : i + 1}
                    </span>
                  );
                })}
                {marks.length > game.kicksPerPlayer && (
                  <span className="ml-1 rounded-full border border-amber-300/30 bg-amber-300/10 px-2 py-0.5 font-mono text-[9px] font-bold text-amber-100">
                    +{marks.length - game.kicksPerPlayer} SD
                  </span>
                )}
              </div>
              <span className="text-right font-mono text-[10px] tabular-nums text-zinc-500">{marks.length}/{game.kicksPerPlayer}</span>
            </div>
          ))}
        </div>

        <div className="relative bg-[#0a271b]">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            className="block h-auto w-full select-none touch-none"
            role="img"
            aria-label="Penalty shootout football pitch and goal. Swipe from the ball to shoot, or from the goalkeeper to dive."
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={cancelPointer}
            onLostPointerCapture={cancelPointer}
            onContextMenu={(event) => event.preventDefault()}
          >
            <defs>
              <linearGradient id="penalty-turf" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#1c6241" />
                <stop offset="0.56" stopColor="#137044" />
                <stop offset="1" stopColor="#0b5132" />
              </linearGradient>
              <linearGradient id="penalty-net" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#eaf6f0" stopOpacity="0.12" />
                <stop offset="1" stopColor="#c6d8ce" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="penalty-post" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#b9c8d3" />
                <stop offset="0.35" stopColor="#ffffff" />
                <stop offset="0.75" stopColor="#f4f7f8" />
                <stop offset="1" stopColor="#aab6be" />
              </linearGradient>
              <radialGradient id="penalty-light" cx="50%" cy="22%" r="78%">
                <stop offset="0" stopColor="#e8ffb5" stopOpacity="0.10" />
                <stop offset="1" stopColor="#03150d" stopOpacity="0.18" />
              </radialGradient>
              <pattern id="penalty-net-grid" width="28" height="24" patternUnits="userSpaceOnUse">
                <path d="M0 0H28M0 0V24" fill="none" stroke="#e9f2ed" strokeOpacity="0.34" strokeWidth="1.2" />
              </pattern>
              <clipPath id="penalty-goal-clip">
                <rect x={GOAL.left} y={GOAL.top} width={GOAL.right - GOAL.left} height={GOAL.bottom - GOAL.top} />
              </clipPath>
              <marker id="penalty-arrow-gold" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 10 5 0 10Z" fill="#f8d56a" />
              </marker>
              <marker id="penalty-arrow-blue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 10 5 0 10Z" fill="#6fe1fa" />
              </marker>
              <filter id="penalty-shadow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="9" />
              </filter>
            </defs>

            {/* Stadium night grass and broad-cut mowing stripes. */}
            <rect width={WIDTH} height={HEIGHT} fill="url(#penalty-turf)" />
            {Array.from({ length: 7 }).map((_, i) => (
              <path key={i} d={`M0 ${i * 112}H1000V${(i + 1) * 112}H0Z`} fill={i % 2 ? "#b6f4b1" : "#001b13"} opacity={i % 2 ? "0.025" : "0.035"} />
            ))}
            <rect width={WIDTH} height={HEIGHT} fill="url(#penalty-light)" />
            <path d="M84 0 28 760M916 0l56 760" stroke="#e9f5eb" strokeOpacity="0.20" strokeWidth="3" />
            <path d="M142 405H858M190 498H810" stroke="#edf7ed" strokeOpacity="0.17" strokeWidth="2" />
            <path d="M176 391H824V520H176Z" fill="none" stroke="#eff7ef" strokeOpacity="0.42" strokeWidth="3" />
            <path d="M310 391H690V474H310Z" fill="none" stroke="#eff7ef" strokeOpacity="0.34" strokeWidth="2" />
            <path d="M425 570A130 105 0 0 0 575 570" fill="none" stroke="#eff7ef" strokeOpacity="0.28" strokeWidth="2" />
            <circle cx="500" cy="567" r="5" fill="#eff7ef" fillOpacity="0.45" />
            <ellipse cx="500" cy="674" rx="54" ry="17" fill="#03190f" opacity="0.28" />

            {/* Goal net depth, diamond-like side returns, and woven netting. */}
            <path d="M250 108 220 76H780L750 108V300H250Z" fill="#dbe8e0" fillOpacity="0.055" stroke="#e4eee8" strokeOpacity="0.35" strokeWidth="2" />
            <path d="M250 108 220 76M750 108 780 76M220 76V276L250 300M780 76V276L750 300" fill="none" stroke="#e5efe9" strokeOpacity="0.45" strokeWidth="2" />
            <path d="M220 76H780V276L750 300H250L220 276Z" fill="url(#penalty-net)" />
            <path d="M220 76H780V276L750 300H250L220 276Z" fill="url(#penalty-net-grid)" opacity="0.74" />
            <path d="M250 300H750" stroke="#f1f6f2" strokeOpacity="0.48" strokeWidth="2" />

            {/* White goal frame. The mouth is left open to continuous, free-form aim. */}
            <path d="M262 301V107H738V301" fill="none" stroke="#07150f" strokeOpacity="0.4" strokeWidth="18" strokeLinejoin="round" />
            <path d="M262 301V107H738V301" fill="none" stroke="url(#penalty-post)" strokeWidth="12" strokeLinejoin="round" />
            <path d="M262 107H738" stroke="#ffffff" strokeWidth="13" strokeLinecap="round" />
            <path d="M270 116H730M270 116V296M730 116V296" stroke="#e9f2ed" strokeOpacity="0.48" strokeWidth="1.5" />

            {/* Last kick replay: dashed shot track and keeper read, revealed only after both commit. */}
            {visibleLastKick && shotScene && saveScene && (
              <g clipPath="url(#penalty-goal-clip)" pointerEvents="none">
                <path d={`M${BALL.x} ${BALL.y} Q ${500 + (shotScene.x - 500) * 0.12} 475 ${shotScene.x} ${shotScene.y}`} fill="none" stroke={visibleLastKick.outcome === "goal" ? "#c8ff73" : visibleLastKick.outcome === "saved" ? "#66d9f7" : "#fb8e82"} strokeWidth="5" strokeDasharray="12 13" strokeLinecap="round" opacity="0.82" />
                <path d={`M${KEEPER.x} ${KEEPER.y + 20} Q ${(KEEPER.x + saveScene.x) / 2} ${Math.min(KEEPER.y, saveScene.y) - 12} ${saveScene.x} ${saveScene.y}`} fill="none" stroke="#81dafa" strokeWidth="3" strokeDasharray="4 11" strokeLinecap="round" opacity="0.65" />
                <circle cx={shotScene.x} cy={shotScene.y} r="17" fill={visibleLastKick.outcome === "goal" ? "#b8ff63" : visibleLastKick.outcome === "saved" ? "#58d6f5" : "#fb887a"} fillOpacity="0.14" stroke={visibleLastKick.outcome === "goal" ? "#c8ff73" : visibleLastKick.outcome === "saved" ? "#66d9f7" : "#fb8e82"} strokeWidth="3" />
              </g>
            )}

            {/* Active drag guide: free aim, not a set of fixed target zones. */}
            {draft && canSwipe && draft.role === role && draft.kickIndex === token && (
              <g pointerEvents="none">
                <path
                  d={`M${draftOrigin.x} ${draftOrigin.y} Q ${(draftOrigin.x + draft.point.x) / 2 + (draft.role === "shooter" ? -18 : 18)} ${(draftOrigin.y + draft.point.y) / 2} ${draft.point.x} ${draft.point.y}`}
                  fill="none"
                  stroke={draftColour}
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray="11 11"
                  markerEnd={draft.role === "shooter" ? "url(#penalty-arrow-gold)" : "url(#penalty-arrow-blue)"}
                  opacity="0.95"
                />
                <circle cx={draft.point.x} cy={draft.point.y} r="14" fill={draftColour} fillOpacity="0.18" stroke={draftColour} strokeWidth="3" />
                <circle cx={draft.point.x} cy={draft.point.y} r="4" fill={draftColour} />
              </g>
            )}

            {/* Keeper with gloves; only the keeper's body is a legal dive origin. */}
            <g data-swipe-origin="keeper" className={canSwipe && role === "keeper" ? "cursor-grab active:cursor-grabbing" : ""}>
              <ellipse cx={KEEPER.x} cy="307" rx="49" ry="13" fill="#06190f" opacity="0.5" filter="url(#penalty-shadow)" />
              <circle cx={KEEPER.x} cy="186" r="19" fill="#b9764e" stroke="#472c22" strokeWidth="3" />
              <path d="M481 183Q481 163 500 164Q520 165 519 185L510 178 500 181 489 177Z" fill="#172127" />
              <path d="M478 211Q500 199 522 211L534 276Q500 289 466 276Z" fill="#f29c31" stroke="#713e12" strokeWidth="3" />
              <path d="M482 215 462 222 437 258 421 250 448 211Q460 199 480 203Z" fill="#ed9630" stroke="#713e12" strokeWidth="3" strokeLinejoin="round" />
              <path d="M518 215 538 222 563 258 579 250 552 211Q540 199 520 203Z" fill="#ed9630" stroke="#713e12" strokeWidth="3" strokeLinejoin="round" />
              <path d="M422 244Q410 241 405 250L414 263Q425 264 432 255Z" fill="#d8f0b1" stroke="#56733b" strokeWidth="2.5" />
              <path d="M578 244Q590 241 595 250L586 263Q575 264 568 255Z" fill="#d8f0b1" stroke="#56733b" strokeWidth="2.5" />
              <path d="M470 273 530 273 535 300 512 306 500 286 488 306 465 300Z" fill="#17222a" stroke="#0a1014" strokeWidth="3" />
              <path d="M470 299 488 302 480 328 462 327ZM512 302 530 299 538 327 520 328Z" fill="#e9efed" stroke="#7e9188" strokeWidth="2" />
              <path d="M458 325 482 326 479 335 454 334ZM518 326 542 325 546 334 521 335Z" fill="#242b30" />
              <path d="M495 218V259M505 218V259" stroke="#ffcf7a" strokeOpacity="0.7" strokeWidth="2" />
              {canSwipe && role === "keeper" && <circle cx={KEEPER.x} cy="245" r="51" fill="transparent" />}
            </g>

            {/* Ball on the penalty spot. */}
            <g data-swipe-origin="ball" className={canSwipe && role === "shooter" ? "cursor-grab active:cursor-grabbing" : ""}>
              {canSwipe && role === "shooter" && <circle cx={BALL.x} cy={BALL.y} r="53" fill="#f8d56a" fillOpacity="0.08" stroke="#f8d56a" strokeOpacity="0.5" strokeWidth="2" strokeDasharray="5 8" />}
              <circle cx={BALL.x} cy={BALL.y} r="22" fill="#030e09" opacity="0.32" />
              <circle cx={BALL.x} cy={BALL.y - 6} r="19" fill="#f6f7ef" stroke="#d2ded3" strokeWidth="2" />
              <path d={`M${BALL.x} ${BALL.y - 19}l8 6-3 9h-10l-3-9z`} fill="#18221f" />
              <path d={`M${BALL.x - 17} ${BALL.y - 10}l7-4M${BALL.x + 17} ${BALL.y - 10}l-7-4M${BALL.x - 12} ${BALL.y + 8}l7-4M${BALL.x + 12} ${BALL.y + 8}l-7-4`} stroke="#26322d" strokeWidth="2.5" strokeLinecap="round" />
              {canSwipe && role === "shooter" && <circle cx={BALL.x} cy={BALL.y - 6} r="28" fill="transparent" />}
            </g>

            {/* Result splash floats above the crossbar after each resolved penalty. */}
            {kickFlash && visibleLastKick && (
              <g pointerEvents="none">
                <rect x="370" y="30" width="260" height="54" rx="16" fill="#07140f" fillOpacity="0.88" stroke={visibleLastKick.outcome === "goal" ? "#b7ed5a" : visibleLastKick.outcome === "saved" ? "#59d3f4" : "#f47c70"} strokeOpacity="0.7" strokeWidth="2" />
                <text x="500" y="56" textAnchor="middle" dominantBaseline="middle" fill={visibleLastKick.outcome === "goal" ? "#d5ff86" : visibleLastKick.outcome === "saved" ? "#a2edff" : "#ffb2a8"} fontSize="23" fontWeight="900" letterSpacing="3">
                  {resultText}
                </text>
                <text x="500" y="75" textAnchor="middle" fill="#d7e2db" fontSize="10" fontWeight="700" letterSpacing="1.2">
                  {visibleLastKick.reason.toUpperCase()}
                </text>
              </g>
            )}
          </svg>
        </div>

        <div className="flex flex-col gap-2 border-t border-white/10 bg-[#101918] px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border text-xs font-black ${role === "shooter" ? "border-amber-300/35 bg-amber-300/10 text-amber-100" : role === "keeper" ? "border-sky-300/35 bg-sky-300/10 text-sky-100" : "border-white/10 bg-white/5 text-zinc-300"}`}>
              {role === "shooter" ? "K" : role === "keeper" ? "GK" : "•"}
            </span>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-black uppercase tracking-[0.11em] text-white">
                {view.state === "playing" && seat !== null
                  ? role === "shooter" ? "You're shooting" : role === "keeper" ? "You're in goal" : "Spectating"
                  : finished ? "Full time" : "Penalty shootout"}
              </p>
              <p className="mt-0.5 text-[10px] leading-snug text-zinc-400" aria-live="polite">{localNote ?? instruction}</p>
            </div>
          </div>

          {view.state === "playing" && seat !== null && (
            <div className={`flex shrink-0 items-center gap-2 self-end rounded-lg border px-2.5 py-1.5 font-mono text-xs font-black tabular-nums sm:self-auto ${urgent ? "border-rose-300/30 bg-rose-400/10 text-rose-200" : "border-white/10 bg-black/20 text-zinc-200"}`} aria-label={`${Math.ceil(timeLeft / 1000)} seconds left`}>
              <span className={`h-1.5 w-1.5 rounded-full ${urgent ? "animate-pulse bg-rose-300" : "bg-emerald-300"}`} />
              {Math.ceil(timeLeft / 1000)}s
            </div>
          )}
        </div>
      </div>

      <p className="px-1 text-center text-[10px] leading-relaxed text-zinc-500">
        A quick swipe adds power for the shooter and reach for the keeper. Aim outside the frame to miss. {game.kicksPerPlayer} kicks each · {Math.ceil(game.turnMs / 1000)} seconds per player · one sudden-death pair, then a draw if level.
      </p>
    </div>
  );
}

function ScorePlayer({
  player,
  name,
  score,
  active,
  right = false,
}: {
  player: Player | null;
  name: string;
  score: number;
  active: boolean;
  right?: boolean;
}) {
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-2 ${right ? "flex-row-reverse text-right" : ""}`}>
      <PlayerAvatar
        avatarKey={player?.avatarKey}
        userId={Number(player?.userId ?? 0)}
        label={`${player?.name ?? name} avatar`}
        size={35}
        className={active ? "border-2 border-amber-200/90 shadow-[0_0_14px_rgba(255,215,106,0.25)]" : "border border-white/15"}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[10px] font-bold text-zinc-100 sm:text-xs">{player?.name ?? name}</p>
        <p className="text-[8px] font-black uppercase tracking-[0.12em] text-zinc-500">{active ? "On this kick" : `Seat ${(player?.seat ?? (right ? 1 : 0)) + 1}`}</p>
      </div>
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-white/10 bg-black/20 font-mono text-lg font-black tabular-nums text-white sm:h-9 sm:w-9 sm:text-xl">{score}</span>
    </div>
  );
}
