"use client";

import { useEffect, useRef, useState } from "react";
import { sfx } from "./sound";
import { PullSlider, SpinDial } from "./controls";
import { simulate, shotFromPull } from "@/lib/games/pool";
import { powerFromPullDistance } from "@/lib/games/poolControls";
import { PlayerAvatar } from "@/components/PlayerAvatar";

const R = 2.83; // ball radius in SVG units (table units * 100)
const POCKET_R = 6.2;
const CUE_PULL_HIT_RADIUS = 16; // forgiving touch target around the cue ball

const BALL_COLOR: Record<number, string> = {
  0: "#f8fafc",
  1: "#facc15", 2: "#2563eb", 3: "#dc2626", 4: "#7c3aed",
  5: "#f97316", 6: "#16a34a", 7: "#7f1d1d", 8: "#111827",
  9: "#facc15", 10: "#2563eb", 11: "#dc2626", 12: "#7c3aed",
  13: "#f97316", 14: "#16a34a", 15: "#7f1d1d",
};

const POCKETS_SVG: [number, number][] = [
  [0, 0], [100, 0], [200, 0], [0, 100], [100, 100], [200, 100],
];

type Frame = { id: number; x: number; y: number; potted: boolean }[];

/** Ray-cast the cue path: first ball hit (ghost-ball contact) or first cushion. */
function predictAim(cueX: number, cueY: number, angleDeg: number, balls: any[]) {
  const rad = (angleDeg * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const minX = R, maxX = 200 - R, minY = R, maxY = 100 - R;

  let tCushion = Infinity;
  if (dx > 1e-6) tCushion = Math.min(tCushion, (maxX - cueX) / dx);
  else if (dx < -1e-6) tCushion = Math.min(tCushion, (minX - cueX) / dx);
  if (dy > 1e-6) tCushion = Math.min(tCushion, (maxY - cueY) / dy);
  else if (dy < -1e-6) tCushion = Math.min(tCushion, (minY - cueY) / dy);

  let tBall = Infinity;
  let hit: any = null;
  for (const b of balls) {
    if (b.potted || b.id === 0) continue;
    const ex = cueX - b.x * 100;
    const ey = cueY - b.y * 100;
    const ed = ex * dx + ey * dy;
    const e2 = ex * ex + ey * ey;
    const disc = ed * ed - (e2 - 4 * R * R);
    if (disc <= 0) continue;
    const sq = Math.sqrt(disc);
    let t = -ed - sq;
    if (t <= 0) t = -ed + sq;
    if (t > 0 && t < tBall) {
      tBall = t;
      hit = b;
    }
  }

  if (hit && tBall < tCushion) {
    const gx = cueX + dx * tBall;
    const gy = cueY + dy * tBall;
    const nx = hit.x * 100 - gx;
    const ny = hit.y * 100 - gy;
    const nl = Math.hypot(nx, ny) || 1;
    return { endX: gx, endY: gy, ghost: true, objX: nx / nl, objY: ny / nl };
  }
  return { endX: cueX + dx * tCushion, endY: cueY + dy * tCushion, ghost: false, objX: 0, objY: 0 };
}

/** Shrink a ball as it drops into a pocket mouth. */
function pocketScale(x: number, y: number): number {
  for (const [px, py] of POCKETS_SVG) {
    const d = Math.hypot(x - px, y - py);
    if (d < POCKET_R * 1.7) return Math.max(0.35, d / (POCKET_R * 1.7));
  }
  return 1;
}

export function PoolTable({
  view,
  me,
  onAct,
  busy,
}: {
  view: any;
  me: any;
  onAct: (payload: any) => void;
  busy: boolean;
}) {
  const gs = view.gameState;
  const [aim, setAim] = useState<{ x: number; y: number } | null>(null);
  const [aimAngle, setAimAngle] = useState(0);
  const [power, setPower] = useState(0.6);
  const [spin, setSpin] = useState(0);

  // --- shot replay: the client runs the SAME deterministic simulation the
  // server ran, so every shot (mine or the opponent's) animates exactly. ---
  const [anim, setAnim] = useState<{ frames: Frame[]; start: number; dur: number } | null>(null);
  const [frame, setFrame] = useState<Frame | null>(null);
  // Pocket flash: a burst ring wherever a ball drops during the replay.
  const [flash, setFlash] = useState<{ x: number; y: number; id: number } | null>(null);
  const tableGesture = useRef<
    | { kind: "aim"; pointerId: number }
    | { kind: "pull"; pointerId: number; startX: number; startY: number }
    | null
  >(null);
  const suppressClickUntil = useRef(0);
  const [pullingFromCue, setPullingFromCue] = useState<number | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const prevSnap = useRef<{ shots: number; balls: any[] } | null>(null);
  const lastAnimShots = useRef(0);
  const pottedPlayed = useRef<Set<number>>(new Set());

  function buildTrail(pre: any[], shot: { angle: number; power: number; spin: number }) {
    const balls = pre.map((b) => ({ ...b }));
    const frames: Frame[] = [];
    try {
      simulate(balls, shot, gs?.config?.maxPower ?? 1, (bs) => {
        frames.push(bs.map((b) => ({ id: b.id, x: b.x, y: b.y, potted: b.potted })));
      });
    } catch {
      return null;
    }
    if (frames.length < 2) return null;
    return { frames, initialPotted: new Set(pre.filter((b: any) => b.potted).map((b: any) => b.id as number)) };
  }

  function startAnim(trail: { frames: Frame[]; initialPotted: Set<number> }, newShots: number) {
    lastAnimShots.current = newShots;
    pottedPlayed.current = new Set(trail.initialPotted);
    const dur = Math.min(4200, Math.max(800, trail.frames.length * 16));
    setFrame(trail.frames[0]);
    setAnim({ frames: trail.frames, start: performance.now(), dur });
    sfx.shot();
  }

  // playback loop
  useEffect(() => {
    if (!anim) return;
    let raf = 0;
    const tick = () => {
      const el = performance.now() - anim.start;
      if (el >= anim.dur) {
        setAnim(null);
        setFrame(null);
        return;
      }
      const idx = Math.min(anim.frames.length - 1, Math.floor((el / anim.dur) * (anim.frames.length - 1)));
      const f = anim.frames[idx];
      for (const b of f) {
        if (b.potted && !pottedPlayed.current.has(b.id)) {
          pottedPlayed.current.add(b.id);
          sfx.pocket();
          setFlash({ x: b.x * 100, y: b.y * 100, id: Date.now() });
          setTimeout(() => setFlash(null), 460);
        }
      }
      setFrame(f);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [anim]);

  // detect a shot we did not animate (opponent's shot, or a poll gap) and replay it
  useEffect(() => {
    if (!gs || anim) return;
    const snap = prevSnap.current;
    if (snap && gs.shots === snap.shots + 1 && gs.shots > lastAnimShots.current && gs.lastShot) {
      const trail = buildTrail(
        snap.balls,
        { angle: gs.lastShot.angle, power: gs.lastShot.power, spin: gs.lastShot.spin ?? 0 }
      );
      if (trail) {
        startAnim(trail, gs.shots);
        return;
      }
    }
    prevSnap.current = { shots: gs.shots, balls: gs.balls.map((b: any) => ({ ...b })) };
  }, [gs?.shots, anim]);

  useEffect(() => {
    if (view.state === "finished" && stageRef.current && document.fullscreenElement === stageRef.current) {
      void document.exitFullscreen().catch(() => {});
    }
  }, [view.state]);

  if (!gs) return <p className="py-10 text-center text-sm text-zinc-500">Loading table…</p>;

  const balls: any[] = gs.balls;
  const cue = balls.find((b: any) => b.id === 0);
  const mySeat: number = view.yourSeat ?? 0;
  const oppSeat = mySeat === 0 ? 1 : 0;
  const myPlayer = view.players?.find((player: any) => Number(player.seat) === mySeat) ?? me;
  const opponentPlayer = view.players?.find((player: any) => Number(player.seat) === oppSeat);
  const myTurn = gs.turn === mySeat;
  const finished = view.state === "finished";
  const inHand = !!gs.ballInHand[mySeat] && myTurn;
  const myGroup: string | null = gs.groups[mySeat];
  const potted = balls.filter((b: any) => b.potted && b.id !== 0);
  const shown: any[] = anim && frame ? frame : balls;

  function svgPoint(e: { currentTarget: SVGSVGElement; clientX: number; clientY: number }) {
    const svg = e.currentTarget;
    const matrix = svg.getScreenCTM?.();
    if (matrix && svg.createSVGPoint) {
      const point = svg.createSVGPoint();
      point.x = e.clientX;
      point.y = e.clientY;
      const local = point.matrixTransform(matrix.inverse());
      // The inverse screen transform accounts for the SVG viewBox letterboxing
      // used by the landscape layout, so finger positions stay aligned to the felt.
      return { x: local.x / 100, y: local.y / 100 };
    }
    const rect = svg.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * 228 - 14;
    const svgY = ((e.clientY - rect.top) / rect.height) * 128 - 14;
    return { x: svgX / 100, y: svgY / 100 };
  }

  function handleClick(e: React.MouseEvent<SVGSVGElement>) {
    if (Date.now() < suppressClickUntil.current) {
      suppressClickUntil.current = 0;
      return;
    }
    if (finished || busy || anim || !myTurn) return;
    const p = svgPoint(e);
    if (p.x < 0 || p.x > 2 || p.y < 0 || p.y > 1) return;
    if (inHand) {
      onAct({ type: "place", x: p.x, y: p.y });
    } else {
      setAim(p);
      if (cue) setAimAngle((Math.atan2(p.y - cue.y, p.x - cue.x) * 180) / Math.PI);
    }
  }

  const angle =
    aim && cue ? (Math.atan2(aim.y - cue.y, aim.x - cue.x) * 180) / Math.PI : aimAngle;

  function aimInDirection(nextAngle: number) {
    setAimAngle(nextAngle);
    if (!cue) return;
    const rad = (nextAngle * Math.PI) / 180;
    setAim({ x: cue.x + Math.cos(rad), y: cue.y + Math.sin(rad) });
  }

  function shoot(powerOverride?: number, angleOverride?: number) {
    const p = typeof powerOverride === "number" ? powerOverride : power;
    const shotAngle = typeof angleOverride === "number" ? angleOverride : angle;
    if ((!aim && typeof angleOverride !== "number") || !cue || !myTurn || finished || busy || anim) return;
    const trail = buildTrail(balls, { angle: shotAngle, power: p, spin });
    onAct({ type: "shoot", angle: shotAngle, power: p, spin });
    setAim(null);
    setPullingFromCue(null);
    if (trail) startAnim(trail, gs.shots + 1);
  }

  // Swipe anywhere to aim. Starting near the cue ball instead lets mobile
  // players pull the cue backward; the pull direction aims and its length
  // sets power, then release fires the shot.
  function pointerAim(e: React.PointerEvent<SVGSVGElement>) {
    const p = svgPoint(e);
    const next = { x: Math.min(2, Math.max(0, p.x)), y: Math.min(1, Math.max(0, p.y)) };
    setAim(next);
    if (cue) setAimAngle((Math.atan2(next.y - cue.y, next.x - cue.x) * 180) / Math.PI);
  }

  function updatePullPreview(startX: number, startY: number, e: React.PointerEvent<SVGSVGElement>) {
    if (!cue) return;
    const p = svgPoint(e);
    const shot = shotFromPull(p.x * 100 - startX, p.y * 100 - startY);
    if (!shot) {
      setPullingFromCue(0);
      return;
    }
    const rad = (shot.angle * Math.PI) / 180;
    setAim({ x: cue.x + Math.cos(rad), y: cue.y + Math.sin(rad) });
    setAimAngle(shot.angle);
    setPower(shot.power);
    setPullingFromCue(shot.power);
  }

  async function requestLandscape() {
    try {
      if (stageRef.current && !document.fullscreenElement && stageRef.current.requestFullscreen) {
        await stageRef.current.requestFullscreen();
      }
      const orientation = (window.screen as any).orientation;
      if (orientation?.lock) await orientation.lock("landscape");
    } catch {
      // iOS and embedded browsers may not support orientation locking; the prompt remains visible.
    }
  }

  const pred =
    aim && cue && !cue.potted && myTurn && !inHand && !anim
      ? predictAim(cue.x * 100, cue.y * 100, angle, balls)
      : null;

  return (
    <div ref={stageRef} className={`pool-game-shell ${finished ? "is-finished" : "is-playing"}`}>
      {/* Broadcast player cards */}
      <div className="pool-player-cards grid grid-cols-2 gap-2">
        <PlayerCard
          name={myPlayer?.name ?? "You"}
          avatarKey={myPlayer?.avatarKey}
          userId={myPlayer?.userId}
          group={myGroup}
          open={gs.openTable}
          active={myTurn && !finished}
          potted={potted.filter((b: any) => (myGroup === "solid" ? b.id < 8 : myGroup === "stripe" ? b.id > 8 : false))}
          remaining={myGroup === "solid" ? gs.remaining.solid : myGroup === "stripe" ? gs.remaining.stripe : null}
        />
        <PlayerCard
          name={opponentPlayer?.name ?? "Opponent"}
          avatarKey={opponentPlayer?.avatarKey}
          userId={opponentPlayer?.userId}
          group={gs.groups[oppSeat]}
          open={gs.openTable}
          active={!myTurn && !finished}
          potted={potted.filter((b: any) => (gs.groups[oppSeat] === "solid" ? b.id < 8 : gs.groups[oppSeat] === "stripe" ? b.id > 8 : false))}
          remaining={gs.groups[oppSeat] === "solid" ? gs.remaining.solid : gs.groups[oppSeat] === "stripe" ? gs.remaining.stripe : null}
        />
      </div>

      <div className="pool-landscape-aim" aria-label="Aim control">
        <span className="pool-control-label">AIM</span>
        <AimingWheel
          angle={angle}
          onChange={aimInDirection}
          disabled={!myTurn || finished || !!anim || busy || inHand}
        />
        <span className="pool-control-subtext">SWIPE</span>
      </div>

      {/* Table - teal cloth, mahogany rails, glossy numbered balls */}
      <div className="pool-table-wrap relative mx-auto w-full max-w-[760px]">
        <svg
          viewBox="-14 -14 228 128"
          className={`pool-table-svg w-full touch-none rounded-xl ${myTurn && !finished && !anim ? "cursor-crosshair" : "cursor-default"}`}
          onClick={handleClick}
          onPointerDown={(e) => {
            if (finished || busy || anim || !myTurn || inHand) return;
            const p = svgPoint(e);
            (e.currentTarget as SVGSVGElement).setPointerCapture?.(e.pointerId);
            const nearCue = cue && !cue.potted && Math.hypot(p.x * 100 - cue.x * 100, p.y * 100 - cue.y * 100) <= CUE_PULL_HIT_RADIUS;
            if (nearCue) {
              tableGesture.current = { kind: "pull", pointerId: e.pointerId, startX: p.x * 100, startY: p.y * 100 };
              setPullingFromCue(0);
            } else {
              tableGesture.current = { kind: "aim", pointerId: e.pointerId };
              pointerAim(e);
            }
          }}
          onPointerMove={(e) => {
            const gesture = tableGesture.current;
            if (!gesture || gesture.pointerId !== e.pointerId) return;
            if (gesture.kind === "aim") pointerAim(e);
            else updatePullPreview(gesture.startX, gesture.startY, e);
          }}
          onPointerUp={(e) => {
            const gesture = tableGesture.current;
            if (!gesture || gesture.pointerId !== e.pointerId) return;
            tableGesture.current = null;
            if (gesture.kind === "pull") {
              const p = svgPoint(e);
              const shot = shotFromPull(p.x * 100 - gesture.startX, p.y * 100 - gesture.startY);
              setPullingFromCue(null);
              if (shot) {
                suppressClickUntil.current = Date.now() + 500;
                setPower(shot.power);
                shoot(shot.power, shot.angle);
              }
            }
          }}
          onPointerCancel={(e) => {
            if (tableGesture.current?.pointerId === e.pointerId) tableGesture.current = null;
            setPullingFromCue(null);
          }}
          role="img"
          aria-label="8-ball pool table"
          style={{ filter: "drop-shadow(0 18px 26px rgba(0,0,0,0.55))" }}
        >
          <defs>
            <linearGradient id="felt" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3f95ab" />
              <stop offset="100%" stopColor="#2c7488" />
            </linearGradient>
            <radialGradient id="feltLight" cx="0.5" cy="0.42" r="0.8">
              <stop offset="0%" stopColor="rgba(255,255,255,0.12)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.28)" />
            </radialGradient>
            <linearGradient id="rail" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#8a3d20" />
              <stop offset="45%" stopColor="#5e2712" />
              <stop offset="100%" stopColor="#3c1708" />
            </linearGradient>
            <linearGradient id="cueShaft" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#e8c084" />
              <stop offset="100%" stopColor="#b9834a" />
            </linearGradient>
            <clipPath id="ballclip">
              <circle cx="0" cy="0" r={R} />
            </clipPath>
            <radialGradient id="ballshine" cx="0.35" cy="0.3" r="0.75">
              <stop offset="0%" stopColor="rgba(255,255,255,0.6)" />
              <stop offset="55%" stopColor="rgba(255,255,255,0.08)" />
              <stop offset="100%" stopColor="rgba(0,0,0,0.22)" />
            </radialGradient>
          </defs>

          {/* Rails + cloth */}
          <rect x={-12} y={-12} width={224} height={124} rx={9} fill="url(#rail)" />
          <rect x={-12} y={-12} width={224} height={124} rx={9} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth={0.9} />
          <rect x={-9.5} y={-9.5} width={219} height={119} rx={7} fill="none" stroke="rgba(0,0,0,0.45)" strokeWidth={1.4} />
          <rect x={0} y={0} width={200} height={100} fill="url(#felt)" />
          <rect x={0} y={0} width={200} height={100} fill="url(#feltLight)" />
          <rect x={0} y={0} width={200} height={100} fill="none" stroke="rgba(0,0,0,0.35)" strokeWidth={1.6} />

          {/* Rail diamonds */}
          {[25, 50, 75, 125, 150, 175].map((x) => (
            <g key={`d${x}`}>
              <circle cx={x} cy={-6} r={1} fill="rgba(255,244,220,0.55)" />
              <circle cx={x} cy={106} r={1} fill="rgba(255,244,220,0.55)" />
            </g>
          ))}
          {[25, 50, 75].map((y) => (
            <g key={`ds${y}`}>
              <circle cx={-6} cy={y} r={1} fill="rgba(255,244,220,0.55)" />
              <circle cx={206} cy={y} r={1} fill="rgba(255,244,220,0.55)" />
            </g>
          ))}

          {/* Head string + spots */}
          <line x1={50} y1={0} x2={50} y2={100} stroke="rgba(255,255,255,0.16)" strokeWidth={0.6} strokeDasharray="3 3" />
          <circle cx={150} cy={50} r={0.9} fill="rgba(255,255,255,0.28)" />
          <circle cx={50} cy={50} r={0.9} fill="rgba(255,255,255,0.28)" />

          {/* Pockets */}
          {POCKETS_SVG.map(([px, py], i) => (
            <g key={i}>
              <circle cx={px} cy={py} r={POCKET_R + 1.4} fill="rgba(0,0,0,0.5)" />
              <circle cx={px} cy={py} r={POCKET_R} fill="#060708" />
            </g>
          ))}

          {/* Aim: dashed path, ghost ball at contact, object-ball direction */}
          {pred && cue && (
            <g>
              <line
                x1={cue.x * 100}
                y1={cue.y * 100}
                x2={pred.endX}
                y2={pred.endY}
                stroke="rgba(255,255,255,0.8)"
                strokeWidth={0.7}
                strokeDasharray="2.5 2"
              />
              {pred.ghost && (
                <>
                  <circle cx={pred.endX} cy={pred.endY} r={R} fill="rgba(255,255,255,0.16)" stroke="rgba(255,255,255,0.85)" strokeWidth={0.6} />
                  <line
                    x1={pred.endX + pred.objX * R}
                    y1={pred.endY + pred.objY * R}
                    x2={pred.endX + pred.objX * (R + 20)}
                    y2={pred.endY + pred.objY * (R + 20)}
                    stroke="#fde047"
                    strokeWidth={0.9}
                  />
                  <polygon
                    points="0,-2.2 4.4,0 0,2.2"
                    fill="#fde047"
                    transform={`translate(${pred.endX + pred.objX * (R + 20)},${pred.endY + pred.objY * (R + 20)}) rotate(${(Math.atan2(pred.objY, pred.objX) * 180) / Math.PI})`}
                  />
                </>
              )}
              {/* Cue stick, pulled back with power */}
              <g transform={`rotate(${angle} ${cue.x * 100} ${cue.y * 100})`}>
                <line
                  x1={cue.x * 100 - (4.5 + power * 3)}
                  y1={cue.y * 100}
                  x2={cue.x * 100 - (10 + power * 16)}
                  y2={cue.y * 100}
                  stroke="#6b3d1e"
                  strokeWidth={2.6}
                  strokeLinecap="round"
                />
                <line
                  x1={cue.x * 100 - (4.5 + power * 3)}
                  y1={cue.y * 100}
                  x2={cue.x * 100 - (34 + power * 16)}
                  y2={cue.y * 100}
                  stroke="url(#cueShaft)"
                  strokeWidth={1.7}
                  strokeLinecap="round"
                />
                <circle cx={cue.x * 100 - (4.2 + power * 3)} cy={cue.y * 100} r={0.9} fill="#e0f2fe" />
              </g>
            </g>
          )}

          {/* Ball-in-hand ghost */}
          {inHand && aim && !anim && (
            <circle cx={aim.x * 100} cy={aim.y * 100} r={R} fill="rgba(255,255,255,0.35)" stroke="#fff" strokeWidth={0.5} strokeDasharray="1.5 1.5" />
          )}

          {/* Balls - from the replay frames while a shot is in motion */}
          {shown.map((b: any) =>
            b.potted ? null : (
              <g key={b.id} transform={`translate(${b.x * 100},${b.y * 100}) scale(${pocketScale(b.x * 100, b.y * 100)})`}>
                <ellipse cx={0.5} cy={R * 0.55} rx={R * 0.95} ry={R * 0.5} fill="rgba(0,0,0,0.35)" />
                {b.id === 0 ? (
                  <circle r={R} fill="#f8fafc" />
                ) : b.id >= 9 ? (
                  <>
                    <circle r={R} fill="#f8fafc" />
                    <g clipPath="url(#ballclip)">
                      <rect x={-R} y={-R * 0.52} width={R * 2} height={R * 1.04} fill={BALL_COLOR[b.id]} />
                    </g>
                  </>
                ) : (
                  <circle r={R} fill={BALL_COLOR[b.id]} />
                )}
                {b.id !== 0 && (
                  <>
                    <circle r={R * 0.46} fill="#f8fafc" />
                    <text
                      x={0}
                      y={0.2}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={R * 0.72}
                      fontWeight={700}
                      fill="#18181b"
                      fontFamily="ui-sans-serif, system-ui, sans-serif"
                    >
                      {b.id}
                    </text>
                  </>
                )}
                <circle r={R} fill="url(#ballshine)" />
              </g>
            )
          )}
          {flash && (
            <circle
              key={flash.id}
              cx={flash.x}
              cy={flash.y}
              r={4.5}
              fill="none"
              stroke="#fde047"
              strokeWidth={1.4}
              className="animate-burst"
              style={{ transformBox: "fill-box", transformOrigin: "center" }}
            />
          )}
        </svg>
        {/* Sheen sweeping across the cloth */}
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-xl">
          <div
            className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/10 to-transparent"
            style={{ animation: "tp-sheen 9s linear infinite" }}
          />
        </div>
      </div>

      <div className="pool-landscape-power" aria-label="Shot power control">
        <span className="pool-control-label">POWER</span>
        <PowerShotWheel
          value={power}
          onPreview={setPower}
          onShoot={(nextPower) => shoot(nextPower, angle)}
          disabled={!myTurn || inHand || finished || !!anim || busy}
        />
        <span className="pool-control-subtext">PULL ↓</span>
      </div>

      <div className="pool-landscape-status" role="status" aria-live="polite">
        {inHand
          ? "Ball in hand · tap the table to place it"
          : anim
          ? "Balls in motion…"
          : busy
          ? "Sending shot…"
          : myTurn
          ? "Aim with the left wheel · pull down on the right to shoot"
          : "Waiting for your opponent…"}
      </div>

      <div className="pool-portrait-prompt" role="status">
        <svg viewBox="0 0 48 48" className="h-14 w-14 text-emerald-300" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <rect x="15" y="5" width="18" height="38" rx="4" />
          <path d="M20 10h8M22 37h4M7 18a18 18 0 0 1 7-8M41 30a18 18 0 0 1-7 8M8 29l-1-11 10 3M40 19l1 11-10-3" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <h2>Rotate your phone</h2>
        <p>8 Ball Pool is designed for landscape play.</p>
        <button type="button" onClick={requestLandscape} className="pool-landscape-button">
          Try landscape
        </button>
        <span>If it does not rotate, turn your phone sideways.</span>
      </div>

      {/* Controls */}
      {!finished && (
        <div className="pool-controls rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
          {inHand ? (
            <p className="mb-3 text-center text-sm font-semibold text-amber-300">
              Ball in hand — tap anywhere on the table to place the cue ball.
            </p>
          ) : (
            <p className="mb-3 text-center text-xs text-zinc-400">
              {pullingFromCue !== null
                ? pullingFromCue > 0
                  ? `Release to shoot · ${Math.round(pullingFromCue * 100)}% power`
                  : "Pull back from the cue ball to charge your shot…"
                : anim
                ? "Balls in motion…"
                : myTurn
                ? aim
                  ? "Pull back from the cue ball and release to shoot, or use Shoot."
                  : "Swipe to aim. Pull back from the cue ball and release to shoot."
                : "Waiting for your opponent…"}
            </p>
          )}

          <div className="grid gap-4 sm:grid-cols-2">
            <PullSlider
              value={power}
              onChange={setPower}
              onRelease={(v) => {
                setPower(v);
                if (v >= 0.05) shoot(v);
              }}
              disabled={!myTurn || inHand || !!anim || busy}
            />
            <div>
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">Spin</div>
              <SpinDial spin={spin} onChange={setSpin} disabled={!myTurn || inHand || !!anim} />
            </div>
          </div>

          <button
            onClick={() => shoot()}
            disabled={!myTurn || inHand || !aim || busy || !!anim}
            className="press mt-4 w-full rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-zinc-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] transition-colors hover:bg-emerald-400 disabled:opacity-40"
          >
            Shoot
          </button>
        </div>
      )}

      {/* Shot log */}
      {gs.log.length > 0 && (
        <div className="pool-shot-log rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Match log</p>
          <ul className="space-y-1 text-xs text-zinc-400">
            {gs.log.slice(-6).reverse().map((line: string, i: number) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {me && gs.lastShot && (
        <p className="pool-last-shot text-center text-[11px] text-zinc-600">
          Last shot: {Math.round(gs.lastShot.angle)}° at {Math.round((gs.lastShot.power ?? 0) * 100)}% power
          {gs.lastShot.potted?.length ? ` · potted ${gs.lastShot.potted.join(", ")}` : ""}
          {gs.lastShot.foul ? ` · foul: ${gs.lastShot.foul}` : ""}
        </p>
      )}
    </div>
  );
}

function AimingWheel({
  angle,
  onChange,
  disabled,
}: {
  angle: number;
  onChange: (angle: number) => void;
  disabled?: boolean;
}) {
  const activePointer = useRef<number | null>(null);

  function setFromPointer(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    if (Math.hypot(dx, dy) < 7) return;
    onChange((Math.atan2(dy, dx) * 180) / Math.PI);
  }

  return (
    <div
      role="slider"
      aria-label="Aiming wheel"
      aria-valuemin={-180}
      aria-valuemax={180}
      aria-valuenow={Math.round(angle)}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(angle - 5);
        if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(angle + 5);
      }}
      onPointerDown={(e) => {
        if (disabled) return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        activePointer.current = e.pointerId;
        setFromPointer(e);
      }}
      onPointerMove={(e) => {
        if (activePointer.current === e.pointerId) setFromPointer(e);
      }}
      onPointerUp={(e) => {
        if (activePointer.current === e.pointerId) activePointer.current = null;
      }}
      onPointerCancel={(e) => {
        if (activePointer.current === e.pointerId) activePointer.current = null;
      }}
      className={`pool-aim-wheel-control ${disabled ? "is-disabled" : ""}`}
    >
      <svg viewBox="0 0 72 72" aria-hidden="true">
        <circle cx="36" cy="36" r="31" className="pool-aim-wheel-rim" />
        <circle cx="36" cy="36" r="24" className="pool-aim-wheel-face" />
        {Array.from({ length: 12 }, (_, i) => {
          const tick = (i * 30 * Math.PI) / 180;
          const x1 = 36 + Math.cos(tick) * 25;
          const y1 = 36 + Math.sin(tick) * 25;
          const x2 = 36 + Math.cos(tick) * 29;
          const y2 = 36 + Math.sin(tick) * 29;
          return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} className="pool-aim-wheel-tick" />;
        })}
        <g transform={`rotate(${angle} 36 36)`}>
          <line x1="36" y1="36" x2="57" y2="36" className="pool-aim-wheel-needle" />
          <circle cx="57" cy="36" r="4" className="pool-aim-wheel-dot" />
        </g>
        <circle cx="36" cy="36" r="4" className="pool-aim-wheel-center" />
      </svg>
      <span className="sr-only">Aim direction {Math.round(angle)} degrees</span>
    </div>
  );
}

function PowerShotWheel({
  value,
  onPreview,
  onShoot,
  disabled,
}: {
  value: number;
  onPreview: (power: number) => void;
  onShoot: (power: number) => void;
  disabled?: boolean;
}) {
  const activePointer = useRef<{ id: number; startY: number } | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [pullPixels, setPullPixels] = useState(0);
  const [pullRatio, setPullRatio] = useState(0);
  const [previewPower, setPreviewPower] = useState<number | null>(null);

  function samplePull(clientY: number, startY: number) {
    const rect = trackRef.current?.getBoundingClientRect();
    const maxDistance = Math.max(48, (rect?.height ?? 160) - 64);
    const distance = Math.min(maxDistance, Math.max(0, clientY - startY));
    const nextPower = powerFromPullDistance(distance, maxDistance);
    return { distance, ratio: distance / maxDistance, power: nextPower };
  }

  function clearPull() {
    activePointer.current = null;
    setPullPixels(0);
    setPullRatio(0);
    setPreviewPower(null);
  }

  const shownPower = previewPower ?? value;
  return (
    <div className={`pool-power-control ${disabled ? "is-disabled" : ""}`}>
      <div
        ref={trackRef}
        role="slider"
        aria-label="Pull down to shoot"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(shownPower * 100)}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "ArrowDown" || e.key === "ArrowRight") onPreview(Math.min(1, value + 0.1));
          if (e.key === "ArrowUp" || e.key === "ArrowLeft") onPreview(Math.max(0.1, value - 0.1));
          if (e.key === "Enter" || e.key === " ") onShoot(value);
        }}
        onPointerDown={(e) => {
          if (disabled) return;
          e.preventDefault();
          e.currentTarget.setPointerCapture?.(e.pointerId);
          activePointer.current = { id: e.pointerId, startY: e.clientY };
          setPullPixels(0);
          setPullRatio(0);
          setPreviewPower(null);
        }}
        onPointerMove={(e) => {
          const drag = activePointer.current;
          if (!drag || drag.id !== e.pointerId) return;
          const sample = samplePull(e.clientY, drag.startY);
          setPullPixels(sample.distance);
          setPullRatio(sample.ratio);
          setPreviewPower(sample.power);
          if (sample.power !== null) onPreview(sample.power);
        }}
        onPointerUp={(e) => {
          const drag = activePointer.current;
          if (!drag || drag.id !== e.pointerId) return;
          const sample = samplePull(e.clientY, drag.startY);
          if (sample.power !== null) {
            onPreview(sample.power);
            onShoot(sample.power);
          }
          clearPull();
        }}
        onPointerCancel={(e) => {
          if (activePointer.current?.id === e.pointerId) clearPull();
        }}
        className="pool-power-track"
      >
        <div className="pool-power-rail" />
        <div className="pool-power-fill" style={{ height: `${pullRatio * 100}%` }} />
        <div className="pool-power-knob" style={{ transform: `translate(-50%, ${pullPixels}px)` }}>
          <span>↓</span>
        </div>
      </div>
      <span className="pool-power-percent">{Math.round(shownPower * 100)}%</span>
    </div>
  );
}

function PlayerCard({
  name,
  avatarKey,
  userId,
  group,
  open,
  active,
  potted,
  remaining,
}: {
  name: string;
  avatarKey?: string | null;
  userId?: number | string | null;
  group: string | null;
  open: boolean;
  active: boolean;
  potted: any[];
  remaining: number | null;
}) {
  return (
    <div
      className={`rounded-xl border px-3 py-2.5 transition-colors ${
        active ? "border-emerald-400/60 bg-emerald-400/5" : "border-zinc-800 bg-zinc-900/50"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2 truncate text-sm font-semibold text-white">
          <PlayerAvatar avatarKey={avatarKey} userId={userId} label={`${name} avatar`} size={27} />
          <span className={`h-2 w-2 shrink-0 rounded-full ${active ? "bg-emerald-400" : "bg-zinc-600"}`} />
          <span className="truncate">{name}</span>
        </span>
        <span className="shrink-0 rounded-full bg-zinc-800 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-300">
          {open ? "Open table" : group === "solid" ? "Solids" : group === "stripe" ? "Stripes" : "—"}
        </span>
      </div>
      <div className="mt-1.5 flex min-h-[14px] flex-wrap items-center gap-1">
        {potted.map((b: any) => (
          <span
            key={b.id}
            className="grid h-3.5 w-3.5 place-items-center rounded-full text-[7px] font-bold text-zinc-900 ring-1 ring-black/40"
            style={{ background: b.id >= 9 ? `linear-gradient(180deg,#f8fafc 25%,${BALL_COLOR[b.id]} 25% 75%,#f8fafc 75%)` : BALL_COLOR[b.id] }}
          >
            {b.id}
          </span>
        ))}
        {remaining !== null && (
          <span className="ml-auto font-mono text-[10px] text-zinc-500 tabular-nums">{remaining} left</span>
        )}
      </div>
    </div>
  );
}