"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import {
  animDurationForSteps,
  DEFAULT_SHOT_CLOCK_MS,
  groupOf,
  POCKET_WELLS,
  POCKETS,
  simulate,
  type Ball,
  type CompactBall,
  type Group,
  type PoolEventBanner,
  type PoolState,
  type SimEvent,
} from "@/lib/games/pool";
import {
  BALL_COLORS,
  BALL_RADIUS_PX,
  CUE_STYLES,
  FELT_THEMES,
  PoolRenderer,
  type CueStyleName,
  type FeltThemeName,
  type PoolAim,
  type PoolPoint,
  type RenderBall,
  type RenderRoom,
} from "./PoolRenderer";
import { sfx, unlockSound } from "./sound";
import styles from "./PoolTable.module.css";

type FrameBall = {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  potted: boolean;
};

type Trail = {
  frames: FrameBall[][];
  stepsUsed: number;
  firstHit: number | null;
  potted: number[];
  events: SimEvent[];
  initialPotted: Set<number>;
  dur: number;
};

type ActiveAnim = {
  trail: Trail;
  start: number;
  firedEventIdx: number;
  lastClackAt: number;
  lastCushionAt: number;
  pottedSeen: Set<number>;
  foulAtEnd: boolean;
};

type DropAnim = {
  startedAt: number;
  fromX: number;
  fromY: number;
  pocketX: number;
  pocketY: number;
};

type RollState = {
  rot: number;
  phase: number;
  prevX: number;
  prevY: number;
};

type PoolGameStateView = Pick<
  PoolState,
  "config" | "balls" | "turn" | "groups" | "ballInHand" | "openTable" | "shots" | "log" | "lastShot"
> & {
  pottedOrder?: number[];
  canRepositionCue?: boolean;
  breakDone?: boolean;
  turnSeq?: number;
  shotClockMs?: number;
  settleMsLeft?: number;
  turnMsLeft?: number;
  lastBanner?: PoolEventBanner | null;
  remaining?: { solid: number; stripe: number };
  calledPocket?: { seat: number; pocket: number } | null;
  blackPocket?: number | null;
};

type PoolRoomPlayer = {
  seat: number;
  userId?: number | string;
  name?: string;
  avatarKey?: string | null;
};

type PoolRoomView = {
  gameState?: PoolGameStateView | null;
  state: string;
  yourSeat: number | null;
  players?: PoolRoomPlayer[];
  isPractice?: boolean;
  practiceDifficulty?: string | null;
  entryFee?: number;
};

const CANCEL_THRESHOLD = 0.06;
const CUE_STORAGE_KEY = "pool-cue-style";
const FELT_STORAGE_KEY = "pool-felt-theme";
const SOLIDS = [1, 2, 3, 4, 5, 6, 7];
const STRIPES = [9, 10, 11, 12, 13, 14, 15];

function wrapPi(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function normDeg(rad: number): number {
  const d = ((rad * 180) / Math.PI) % 360;
  return d < 0 ? d + 360 : d;
}

function describeSpin(sx: number, sy: number): string {
  const v = sy > 0.18 ? "Follow" : sy < -0.18 ? "Draw" : "";
  const h = sx > 0.18 ? "Right" : sx < -0.18 ? "Left" : "";
  if (v && h) return `${v} · ${h}`;
  if (v) return v;
  if (h) return `${h} English`;
  return "Center";
}

function defaultAimAngle(balls: Ball[], myGroup: Group | null, breakDone: boolean): number {
  const cue = balls.find((b) => b.id === 0 && !b.potted);
  if (!cue) return 0;
  if (!breakDone) return 0;
  let targets: Ball[];
  if (!myGroup) {
    targets = balls.filter((b) => !b.potted && b.id !== 0 && b.id !== 8);
  } else {
    const own = balls.filter((b) => !b.potted && groupOf(b.id) === myGroup);
    targets = own.length > 0 ? own : balls.filter((b) => !b.potted && b.id === 8);
  }
  if (!targets.length) return 0;
  let nearest = targets[0];
  let bestD = Infinity;
  for (const t of targets) {
    const d = Math.hypot(t.x - cue.x, t.y - cue.y);
    if (d < bestD) {
      bestD = d;
      nearest = t;
    }
  }
  return Math.atan2(nearest.y - cue.y, nearest.x - cue.x);
}

/** Local vertical pixel delta matching landscape DOWN even inside CSS rotate(90deg) CW container. */
function arenaDeltaY(dx: number, dy: number, rotated: boolean): number {
  return rotated ? -dx : dy;
}

export function PoolTable({
  view,
  me,
  onAct,
  busy,
  immersive = false,
  soundOn = true,
  onToggleSound,
  onOpenChat,
  onRequestExit,
  onSetDifficulty,
  onClockExpired,
  unreadChat = 0,
}: {
  view: PoolRoomView;
  me: PoolRoomPlayer | null;
  onAct: (payload: Record<string, number | string | boolean>) => void;
  busy: boolean;
  immersive?: boolean;
  soundOn?: boolean;
  onToggleSound?: () => void;
  onOpenChat?: () => void;
  onRequestExit?: () => void;
  onSetDifficulty?: (difficulty: "easy" | "medium" | "hard") => void;
  onClockExpired?: () => void;
  unreadChat?: number;
}) {
  const gs = view.gameState;
  const arenaRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<PoolRenderer | null>(null);
  const powerSlotRef = useRef<HTMLDivElement | null>(null);
  const spinPadRef = useRef<HTMLDivElement | null>(null);

  // Saved visual preferences (restored after mount to avoid hydration mismatch or clobbering)
  const [cueStyle, setCueStyle] = useState<CueStyleName>("maple");
  const [feltTheme, setFeltTheme] = useState<FeltThemeName>("emerald");
  const prefsHydrated = useRef(false);

  // Viewport / orientation / accessibility state
  const [rotatedPortrait, setRotatedPortrait] = useState(false);
  const [compactHud, setCompactHud] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Aim, spin, placement, power pull-back state
  const [aimAngle, setAimAngle] = useState(0);
  const [aimLegal, setAimLegal] = useState(true);
  const [pullPower, setPullPower] = useState(0);
  const [isPulling, setIsPulling] = useState(false);
  const [kbdPower, setKbdPower] = useState(0);
  const [spinX, setSpinX] = useState(0);
  const [spinY, setSpinY] = useState(0);
  const [spinOpen, setSpinOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [wheelOffset, setWheelOffset] = useState(0);
  const [wheelActive, setWheelActive] = useState(false);
  const [placement, setPlacement] = useState<PoolPoint | null>(null);
  const [placementValid, setPlacementValid] = useState(true);
  const [animating, setAnimating] = useState(false);

  // Tube reveal state (withholds newly potted balls during replay until they actually drop!)
  const [tubeBalls, setTubeBalls] = useState<number[]>(() => gs?.pottedOrder ?? []);
  const [freshTubeIds, setFreshTubeIds] = useState<Set<number>>(new Set());

  // Momentary center-table announcement toast
  const [activeBanner, setActiveBanner] = useState<{
    key: number;
    kind: PoolEventBanner["kind"];
    title: string;
    subtitle?: string;
  } | null>(null);
  const shownBannerSeq = useRef<number>(0);

  // Refs synced for 60fps animation loop & pointer capture handlers
  const aimAngleRef = useRef(0);
  const pullPowerRef = useRef(0);
  const isPullingRef = useRef(false);
  const kbdPowerRef = useRef(0);
  const spinRef = useRef({ x: 0, y: 0 });
  const placementRef = useRef<PoolPoint | null>(null);
  const rotatedRef = useRef(false);
  const animRef = useRef<ActiveAnim | null>(null);
  const dropsRef = useRef<Map<number, DropAnim>>(new Map());
  const rollRef = useRef<Map<number, RollState>>(new Map());
  const prevSnapshotRef = useRef<{ shots: number; balls: Ball[] } | null>(null);
  const lastAnimatedShotRef = useRef<number>(0);
  const pendingTubeTimers = useRef<number[]>([]);
  const lastTurnKeyRef = useRef<string>("");

  const canvasDragRef = useRef<{
    pointerId: number;
    mode: "place" | "aim";
    startWorld: PoolPoint;
    prevAngle: number;
    moved: boolean;
  } | null>(null);

  const wheelDragRef = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
  } | null>(null);

  const powerDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    trackLen: number;
    basePower: number;
  } | null>(null);

  const spinDragRef = useRef<{ pointerId: number } | null>(null);

  const hasSeat = view.yourSeat !== null && view.yourSeat !== undefined;
  const mySeat = hasSeat && Number.isInteger(Number(view.yourSeat)) ? Number(view.yourSeat) : 0;
  const oppSeat = mySeat === 0 ? 1 : 0;
  const isPlaying = view.state === "playing";
  const finished = view.state === "finished";
  const myTurn = hasSeat && isPlaying && gs?.turn === mySeat;
  const inHand = myTurn && !!gs?.ballInHand?.[mySeat];
  const canReposition = myTurn && (inHand || !!gs?.canRepositionCue);
  const canAim = !!gs && myTurn && !busy && !animating;
  const myGroup = (gs?.groups?.[mySeat] ?? null) as Group | null;
  const oppGroup = (gs?.groups?.[oppSeat] ?? null) as Group | null;
  // Called-pocket rule: on the black, a pocket must be called (tapped) before shooting.
  const calledPocket = (gs?.calledPocket ?? null) as { seat: number; pocket: number } | null;
  const onEightMeNow = !!myGroup && !!gs && !gs.balls.some((b) => !b.potted && groupOf(b.id) === myGroup);
  const calledByMe = calledPocket?.seat === mySeat;
  const callPhaseUncalled = canAim && onEightMeNow && !calledByMe;
  const myPlayer = view.players?.find((p) => p.seat === mySeat) ?? me;
  const oppPlayer = view.players?.find((p) => p.seat === oppSeat);
  const shotClockMs = gs?.shotClockMs ?? gs?.config?.shotClockMs ?? DEFAULT_SHOT_CLOCK_MS;
  const turnSeq = gs?.turnSeq ?? gs?.shots ?? 0;

  // Hydrate saved felt theme & cue style asynchronously after mount (no hydration mismatch, no clobber).
  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      try {
        const savedCue = window.localStorage.getItem(CUE_STORAGE_KEY);
        if (savedCue && savedCue in CUE_STYLES) setCueStyle(savedCue as CueStyleName);
        const savedFelt = window.localStorage.getItem(FELT_STORAGE_KEY);
        if (savedFelt && savedFelt in FELT_THEMES) setFeltTheme(savedFelt as FeltThemeName);
      } catch {
        /* storage unavailable */
      }
      prefsHydrated.current = true;
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (!prefsHydrated.current) return;
    try {
      window.localStorage.setItem(CUE_STORAGE_KEY, cueStyle);
    } catch {
      /* ignore */
    }
  }, [cueStyle]);

  useEffect(() => {
    if (!prefsHydrated.current) return;
    try {
      window.localStorage.setItem(FELT_STORAGE_KEY, feltTheme);
    } catch {
      /* ignore */
    }
  }, [feltTheme]);

  // Monitor viewport dimensions for auto-fit rotated landscape on portrait phones + reduced motion.
  useEffect(() => {
    const mqMotion =
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;

    const update = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const shouldRotate = immersive && !finished && vw < vh && vw <= 920;
      const effW = shouldRotate ? vh : vw;
      const effH = shouldRotate ? vw : vh;
      rotatedRef.current = shouldRotate;
      setRotatedPortrait(shouldRotate);
      setCompactHud(!finished && (effH <= 510 || effW <= 760));
      if (mqMotion) setReducedMotion(mqMotion.matches);
    };

    update();
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    mqMotion?.addEventListener?.("change", update);

    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);

    // Best-effort landscape orientation lock (honored in fullscreen / installed PWA).
    type LockableOrientation = ScreenOrientation & {
      lock?: (orientation: string) => Promise<void>;
      unlock?: () => void;
    };
    const orientation = window.screen?.orientation as LockableOrientation | undefined;
    if (immersive && typeof orientation?.lock === "function") {
      void orientation.lock("landscape").catch(() => {});
    }

    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
      mqMotion?.removeEventListener?.("change", update);
      document.removeEventListener("fullscreenchange", onFs);
      try {
        orientation?.unlock?.();
      } catch {
        /* ignore */
      }
    };
  }, [immersive, finished]);

  // Clean up any queued tube drop timers on unmount.
  useEffect(() => {
    const timers = pendingTubeTimers;
    return () => {
      timers.current.forEach((id) => window.clearTimeout(id));
      timers.current = [];
    };
  }, []);

  // ---------------- Smooth 15-second shot clock ----------------
  const [clockMs, setClockMs] = useState<number>(() => gs?.turnMsLeft ?? shotClockMs);
  const clockBaseRef = useRef<{
    token: string;
    left: number;
    settleUntil: number;
    at: number;
    expiredNotified: boolean;
  }>({
    token: "",
    left: shotClockMs,
    settleUntil: 0,
    at: 0,
    expiredNotified: false,
  });
  const lastTickSecRef = useRef<number>(99);

  useEffect(() => {
    if (!gs || !isPlaying || shotClockMs <= 0) {
      clockBaseRef.current.token = "";
      clockBaseRef.current.left = shotClockMs;
      return;
    }
    const token = `${gs.turn}:${turnSeq}:${gs.shots}`;
    const settleMs = Math.max(0, Number(gs.settleMsLeft ?? 0));
    const srvLeft = Math.max(0, Number(gs.turnMsLeft ?? shotClockMs));
    const now = Date.now();
    if (clockBaseRef.current.token !== token) {
      clockBaseRef.current = {
        token,
        left: settleMs > 0 ? shotClockMs : srvLeft,
        settleUntil: now + settleMs,
        at: now,
        expiredNotified: false,
      };
      lastTickSecRef.current = 99;
    } else if (!animating && settleMs === 0) {
      // Gently reconcile only if local timer drifts more than 1.5s behind server truth.
      const projected = Math.max(
        0,
        clockBaseRef.current.left - Math.max(0, now - Math.max(clockBaseRef.current.at, clockBaseRef.current.settleUntil))
      );
      if (Math.abs(projected - srvLeft) > 1500) {
        clockBaseRef.current.left = srvLeft;
        clockBaseRef.current.settleUntil = now;
        clockBaseRef.current.at = now;
      }
    }
  }, [gs, isPlaying, shotClockMs, turnSeq, animating]);

  useEffect(() => {
    if (!isPlaying || shotClockMs <= 0) return;
    const id = window.setInterval(() => {
      const b = clockBaseRef.current;
      const now = Date.now();
      if (animRef.current || now < b.settleUntil) {
        setClockMs(b.left);
        return;
      }
      const startFrom = Math.max(b.at, b.settleUntil);
      const next = Math.max(0, b.left - (now - startFrom));
      setClockMs(next);

      // Subtle low-clock tick on 5, 4, 3, 2, 1 when it is your turn.
      const sec = Math.ceil(next / 1000);
      if (myTurn && sec >= 1 && sec <= 5 && sec < lastTickSecRef.current) {
        lastTickSecRef.current = sec;
        sfx.poolClockTick();
      }
      if (next === 0 && !b.expiredNotified) {
        b.expiredNotified = true;
        onClockExpired?.();
      }
    }, 80);
    return () => window.clearInterval(id);
  }, [isPlaying, shotClockMs, myTurn, onClockExpired]);

  // Keep refs updated
  useEffect(() => {
    spinRef.current = { x: spinX, y: spinY };
  }, [spinX, spinY]);

  const toRenderBall = useCallback(
    (ball: Ball, renderer: PoolRenderer, nowTs: number): RenderBall => {
      const point = renderer.poolToWorld({ x: ball.x, y: ball.y });
      const prevRoll = rollRef.current.get(ball.id);
      let rot = prevRoll?.rot ?? 0;
      let phase = prevRoll?.phase ?? (ball.id * 0.7) % (Math.PI * 2);
      if (prevRoll && !ball.potted) {
        const dx = point.x - prevRoll.prevX;
        const dy = point.y - prevRoll.prevY;
        const dist = Math.hypot(dx, dy);
        if (dist > 0.15) {
          rot = Math.atan2(dy, dx);
          phase += dist / BALL_RADIUS_PX;
        }
      }
      rollRef.current.set(ball.id, { rot, phase, prevX: point.x, prevY: point.y });

      let dropProgress = 0;
      let pocketX: number | null = null;
      let pocketY: number | null = null;
      const drop = dropsRef.current.get(ball.id);
      if (ball.potted && drop) {
        const p = (nowTs - drop.startedAt) / 280;
        if (p < 1) {
          dropProgress = Math.max(0.01, p);
          point.x = drop.fromX;
          point.y = drop.fromY;
          pocketX = drop.pocketX;
          pocketY = drop.pocketY;
        } else {
          dropsRef.current.delete(ball.id);
        }
      }

      return {
        id: ball.id,
        number: ball.id,
        isCue: ball.id === 0,
        type:
          ball.id === 0 ? "cue" : ball.id === 8 ? "eight" : ball.id < 8 ? "solid" : "stripe",
        x: point.x,
        y: point.y,
        vx: ball.vx * 404,
        vy: ball.vy * 404,
        rotation: rot,
        rollPhase: phase,
        radius: BALL_RADIUS_PX,
        pocketed: !!ball.potted,
        dropProgress,
        pocketX,
        pocketY,
      };
    },
    []
  );

  const makeRenderRoom = useCallback(
    (
      sourceView: PoolRoomView,
      sourceBalls: Ball[],
      shotInProgress: boolean,
      nowTs: number
    ): RenderRoom | null => {
      const renderer = rendererRef.current;
      const st = sourceView.gameState;
      if (!renderer || !st) return null;
      const seat =
        sourceView.yourSeat !== null && sourceView.yourSeat !== undefined
          ? Number(sourceView.yourSeat)
          : -1;
      return {
        state: String(sourceView.state ?? "playing"),
        players: [
          { seat: 0, group: st.groups?.[0] ?? null },
          { seat: 1, group: st.groups?.[1] ?? null },
        ],
        match: {
          balls: sourceBalls.map((b) => toRenderBall(b, renderer, nowTs)),
          turnIndex: Number(st.turn ?? 0),
          status: String(sourceView.state ?? "playing"),
          shotInProgress,
          ballInHand: !!st.ballInHand?.[st.turn],
          canRepositionCue: !!st.canRepositionCue,
          isMyTurn: seat === Number(st.turn ?? 0),
        },
      };
    },
    [toRenderBall]
  );

  const checkAimLegality = useCallback(
    (angle: number) => {
      const renderer = rendererRef.current;
      if (!renderer || !gs) return;
      const room = makeRenderRoom(view, gs.balls, false, performance.now());
      if (!room) return;
      setAimLegal(renderer.isAimLegal(room, angle).legal);
    },
    [gs, makeRenderRoom, view]
  );

  const updateAngle = useCallback(
    (nextRad: number) => {
      const wrapped = wrapPi(nextRad);
      aimAngleRef.current = wrapped;
      setAimAngle(wrapped);
      checkAimLegality(wrapped);
    },
    [checkAimLegality]
  );

  const enqueueTubeBall = useCallback((ballId: number) => {
    if (ballId === 0) return;
    const tid = window.setTimeout(() => {
      setTubeBalls((prev) => (prev.includes(ballId) ? prev : [...prev, ballId]));
      setFreshTubeIds((prev) => {
        const next = new Set(prev);
        next.add(ballId);
        return next;
      });
      const clearId = window.setTimeout(() => {
        setFreshTubeIds((prev) => {
          if (!prev.has(ballId)) return prev;
          const next = new Set(prev);
          next.delete(ballId);
          return next;
        });
      }, 650);
      pendingTubeTimers.current.push(clearId);
    }, 180);
    pendingTubeTimers.current.push(tid);
  }, []);

  const buildTrail = useCallback(
    (
      pre: (Ball | CompactBall)[],
      shot: { angle: number; power: number; spinX: number; spinY: number },
      maxPower: number
    ): Trail | null => {
      const balls: Ball[] = pre.map((b) => ({
        id: Number(b.id),
        x: Number(b.x),
        y: Number(b.y),
        vx: 0,
        vy: 0,
        potted: !!b.potted,
      }));
      const frames: FrameBall[][] = [];
      const events: SimEvent[] = [];
      let stepsUsed = 0;
      let firstHit: number | null = null;
      let potted: number[] = [];
      try {
        const res = simulate(
          balls,
          shot,
          maxPower,
          (state) => {
            frames.push(
              state.map((b) => ({
                id: b.id,
                x: b.x,
                y: b.y,
                vx: b.vx,
                vy: b.vy,
                potted: b.potted,
              }))
            );
          },
          (ev) => events.push(ev)
        );
        stepsUsed = res.stepsUsed;
        firstHit = res.firstHit;
        potted = res.potted;
      } catch {
        return null;
      }
      if (frames.length < 2) return null;
      return {
        frames,
        stepsUsed,
        firstHit,
        potted,
        events,
        initialPotted: new Set(pre.filter((b) => b.potted).map((b) => Number(b.id))),
        dur: animDurationForSteps(stepsUsed),
      };
    },
    []
  );

  const beginAnimation = useCallback(
    (
      trail: Trail,
      shotCount: number,
      shot: { angleRad: number; power: number; spinX: number },
      cueBall: { x: number; y: number },
      foulAtEnd: boolean
    ) => {
      const renderer = rendererRef.current;
      const cuePt = renderer?.poolToWorld({ x: cueBall.x, y: cueBall.y });
      lastAnimatedShotRef.current = shotCount;
      animRef.current = {
        trail,
        start: performance.now() + 90, // tiny lead-in so cue tip physically strikes ball first!
        firedEventIdx: 0,
        lastClackAt: 0,
        lastCushionAt: 0,
        pottedSeen: new Set(trail.initialPotted),
        foulAtEnd,
      };
      setAnimating(true);
      setSpinOpen(false);
      if (renderer && cuePt) {
        renderer.playCueStrike({
          angle: shot.angleRad,
          power: shot.power,
          spinX: shot.spinX,
          cueX: cuePt.x,
          cueY: cuePt.y,
          shotId: shotCount,
        });
      }
      window.setTimeout(() => sfx.poolCueHit(shot.power), 70);
    },
    []
  );

  // Sync transparent potted-ball tube strictly with authoritative `pottedOrder` whenever idle
  // (handles reconnects, refreshes, and 8-ball re-spots on break!).
  const serverPottedOrder = useMemo(() => {
    if (!gs) return [];
    if (Array.isArray(gs.pottedOrder)) return gs.pottedOrder.filter((id) => id !== 0);
    return (gs.balls ?? []).filter((b) => b.potted && b.id !== 0).map((b) => b.id);
  }, [gs]);

  useEffect(() => {
    if (animating || animRef.current) return;
    setTubeBalls(serverPottedOrder);
  }, [animating, serverPottedOrder]);

  // Detect opponent/bot shots from server snapshots and replay using exact `preBalls`!
  useEffect(() => {
    const currentBalls = gs?.balls;
    if (!gs || !Array.isArray(currentBalls)) return;
    const prev = prevSnapshotRef.current;
    const nextShots = Number(gs.shots ?? 0);
    prevSnapshotRef.current = {
      shots: nextShots,
      balls: currentBalls.map((b) => ({ ...b })),
    };

    if (
      nextShots > lastAnimatedShotRef.current &&
      gs.lastShot &&
      !animRef.current &&
      (prev !== null || Array.isArray(gs.lastShot.preBalls))
    ) {
      // Avoid replaying an ancient shot on initial page load unless prev exists.
      if (prev === null) {
        lastAnimatedShotRef.current = nextShots;
        return;
      }
      const preSource: (Ball | CompactBall)[] =
        Array.isArray(gs.lastShot.preBalls) && gs.lastShot.preBalls.length === 16
          ? gs.lastShot.preBalls
          : prev.balls;
      const cue = preSource.find((b) => Number(b.id) === 0);
      const angleDeg = Number(gs.lastShot.angle);
      const power = Number(gs.lastShot.power);
      const sx = Number(gs.lastShot.spinX ?? 0);
      const sy = Number(gs.lastShot.spinY ?? gs.lastShot.spin ?? 0);
      const trail = buildTrail(
        preSource,
        { angle: angleDeg, power, spinX: sx, spinY: sy },
        gs.config?.maxPower ?? 1
      );
      if (trail && cue) {
        beginAnimation(
          trail,
          nextShots,
          { angleRad: (angleDeg * Math.PI) / 180, power, spinX: sx },
          cue,
          !!gs.lastShot.foul
        );
      } else {
        lastAnimatedShotRef.current = nextShots;
      }
    }
  }, [gs, buildTrail, beginAnimation]);

  // Smart auto-aim whenever it becomes your turn (after balls settle).
  useEffect(() => {
    if (!gs || !myTurn || finished || animating) return;
    const turnKey = `${gs.shots}:${gs.turn}:${!!gs.breakDone}`;
    if (lastTurnKeyRef.current !== turnKey) {
      lastTurnKeyRef.current = turnKey;
      const angle = defaultAimAngle(gs.balls, myGroup, !!gs.breakDone);
      updateAngle(angle);
    } else {
      checkAimLegality(aimAngleRef.current);
    }
  }, [gs, myTurn, finished, animating, myGroup, updateAngle, checkAimLegality]);

  // Reset pointer/power refs when turn ends (displayed power derives from canAim).
  useEffect(() => {
    if (!canAim) {
      isPullingRef.current = false;
      pullPowerRef.current = 0;
      kbdPowerRef.current = 0;
      powerDragRef.current = null;
      wheelDragRef.current = null;
      const id = window.requestAnimationFrame(() => {
        setIsPulling(false);
        setPullPower(0);
        setKbdPower(0);
        setWheelActive(false);
      });
      return () => window.cancelAnimationFrame(id);
    }
  }, [canAim]);

  // Show momentary center-table announcement toast AFTER animation settles!
  useEffect(() => {
    if (!gs?.lastBanner || animating || finished) return;
    const b = gs.lastBanner;
    if (b.seq <= shownBannerSeq.current) return;
    shownBannerSeq.current = b.seq;

    let title = b.title;
    let subtitle = b.subtitle;
    if (b.kind === "assign" && hasSeat) {
      const assigned = gs.groups?.[mySeat];
      if (assigned === "solid") {
        title = "You are Solids!";
        subtitle = "Balls 1–7, then the 8-ball";
      } else if (assigned === "stripe") {
        title = "You are Stripes!";
        subtitle = "Balls 9–15, then the 8-ball";
      }
    } else if (b.kind === "turn" && hasSeat) {
      title = b.seat === mySeat ? "Your Turn" : `${oppPlayer?.name ?? "Opponent"}'s Turn`;
      subtitle = undefined;
    } else if (b.kind === "break" && hasSeat) {
      title = b.seat === mySeat ? "Your Break!" : `${oppPlayer?.name ?? "Opponent"} Breaks`;
      subtitle = "15s shot clock · Pull right meter to shoot";
    } else if (b.kind === "timeout" && hasSeat) {
      title = "Time Up!";
      subtitle = b.seat === mySeat ? "You have ball in hand" : "Opponent gets ball in hand";
      sfx.poolFoul();
    } else if ((b.kind === "foul" || b.kind === "scratch") && hasSeat) {
      subtitle =
        b.seat === mySeat
          ? "You have ball in hand"
          : `${oppPlayer?.name ?? "Opponent"} gets ball in hand`;
    }

    setActiveBanner({ key: b.seq, kind: b.kind, title, subtitle });
    const t = window.setTimeout(() => {
      setActiveBanner((cur) => (cur?.key === b.seq ? null : cur));
    }, 2000);
    return () => window.clearTimeout(t);
  }, [gs?.lastBanner, gs?.groups, animating, finished, hasSeat, mySeat, oppPlayer?.name]);

  // Keep latest view state in a ref for the render loop.
  const latestRef = useRef({
    view,
    cueStyle,
    feltTheme,
    reducedMotion,
    canAim,
  });
  useEffect(() => {
    latestRef.current = { view, cueStyle, feltTheme, reducedMotion, canAim };
  }, [view, cueStyle, feltTheme, reducedMotion, canAim]);

  // ---------------- Main Canvas Render Loop (60fps during shots, ~30fps idle) ----------------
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

    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => renderer.resize()) : null;
    observer?.observe(canvas);

    let raf = 0;
    let lastDraw = 0;

    const tick = (nowTs: number) => {
      const anim = animRef.current;
      const activeMotion = !!anim || isPullingRef.current || !!placementRef.current || dropsRef.current.size > 0;
      const minInterval = activeMotion ? 14 : 32;

      if (nowTs - lastDraw >= minInterval) {
        renderer.resize();
        const cur = latestRef.current;
        const st = cur.view?.gameState;
        if (st) {
          renderer.setCueStyle(cur.cueStyle);
          renderer.setFeltTheme(cur.feltTheme);
          renderer.setReducedMotion(cur.reducedMotion);

          let drawBalls: Ball[] = st.balls ?? [];
          if (anim) {
            const elapsed = nowTs - anim.start;
            if (elapsed < 0) {
              // Cue thrust lead-in: keep pre-shot frame still while cue accelerates into white ball.
              drawBalls = anim.trail.frames[0];
            } else if (elapsed >= anim.trail.dur) {
              // Flush any remaining pocket events cleanly.
              while (anim.firedEventIdx < anim.trail.events.length) {
                const ev = anim.trail.events[anim.firedEventIdx++];
                if (ev.kind === "pocket" && !anim.pottedSeen.has(ev.ballId)) {
                  anim.pottedSeen.add(ev.ballId);
                  sfx.poolPocket();
                  if (ev.ballId !== 0) enqueueTubeBall(ev.ballId);
                }
              }
              const wasFoul = anim.foulAtEnd;
              animRef.current = null;
              setAnimating(false);
              if (wasFoul) sfx.poolFoul();
            } else {
              const frac = elapsed / anim.trail.dur;
              const frameCount = anim.trail.frames.length;
              const rawIdx = frac * (frameCount - 1);
              const idx0 = Math.min(frameCount - 1, Math.floor(rawIdx));
              const idx1 = Math.min(frameCount - 1, idx0 + 1);
              const alpha = rawIdx - idx0;
              const f0 = anim.trail.frames[idx0];
              const f1 = anim.trail.frames[idx1];

              // Fire deterministic frame-accurate SFX & impact sparks up to current simulation step.
              const simStepNow = frac * anim.trail.stepsUsed;
              while (
                anim.firedEventIdx < anim.trail.events.length &&
                anim.trail.events[anim.firedEventIdx].step <= simStepNow
              ) {
                const ev = anim.trail.events[anim.firedEventIdx++];
                const wp = renderer.poolToWorld({ x: ev.x, y: ev.y });
                if (ev.kind === "ball") {
                  if (nowTs - anim.lastClackAt >= 18) {
                    anim.lastClackAt = nowTs;
                    sfx.poolClack(ev.intensity);
                  }
                  if (ev.intensity > 0.22) renderer.addImpact(wp.x, wp.y, ev.intensity);
                } else if (ev.kind === "cushion") {
                  if (nowTs - anim.lastCushionAt >= 32) {
                    anim.lastCushionAt = nowTs;
                    sfx.poolCushion(ev.intensity);
                  }
                  if (ev.intensity > 0.18) renderer.addImpact(wp.x, wp.y, ev.intensity * 0.55);
                } else if (ev.kind === "pocket" && !anim.pottedSeen.has(ev.ballId)) {
                  anim.pottedSeen.add(ev.ballId);
                  sfx.poolPocket();
                  const well = POCKET_WELLS[ev.pocketIndex ?? 0] ?? POCKET_WELLS[0];
                  const pWorld = renderer.poolToWorld(well);
                  const entryBall = f0.find((b) => b.id === ev.ballId);
                  const fromWorld = entryBall
                    ? renderer.poolToWorld({ x: entryBall.x, y: entryBall.y })
                    : pWorld;
                  dropsRef.current.set(ev.ballId, {
                    startedAt: nowTs,
                    fromX: fromWorld.x,
                    fromY: fromWorld.y,
                    pocketX: pWorld.x,
                    pocketY: pWorld.y,
                  });
                  renderer.addPocket(pWorld.x, pWorld.y);
                  if (ev.ballId !== 0) enqueueTubeBall(ev.ballId);
                }
              }

              // Linearly interpolate between adjacent recorded frames for silk-smooth 60fps rolling.
              drawBalls = f0.map((b0, i) => {
                const b1 = f1[i] ?? b0;
                if (b0.potted || b1.potted) {
                  return b1.potted ? b1 : b0;
                }
                return {
                  id: b0.id,
                  x: b0.x + (b1.x - b0.x) * alpha,
                  y: b0.y + (b1.y - b0.y) * alpha,
                  vx: b0.vx,
                  vy: b0.vy,
                  potted: false,
                };
              });
            }
          }

          const renderRoom = makeRenderRoom(cur.view, drawBalls, !!animRef.current, nowTs);
          if (renderRoom) {
            const activePower = isPullingRef.current
              ? pullPowerRef.current
              : kbdPowerRef.current;
            const aimPayload: PoolAim | null =
              cur.canAim && !animRef.current
                ? {
                    angle: aimAngleRef.current,
                    power: activePower,
                    spinX: spinRef.current.x,
                    spinY: spinRef.current.y,
                    pulling: isPullingRef.current || kbdPowerRef.current > 0,
                  }
                : null;
            const cp = (st as any).calledPocket as { seat: number; pocket: number } | null;
            const seatNow = Number((cur.view as any)?.yourSeat ?? 0);
            const grpNow = st.groups?.[seatNow];
            const onEightNow = !!grpNow && !(st.balls ?? []).some((b: any) => !b.potted && groupOf(b.id) === grpNow);
            const pocketFx = {
              invite: !!cur.canAim && onEightNow && cp?.seat !== seatNow,
              called: cp ? cp.pocket : null,
              verdict: (cur.view?.state === "finished" && st.blackPocket != null && cp && st.blackPocket === cp.pocket
                ? "won"
                : cur.view?.state === "finished" && st.blackPocket != null
                  ? "lost"
                  : null) as "won" | "lost" | null,
            };
            renderer.draw(renderRoom, aimPayload, placementRef.current, pocketFx);
          }
        }
        lastDraw = nowTs;
      }
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      observer?.disconnect();
      rendererRef.current = null;
    };
  }, [makeRenderRoom, enqueueTubeBall]);

  // ---------------- Fire Shot (called on Power Meter release or keyboard Enter/Space) ----------------
  const fireShot = useCallback(
    (rawPower: number) => {
      const power = Math.max(CANCEL_THRESHOLD, Math.min(1, rawPower));
      if (!gs || !canAim || power < CANCEL_THRESHOLD) return;
      if (onEightMeNow && !calledByMe) { sfx.invalid(); return; }
      const cue = gs.balls.find((b) => b.id === 0 && !b.potted);
      if (!cue) return;

      unlockSound();
      const angleRad = aimAngleRef.current;
      const angleDeg = (angleRad * 180) / Math.PI;
      const sx = Math.round(spinRef.current.x * 100) / 100;
      const sy = Math.round(spinRef.current.y * 100) / 100;

      const trail = buildTrail(
        gs.balls,
        { angle: angleDeg, power, spinX: sx, spinY: sy },
        gs.config?.maxPower ?? 1
      );

      // Derive foul end-tone directly from the single replay simulation pass.
      let localFoul = false;
      if (trail) {
        const ownCleared =
          myGroup !== null &&
          !gs.balls.some((b) => !b.potted && groupOf(b.id) === myGroup);
        if (
          trail.firstHit === null ||
          trail.potted.includes(0) ||
          (gs.openTable && trail.firstHit === 8) ||
          (myGroup && ownCleared && trail.firstHit !== 8) ||
          (myGroup && !ownCleared && groupOf(trail.firstHit) !== myGroup)
        ) {
          localFoul = true;
        }
      }

      const payload: Record<string, number | string | boolean> = {
        type: "shoot",
        angle: angleDeg,
        power,
        spin: sy,
        spinX: sx,
        spinY: sy,
      };
      if (inHand) payload.confirmSpot = true;

      // Reset cue spin to center after every strike (standard 8 Ball Pool behavior).
      setSpinX(0);
      setSpinY(0);
      spinRef.current = { x: 0, y: 0 };
      setKbdPower(0);
      kbdPowerRef.current = 0;

      onAct(payload);
      if (trail) {
        beginAnimation(
          trail,
          Number(gs.shots ?? 0) + 1,
          { angleRad, power, spinX: sx },
          cue,
          localFoul
        );
      }
    },
    [gs, canAim, inHand, myGroup, onEightMeNow, calledByMe, buildTrail, onAct, beginAnimation]
  );

  // ---------------- Global Escape & Keyboard Aiming ----------------
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (e.key === "Escape") {
        if (isPullingRef.current || kbdPowerRef.current > 0) {
          e.preventDefault();
          isPullingRef.current = false;
          pullPowerRef.current = 0;
          kbdPowerRef.current = 0;
          powerDragRef.current = null;
          setIsPulling(false);
          setPullPower(0);
          setKbdPower(0);
        } else if (spinOpen) {
          setSpinOpen(false);
        } else if (menuOpen) {
          setMenuOpen(false);
        }
        return;
      }
      if (!canAim || menuOpen) return;
      const stepDeg = e.shiftKey ? 2 : 0.25;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        updateAngle(aimAngleRef.current - (stepDeg * Math.PI) / 180);
        setWheelOffset((v) => v - (e.shiftKey ? 8 : 2));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        updateAngle(aimAngleRef.current + (stepDeg * Math.PI) / 180);
        setWheelOffset((v) => v + (e.shiftKey ? 8 : 2));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canAim, spinOpen, menuOpen, updateAngle]);

  // ---------------- Canvas Pointer Handlers (Aim + Ball-in-Hand) ----------------
  function handleCanvasDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const renderer = rendererRef.current;
    if (!canAim || !renderer || !gs) return;
    unlockSound();
    if (spinOpen) setSpinOpen(false);
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* best effort */
    }
    const world = renderer.screenToWorld(e.clientX, e.clientY, rotatedRef.current);
    const cue = gs.balls.find((b) => b.id === 0);
    if (!cue) return;
    const cueWorld = renderer.poolToWorld({ x: cue.x, y: cue.y });
    const distToCue = Math.hypot(world.x - cueWorld.x, world.y - cueWorld.y);

    // Called pocket: on the black, tapping a pocket calls it instead of aiming.
    if (onEightMeNow && myTurn) {
      const poolPt = renderer.worldToPool(world);
      let best = -1;
      let bd = Infinity;
      POCKETS.forEach((p, i) => {
        const d = Math.hypot(p[0] - poolPt.x, p[1] - poolPt.y);
        if (d < bd) { bd = d; best = i; }
      });
      if (best >= 0 && bd < 0.17) {
        sfx.select();
        onAct({ type: "call-pocket", pocket: best });
        return;
      }
    }

    // Dragging the cue ball when player has ball-in-hand (or is adjusting before striking).
    if (canReposition && (distToCue <= BALL_RADIUS_PX * 3.1 || (inHand && distToCue <= 56))) {
      canvasDragRef.current = {
        pointerId: e.pointerId,
        mode: "place",
        startWorld: world,
        prevAngle: 0,
        moved: false,
      };
      const room = makeRenderRoom(view, gs.balls, false, performance.now());
      const valid = !!room && renderer.canPlaceCueBall(room, world);
      placementRef.current = world;
      setPlacement(world);
      setPlacementValid(valid);
      return;
    }

    canvasDragRef.current = {
      pointerId: e.pointerId,
      mode: "aim",
      startWorld: world,
      prevAngle: Math.atan2(world.y - cueWorld.y, world.x - cueWorld.x),
      moved: false,
    };
  }

  function handleCanvasMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const drag = canvasDragRef.current;
    const renderer = rendererRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !renderer || !gs) return;
    const world = renderer.screenToWorld(e.clientX, e.clientY, rotatedRef.current);
    if (Math.hypot(world.x - drag.startWorld.x, world.y - drag.startWorld.y) > 4) {
      drag.moved = true;
    }

    if (drag.mode === "place") {
      const room = makeRenderRoom(view, gs.balls, false, performance.now());
      const valid = !!room && renderer.canPlaceCueBall(room, world);
      placementRef.current = world;
      setPlacement(world);
      setPlacementValid(valid);
      return;
    }

    const cue = gs.balls.find((b) => b.id === 0 && !b.potted);
    if (!cue) return;
    const cueWorld = renderer.poolToWorld({ x: cue.x, y: cue.y });
    const distCue = Math.hypot(world.x - cueWorld.x, world.y - cueWorld.y);
    if (distCue < 10) return;
    const nextPtrAngle = Math.atan2(world.y - cueWorld.y, world.x - cueWorld.x);
    const delta = wrapPi(nextPtrAngle - drag.prevAngle);
    drag.prevAngle = nextPtrAngle;
    // Damp near the cue ball: small pointer moves there used to swing aim wildly.
    const damp = Math.min(1, Math.max(0.18, distCue / 260));
    updateAngle(aimAngleRef.current + delta * damp);
    setWheelOffset((v) => v + delta * damp * 180);
  }

  function handleCanvasUp(e: React.PointerEvent<HTMLCanvasElement>) {
    const drag = canvasDragRef.current;
    const renderer = rendererRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    canvasDragRef.current = null;

    if (drag.mode === "place" && renderer && gs) {
      const pt = placementRef.current;
      placementRef.current = null;
      setPlacement(null);
      if (pt) {
        const room = makeRenderRoom(view, gs.balls, false, performance.now());
        if (room && renderer.canPlaceCueBall(room, pt)) {
          const poolPt = renderer.worldToPool(pt);
          sfx.tap();
          onAct({ type: "place", x: poolPt.x, y: poolPt.y });
        } else {
          sfx.invalid();
        }
      }
      return;
    }

    // Single crisp tap (without dragging) aims straight toward the tapped ball/spot!
    if (!drag.moved && renderer && gs) {
      const cue = gs.balls.find((b) => b.id === 0 && !b.potted);
      if (!cue) return;
      const cueWorld = renderer.poolToWorld({ x: cue.x, y: cue.y });
      const dx = drag.startWorld.x - cueWorld.x;
      const dy = drag.startWorld.y - cueWorld.y;
      if (Math.hypot(dx, dy) > 12) {
        updateAngle(Math.atan2(dy, dx));
      }
    }
  }

  function handleCanvasCancel(e: React.PointerEvent<HTMLCanvasElement>) {
    if (canvasDragRef.current?.pointerId !== e.pointerId) return;
    canvasDragRef.current = null;
    placementRef.current = null;
    setPlacement(null);
  }

  // ---------------- Left Fine-Aiming Wheel Handlers ----------------
  function handleWheelDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!canAim) return;
    unlockSound();
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    wheelDragRef.current = { pointerId: e.pointerId, lastX: e.clientX, lastY: e.clientY };
    setWheelActive(true);
  }

  function handleWheelMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = wheelDragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const dy = arenaDeltaY(e.clientX - d.lastX, e.clientY - d.lastY, rotatedRef.current);
    d.lastX = e.clientX;
    d.lastY = e.clientY;
    // Fine precision: ~0.06 degrees per CSS pixel dragged (gentle + precise).
    updateAngle(aimAngleRef.current + dy * 0.0011);
    setWheelOffset((v) => (v + dy * 0.48) % 240);
  }

  function handleWheelEnd(e: React.PointerEvent<HTMLDivElement>) {
    if (wheelDragRef.current?.pointerId !== e.pointerId) return;
    wheelDragRef.current = null;
    setWheelActive(false);
  }

  function handleWheelScroll(e: React.WheelEvent<HTMLDivElement>) {
    if (!canAim) return;
    e.preventDefault();
    const dir = e.deltaY > 0 ? 1 : -1;
    updateAngle(aimAngleRef.current + (dir * 0.18 * Math.PI) / 180);
    setWheelOffset((v) => (v + dir * 2) % 240);
  }

  function handleWheelKey(e: React.KeyboardEvent<HTMLDivElement>) {
    if (!canAim) return;
    const step = e.shiftKey ? 4 : 0.45;
    if (e.key === "ArrowUp") {
      e.preventDefault();
      updateAngle(aimAngleRef.current - (step * Math.PI) / 180);
      setWheelOffset((v) => (v - 6) % 240);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      updateAngle(aimAngleRef.current + (step * Math.PI) / 180);
      setWheelOffset((v) => (v + 6) % 240);
    }
  }

  function nudgeAim(deg: number) {
    if (!canAim) return;
    unlockSound();
    updateAngle(aimAngleRef.current + (deg * Math.PI) / 180);
    setWheelOffset((v) => (v + deg * 6) % 240);
  }

  // ---------------- Right Pull-Back Power Meter (release to shoot!) ----------------
  function handlePowerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!canAim || callPhaseUncalled) {
      if (callPhaseUncalled) sfx.invalid();
      return;
    }
    unlockSound();
    if (spinOpen) setSpinOpen(false);
    e.preventDefault();
    const slot = powerSlotRef.current;
    if (!slot) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const trackLen = Math.max(85, slot.clientHeight * 0.78);
    powerDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      trackLen,
      basePower: 0,
    };
    isPullingRef.current = true;
    pullPowerRef.current = 0;
    setIsPulling(true);
    setPullPower(0);
  }

  function handlePowerMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = powerDragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    const pulledPx = arenaDeltaY(e.clientX - d.startX, e.clientY - d.startY, rotatedRef.current);
    const next = Math.max(0, Math.min(1, d.basePower + pulledPx / d.trackLen));
    pullPowerRef.current = next;
    setPullPower(next);
  }

  function handlePowerUp(e: React.PointerEvent<HTMLDivElement>) {
    const d = powerDragRef.current;
    if (!d || d.pointerId !== e.pointerId) return;
    powerDragRef.current = null;
    const powerToFire = pullPowerRef.current;
    isPullingRef.current = false;
    pullPowerRef.current = 0;
    setIsPulling(false);
    setPullPower(0);
    if (powerToFire >= CANCEL_THRESHOLD) {
      fireShot(powerToFire);
    }
  }

  function handlePowerCancel(e: React.PointerEvent<HTMLDivElement>) {
    if (powerDragRef.current?.pointerId !== e.pointerId) return;
    powerDragRef.current = null;
    isPullingRef.current = false;
    pullPowerRef.current = 0;
    setIsPulling(false);
    setPullPower(0);
  }

  function handlePowerKey(e: React.KeyboardEvent<HTMLDivElement>) {
    if (!canAim || callPhaseUncalled) return;
    if (e.key === "ArrowDown" || e.key === "+") {
      e.preventDefault();
      const next = Math.min(1, Math.round((kbdPowerRef.current + 0.08) * 100) / 100);
      kbdPowerRef.current = next;
      setKbdPower(next);
    } else if (e.key === "ArrowUp" || e.key === "-") {
      e.preventDefault();
      const next = Math.max(0, Math.round((kbdPowerRef.current - 0.08) * 100) / 100);
      kbdPowerRef.current = next;
      setKbdPower(next);
    } else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      const p = kbdPowerRef.current >= CANCEL_THRESHOLD ? kbdPowerRef.current : 0.48;
      fireShot(p);
    }
  }

  // ---------------- 2D Cue-Ball Spin Pad Handlers ----------------
  function applySpinFromPointer(clientX: number, clientY: number) {
    const pad = spinPadRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const relX = rect.width > 0 ? (clientX - rect.left) / rect.width : 0.5;
    const relY = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
    const u = rotatedRef.current ? relY : relX;
    const v = rotatedRef.current ? 1 - relX : relY;
    let nx = (u - 0.5) * 2.35;
    let ny = (0.5 - v) * 2.35; // +1 = top (follow), -1 = bottom (draw)
    const mag = Math.hypot(nx, ny);
    if (mag > 1) {
      nx /= mag;
      ny /= mag;
    }
    // Gentle center snap so hitting dead center feels effortless.
    if (Math.hypot(nx, ny) < 0.09) {
      nx = 0;
      ny = 0;
    }
    setSpinX(nx);
    setSpinY(ny);
    spinRef.current = { x: nx, y: ny };
  }

  function handleSpinDown(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    spinDragRef.current = { pointerId: e.pointerId };
    applySpinFromPointer(e.clientX, e.clientY);
  }

  function handleSpinMove(e: React.PointerEvent<HTMLDivElement>) {
    if (spinDragRef.current?.pointerId !== e.pointerId) return;
    applySpinFromPointer(e.clientX, e.clientY);
  }

  function handleSpinUp(e: React.PointerEvent<HTMLDivElement>) {
    if (spinDragRef.current?.pointerId !== e.pointerId) return;
    spinDragRef.current = null;
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await (arenaRef.current ?? document.documentElement).requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      /* unsupported browser */
    }
  }

  if (!gs) return <p className={styles.loading}>Loading table…</p>;

  const theme = FELT_THEMES[feltTheme];
  const cueMeta = CUE_STYLES[cueStyle];
  const displayedPower = isPulling ? pullPower : kbdPower;
  const powerPct = Math.round(displayedPower * 100);
  const inCancelZone = isPulling && pullPower < CANCEL_THRESHOLD;
  const clockFrac = shotClockMs > 0 ? Math.max(0, Math.min(1, clockMs / shotClockMs)) : 1;
  const clockSec = Math.ceil(clockMs / 1000);
  const myClockActive = isPlaying && !finished && gs.turn === mySeat;
  const oppClockActive = isPlaying && !finished && gs.turn === oppSeat;

  // Remaining group balls shown in the 7 top-bar circular sockets under each player's name.
  const pottedSet = new Set(tubeBalls);
  const myRemainingIds =
    myGroup === "solid"
      ? SOLIDS.filter((id) => !pottedSet.has(id))
      : myGroup === "stripe"
        ? STRIPES.filter((id) => !pottedSet.has(id))
        : [];
  const oppRemainingIds =
    oppGroup === "solid"
      ? SOLIDS.filter((id) => !pottedSet.has(id))
      : oppGroup === "stripe"
        ? STRIPES.filter((id) => !pottedSet.has(id))
        : [];
  const myOnEight = myGroup !== null && myRemainingIds.length === 0 && !pottedSet.has(8);
  const oppOnEight = oppGroup !== null && oppRemainingIds.length === 0 && !pottedSet.has(8);

  const hasSpin = Math.abs(spinX) > 0.05 || Math.abs(spinY) > 0.05;
  const angleDegText = `${normDeg(aimAngle).toFixed(1)}°`;

  // Contextual single-line status message
  let statusText = "";
  let statusKind: "default" | "warn" | "hand" = "default";
  if (!finished) {
    if (animating) {
      statusText = "Balls in motion…";
    } else if (!hasSeat) {
      statusText = `Spectating · ${gs.turn === 0 ? myPlayer?.name ?? "Seat 1" : oppPlayer?.name ?? "Seat 2"}'s shot`;
    } else if (!myTurn) {
      statusText = `${oppPlayer?.name ?? (view.isPractice ? "Practice Bot" : "Opponent")} is aiming…`;
    } else if (placement) {
      statusText = placementValid ? "Release to place the cue ball" : "Spot blocked — drag to open cloth";
      statusKind = placementValid ? "hand" : "warn";
    } else if (myOnEight && !calledByMe) {
      statusText = "Call your pocket — tap the pocket for the black ball";
      statusKind = "warn";
    } else if (inHand) {
      statusText = "Ball in hand — drag the cue ball, or pull meter to shoot";
      statusKind = "hand";
    } else if (isPulling) {
      statusText = inCancelZone
        ? "Release here to cancel shot"
        : `Release to shoot · ${powerPct}% power`;
      statusKind = inCancelZone ? "warn" : "default";
    } else if (!aimLegal) {
      statusText = myOnEight
        ? "Wrong ball — aim for the 8-ball (foul if hit first)"
        : myGroup
          ? `Wrong ball — aim for your ${myGroup}s (foul if hit first)`
          : "Cannot hit the 8-ball first on an open table";
      statusKind = "warn";
    } else if (kbdPower > 0) {
      statusText = `Charged ${powerPct}% · Press Enter/Space to shoot or Esc to cancel`;
    }
  }

  const arenaStyle = {
    "--pool-bg-inner": theme.bgInner,
    "--pool-bg-outer": theme.bgOuter,
  } as React.CSSProperties;

  const miniCueVars = {
    "--cue-tip": cueMeta.tip,
    "--cue-shaft-edge": cueMeta.shaft[0],
    "--cue-shaft-mid": cueMeta.shaft[1],
    "--cue-accent": cueMeta.accent,
    "--cue-butt-edge": cueMeta.butt[0],
    "--cue-butt-mid": cueMeta.butt[1],
  } as React.CSSProperties;

  const entryFee = Number(view.entryFee ?? 0);

  return (
    <div
      className={`${styles.poolOuter} ${finished ? styles.poolOuterFinished : ""}`}
      style={arenaStyle}
    >
      <div
        ref={arenaRef}
        className={`${styles.poolArena} ${rotatedPortrait ? styles.poolArenaRotated : ""} ${compactHud ? styles.poolArenaCompact : ""} ${finished ? styles.poolArenaFinished : ""}`}
        data-rotated={rotatedPortrait ? "true" : "false"}
      >
        {/* ---- TOP BROADCAST HUD BAR ---- */}
        <header className={styles.topHud}>
          <div className={styles.hudActionsLeft}>
            <button
              type="button"
              className={`${styles.hudIconBtn} ${styles.hudIconBtnPrimary}`}
              onClick={() => setMenuOpen(true)}
              aria-label="Open table menu (felt theme, cues, sound, match log, resign)"
              title="Table menu"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
                <path d="M4 7h16M4 12h16M4 17h16" />
              </svg>
            </button>
          </div>

          {/* Left Player (You / Seat 0) */}
          <div className={`${styles.playerBlock} ${myClockActive ? styles.playerBlockActive : ""}`}>
            <div className={styles.playerMeta}>
              <div className={styles.playerNameRow}>
                <span className={styles.playerName} title={myPlayer?.name ?? "You"}>
                  {myPlayer?.name ?? "You"}
                </span>
                <span className={`${styles.groupPill} ${myOnEight ? styles.groupPillEight : ""}`}>
                  {myOnEight
                    ? "8-Ball"
                    : myGroup === "solid"
                      ? "Solids"
                      : myGroup === "stripe"
                        ? "Stripes"
                        : "Open"}
                </span>
              </div>
              <BallRackSockets
                ids={myRemainingIds}
                onEight={myOnEight}
                label={`${myPlayer?.name ?? "Your"} remaining balls`}
              />
            </div>
            <AvatarShotClock
              name={myPlayer?.name ?? "You"}
              avatarKey={myPlayer?.avatarKey}
              userId={myPlayer?.userId}
              active={myClockActive && shotClockMs > 0}
              frac={clockFrac}
              seconds={clockSec}
              compact={compactHud || rotatedPortrait}
            />
          </div>

          {/* Center Pot / Mode Badge */}
          <div className={styles.centerBadge} aria-label="Match stake and shot count">
            <span className={styles.centerBadgeLabel}>
              {view.isPractice ? "Practice" : entryFee > 0 ? "Entry" : "Friendly"}
            </span>
            <span className={styles.centerBadgeValue}>
              {view.isPractice ? "BOT" : entryFee > 0 ? `${entryFee}` : "FREE"}
            </span>
            <span className={styles.centerBadgeSub}>{gs.shots ?? 0} shots</span>
          </div>

          {/* Right Player (Opponent / Seat 1) */}
          <div
            className={`${styles.playerBlock} ${styles.playerBlockRight} ${oppClockActive ? styles.playerBlockActive : ""}`}
          >
            <div className={styles.playerMeta}>
              <div className={styles.playerNameRow}>
                <span
                  className={styles.playerName}
                  title={oppPlayer?.name ?? (view.isPractice ? "Practice Bot" : "Opponent")}
                >
                  {oppPlayer?.name ?? (view.isPractice ? "Practice Bot" : "Opponent")}
                </span>
                <span className={`${styles.groupPill} ${oppOnEight ? styles.groupPillEight : ""}`}>
                  {oppOnEight
                    ? "8-Ball"
                    : oppGroup === "solid"
                      ? "Solids"
                      : oppGroup === "stripe"
                        ? "Stripes"
                        : "Open"}
                </span>
              </div>
              <BallRackSockets
                ids={oppRemainingIds}
                onEight={oppOnEight}
                label={`${oppPlayer?.name ?? "Opponent"} remaining balls`}
              />
            </div>
            <AvatarShotClock
              name={oppPlayer?.name ?? "Opponent"}
              avatarKey={oppPlayer?.avatarKey}
              userId={oppPlayer?.userId}
              active={oppClockActive && shotClockMs > 0}
              frac={clockFrac}
              seconds={clockSec}
              compact={compactHud || rotatedPortrait}
            />
          </div>

          <div className={styles.hudActionsRight}>
            {onOpenChat && (
              <button
                type="button"
                className={styles.hudIconBtn}
                onClick={onOpenChat}
                aria-label={unreadChat > 0 ? `Match chat (${unreadChat} unread)` : "Match chat"}
                title="Match chat"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5Z" />
                </svg>
                {unreadChat > 0 && <span className={styles.unreadBadge}>{unreadChat > 9 ? "9+" : unreadChat}</span>}
              </button>
            )}
          </div>
        </header>

        {/* ---- MAIN STAGE: LEFT AIM WHEEL | TRANSPARENT BALL TUBE | TABLE | RIGHT POWER METER ---- */}
        <div className={styles.stage}>
          {/* 1. Far Left: Fine-Aiming Wheel */}
          <div className={styles.wheelCol}>
            <button
              type="button"
              className={styles.wheelNudgeBtn}
              disabled={!canAim}
              onClick={(e) => nudgeAim(e.shiftKey ? -2 : -0.25)}
              aria-label="Nudge aim counter-clockwise"
              title="Fine aim up (-0.25°)"
            >
              <svg viewBox="0 0 16 10" width="11" height="7" fill="currentColor" aria-hidden>
                <path d="M8 1 15 9H1Z" />
              </svg>
            </button>
            <div
              role="slider"
              tabIndex={canAim ? 0 : -1}
              aria-label="Fine aiming wheel. Drag up or down to micro-adjust cue angle."
              aria-valuemin={0}
              aria-valuemax={360}
              aria-valuenow={Math.round(normDeg(aimAngle))}
              aria-valuetext={angleDegText}
              aria-disabled={!canAim}
              className={`${styles.aimWheelTrack} ${wheelActive ? styles.aimWheelTrackActive : ""} ${!canAim ? styles.aimWheelTrackDisabled : ""}`}
              onPointerDown={handleWheelDown}
              onPointerMove={handleWheelMove}
              onPointerUp={handleWheelEnd}
              onPointerCancel={handleWheelEnd}
              onLostPointerCapture={() => {
                wheelDragRef.current = null;
                setWheelActive(false);
              }}
              onWheel={handleWheelScroll}
              onKeyDown={handleWheelKey}
            >
              <div
                className={styles.aimWheelGrooves}
                style={{ transform: `translateY(${((wheelOffset % 24) + 24) % 24}px)` }}
              />
              <div className={styles.aimWheelCenterLine} />
              <div className={styles.aimWheelVignette} />
            </div>
            <button
              type="button"
              className={styles.wheelNudgeBtn}
              disabled={!canAim}
              onClick={(e) => nudgeAim(e.shiftKey ? 2 : 0.25)}
              aria-label="Nudge aim clockwise"
              title="Fine aim down (+0.25°)"
            >
              <svg viewBox="0 0 16 10" width="11" height="7" fill="currentColor" aria-hidden>
                <path d="M8 9 1 1h14Z" />
              </svg>
            </button>
            <span className={styles.colCaption} title="Current cue aim angle">
              {canAim ? angleDegText : "AIM"}
            </span>
          </div>

          {/* 2. Inner Left: Vertical Transparent Potted-Ball Return Tube */}
          <div
            className={styles.tubeCol}
            role="region"
            aria-label={
              tubeBalls.length
                ? `Potted balls tube (${tubeBalls.length} of 15): ${tubeBalls.join(", ")}`
                : "Potted balls tube (empty)"
            }
          >
            <div className={styles.tubeAssembly}>
              {/* Curved transparent acrylic return elbow joining straight to the left table rail */}
              <svg
                className={styles.tubeElbow}
                viewBox="0 0 46 24"
                preserveAspectRatio="none"
                aria-hidden
              >
                <path
                  d="M46 4 H24 Q10 4 10 18 V24"
                  fill="none"
                  stroke="rgba(226, 240, 244, 0.34)"
                  strokeWidth="12"
                />
                <path
                  d="M46 4 H24 Q10 4 10 18 V24"
                  fill="none"
                  stroke="rgba(10, 18, 16, 0.52)"
                  strokeWidth="8.5"
                />
                <path
                  d="M46 1.5 H24 Q7.5 1.5 7.5 18 V24"
                  fill="none"
                  stroke="rgba(255, 255, 255, 0.36)"
                  strokeWidth="1.2"
                />
              </svg>
              <div className={styles.tubeBody} data-testid="potted-ball-tube">
                <div className={styles.tubeRungs} aria-hidden />
                <div className={styles.tubeGlassSheen} aria-hidden />
                {tubeBalls.map((id) => (
                  <div
                    key={id}
                    className={`${styles.tubeBallSlot} ${freshTubeIds.has(id) ? styles.tubeBallDrop : ""}`}
                    title={`Pocketed ball ${id}`}
                  >
                    <MiniBall id={id} />
                  </div>
                ))}
              </div>
            </div>
            <span className={styles.colCaption}>{tubeBalls.length}/15</span>
          </div>

          {/* 3. Center: Pool Table Canvas */}
          <div className={styles.tableStage}>
            <canvas
              ref={canvasRef}
              width={1000}
              height={560}
              className={`${styles.canvas} ${
                placement
                  ? styles.canvasPlacing
                  : inHand
                    ? styles.canvasPlace
                    : canAim
                      ? styles.canvasAim
                      : ""
              }`}
              aria-label="8 Ball Pool table. Tap or drag to aim, drag cue ball when ball in hand, pull the right power meter and release to shoot."
              onPointerDown={handleCanvasDown}
              onPointerMove={handleCanvasMove}
              onPointerUp={handleCanvasUp}
              onPointerCancel={handleCanvasCancel}
              onLostPointerCapture={() => {
                canvasDragRef.current = null;
                placementRef.current = null;
                setPlacement(null);
              }}
              onContextMenu={(e) => e.preventDefault()}
            />

            {/* Momentary center-table announcement toast */}
            {activeBanner && !finished && (
              <div className={styles.bannerOverlay} role="status" aria-live="polite">
                <div
                  key={activeBanner.key}
                  className={`${styles.bannerCard} ${
                    activeBanner.kind === "foul" ||
                    activeBanner.kind === "scratch" ||
                    activeBanner.kind === "timeout"
                      ? styles.bannerCardFoul
                      : activeBanner.kind === "assign"
                        ? styles.bannerCardAssign
                        : ""
                  }`}
                >
                  <span className={styles.bannerTitle}>{activeBanner.title}</span>
                  {activeBanner.subtitle && (
                    <span className={styles.bannerSub}>{activeBanner.subtitle}</span>
                  )}
                </div>
              </div>
            )}

            {/* Subtle contextual single-line status chip */}
            {statusText && (
              <div
                className={`${styles.statusChip} ${
                  statusKind === "warn"
                    ? styles.statusChipWarn
                    : statusKind === "hand"
                      ? styles.statusChipHand
                      : ""
                } ${inHand && !placement ? styles.statusChipInteractive : ""}`}
                aria-live="polite"
              >
                <span>{statusText}</span>
                {inHand && !placement && (
                  <button
                    type="button"
                    className={styles.confirmSpotBtn}
                    onClick={() => {
                      const cue = gs.balls.find((b) => b.id === 0);
                      if (!cue) return;
                      sfx.tap();
                      onAct({ type: "place", x: cue.x, y: cue.y });
                    }}
                  >
                    Keep spot
                  </button>
                )}
              </div>
            )}
          </div>

          {/* 4. Far Right: 2D Spin Button + Vertical Pull-Back Power Meter */}
          <div className={styles.meterCol}>
            <button
              type="button"
              className={`${styles.spinTrigger} ${hasSpin || spinOpen ? styles.spinTriggerActive : ""}`}
              disabled={!canAim}
              onClick={() => setSpinOpen((v) => !v)}
              aria-expanded={spinOpen}
              aria-label={`Cue ball spin: ${describeSpin(spinX, spinY)}. Tap to adjust english, follow, or draw.`}
              title={`Cue spin: ${describeSpin(spinX, spinY)}`}
            >
              <span
                className={styles.spinDot}
                style={{
                  left: `${50 + spinX * 31}%`,
                  top: `${50 - spinY * 31}%`,
                }}
              />
            </button>

            {spinOpen && canAim && (
              <div
                className={styles.spinPopover}
                role="dialog"
                aria-label="Cue ball spin selector"
              >
                <div className={styles.spinPopoverHeader}>
                  <span>Cue Spin</span>
                  <button
                    type="button"
                    className={styles.spinCloseBtn}
                    onClick={() => setSpinOpen(false)}
                    aria-label="Close spin selector"
                  >
                    ✕
                  </button>
                </div>
                <div
                  ref={spinPadRef}
                  className={styles.spinPad}
                  onPointerDown={handleSpinDown}
                  onPointerMove={handleSpinMove}
                  onPointerUp={handleSpinUp}
                  onPointerCancel={handleSpinUp}
                  aria-label="Drag to choose cue ball strike point"
                >
                  <div className={styles.spinCrossH} />
                  <div className={styles.spinCrossV} />
                  <div className={styles.spinLimitRing} />
                  <span
                    className={styles.spinPadDot}
                    style={{
                      left: `${50 + spinX * 36}%`,
                      top: `${50 - spinY * 36}%`,
                    }}
                  />
                </div>
                <span className={styles.spinReadout}>{describeSpin(spinX, spinY)}</span>
                <button
                  type="button"
                  className={styles.spinResetBtn}
                  onClick={() => {
                    setSpinX(0);
                    setSpinY(0);
                    spinRef.current = { x: 0, y: 0 };
                  }}
                >
                  Reset center
                </button>
              </div>
            )}

            <div
              ref={powerSlotRef}
              role="slider"
              tabIndex={canAim ? 0 : -1}
              aria-label="Pull-back shot power meter. Drag down to pull cue back, release to shoot. Drag back to the top to cancel. Keyboard: Down/Up arrows adjust, Enter shoots."
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={powerPct}
              aria-valuetext={inCancelZone ? "Cancel zone" : `${powerPct}% power`}
              aria-disabled={!canAim}
              className={`${styles.powerSlot} ${
                isPulling || kbdPower > 0 ? styles.powerSlotPulling : ""
              } ${inCancelZone ? styles.powerSlotCancel : ""} ${
                !canAim || callPhaseUncalled ? styles.powerSlotDisabled : ""
              }`}
              style={miniCueVars}
              onPointerDown={handlePowerDown}
              onPointerMove={handlePowerMove}
              onPointerUp={handlePowerUp}
              onPointerCancel={handlePowerCancel}
              onLostPointerCapture={() => {
                if (powerDragRef.current) {
                  powerDragRef.current = null;
                  isPullingRef.current = false;
                  pullPowerRef.current = 0;
                  setIsPulling(false);
                  setPullPower(0);
                }
              }}
              onKeyDown={handlePowerKey}
              data-testid="power-meter"
            >
              <div
                className={styles.powerFill}
                style={{ height: `${Math.max(displayedPower, 0.07) * 100}%` }}
              />
              <div className={styles.powerTicks} aria-hidden />
              <div
                className={styles.powerMiniCue}
                style={{
                  transform: `translate(-50%, ${displayedPower * 78}%)`,
                }}
              >
                <span className={styles.miniCueTip} />
                <span className={styles.miniCueFerrule} />
                <span className={styles.miniCueShaft} />
                <span className={styles.miniCueRing} />
                <span className={styles.miniCueButt} />
              </div>
              {inCancelZone && <span className={styles.powerCancelHint}>Cancel</span>}
            </div>

            <span
              className={`${styles.powerReadout} ${
                inCancelZone
                  ? styles.powerReadoutCancel
                  : displayedPower >= CANCEL_THRESHOLD
                    ? styles.powerReadoutHot
                    : ""
              }`}
            >
              {inCancelZone ? "CANCEL" : displayedPower > 0 ? `${powerPct}%` : "PULL"}
            </span>
          </div>
        </div>

        {/* ---- IN-ARENA TABLE MENU OVERLAY (stays upright inside rotated portrait mode!) ---- */}
        {menuOpen && (
          <div
            className={styles.menuBackdrop}
            role="presentation"
            onClick={(e) => {
              if (e.target === e.currentTarget) setMenuOpen(false);
            }}
          >
            <section
              className={styles.menuCard}
              role="dialog"
              aria-modal="true"
              aria-label="8 Ball Pool table menu"
            >
              <div className={styles.menuHeader}>
                <h2 className={styles.menuTitle}>Table Settings</h2>
                <button
                  type="button"
                  className={styles.menuClose}
                  onClick={() => setMenuOpen(false)}
                >
                  Done
                </button>
              </div>

              {/* Felt Color Picker (Championship Green default) */}
              <div className={styles.menuSection}>
                <span className={styles.menuLabel}>Table Cloth</span>
                <div className={styles.swatchGrid}>
                  {(Object.entries(FELT_THEMES) as [FeltThemeName, (typeof FELT_THEMES)[FeltThemeName]][]).map(
                    ([id, t]) => (
                      <button
                        key={id}
                        type="button"
                        className={`${styles.swatchBtn} ${feltTheme === id ? styles.swatchBtnActive : ""}`}
                        onClick={() => setFeltTheme(id)}
                        aria-pressed={feltTheme === id}
                      >
                        <span className={styles.swatchDot} style={{ background: t.swatch }} />
                        <span>{t.label}</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Cue Stick Style Picker */}
              <div className={styles.menuSection}>
                <span className={styles.menuLabel}>Cue Stick</span>
                <div className={styles.cueGrid}>
                  {(Object.entries(CUE_STYLES) as [CueStyleName, (typeof CUE_STYLES)[CueStyleName]][]).map(
                    ([id, style]) => (
                      <button
                        key={id}
                        type="button"
                        className={`${styles.cueBtn} ${cueStyle === id ? styles.cueBtnActive : ""}`}
                        onClick={() => setCueStyle(id)}
                        aria-pressed={cueStyle === id}
                      >
                        <span
                          className={styles.cuePreviewBar}
                          style={{
                            background: `linear-gradient(90deg, ${style.butt[1]} 0% 38%, ${style.accent} 38% 42%, ${style.shaft[1]} 42% 94%, ${style.tip} 94% 100%)`,
                          }}
                        />
                        <span>{style.label}</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {/* Practice Bot Difficulty (when playing solo practice) */}
              {view.isPractice && onSetDifficulty && !finished && (
                <div className={styles.menuSection}>
                  <span className={styles.menuLabel}>Practice Bot Level</span>
                  <div className={styles.menuRow}>
                    {(["easy", "medium", "hard"] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        className={`${styles.menuPillBtn} ${(view.practiceDifficulty ?? "medium") === lvl ? styles.menuPillBtnActive : ""}`}
                        onClick={() => onSetDifficulty(lvl)}
                      >
                        {lvl[0].toUpperCase() + lvl.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Sound, Fullscreen & Resign Actions */}
              <div className={styles.menuSection}>
                <span className={styles.menuLabel}>Match Controls</span>
                <div className={styles.menuRow}>
                  {onToggleSound && (
                    <button
                      type="button"
                      className={`${styles.menuPillBtn} ${soundOn ? styles.menuPillBtnActive : ""}`}
                      onClick={onToggleSound}
                    >
                      Sound: {soundOn ? "On" : "Muted"}
                    </button>
                  )}
                  <button
                    type="button"
                    className={styles.menuPillBtn}
                    onClick={() => void toggleFullscreen()}
                  >
                    {isFullscreen ? "Exit fullscreen" : "Fullscreen"}
                  </button>
                  {hasSeat && !finished && (
                    <button
                      type="button"
                      className={`${styles.menuPillBtn} ${styles.menuPillBtnDanger}`}
                      onClick={() => {
                        setMenuOpen(false);
                        if (onRequestExit) onRequestExit();
                        else onAct({ type: "resign" });
                      }}
                    >
                      Resign match
                    </button>
                  )}
                </div>
              </div>

              {/* Recent Match Log */}
              {Array.isArray(gs.log) && gs.log.length > 0 && (
                <div className={styles.menuSection}>
                  <span className={styles.menuLabel}>Match Log ({gs.log.length})</span>
                  <ul className={styles.logList}>
                    {gs.log
                      .slice(-8)
                      .reverse()
                      .map((line, i) => (
                        <li key={`${i}-${line}`}>{line}</li>
                      ))}
                  </ul>
                </div>
              )}

              <p className={styles.keysHelp}>
                <strong>Rules:</strong> Casual 8-ball · 15s shot clock (timeout awards ball-in-hand) · 8-ball on the break re-spots.{" "}
                <strong>Keyboard:</strong> Left/Right arrows rotate aim (Shift = faster), focus power bar and use Down/Up + Enter to shoot, Esc cancels.
              </p>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function MiniBall({ id }: { id: number }) {
  const isStripe = id >= 9;
  return (
    <span
      className={`${styles.miniBall} ${isStripe ? styles.miniBallStripe : ""}`}
      style={{ "--b-col": BALL_COLORS[id] ?? "#ffffff" } as React.CSSProperties}
    >
      <span className={styles.miniBallNum}>{id}</span>
    </span>
  );
}

function BallRackSockets({
  ids,
  onEight,
  label,
}: {
  ids: number[];
  onEight: boolean;
  label: string;
}) {
  return (
    <div className={styles.rackSockets} aria-label={label}>
      {Array.from({ length: 7 }, (_, i) => {
        if (onEight && i === 0) {
          return (
            <span
              key="eight"
              className={`${styles.socket} ${styles.socketEightReady}`}
              title="8-ball next!"
            >
              <MiniBall id={8} />
            </span>
          );
        }
        const ballId = ids[i];
        return (
          <span
            key={i}
            className={styles.socket}
            title={ballId ? `Ball ${ballId} remaining` : "Empty slot"}
          >
            {ballId ? <MiniBall id={ballId} /> : null}
          </span>
        );
      })}
    </div>
  );
}

function AvatarShotClock({
  name,
  avatarKey,
  userId,
  active,
  frac,
  seconds,
  compact,
}: {
  name: string;
  avatarKey?: string | null;
  userId?: number | string | null;
  active: boolean;
  frac: number;
  seconds: number;
  compact: boolean;
}) {
  // Exact perimeter of rounded square: rect(3, 3, 46, 46, rx=10)
  // Straight sides: 4 * (46 - 20) = 104; corners: 2 * pi * 10 = 62.83 -> total ≈ 166.83
  const perimeter = 166.83;
  const dashOffset = perimeter * (1 - Math.max(0, Math.min(1, frac)));
  const color = !active
    ? "rgba(255, 255, 255, 0.14)"
    : seconds <= 4
      ? "#ff4d61"
      : seconds <= 7
        ? "#f5b83b"
        : "#2EC5FF";

  return (
    <div
      className={styles.avatarClockWrap}
      aria-label={active ? `${name}, ${seconds} seconds left to shoot` : name}
    >
      <svg className={styles.avatarClockSvg} viewBox="0 0 52 52" aria-hidden>
        <rect
          x="3"
          y="3"
          width="46"
          height="46"
          rx="10"
          fill="none"
          stroke="rgba(255, 255, 255, 0.14)"
          strokeWidth="3.5"
        />
        {active && (
          <rect
            x="3"
            y="3"
            width="46"
            height="46"
            rx="10"
            fill="none"
            stroke={color}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={perimeter}
            strokeDashoffset={dashOffset}
            style={{ transition: "stroke 180ms ease" }}
          />
        )}
      </svg>
      <div className={styles.avatarInner}>
        <PlayerAvatar
          avatarKey={avatarKey}
          userId={userId}
          label={`${name} avatar`}
          size={compact ? 32 : 40}
        />
      </div>
      {active && (
        <span
          className={`${styles.clockPill} ${
            seconds <= 4
              ? styles.clockPillUrgent
              : seconds <= 7
                ? styles.clockPillWarn
                : ""
          }`}
        >
          {seconds}s
        </span>
      )}
    </div>
  );
}
