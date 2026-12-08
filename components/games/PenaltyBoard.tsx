"use client";

import { useEffect, useRef, useState } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { useCountdown } from "./useCountdown";
import { sfx, unlockSound } from "./sound";
import { PENALTY_REVEAL_MS, penaltyBallAt } from "@/lib/games/penalty";

/**
 * Penalty Duel board.
 *
 * Two cameras over one shared, server-locked flight:
 *  - Striker camera (you shoot, or spectating): behind the striker, curved
 *    trajectory preview while you drag, release to strike.
 *  - Keeper camera (you keep): behind the goalkeeper looking down the pitch.
 *    The ball flies toward you and grows; swipe/drag to dive as it comes.
 *
 * The trajectory is animated with the same penaltyBallAt() the server uses to
 * resolve the kick, so everyone watches the identical flight. Outcomes are
 * never computed here â€” the board only renders the server's phase machine.
 */

type Pt = { x: number; y: number };
type PlanePt = { x: number; y: number };

const VB_W = 1000;
const VB_H = 620;

/* Striker camera geometry (scene units) */
const GOAL_S = { x0: 170, x1: 830, y0: 64, y1: 330 };
const SPOT_S: Pt = { x: 500, y: 486 };
/* Keeper camera geometry */
const GOAL_K = { x0: 56, x1: 944, y0: 36, y1: 516 };
const SPOT_K: Pt = { x: 500, y: 162 };

const CROWD = Array.from({ length: 120 }, (_, i) => ({
  x: (i * 97 + 13) % 1000,
  y: 5 + ((i * 53) % 50),
  c: ["#D7FF3F", "#f2efe6", "#c2944a", "#8fb8a5", "#e07856", "#f2efe6"][i % 6],
  r: 1.7 + (i % 3) * 0.8,
  o: 0.22 + (i % 4) * 0.13,
}));

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const r3 = (n: number) => Math.round(n * 1000) / 1000;

function planeToStriker(p: PlanePt): Pt {
  return { x: GOAL_S.x0 + (GOAL_S.x1 - GOAL_S.x0) * p.x, y: GOAL_S.y0 + (GOAL_S.y1 - GOAL_S.y0) * p.y };
}
function planeToKeeper(p: PlanePt): Pt {
  return { x: GOAL_K.x0 + (GOAL_K.x1 - GOAL_K.x0) * p.x, y: GOAL_K.y0 + (GOAL_K.y1 - GOAL_K.y0) * p.y };
}
function strikerToPlane(s: Pt): PlanePt {
  return {
    x: clamp((s.x - GOAL_S.x0) / (GOAL_S.x1 - GOAL_S.x0), -0.4, 1.4),
    y: clamp((s.y - GOAL_S.y0) / (GOAL_S.y1 - GOAL_S.y0), -0.35, 1.35),
  };
}
function keeperToPlane(s: Pt): PlanePt {
  return {
    x: clamp((s.x - GOAL_K.x0) / (GOAL_K.x1 - GOAL_K.x0), -0.35, 1.35),
    y: clamp((s.y - GOAL_K.y0) / (GOAL_K.y1 - GOAL_K.y0), -0.3, 1.3),
  };
}

/* ------------------------------------------------------------------ figures */

function KeeperFigure({
  cx,
  groundY,
  scale,
  diveBlend,
  diveTarget,
  kit,
}: {
  cx: number;
  groundY: number;
  scale: number;
  diveBlend: number; // 0 ready .. 1 full dive
  diveTarget: PlanePt; // goal-plane point the keeper is diving toward
  kit: string;
}) {
  const b = clamp(diveBlend, 0, 1);
  const gx = clamp((diveTarget.x - 0.5) * 2, -1.25, 1.25);
  const gy = clamp((diveTarget.y - 0.55) * 2, -1.25, 1.25);
  const gloveC = { x: gx * 60 * b, y: -118 + -gy * 46 * b };
  // Ready stance: arms spread wide like a keeper taking guard.
  const gloveL = { x: lerp(-58, gloveC.x - 13, b), y: lerp(-112, gloveC.y, b) };
  const gloveR = { x: lerp(58, gloveC.x + 13, b), y: lerp(-112, gloveC.y, b) };
  const rotate = clamp(gx * 34, -42, 42) * b;
  const tx = clamp(gx * 88, -105, 105) * b * scale;
  const ty = clamp(-gy * 34, -46, 30) * b * scale;
  return (
    <g transform={`translate(${cx + tx} ${groundY + ty}) rotate(${rotate}) scale(${scale})`}>
      <g>
        {b < 0.05 ? (
          <animateTransform
            attributeName="transform"
            type="translate"
            values="0 0;0 -5;0 0"
            dur="1.5s"
            repeatCount="indefinite"
          />
        ) : null}
        {/* legs */}
        <path d="M-9 -86 L-21 -44 L-27 -6" fill="none" stroke="#14171c" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M9 -86 L21 -44 L27 -6" fill="none" stroke="#14171c" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" />
        <ellipse cx="-28" cy="-3" rx="11" ry="5" fill="#c9553a" />
        <ellipse cx="28" cy="-3" rx="11" ry="5" fill="#c9553a" />
        {/* shorts */}
        <rect x="-24" y="-98" width="48" height="26" rx="9" fill="#14171c" />
        {/* torso */}
        <rect x="-27" y="-158" width="54" height="68" rx="17" fill={kit} />
        <rect x="-27" y="-126" width="54" height="7" fill="#D7FF3F" opacity="0.85" />
        {/* head */}
        <circle cx="0" cy="-172" r="13" fill="#d9a066" />
        <path d="M-13 -172 A13 13 0 0 1 13 -172 Z" fill="#20242b" />
        {/* arms + gloves */}
        <path d={`M-23 -146 L${gloveL.x} ${gloveL.y}`} stroke={kit} strokeWidth="10" strokeLinecap="round" />
        <path d={`M23 -146 L${gloveR.x} ${gloveR.y}`} stroke={kit} strokeWidth="10" strokeLinecap="round" />
        <circle cx={gloveL.x} cy={gloveL.y} r="9.5" fill="#D7FF3F" stroke="#14171c" strokeWidth="2.5" />
        <circle cx={gloveR.x} cy={gloveR.y} r="9.5" fill="#D7FF3F" stroke="#14171c" strokeWidth="2.5" />
      </g>
    </g>
  );
}

function StrikerFigure({
  cx,
  groundY,
  scale,
  swing,
  backView,
}: {
  cx: number;
  groundY: number;
  scale: number;
  swing: number; // 0..1 kicking leg swing
  backView: boolean;
}) {
  const legAngle = -52 * Math.sin(Math.PI * clamp(swing, 0, 1));
  return (
    <g transform={`translate(${cx} ${groundY}) scale(${scale})`}>
      {/* planted leg */}
      <path d="M-8 -92 L-13 -46 L-12 -4" fill="none" stroke="#f2efe6" strokeWidth="11" strokeLinecap="round" />
      <ellipse cx="-11" cy="-2" rx="10" ry="5" fill="#14171c" />
      {/* kicking leg (pivots at the hip) */}
      <g transform={`rotate(${legAngle} 10 -92)`}>
        <path d="M10 -92 L22 -48 L26 -8" fill="none" stroke="#f2efe6" strokeWidth="11" strokeLinecap="round" />
        <ellipse cx="28" cy="-5" rx="10" ry="5" fill="#14171c" />
      </g>
      {/* shorts */}
      <rect x="-24" y="-104" width="48" height="26" rx="9" fill={backView ? "#1d2f57" : "#14171c"} />
      {/* torso */}
      <rect x="-27" y="-166" width="54" height="68" rx="17" fill={backView ? "#f2efe6" : "#10382b"} />
      {backView ? (
        <text x="0" y="-118" textAnchor="middle" fontSize="30" fontWeight="800" fill="#1d2f57" fontFamily="Barlow Condensed, sans-serif">
          9
        </text>
      ) : (
        <rect x="-27" y="-150" width="54" height="6" fill="#D7FF3F" opacity="0.8" />
      )}
      {/* arms */}
      <path d="M-25 -156 L-44 -108" stroke={backView ? "#d9a066" : "#10382b"} strokeWidth="10" strokeLinecap="round" />
      <path d="M25 -156 L42 -112" stroke={backView ? "#d9a066" : "#10382b"} strokeWidth="10" strokeLinecap="round" />
      {/* head */}
      <circle cx="0" cy="-180" r="13" fill="#d9a066" />
      <path d="M-13 -180 A13 13 0 0 1 13 -180 Z" fill="#6b4a2b" />
    </g>
  );
}

function Ball({ x, y, r, spin }: { x: number; y: number; r: number; spin: number }) {
  const id = "pen-ball-clip";
  return (
    <g>
      <ellipse cx={x} cy={y + r * 0.95} rx={r * 1.05} ry={r * 0.32} fill="#04150d" opacity="0.35" />
      <clipPath id={id}>
        <circle cx="0" cy="0" r={r} />
      </clipPath>
      <g transform={`translate(${x} ${y}) rotate(${spin})`}>
        <circle cx="0" cy="0" r={r} fill="#f8f6ee" stroke="#14171c" strokeWidth={Math.max(1.2, r * 0.07)} />
        <g clipPath={`url(#${id})`} fill="#14171c">
          <polygon points={`0,${-r * 0.42} ${r * 0.4},${-r * 0.13} ${r * 0.25},${r * 0.34} ${-r * 0.25},${r * 0.34} ${-r * 0.4},${-r * 0.13}`} />
          <polygon points={`0,${-r * 1.05} ${r * 0.3},${-r * 0.78} 0,${-r * 0.62} ${-r * 0.3},${-r * 0.78}`} />
          <polygon points={`${r * 0.62},${r * 0.8} ${r * 1.05},${r * 0.45} ${r * 0.78},${r * 0.3} ${r * 0.5},${r * 0.52}`} />
          <polygon points={`${-r * 0.62},${r * 0.8} ${-r * 1.05},${r * 0.45} ${-r * 0.78},${r * 0.3} ${-r * 0.5},${r * 0.52}`} />
        </g>
      </g>
    </g>
  );
}

/* ------------------------------------------------------------------- scenes */

function CrowdBand() {
  return (
    <g>
      <rect x="0" y="0" width={VB_W} height="58" fill="#07231b" />
      {CROWD.map((c, i) => (
        <circle key={i} cx={c.x} cy={c.y} r={c.r} fill={c.c} opacity={c.o} />
      ))}
      <rect x="0" y="44" width={VB_W} height="22" fill="#10382b" />
      <text
        x="500"
        y="60"
        textAnchor="middle"
        fontSize="16"
        letterSpacing="6"
        fill="#f2efe6"
        fontFamily="'Barlow Condensed', sans-serif"
        fontWeight="700"
      >
        ARENAHUB Â· PENALTY DUEL
      </text>
    </g>
  );
}

function PitchStrikerCam() {
  return (
    <g>
      <rect x="0" y="66" width={VB_W} height="554" fill="url(#pen-pitch-s)" />
      {[0, 1, 2, 3, 4, 5].map((i) =>
        i % 2 === 0 ? (
          <polygon
            key={i}
            points={`${-140 + i * 220} 66, ${60 + i * 220} 66, ${160 + i * 220} 620, ${-60 + i * 220} 620`}
            fill="#ffffff"
            opacity="0.05"
          />
        ) : null
      )}
      {/* box lines converging on the goal */}
      <path d="M210 620 L252 330 M790 620 L748 330" stroke="#f2efe6" strokeWidth="3" opacity="0.5" fill="none" />
      <line x1="0" y1="330" x2="1000" y2="330" stroke="#f2efe6" strokeWidth="3" opacity="0.55" />
      <ellipse cx={SPOT_S.x} cy={SPOT_S.y} rx="26" ry="8" fill="#f2efe6" opacity="0.75" />
    </g>
  );
}

function GoalStrikerCam() {
  const { x0, x1, y0, y1 } = GOAL_S;
  return (
    <g>
      {/* net depth */}
      <polygon
        points={`${x0},${y0} ${x0 - 26},${y0 + 14} ${x0 - 26},${y1} ${x0},${y1}`}
        fill="url(#pen-net)"
        opacity="0.5"
      />
      <polygon
        points={`${x1},${y0} ${x1 + 26},${y0 + 14} ${x1 + 26},${y1} ${x1},${y1}`}
        fill="url(#pen-net)"
        opacity="0.5"
      />
      <rect x={x0 - 26} y={y0 + 14} width={x1 - x0 + 52} height={y1 - y0 - 14} fill="url(#pen-net)" opacity="0.34" />
      {/* net face */}
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill="url(#pen-net)" opacity="0.4" />
      {/* frame */}
      <rect x={x0 - 5} y={y0 - 5} width={x1 - x0 + 10} height={y1 - y0 + 5} fill="none" stroke="#f8f6ee" strokeWidth="8" />
      <rect x={x0 - 5} y={y0 - 5} width={x1 - x0 + 10} height={y1 - y0 + 5} fill="none" stroke="#14171c" strokeWidth="1.4" opacity="0.25" />
    </g>
  );
}

function PitchKeeperCam() {
  return (
    <g>
      <rect x="0" y="66" width={VB_W} height="554" fill="url(#pen-pitch-k)" />
      {[0, 1, 2, 3, 4, 5].map((i) =>
        i % 2 === 0 ? (
          <polygon
            key={i}
            points={`${-100 + i * 230} 66, ${110 + i * 230} 66, ${230 + i * 230} 620, ${-40 + i * 230} 620`}
            fill="#ffffff"
            opacity="0.05"
          />
        ) : null
      )}
      <path d="M120 620 L300 516 M880 620 L700 516" stroke="#f2efe6" strokeWidth="3" opacity="0.4" fill="none" />
      <line x1="210" y1="516" x2="790" y2="516" stroke="#f2efe6" strokeWidth="3" opacity="0.4" />
      <ellipse cx={SPOT_K.x} cy={SPOT_K.y} rx="14" ry="5" fill="#f2efe6" opacity="0.7" />
      {/* goal frame edges around the camera */}
      <rect x={GOAL_K.x0} y={GOAL_K.y0} width={GOAL_K.x1 - GOAL_K.x0} height={GOAL_K.y1 - GOAL_K.y0} fill="url(#pen-net)" opacity="0.1" />
      <rect x={GOAL_K.x0 - 6} y={GOAL_K.y0 - 4} width={GOAL_K.x1 - GOAL_K.x0 + 12} height={12} fill="#f8f6ee" />
      <rect x={GOAL_K.x0 - 6} y={GOAL_K.y0 - 4} width={12} height={GOAL_K.y1 - GOAL_K.y0 + 4} fill="#f8f6ee" />
      <rect x={GOAL_K.x1 - 6} y={GOAL_K.y0 - 4} width={12} height={GOAL_K.y1 - GOAL_K.y0 + 4} fill="#f8f6ee" />
    </g>
  );
}

/* --------------------------------------------------------------------- main */

export function PenaltyBoard({
  view,
  me,
  onAct,
  busy,
}: {
  view: any;
  me: any;
  onAct: (payload: any) => any;
  busy?: boolean;
}) {
  const gs = view?.gameState;
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState<{
    kind: "shoot" | "save" | "ready";
    id: number;
    kick: number;
    start: Pt;
    cur: Pt;
  } | null>(null);
  const lastSaveSubmitRef = useRef(0);
  const [trail, setTrail] = useState<{ x: number; y: number; r: number }[]>([]);
  const [kbAim, setKbAim] = useState<PlanePt>({ x: 0.5, y: 0.45 });
  const [kbPower, setKbPower] = useState(0.65);
  const [kbActive, setKbActive] = useState(false);
  const [myDive, setMyDive] = useState<{ target: PlanePt; at: number } | null>(null);
  const [flightT, setFlightT] = useState(0);

  const phase: string = gs?.phase ?? "aim";
  const myRole: string | null = gs?.myRole ?? null;
  const keeperCam = myRole === "keeper";
  const kickIndex: number = gs?.kickIndex ?? 0;
  const flight = phase === "flight" ? gs?.flight : null;
  const flightKey = flight ? `${kickIndex}:${flight.flightAt}` : null;
  const lastKick = gs?.lastKick ?? null;
  const revealRemaining = useCountdown(
    phase === "reveal" ? gs?.phaseMsLeft : null,
    `${kickIndex}:${phase}`
  );
  const aimRemaining = useCountdown(
    phase === "aim" ? gs?.phaseMsLeft : null,
    `${kickIndex}:${phase}`
  );
  const readyRemaining = useCountdown(
    phase === "ready" ? gs?.phaseMsLeft : null,
    `${kickIndex}:${phase}`
  );

  /* Flight animation clock, rebased onto the server's clock via gs.now. */
  const offsetRef = useRef(0);
  useEffect(() => {
    if (!flight || !flightKey) return;
    offsetRef.current = (gs?.now ?? Date.now()) - Date.now();
    setTrail([]);
    const spotC = keeperCam ? SPOT_K : SPOT_S;
    const spotR0 = keeperCam ? 7 : 27;
    const goalR0 = keeperCam ? 31 : 12.5;
    let raf = 0;
    const step = () => {
      const elapsed = Date.now() + offsetRef.current - flight.flightAt;
      const t = clamp(elapsed / Math.max(1, flight.flightMs), 0, 1);
      setFlightT(t);
      const bp = penaltyBallAt(flight.target, flight.power, t);
      const endNow = keeperCam ? planeToKeeper(bp) : planeToStriker(bp);
      const depth = Math.pow(Math.max(0, bp.z), 0.92);
      setTrail((prev) =>
        [...prev.slice(-11), { x: lerp(spotC.x, endNow.x, depth), y: lerp(spotC.y, endNow.y, depth), r: lerp(spotR0, goalR0, bp.z) }]
      );
      if (elapsed < flight.flightMs + 60) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flightKey]);

  /* Event sounds, fired once per transition. */
  const soundedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (phase === "flight" && flightKey && !soundedRef.current.has(`kick:${flightKey}`)) {
      soundedRef.current.add(`kick:${flightKey}`);
      try { sfx.kick(); } catch { /* best effort */ }
    }
    if (phase === "reveal" && lastKick && !soundedRef.current.has(`res:${lastKick.number}`)) {
      soundedRef.current.add(`res:${lastKick.number}`);
      try {
        if (lastKick.outcome === "goal") sfx.goal();
        else if (lastKick.outcome === "saved") sfx.saveSfx();
        else if (lastKick.outcome === "post" || lastKick.outcome === "bar") sfx.pocket();
        else sfx.swap();
      } catch { /* best effort */ }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, flightKey, lastKick?.number]);

  /* Clear the local dive prediction when a new kick's aim phase begins. */
  useEffect(() => {
    if (phase === "aim") setMyDive(null);
  }, [phase, kickIndex]);

  if (!gs) {
    return (
      <div className="mx-auto grid min-h-64 max-w-3xl place-items-center rounded-2xl border border-white/10 bg-[#121821] text-sm text-[#93A1B3]">
        The teams are walking outâ€¦
      </div>
    );
  }

  const players = (view.players ?? []) as any[];
  const playerAt = (seat: number | null) =>
    seat === null ? null : players.find((p) => Number(p.seat) === seat) ?? null;
  const kickerP = playerAt(gs.kicker);
  const keeperP = playerAt(gs.keeper);
  const points: number[] = gs.points ?? gs.scores ?? [0, 0];
  const stats = gs.stats ?? [
    { goals: 0, saves: 0, misses: 0 },
    { goals: 0, saves: 0, misses: 0 },
  ];
  const kicksLog: any[] = gs.kicksLog ?? [];
  const canShoot = !!gs.canShoot && !busy;
  const canSave = !!gs.canSave && !busy;
  const readyRole = phase === "ready" && !!myRole;
  const interactive = canShoot || canSave || readyRole;

  /* ---------------------------------------------------------- ball position */
  const spot = keeperCam ? SPOT_K : SPOT_S;
  const spotR = keeperCam ? 7 : 27;
  const goalR = keeperCam ? 31 : 12.5;
  const toPlaneScreen = keeperCam ? planeToKeeper : planeToStriker;

  let ball: { x: number; y: number; r: number; spin: number } = { x: spot.x, y: spot.y, r: spotR, spin: 0 };
  let swing = 0;

  if (phase === "flight" && flight) {
    // Shared deterministic flight: penaltyBallAt gives the ball's goal-plane
    // position; blend spot -> plane point by depth for the camera path.
    const bp = penaltyBallAt(flight.target, flight.power, flightT);
    const endNow = toPlaneScreen(bp);
    const depth = Math.pow(Math.max(0, bp.z), 0.92);
    ball = {
      x: lerp(spot.x, endNow.x, depth),
      y: lerp(spot.y, endNow.y, depth),
      r: lerp(spotR, goalR, bp.z),
      spin: flightT * 760 * (flight.power + 0.25) * (flight.target.x >= 0.5 ? 1 : -1),
    };
    swing = clamp(flightT * 1.6, 0, 1);
  } else if (phase === "reveal" && lastKick) {
    const rp = easeOut(clamp(1 - revealRemaining / PENALTY_REVEAL_MS, 0, 1));
    const base = toPlaneScreen(lastKick.shot.target);
    const out = lastKick.outcome as string;
    let ex = base.x;
    let ey = base.y;
    let er = goalR;
    if (out === "goal") {
      // In the net (or spinning in off the glove): push on past the line.
      ex = base.x + (base.x - spot.x) * 0.07 * rp;
      ey = base.y + (keeperCam ? 26 : 8) * rp;
      er = goalR * (keeperCam ? 1 + rp * 0.45 : 1 - rp * 0.18);
    } else if (out === "saved") {
      const glove = toPlaneScreen(lastKick.save?.target ?? { x: 0.5, y: 0.55 });
      const dirx = base.x - glove.x >= 0 ? 1 : -1;
      ex = base.x + dirx * (keeperCam ? 210 : 150) * rp;
      ey = base.y + (keeperCam ? 150 : 110) * rp;
      er = goalR * (1 - rp * 0.25);
    } else if (out === "post") {
      const dirx = lastKick.shot.target.x < 0.5 ? -1 : 1;
      ex = base.x + dirx * (keeperCam ? 190 : 140) * rp;
      ey = base.y + (keeperCam ? 120 : 85) * rp;
    } else if (out === "bar") {
      ex = base.x + (lastKick.shot.target.x < 0.5 ? -1 : 1) * 60 * rp;
      ey = base.y - (keeperCam ? 150 : 105) * rp;
    } else {
      // miss: ball keeps travelling past the goal mouth
      const dx = base.x - spot.x;
      const dy = base.y - spot.y;
      const len = Math.hypot(dx, dy) || 1;
      ex = base.x + (dx / len) * (keeperCam ? 170 : 120) * rp;
      ey = base.y + (dy / len) * (keeperCam ? 170 : 120) * rp;
      er = goalR * (keeperCam ? 1 + rp * 0.3 : 1);
    }
    ball = { x: ex, y: ey, r: er, spin: rp * 420 };
    swing = 1;
  }

  /* Keeper guard position: live drag preview wins, else server state. */
  const startX =
    drag?.kind === "ready" ? keeperToPlane(drag.cur).x : ((gs.keeperStart?.x as number | undefined) ?? 0.5);

  /* -------------------------------------------------------- keeper posing */
  let keeperBlend = 0;
  let keeperTarget: PlanePt = { x: 0.5, y: 0.55 };
  if (phase === "flight" && drag?.kind === "save") {
    keeperBlend = 0.85;
    keeperTarget = keeperToPlane(drag.cur);
  } else if (phase === "flight" && keeperCam && myDive) {
    keeperBlend = 1;
    keeperTarget = myDive.target;
  } else if (phase === "reveal" && lastKick?.save) {
    keeperBlend = easeOut(clamp(1 - revealRemaining / (PENALTY_REVEAL_MS * 0.45), 0, 1));
    keeperTarget = lastKick.save.target;
  }

  /* ------------------------------------------------------------- pointer */
  function clientToScene(e: React.PointerEvent): Pt {
    const el = svgRef.current;
    if (!el) return { x: 500, y: 310 };
    const rect = el.getBoundingClientRect();
    const scale = Math.min(rect.width / VB_W, rect.height / VB_H);
    const ox = (rect.width - VB_W * scale) / 2;
    const oy = (rect.height - VB_H * scale) / 2;
    return {
      x: clamp((e.clientX - rect.left - ox) / scale, 0, VB_W),
      y: clamp((e.clientY - rect.top - oy) / scale, 0, VB_H),
    };
  }

  const dragPlane: PlanePt | null = drag
    ? keeperCam
      ? keeperToPlane(drag.cur)
      : strikerToPlane(drag.cur)
    : null;
  // Power comes from how far you pull/flick from where your finger landed:
  // a short pull places the shot, a long flick rockets it â€” the aim point
  // itself stays wherever you release.
  const dragPower = drag
    ? clamp(Math.hypot(drag.cur.x - drag.start.x, drag.cur.y - drag.start.y) / 320, 0.15, 1)
    : 0;

  function submitSave(plane: PlanePt, kick: number) {
    const effort = clamp(Math.hypot(plane.x - 0.5, (plane.y - 0.55) * 1.35) / 0.78, 0.3, 1);
    lastSaveSubmitRef.current = Date.now();
    void onAct({ type: "save", target: { x: r3(plane.x), y: r3(plane.y) }, effort: Math.round(effort * 100) / 100, kickIndex: kick });
  }

  function submitReady(plane: PlanePt, kick: number) {
    lastSaveSubmitRef.current = Date.now();
    void onAct({
      type: "ready",
      target: { x: r3(clamp(plane.x, 0.12, 0.88)), y: 0.55 },
      kickIndex: kick,
    });
  }

  function onPointerDown(e: React.PointerEvent) {
    if (!interactive || drag) return;
    unlockSound();
    try {
      (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    } catch {
      /* synthetic or already-released pointer â€” drag still tracks via move/up */
    }
    const start = clientToScene(e);
    const kind = canShoot || (phase === "ready" && myRole === "shooter") ? "shoot" : phase === "ready" ? "ready" : "save";
    setDrag({ kind, id: e.pointerId, kick: kickIndex, start, cur: start });
    if (kind === "save") {
      // Tracking starts on touch-down, not on release: the server chases
      // every update at capped speed, so early commitment is real movement.
      const plane = keeperToPlane(start);
      setMyDive({ target: plane, at: Date.now() + offsetRef.current });
      submitSave(plane, kickIndex);
    } else if (kind === "ready" && myRole === "keeper") {
      submitReady(keeperToPlane(start), kickIndex);
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const cur = clientToScene(e);
    setDrag({ ...drag, cur });
    if (drag.kind === "save" && Date.now() - lastSaveSubmitRef.current > 90) {
      submitSave(keeperToPlane(cur), drag.kick);
    } else if (drag.kind === "ready") {
      const plane = keeperCam ? keeperToPlane(cur) : strikerToPlane(cur);
      if (myRole === "keeper") {
        if (Date.now() - lastSaveSubmitRef.current > 90) submitReady(plane, drag.kick);
      } else {
        // Striker pre-aims during the countdown; the shot only fires in aim.
        setKbAim({ x: clamp(plane.x, -0.35, 1.35), y: clamp(plane.y, -0.3, 1.3) });
        setKbActive(true);
      }
    }
  }
  function onPointerUp(e: React.PointerEvent) {
    if (!drag || e.pointerId !== drag.id) return;
    const finalPt = clientToScene(e);
    const plane = keeperCam ? keeperToPlane(finalPt) : strikerToPlane(finalPt);
    const kind = drag.kind;
    const kick = drag.kick;
    setDrag(null);
    if (kind === "shoot") {
      const power = clamp(Math.hypot(finalPt.x - drag.start.x, finalPt.y - drag.start.y) / 320, 0.15, 1);
      if (phase !== "ready" && power < 0.18) return; // tapped without pulling â€” ignore as a kick
      if (phase === "ready") {
        // Countdown release only stores the aim for the coming kick.
        setKbAim({ x: clamp(plane.x, -0.35, 1.35), y: clamp(plane.y, -0.3, 1.3) });
        setKbActive(true);
        return;
      }
      void onAct({ type: "shoot", target: { x: r3(plane.x), y: r3(plane.y) }, power: Math.round(power * 100) / 100, kickIndex: kick });
    } else if (kind === "ready") {
      if (myRole === "keeper") submitReady(plane, kick);
      else {
        setKbAim({ x: clamp(plane.x, -0.35, 1.35), y: clamp(plane.y, -0.3, 1.3) });
        setKbActive(true);
      }
    } else {
      setMyDive({ target: plane, at: Date.now() + offsetRef.current });
      submitSave(plane, kick);
    }
  }

  function onKeyDown(e: React.KeyboardEvent) {
    const step = e.shiftKey ? 0.02 : 0.06;
    let handled = true;
    if (e.key === "ArrowLeft") { setKbAim((a) => ({ ...a, x: clamp(a.x - step, -0.35, 1.35) })); setKbActive(true); }
    else if (e.key === "ArrowRight") { setKbAim((a) => ({ ...a, x: clamp(a.x + step, -0.35, 1.35) })); setKbActive(true); }
    else if (e.key === "ArrowUp") {
      if (e.shiftKey) setKbPower((p) => clamp(p + 0.05, 0.15, 1));
      else { setKbAim((a) => ({ ...a, y: clamp(a.y - step, -0.3, 1.3) })); setKbActive(true); }
    }
    else if (e.key === "ArrowDown") {
      if (e.shiftKey) setKbPower((p) => clamp(p - 0.05, 0.15, 1));
      else { setKbAim((a) => ({ ...a, y: clamp(a.y + step, -0.3, 1.3) })); setKbActive(true); }
    }
    else if ((e.key === "Enter" || e.key === " ") && interactive && kbActive) {
      unlockSound();
      if (canShoot) {
        void onAct({ type: "shoot", target: { x: r3(kbAim.x), y: r3(kbAim.y) }, power: kbPower, kickIndex });
      } else if (canSave) {
        const effort = clamp(Math.hypot(kbAim.x - 0.5, (kbAim.y - 0.55) * 1.35) / 0.78, 0.3, 1);
        setMyDive({ target: kbAim, at: Date.now() + offsetRef.current });
        void onAct({ type: "save", target: { x: r3(kbAim.x), y: r3(kbAim.y) }, effort: Math.round(effort * 100) / 100, kickIndex });
      }
    } else handled = false;
    if (handled) e.preventDefault();
  }

  /* ------------------------------------------------------------ text bits */
  const oppName = (myRole === "shooter" ? keeperP : kickerP)?.name ?? "your opponent";
  let instruction = "";
  if (phase === "ready") {
    if (myRole === "keeper") instruction = "Taking guard â€” shuffle along your line, then dive as the ball flies.";
    else if (myRole === "shooter") instruction = "Get set â€” line up your shot now, strike when the clock starts.";
    else instruction = `${kickerP?.name ?? "The striker"} is getting setâ€¦`;
  } else if (phase === "aim") {
    if (myRole === "shooter") instruction = "Your kick â€” drag toward your corner: short pull places it, long flick rockets it. Release to shoot.";
    else if (myRole === "keeper") instruction = `${oppName} is lining upâ€¦ get set, then dive as the ball flies.`;
    else instruction = `${kickerP?.name ?? "The striker"} is lining upâ€¦`;
  } else if (phase === "flight") {
    instruction = myRole === "keeper" ? "Shot away â€” swipe to dive!" : "Shot away!";
  } else if (phase === "reveal" && lastKick) {
    instruction = lastKick.reason;
  } else if (phase === "finished") {
    instruction = gs.result?.reason ?? "Full time.";
  }
  const aimPct = phase === "aim" && gs.turnMs ? clamp((aimRemaining / gs.turnMs) * 100, 0, 100) : 0;
  const totalKicks = (gs.kicksPerPlayer ?? 5) * 2;
  const countN = clamp(Math.ceil(readyRemaining / 700), 1, 3);
  const outcomeWord =
    phase === "reveal" && lastKick
      ? lastKick.outcome === "goal"
        ? "GOAL!"
        : lastKick.outcome === "saved"
          ? "SAVED!"
          : lastKick.outcome === "post"
            ? "OFF THE POST!"
            : lastKick.outcome === "bar"
              ? "OFF THE BAR!"
              : "MISS"
      : null;

  const showAimReticle =
    (myRole === "shooter" && (drag?.kind === "shoot" || kbActive) && (canShoot || phase === "ready")) ||
    (canSave && drag?.kind === "save");
  const aimPlane: PlanePt | null = drag ? dragPlane : kbActive ? kbAim : null;
  const aimScreen = aimPlane ? toPlaneScreen(aimPlane) : null;
  const aimInside =
    aimPlane !== null && aimPlane.x >= 0 && aimPlane.x <= 1 && aimPlane.y >= 0 && aimPlane.y <= 1;
  const shownPower = drag?.kind === "shoot" ? dragPower : kbPower;

  return (
    <div className="mx-auto w-full max-w-[820px] space-y-3">
      <style>{`@keyframes pen-count { 0% { transform: scale(1.7) rotate(-4deg); opacity: 0; } 30% { opacity: 1; } 100% { transform: scale(0.94) rotate(-3deg); opacity: 0.95; } }`}</style>
      {/* scorebug */}
      <div className="club-card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#0B0F14] px-3 py-3 sm:px-5">
          <ScoreSide player={players[0]} points={points[0]} stats={stats[0]} align="left" />
          <div className="flex shrink-0 flex-col items-center px-1 text-center">
            <span className="club-kicker">
              {gs.suddenDeath ? "Sudden death" : phase === "finished" ? "Full time" : "Penalty shootout"}
            </span>
            <span className="mt-1 font-data text-[11px] font-bold tabular-nums text-[#F5F7FA] sm:text-xs">
              {String(points[0]).padStart(2, "0")} <span className="text-[#93A1B3]">â€“</span> {String(points[1]).padStart(2, "0")}
            </span>
            <span className="text-[10px] tracking-wide text-[#93A1B3]">
              Kick {kickIndex + 1} of {totalKicks}{gs.suddenDeath ? "+" : ""}
              {gs.kicksPerPlayer ? ` Â· ${gs.kicksPerPlayer} each` : ""}
            </span>
          </div>
          <ScoreSide player={players[1]} points={points[1]} stats={stats[1]} align="right" />
        </div>

        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-3 border-b border-white/10 bg-[#0B0F14]/60 px-3 py-2.5 sm:px-5">
          {[0, 1].map((seat) => {
            const isKicker = gs.kicker === seat;
            const isKeeper = gs.keeper === seat;
            const atk = kicksLog.filter((k: any) => k.kicker === seat);
            const slots = Math.max(gs.kicksPerPlayer ?? 5, atk.length);
            return (
              <div key={seat} className={seat === 1 ? "col-span-3 grid grid-cols-subgrid items-center gap-3" : "contents"}>
                <span className={`text-[9px] font-bold tracking-[0.14em] ${seat === 0 ? "text-[#D7FF3F]" : "text-[#1a5240]"}`}>
                  {phase === "finished" ? "FT" : isKicker ? (myRole === "shooter" && seat === mySeatOf(view) ? "YOU SHOOT" : "SHOOTING") : isKeeper ? (myRole === "keeper" && seat === mySeatOf(view) ? "YOU KEEP" : "IN GOAL") : "â€”"}
                </span>
                <div className="flex min-w-0 items-center justify-center gap-1.5" aria-label={`Scoring kicks for ${playerAt(seat)?.name ?? "player"}`}>
                  {Array.from({ length: slots }).map((_, i) => {
                    const k = atk[i];
                    if (!k) {
                      return <span key={i} className="grid h-5 w-5 place-items-center rounded-full border border-white/20 bg-transparent" aria-hidden />;
                    }
                    const scored = k.outcome === "goal";
                    return (
                      <span
                        key={k.number}
                        title={`Kick ${k.number}: ${k.reason}`}
                        aria-label={`Kick ${k.number}: ${k.reason}`}
                        className={`grid h-5 w-5 place-items-center rounded-full border text-[9px] font-bold ${scored ? "border-[#10382b] bg-[#7ac74f] text-[#D7FF3F]" : "border-[#8c3520] bg-[#c9553a] text-white"}`}
                      >
                        {scored ? "âœ“" : "âœ•"}
                      </span>
                    );
                  })}
                </div>
                <span className="text-right font-data text-[10px] tabular-nums text-[#93A1B3]">{atk.length}/{gs.kicksPerPlayer ?? 5}</span>
              </div>
            );
          })}
        </div>

        {/* scene */}
        <div className="relative bg-[#0a271b]">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${VB_W} ${VB_H}`}
            className="block h-auto w-full touch-none select-none"
            role="img"
            aria-label={`Penalty shootout. ${instruction}`}
            tabIndex={interactive ? 0 : -1}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={() => setDrag(null)}
            onKeyDown={onKeyDown}
            style={{ cursor: interactive ? "grab" : "default", outline: "none" }}
          >
            <defs>
              <linearGradient id="pen-pitch-s" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1a5240" />
                <stop offset="100%" stopColor="#0d3327" />
              </linearGradient>
              <linearGradient id="pen-pitch-k" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1aab7c" />
                <stop offset="100%" stopColor="#0d3327" />
              </linearGradient>
              <pattern id="pen-net" width="18" height="18" patternUnits="userSpaceOnUse">
                <path d="M0 18 L18 0 M0 0 L18 18" stroke="#f8f6ee" strokeWidth="1" opacity="0.55" fill="none" />
              </pattern>
              <radialGradient id="pen-glow" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.5" />
                <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
              </radialGradient>
            </defs>

            <g transform={phase === "reveal" ? "translate(500 310) scale(1.14) translate(-500 -310)" : undefined}>
            <CrowdBand />
            <ellipse cx="120" cy="26" rx="170" ry="60" fill="url(#pen-glow)" />
            <ellipse cx="880" cy="26" rx="170" ry="60" fill="url(#pen-glow)" />

            {keeperCam ? (
              <>
                <PitchKeeperCam />
                <StrikerFigure cx={SPOT_K.x} groundY={SPOT_K.y + 4} scale={0.34} swing={phase === "flight" || phase === "reveal" ? swing : 0} backView={false} />
              </>
            ) : (
              <>
                <PitchStrikerCam />
                <GoalStrikerCam />
                <KeeperFigure
                  cx={500 + (startX - 0.5) * 560}
                  groundY={GOAL_S.y1}
                  scale={1.15}
                  diveBlend={keeperBlend}
                  diveTarget={keeperTarget}
                  kit="#d97c2e"
                />
                <StrikerFigure cx={418} groundY={622} scale={1.5} swing={phase === "flight" || phase === "reveal" ? swing : 0} backView />
              </>
            )}

            {keeperCam ? (
              <KeeperFigure
                cx={500 + (startX - 0.5) * 620}
                groundY={642}
                scale={2.05}
                diveBlend={keeperBlend}
                diveTarget={keeperTarget}
                kit="#d95f38"
              />
            ) : null}

            {/* aim preview */}
            {showAimReticle && aimScreen && aimPlane ? (
              <g pointerEvents="none">
                <path
                  d={`M ${spot.x} ${spot.y} Q ${(spot.x + aimScreen.x) / 2} ${Math.min(spot.y, aimScreen.y) - 120} ${aimScreen.x} ${aimScreen.y}`}
                  fill="none"
                  stroke={aimInside ? "#D7FF3F" : "#e07856"}
                  strokeWidth={keeperCam ? 7 : 5}
                  strokeLinecap="round"
                  strokeDasharray="1 16"
                  opacity="0.95"
                />
                <circle cx={aimScreen.x} cy={aimScreen.y} r={keeperCam ? 26 : 18} fill="none" stroke={aimInside ? "#D7FF3F" : "#e07856"} strokeWidth="4" />
                <circle cx={aimScreen.x} cy={aimScreen.y} r="4" fill={aimInside ? "#D7FF3F" : "#e07856"} />
              </g>
            ) : null}

            {phase === "flight" &&
              trail.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={p.r * 0.82} fill="#ffffff" opacity={((i + 1) / Math.max(1, trail.length)) * 0.4} pointerEvents="none" />
              ))}
            <Ball x={ball.x} y={ball.y} r={ball.r} spin={ball.spin} />
            </g>
            {phase === "reveal" ? (
              <rect x="0" y="0" width={VB_W} height={VB_H} fill="url(#pen-net)" opacity="0.38" pointerEvents="none" />
            ) : null}
          </svg>
          {phase === "flight" && flight ? (
            <div className="pointer-events-none absolute left-3 top-3 flex items-center gap-1.5 rounded-full bg-[#14171c]/80 px-3 py-1.5 backdrop-blur-[2px]">
              <span aria-hidden className="text-sm leading-none text-[#D7FF3F]">âš¡</span>
              <span className="font-data text-sm font-bold tabular-nums leading-none text-white">
                {Math.round(55 + flight.power * 75)} km/h
              </span>
            </div>
          ) : null}
          {phase === "ready" ? (
            <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
              <span
                key={countN}
                className="font-data font-bold italic text-white"
                style={{
                  fontSize: "clamp(72px, 16vw, 150px)",
                  lineHeight: 1,
                  WebkitTextStroke: "3px #14171c",
                  textShadow: "0 10px 0 rgba(0,0,0,0.25)",
                  animation: "pen-count .62s ease-out both",
                }}
              >
                {countN}
              </span>
            </div>
          ) : null}
          {outcomeWord && lastKick ? (
            <div className="pointer-events-none absolute inset-x-0 top-[13%] grid place-items-center" aria-hidden>
              <span
                key={lastKick.number}
                className="font-data font-bold italic"
                style={{
                  fontSize: "clamp(46px, 10vw, 92px)",
                  lineHeight: 1,
                  letterSpacing: "3px",
                  color: "#ffffff",
                  WebkitTextStroke: `2.5px ${lastKick.outcome === "goal" ? "#c9553a" : "#10382b"}`,
                  textShadow: "0 7px 0 rgba(0,0,0,0.28)",
                  transform: "rotate(-3deg)",
                  animation: "pen-count .5s cubic-bezier(.2,1.4,.4,1) both",
                }}
              >
                {outcomeWord}
              </span>
            </div>
          ) : null}
        </div>

        {/* instruction + clocks */}
        <div className="flex flex-col gap-2 border-t border-white/10 bg-[#0B0F14] px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border text-xs font-bold ${myRole === "shooter" ? "border-[#1a5240]/40 bg-[#1a5240]/10 text-[#D7FF3F]" : myRole === "keeper" ? "border-[#c2944a]/40 bg-amber-200/10 text-[#7a5c1f]" : "border-white/10 bg-[#121821] text-[#93A1B3]"}`}>
              {myRole === "shooter" ? "âš½" : myRole === "keeper" ? "ðŸ§¤" : "Â·"}
            </span>
            <div className="min-w-0">
              <p className="truncate font-display text-sm text-[#F5F7FA]">
                {phase === "finished"
                  ? "Full time"
                  : myRole === "shooter"
                    ? "You shoot"
                    : myRole === "keeper"
                      ? "You keep"
                      : "Penalty shootout"}
              </p>
              <p className="mt-0.5 text-[10px] leading-snug text-[#93A1B3]" aria-live="polite">
                {instruction}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {canShoot ? (
              <div className="flex items-center gap-2" aria-label={`Shot power ${Math.round(shownPower * 100)} percent`}>
                <span className="font-data text-[10px] font-bold tracking-wide text-[#93A1B3]">POWER</span>
                <span className="h-2.5 w-28 overflow-hidden rounded-full border border-white/10 bg-[#121821]">
                  <span
                    className="block h-full transition-[width] duration-75"
                    style={{
                      width: `${Math.round(clamp(shownPower, 0, 1) * 100)}%`,
                      background: shownPower > 0.8 ? "#c9553a" : shownPower > 0.5 ? "#D7FF3F" : "#10382b",
                    }}
                  />
                </span>
                <span className="font-data text-xs font-bold tabular-nums text-[#F5F7FA]">{Math.round(shownPower * 100)}%</span>
              </div>
            ) : null}
            {phase === "aim" ? (
              <div className="flex items-center gap-2" aria-label="Time to take the kick">
                <span className="font-data text-xs font-bold tabular-nums text-[#F5F7FA]">{Math.ceil(aimRemaining / 1000)}s</span>
                <span className="h-2.5 w-20 overflow-hidden rounded-full border border-white/10 bg-[#121821]">
                  <span className="block h-full bg-[#10382b]" style={{ width: `${aimPct}%` }} />
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <p className="px-1 text-center text-[11px] leading-relaxed text-[#93A1B3]">
        Drag toward your corner: short pull = placed shot, long flick = power, release to shoot Â· Keepers: track the ball and dive with your finger as it flies Â·
        Keyboard: arrow keys aim, Shift+â†‘/â†“ power, Enter strikes or dives
      </p>
    </div>
  );
}

function mySeatOf(view: any): number | null {
  return view?.yourSeat ?? view?.gameState?.yourSeat ?? null;
}

function ScoreSide({
  player,
  points,
  stats,
  align,
}: {
  player: any;
  points: number;
  stats: { goals: number; saves: number; misses: number };
  align: "left" | "right";
}) {
  const name = player?.name ?? "Player";
  return (
    <div className={`flex min-w-0 items-center gap-2 ${align === "right" ? "flex-row-reverse text-right" : ""}`}>
      <PlayerAvatar avatarKey={player?.avatarKey} userId={player?.userId} size={34} />
      <span className="min-w-0">
        <span className="block max-w-[120px] truncate text-xs font-bold text-[#F5F7FA] sm:max-w-[170px] sm:text-sm">{name}</span>
        <span className="block text-[10px] tabular-nums text-[#93A1B3]">
          {stats.goals} scored Â· {stats.saves} saved Â· {stats.misses} missed
        </span>
      </span>
      <span className="font-data text-2xl font-bold tabular-nums leading-none text-[#F5F7FA] sm:text-3xl">{points}</span>
    </div>
  );
}
