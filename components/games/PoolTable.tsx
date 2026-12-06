"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { simulate, type Ball, type PoolState } from "@/lib/games/pool";
import { CUE_STYLES, PoolRenderer, type PoolAim, type RenderBall } from "./PoolRenderer";
import { sfx } from "./sound";
import styles from "./PoolTable.module.css";

type FrameBall = { id: number; x: number; y: number; vx: number; vy: number; potted: boolean };
type Trail = { frames: FrameBall[][]; initialPotted: Set<number> };
type Animation = { frames: FrameBall[][]; start: number; dur: number; played: Set<number> };
type Snapshot = { shots: number; balls: Ball[] };
type PoolGameStateView = Pick<PoolState, "config" | "balls" | "turn" | "groups" | "ballInHand" | "openTable" | "shots" | "log" | "lastShot"> & {
  remaining: { solid: number; stripe: number };
};
type PoolRoomPlayer = { seat: number; userId?: number | string; name?: string; avatarKey?: string | null };
type PoolRoomView = { gameState?: PoolGameStateView | null; state: string; yourSeat: number | null; players?: PoolRoomPlayer[]; isPractice?: boolean };

const BALL_COLOR: Record<number, string> = {
  1: "#f5d32f", 2: "#1357b5", 3: "#d5222b", 4: "#67238c", 5: "#f28020", 6: "#198347", 7: "#852525",
  8: "#101316", 9: "#f5d32f", 10: "#1357b5", 11: "#d5222b", 12: "#67238c", 13: "#f28020", 14: "#198347", 15: "#852525",
};

export function PoolTable({
  view,
  me,
  onAct,
  busy,
}: {
  view: PoolRoomView;
  me: PoolRoomPlayer | null;
  onAct: (payload: { type: string; [key: string]: number | string }) => void;
  busy: boolean;
}) {
  const gs = view.gameState;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PoolRenderer | null>(null);
  const aimRef = useRef<PoolAim | null>(null);
  const placementRef = useRef<{ x: number; y: number } | null>(null);
  const animationRef = useRef<Animation | null>(null);
  const previousSnapshot = useRef<Snapshot | null>(null);
  const lastAnimatedShots = useRef(0);
  const dragging = useRef<{ pointerId: number; placement: boolean } | null>(null);
  const latest = useRef<{ view: PoolRoomView; aim: PoolAim | null; placement: { x: number; y: number } | null; cueStyle: string }>({ view, aim: null, placement: null, cueStyle: "maple" });
  const [aim, setAim] = useState<PoolAim | null>(null);
  const [placement, setPlacement] = useState<{ x: number; y: number } | null>(null);
  const [power, setPower] = useState(0.42);
  const [spin, setSpin] = useState(0);
  const [cueStyle, setCueStyle] = useState<string>("maple");
  const [animating, setAnimating] = useState(false);
  const [aimLegal, setAimLegal] = useState(true);

  const hasSeat = view.yourSeat !== null && view.yourSeat !== undefined;
  const mySeat = Number.isInteger(Number(view.yourSeat)) ? Number(view.yourSeat) : 0;
  const opponentSeat = mySeat === 0 ? 1 : 0;
  const myTurn = hasSeat && gs?.turn === mySeat;
  const finished = view.state === "finished";
  const ballInHandForTurn = !!gs?.ballInHand?.[gs.turn];
  const inHand = ballInHandForTurn && myTurn;
  const canControl = !!gs && view.state === "playing" && myTurn && !inHand && !busy && !animating;
  const canPlace = !!gs && view.state === "playing" && inHand && !busy && !animating;
  const myGroup: string | null = gs?.groups?.[mySeat] ?? null;
  const opponentGroup: string | null = gs?.groups?.[opponentSeat] ?? null;
  const allPotted: Ball[] = (gs?.balls ?? []).filter((ball) => ball.potted && ball.id !== 0);
  const myPlayer = view.players?.find((player) => player.seat === mySeat) ?? me;
  const opponentPlayer = view.players?.find((player) => player.seat === opponentSeat);

  const commitAim = useCallback((next: PoolAim | null) => {
    aimRef.current = next;
    setAim(next);
    if (!next) setAimLegal(true);
  }, []);

  function commitPlacement(next: { x: number; y: number } | null) {
    placementRef.current = next;
    setPlacement(next);
  }

  const toRenderBall = useCallback((ball: Ball, renderer: PoolRenderer): RenderBall => {
    const point = renderer.poolToWorld({ x: ball.x, y: ball.y });
    return {
      id: ball.id,
      number: ball.id,
      isCue: ball.id === 0,
      type: ball.id === 0 ? "cue" : ball.id === 8 ? "eight" : ball.id < 8 ? "solid" : "stripe",
      x: point.x,
      y: point.y,
      vx: ball.vx * 392,
      vy: ball.vy * 386,
      spin: 0,
      rotation: 0,
      radius: 14,
      pocketed: !!ball.potted,
      dropProgress: 0,
      pocketX: null,
      pocketY: null,
    };
  }, []);

  const makeRenderRoom = useCallback((
    sourceView: PoolRoomView,
    sourceBalls: Ball[] = sourceView.gameState?.balls ?? [],
    shotInProgress = !!animationRef.current,
  ) => {
    const renderer = rendererRef.current;
    if (!renderer || !sourceView.gameState) return null;
    const sourceState = sourceView.gameState;
    return {
      state: String(sourceView.state ?? "playing"),
      players: (sourceView.players ?? []).map((player) => ({ group: sourceState.groups?.[player.seat] ?? null })),
      match: {
        balls: sourceBalls.map((ball) => toRenderBall(ball, renderer)),
        turnIndex: Number(sourceState.turn ?? 0),
        status: String(sourceView.state ?? "playing"),
        shotInProgress,
        ballInHand: !!sourceState.ballInHand?.[sourceState.turn],
        cueBallPlaced: !sourceState.ballInHand?.[sourceState.turn],
      },
    };
  }, [toRenderBall]);

  const buildTrail = useCallback((pre: Ball[], shot: { angle: number; power: number; spin: number }, maxPower: number): Trail | null => {
    const balls = pre.map((ball) => ({ ...ball }));
    const frames: FrameBall[][] = [];
    try {
      simulate(balls, shot, maxPower, (state) => {
        frames.push(state.map((ball) => ({ id: ball.id, x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy, potted: ball.potted })));
      });
    } catch {
      return null;
    }
    if (frames.length < 2) return null;
    return { frames, initialPotted: new Set(pre.filter((ball) => ball.potted).map((ball) => ball.id)) };
  }, []);

  const beginAnimation = useCallback((trail: Trail, shotCount: number, shot: PoolAim, cueBall: Ball) => {
    const renderer = rendererRef.current;
    const cuePoint = renderer?.poolToWorld({ x: cueBall.x, y: cueBall.y });
    lastAnimatedShots.current = shotCount;
    animationRef.current = {
      frames: trail.frames,
      start: performance.now(),
      dur: Math.min(4200, Math.max(850, trail.frames.length * 16)),
      played: new Set(trail.initialPotted),
    };
    setAnimating(true);
    if (renderer && cuePoint) renderer.playCueStrike({ angle: shot.angle, power: shot.power, cueX: cuePoint.x, cueY: cuePoint.y, shotId: shotCount });
    sfx.shot();
  }, []);

  function aimFromPointer(clientX: number, clientY: number) {
    const renderer = rendererRef.current;
    const cue = gs?.balls?.find((ball) => ball.id === 0);
    if (!renderer || !cue) return;
    const point = renderer.screenToWorld(clientX, clientY);
    const cuePoint = renderer.poolToWorld({ x: Number(cue.x), y: Number(cue.y) });
    const dx = cuePoint.x - point.x;
    const dy = cuePoint.y - point.y;
    if (Math.hypot(dx, dy) < 3) return;
    const next = { angle: Math.atan2(dy, dx), power: aimRef.current?.power ?? power };
    const room = makeRenderRoom(view, gs?.balls, false);
    setAimLegal(!room || renderer.canShoot(room, next.angle));
    commitAim(next);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    if ((!canControl && !canPlace) || !rendererRef.current) return;
    event.preventDefault();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* capture is best-effort */ }
    dragging.current = { pointerId: event.pointerId, placement: canPlace };
    const point = rendererRef.current.screenToWorld(event.clientX, event.clientY);
    if (canPlace) commitPlacement(point);
    else aimFromPointer(event.clientX, event.clientY);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const activeDrag = dragging.current;
    if (!activeDrag || activeDrag.pointerId !== event.pointerId || !rendererRef.current) return;
    if (activeDrag.placement) commitPlacement(rendererRef.current.screenToWorld(event.clientX, event.clientY));
    else aimFromPointer(event.clientX, event.clientY);
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    const activeDrag = dragging.current;
    if (!activeDrag || activeDrag.pointerId !== event.pointerId) return;
    dragging.current = null;
    if (activeDrag.placement && placementRef.current && rendererRef.current) {
      const point = rendererRef.current.worldToPool(placementRef.current);
      onAct({ type: "place", x: point.x, y: point.y });
      commitPlacement(null);
    }
  }

  function handlePointerCancel(event: React.PointerEvent<HTMLCanvasElement>) {
    if (dragging.current?.pointerId !== event.pointerId) return;
    dragging.current = null;
    if (placementRef.current) commitPlacement(null);
  }

  function changePower(raw: string) {
    const nextPower = Math.max(0.08, Math.min(1, Number(raw) / 100));
    setPower(nextPower);
    const current = aimRef.current;
    commitAim({ angle: current?.angle ?? 0, power: nextPower });
  }

  function cancelCharge() {
    const current = aimRef.current;
    if (!current) return;
    setPower(0.08);
    commitAim({ ...current, power: 0.08 });
  }

  function shoot() {
    const activeAim = aimRef.current;
    const renderer = rendererRef.current;
    const room = makeRenderRoom(view, gs?.balls, false);
    const cue = gs?.balls?.find((ball) => ball.id === 0 && !ball.potted);
    if (!activeAim || !renderer || !room || !cue || !canControl) return;
    if (!renderer.canShoot(room, activeAim.angle)) {
      sfx.invalid();
      return;
    }
    const angleDegrees = (activeAim.angle * 180) / Math.PI;
    const shot = { angle: angleDegrees, power: activeAim.power, spin };
    const trail = buildTrail(gs.balls, shot, gs.config.maxPower);
    commitAim(null);
    onAct({ type: "shoot", ...shot });
    if (trail) beginAnimation(trail, Number(gs.shots ?? 0) + 1, activeAim, cue);
  }

  useEffect(() => {
    latest.current = { view, aim, placement, cueStyle };
  }, [view, aim, placement, cueStyle]);

  useEffect(() => {
    // Automatically lock screen orientation to landscape when 8 Ball Pool opens.
    // The lock API is not in every DOM lib yet, so treat it as optional.
    type LockableOrientation = ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
      unlock?: () => void;
    };
    const orientation = typeof window !== "undefined"
      ? (window.screen?.orientation as LockableOrientation | undefined)
      : undefined;
    if (typeof orientation?.lock === "function") {
      // Browsers only honour this in fullscreen or with an installed PWA on
      // some platforms, so a rejection here is expected and harmless.
      void orientation.lock("landscape").catch(() => {});
    }
    return () => {
      try {
        if (typeof orientation?.unlock === "function") orientation.unlock();
      } catch {
        // Ignore
      }
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: PoolRenderer;
    try {
      renderer = new PoolRenderer(canvas);
    } catch {
      return;
    }
    rendererRef.current = renderer;
    let raf = 0;
    let lastDraw = 0;
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => renderer.resize()) : null;
    observer?.observe(canvas);
    const drawLoop = (timestamp: number) => {
      if (timestamp - lastDraw >= 1000 / 30) {
        renderer.resize();
        const current = latest.current;
        const currentView = current.view;
        const currentState = currentView?.gameState;
        if (currentState) {
          renderer.setCueStyle(current.cueStyle);
          let sourceBalls: Ball[] = currentState.balls ?? [];
          const animation = animationRef.current;
          if (animation) {
            const elapsed = timestamp - animation.start;
            if (elapsed >= animation.dur) {
              animationRef.current = null;
              setAnimating(false);
            } else {
              const index = Math.min(animation.frames.length - 1, Math.floor((elapsed / animation.dur) * (animation.frames.length - 1)));
              const frame = animation.frames[index];
              for (const ball of frame) {
                if (ball.potted && !animation.played.has(ball.id)) {
                  animation.played.add(ball.id);
                  sfx.pocket();
                }
              }
              const byId = new Map(frame.map((ball) => [ball.id, ball]));
              sourceBalls = currentState.balls.map((ball) => {
                const animated = byId.get(Number(ball.id));
                return animated ? { ...ball, x: animated.x, y: animated.y, vx: animated.vx, vy: animated.vy, potted: animated.potted } : ball;
              });
            }
          }
          const renderRoom = makeRenderRoom(currentView, sourceBalls, !!animationRef.current);
          if (renderRoom) {
            const renderPlacement = current.placement;
            renderer.draw(renderRoom, current.aim, renderPlacement);
          }
        }
        lastDraw = timestamp;
      }
      raf = requestAnimationFrame(drawLoop);
    };
    raf = requestAnimationFrame(drawLoop);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      rendererRef.current = null;
    };
  }, [makeRenderRoom]);

  useEffect(() => {
    const currentBalls = gs?.balls;
    if (!gs || !Array.isArray(currentBalls)) return;
    const previous = previousSnapshot.current;
    const nextSnapshot = { shots: Number(gs.shots ?? 0), balls: currentBalls.map((ball) => ({ ...ball })) };
    previousSnapshot.current = nextSnapshot;
    if (
      previous &&
      nextSnapshot.shots === previous.shots + 1 &&
      nextSnapshot.shots > lastAnimatedShots.current &&
      gs.lastShot &&
      !animationRef.current
    ) {
      const shot = {
        angle: Number(gs.lastShot.angle),
        power: Number(gs.lastShot.power),
        spin: Number(gs.lastShot.spin ?? 0),
      };
      const trail = buildTrail(previous.balls, shot, gs.config.maxPower);
      const cue = previous.balls.find((ball) => ball.id === 0);
      if (trail && cue) {
        const aimForCue = { angle: (shot.angle * Math.PI) / 180, power: shot.power };
        beginAnimation(trail, nextSnapshot.shots, aimForCue, cue);
      }
    }
  }, [gs, buildTrail, beginAnimation]);

  useEffect(() => {
    if (!myTurn || finished || inHand) {
      if (aimRef.current) commitAim(null);
      return;
    }
    if (!animating && !aimRef.current) {
      const nextAim = { angle: 0, power };
      commitAim(nextAim);
      const renderer = rendererRef.current;
      const room = gs ? makeRenderRoom(view, gs.balls, false) : null;
      setAimLegal(!renderer || !room || renderer.canShoot(room, nextAim.angle));
    }
  }, [myTurn, finished, inHand, animating, gs, power, commitAim, makeRenderRoom, view]);

  useEffect(() => {
    if (cueStyle in CUE_STYLES) {
      try { window.localStorage.setItem("pool-cue-style", cueStyle); } catch { /* storage may be disabled */ }
    }
  }, [cueStyle]);

  if (!gs) return <p className={styles.loading}>Loading table…</p>;

  const currentSeat = Number(gs.turn ?? 0);
  const currentPlayer = view.players?.find((player) => player.seat === currentSeat);
  const currentTurnName = String(currentPlayer?.name ?? (currentSeat === mySeat ? "You" : "Opponent"));
  const powerValue = Math.round((aim?.power ?? power) * 100);
  const disabledControls = !canControl;
  const cueName = CUE_STYLES[cueStyle as keyof typeof CUE_STYLES]?.label ?? CUE_STYLES.maple.label;

  return (
    <div className={styles.poolGame}>
      <div className={styles.statusRow}>
        <div>
          <span className={styles.eyebrow}>At the table</span>
          <strong>{myTurn ? "Your turn" : finished ? "Match complete" : `${currentTurnName}'s turn`}</strong>
        </div>
        <div className={styles.statusRight}>
          <span className={`${styles.statusDot} ${myTurn && !finished ? styles.statusDotActive : ""}`} />
          <span>{finished ? "Result recorded" : gs.openTable ? "Open table" : "8-ball match"}</span>
          <span className={styles.shotCount}>{Number(gs.shots ?? 0)} shots</span>
        </div>
      </div>

      <div className={styles.playersRow}>
        <PlayerCard
          name={myPlayer?.name ?? "You"}
          avatarKey={myPlayer?.avatarKey}
          userId={myPlayer?.userId}
          group={myGroup}
          open={!!gs.openTable}
          active={myTurn && !finished}
          potted={allPotted.filter((ball) => myGroup === "solid" ? ball.id >= 1 && ball.id <= 7 : myGroup === "stripe" ? ball.id >= 9 : false)}
          remaining={myGroup === "solid" ? gs.remaining?.solid : myGroup === "stripe" ? gs.remaining?.stripe : null}
        />
        <div className={styles.vs}>VS</div>
        <PlayerCard
          name={opponentPlayer?.name ?? (view.isPractice ? "House bot" : "Opponent")}
          avatarKey={opponentPlayer?.avatarKey}
          userId={opponentPlayer?.userId}
          group={opponentGroup}
          open={!!gs.openTable}
          active={!myTurn && !finished}
          potted={allPotted.filter((ball) => opponentGroup === "solid" ? ball.id >= 1 && ball.id <= 7 : opponentGroup === "stripe" ? ball.id >= 9 : false)}
          remaining={opponentGroup === "solid" ? gs.remaining?.solid : opponentGroup === "stripe" ? gs.remaining?.stripe : null}
        />
      </div>

      <div className={styles.tableFrame}>
        <canvas
          ref={canvasRef}
          width={980}
          height={560}
          className={`${styles.canvas} ${canControl || canPlace ? styles.canvasInteractive : ""}`}
          aria-label="8 Ball Pool table. Drag to aim; use the Shoot button to strike."
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onLostPointerCapture={() => { dragging.current = null; }}
          onContextMenu={(event) => event.preventDefault()}
        />
      </div>

      {!finished && (
        <>
          <div className={styles.controlHint} aria-live="polite">
            {inHand
              ? "Foul penalty: drag the cue ball to an open spot, then take your shot."
              : animating
                ? "Shot accepted — watching the balls settle."
                : !myTurn
                  ? "Opponent’s turn — shot controls are locked."
                  : !aim
                    ? "Drag on the table to aim, set power separately, then tap Shoot."
                    : !aimLegal
                      ? "Wrong ball — aim for your group. The red guide shows an illegal first hit."
                      : "Drag across the table to refine your line. Release only ends aiming — it never fires."}
          </div>

          <section className={styles.controls} aria-label="Shot controls">
            <div className={styles.powerControl}>
              <label htmlFor="pool-power-slider">
                <span>Shot power</span>
                <strong>{powerValue}%</strong>
              </label>
              <input
                id="pool-power-slider"
                type="range"
                min={8}
                max={100}
                step={1}
                value={powerValue}
                disabled={disabledControls || inHand || animating}
                onChange={(event) => changePower(event.target.value)}
                aria-label="Shot power, applied to the cue pull-back"
              />
              <div className={styles.powerTrack} aria-hidden><i style={{ width: `${powerValue}%` }} /></div>
              <div className={styles.powerScale}><span>SOFT</span><span>FIRM</span></div>
            </div>

            <div className={styles.secondaryControls}>
              <label className={styles.cueSelect}>
                <span>Cue style</span>
                <select value={cueStyle} onChange={(event) => setCueStyle(event.target.value)} aria-label={`Cue style, ${cueName}`}>
                  {Object.entries(CUE_STYLES).map(([id, style]) => <option key={id} value={id}>{style.label}</option>)}
                </select>
              </label>
              <label className={styles.spinControl}>
                <span>Spin <strong>{spin < -0.2 ? "Draw" : spin > 0.2 ? "Follow" : "Centre"}</strong></span>
                <input
                  type="range"
                  min={-1}
                  max={1}
                  step={0.1}
                  value={spin}
                  disabled={disabledControls || inHand || animating || busy}
                  onChange={(event) => setSpin(Number(event.target.value))}
                  aria-label="Cue ball spin"
                />
              </label>
            </div>

            <div className={styles.shotActions}>
              <button
                type="button"
                className={styles.cancelButton}
                onClick={cancelCharge}
                disabled={disabledControls || inHand || animating || !aim || powerValue <= 8}
              >
                Cancel charge
              </button>
              <button
                type="button"
                className={styles.shootButton}
                onClick={shoot}
                disabled={disabledControls || inHand || animating || !aim || !aimLegal}
              >
                Shoot
              </button>
            </div>
          </section>
        </>
      )}

      {Array.isArray(gs.log) && gs.log.length > 0 && (
        <div className={styles.matchLog}>
          <div className={styles.logHeading}><span>Match log</span><span>{gs.log.length} events</span></div>
          <ul>
            {gs.log.slice(-5).reverse().map((line: string, index: number) => <li key={`${index}-${line}`}>{line}</li>)}
          </ul>
        </div>
      )}

      {me && gs.lastShot && (
        <p className={styles.lastShot}>
          Last shot · {Math.round(gs.lastShot.angle)}° · {Math.round((gs.lastShot.power ?? 0) * 100)}% power
          {gs.lastShot.potted?.length ? ` · pocketed ${gs.lastShot.potted.filter((id: number) => id !== 0).join(", ") || "cue ball"}` : ""}
          {gs.lastShot.foul ? ` · foul: ${gs.lastShot.foul}` : ""}
        </p>
      )}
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
  potted: Ball[];
  remaining: number | null;
}) {
  return (
    <div className={`${styles.playerCard} ${active ? styles.playerCardActive : ""}`}>
      <div className={styles.playerIdentity}>
        <PlayerAvatar avatarKey={avatarKey} userId={userId} label={`${name} avatar`} size={30} />
        <span className={styles.turnIndicator} />
        <strong title={name}>{name}</strong>
      </div>
      <span className={styles.groupBadge}>{open ? "Open table" : group === "solid" ? "Solids" : group === "stripe" ? "Stripes" : "—"}</span>
      <div className={styles.remainingBalls}>
        {potted.slice(0, 7).map((ball) => (
          <span
            key={ball.id}
            className={`${styles.ballToken} ${ball.id >= 9 ? styles.ballTokenStripe : ""}`}
            style={{ "--ball-color": BALL_COLOR[ball.id] } as React.CSSProperties}
            title={`Ball ${ball.id}`}
            aria-label={`Ball ${ball.id}`}
          >
            <span>{ball.id}</span>
          </span>
        ))}
        {remaining !== null && remaining > 0 && <span className={styles.remainingCount}>{remaining} left</span>}
        {remaining === 0 && <span className={styles.remainingCount}>8-ball next</span>}
        {remaining === null && potted.length === 0 && <span className={styles.groupHint}>Groups not assigned</span>}
      </div>
    </div>
  );
}
