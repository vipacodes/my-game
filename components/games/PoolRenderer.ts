import {
  BALL_R,
  CORNER_OPEN,
  POCKET_WELLS,
  POCKETS,
  SIDE_OPEN,
  TABLE_W,
} from "@/lib/games/pool";

export const WORLD_W = 1000;
export const WORLD_H = 560;
/** Exact 2:1 playing surface matching TABLE_W (2.0) x TABLE_H (1.0). */
export const TABLE_BOUNDS = { left: 96, right: 904, top: 78, bottom: 482 };
const UNIT_PX = (TABLE_BOUNDS.right - TABLE_BOUNDS.left) / TABLE_W; // 404 px/unit
export const BALL_RADIUS_PX = BALL_R * UNIT_PX; // ~12.73 px (1:1 with physics!)
const CORNER_OPEN_PX = CORNER_OPEN * UNIT_PX;
const SIDE_OPEN_PX = SIDE_OPEN * UNIT_PX;
const CUSHION_THICK = 18;

export const BALL_COLORS: Record<number, string> = {
  1: "#f6cf27",
  2: "#185cc4",
  3: "#d9252e",
  4: "#6b2994",
  5: "#f2741d",
  6: "#158043",
  7: "#852126",
  8: "#13171f",
  9: "#f6cf27",
  10: "#185cc4",
  11: "#d9252e",
  12: "#6b2994",
  13: "#f2741d",
  14: "#158043",
  15: "#852126",
};

export const FELT_THEMES = {
  emerald: {
    label: "Championship Green",
    swatch: "#117249",
    cloth: ["#168859", "#0e6b43", "#07472c"],
    cushionTop: "#1da36b",
    cushionSide: "#0c5636",
    cushionJaw: "#073622",
    wood: ["#8d582e", "#5b3419", "#371e0d", "#744522", "#321a0b"],
    woodBevel: ["#ab7141", "#6c4021", "#402310"],
    metal: ["#e8cf9b", "#b88b47", "#5e431a", "#caa15b"],
    inlay: "rgba(242, 211, 152, 0.55)",
    bgInner: "#122920",
    bgOuter: "#07110d",
    lineMark: "rgba(232, 245, 224, 0.22)",
  },
  blue: {
    label: "Tournament Blue",
    swatch: "#1e7ca0",
    cloth: ["#2e96bc", "#1f789a", "#135570"],
    cushionTop: "#3ab0d8",
    cushionSide: "#176280",
    cushionJaw: "#0e3e52",
    wood: ["#9c3222", "#6c1d12", "#3b0e08", "#832719", "#350d07"],
    woodBevel: ["#b84632", "#7d2518", "#48120a"],
    metal: ["#eef3f8", "#a8b4c2", "#515c69", "#cdd6e0"],
    inlay: "rgba(245, 218, 195, 0.42)",
    bgInner: "#17253a",
    bgOuter: "#0b121e",
    lineMark: "rgba(235, 248, 255, 0.28)",
  },
  slate: {
    label: "Midnight Slate",
    swatch: "#1b4d6e",
    cloth: ["#225f86", "#174666", "#0d2b40"],
    cushionTop: "#2c739f",
    cushionSide: "#113751",
    cushionJaw: "#092133",
    wood: ["#785438", "#4e3422", "#28190f", "#64442d", "#24160d"],
    woodBevel: ["#926949", "#5c3f29", "#301f13"],
    metal: ["#e6d4ad", "#b49052", "#5a441f", "#cbb072"],
    inlay: "rgba(230, 212, 173, 0.45)",
    bgInner: "#121f2d",
    bgOuter: "#070c13",
    lineMark: "rgba(220, 238, 250, 0.22)",
  },
  burgundy: {
    label: "Clubhouse Wine",
    swatch: "#75202e",
    cloth: ["#8d2838", "#6b1b28", "#450f19"],
    cushionTop: "#a63648",
    cushionSide: "#54141f",
    cushionJaw: "#330a11",
    wood: ["#5e4332", "#3d2a1e", "#20150f", "#4f3728", "#1a110b"],
    woodBevel: ["#795944", "#4b3426", "#271a12"],
    metal: ["#ecd5a0", "#bd904a", "#60451c", "#d2a960"],
    inlay: "rgba(240, 216, 165, 0.48)",
    bgInner: "#26141a",
    bgOuter: "#10080b",
    lineMark: "rgba(255, 234, 224, 0.2)",
  },
} as const;

export type FeltThemeName = keyof typeof FELT_THEMES;

export const CUE_STYLES = {
  maple: {
    label: "Maple & Brass",
    butt: ["#2a130d", "#985126", "#31170e"],
    shaft: ["#62401e", "#f0d59a", "#c48b4c", "#f5dca7", "#4e2b17"],
    accent: "#d5a45e",
    contrast: "#8bc4c7",
    ring: "#d9c69c",
    tip: "#2679a0",
    inlay: "diamonds",
  },
  ocean: {
    label: "Ocean Glass",
    butt: ["#071827", "#126678", "#071522"],
    shaft: ["#253a4a", "#deedf0", "#82afba", "#f0faf6", "#29414d"],
    accent: "#4de3d4",
    contrast: "#b4e8f4",
    ring: "#bfd7de",
    tip: "#237eaa",
    inlay: "parallel",
  },
  ember: {
    label: "Emberline",
    butt: ["#280b0a", "#a93420", "#30100b"],
    shaft: ["#502115", "#f1c68f", "#c8753d", "#f8dfad", "#432015"],
    accent: "#ff8254",
    contrast: "#f3d48f",
    ring: "#e8c292",
    tip: "#563a37",
    inlay: "chevrons",
  },
  jade: {
    label: "Jade Regent",
    butt: ["#081b13", "#176044", "#071710"],
    shaft: ["#39412d", "#e6d9a6", "#b69a5b", "#f8e9bd", "#352719"],
    accent: "#55d7a0",
    contrast: "#e2c36f",
    ring: "#d9c98f",
    tip: "#25866b",
    inlay: "diamonds",
  },
  carbon: {
    label: "Carbon Pulse",
    butt: ["#090d16", "#303b50", "#070a11"],
    shaft: ["#4c5361", "#e3e7eb", "#929eac", "#fafcff", "#353d49"],
    accent: "#61dfff",
    contrast: "#ff9b63",
    ring: "#ccd7e4",
    tip: "#398bb2",
    inlay: "parallel",
  },
} as const;

export type CueStyleName = keyof typeof CUE_STYLES;

export type PoolAim = {
  angle: number;
  power: number;
  spinX?: number;
  spinY?: number;
  pulling?: boolean;
};

export type PoolPoint = { x: number; y: number };

export type RenderBall = {
  id: number;
  number: number;
  isCue: boolean;
  type: "cue" | "solid" | "stripe" | "eight";
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation?: number;
  rollPhase?: number;
  radius: number;
  pocketed: boolean;
  dropProgress?: number;
  pocketX?: number | null;
  pocketY?: number | null;
};

export type RenderRoom = {
  state: string;
  players?: { seat: number; group?: string | null }[];
  match: {
    balls: RenderBall[];
    turnIndex: number;
    status: string;
    shotInProgress: boolean;
    ballInHand: boolean;
    canRepositionCue?: boolean;
    isMyTurn: boolean;
  };
};

type VisualEffect = {
  kind: "impact" | "pocket" | "chalk";
  x: number;
  y: number;
  startedAt: number;
  duration: number;
  strength: number;
  particles: { angle: number; distance: number }[];
};

export class PoolRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tableCanvas: HTMLCanvasElement;
  private tableRatio = 1;
  private cueStyle: CueStyleName = "maple";
  private feltTheme: FeltThemeName = "emerald";
  private reducedMotion = false;
  private effects: VisualEffect[] = [];
  private cueStrike: {
    angle: number;
    power: number;
    spinX: number;
    cueX: number;
    cueY: number;
    shotId?: number;
    startedAt: number;
  } | null = null;
  private shakeAt = 0;
  private shakeStrength = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not supported in this browser.");
    this.ctx = ctx;
    this.tableCanvas = document.createElement("canvas");
    this.rebuildTableCache();
    this.resize();
  }

  private rebuildTableCache() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.tableRatio = ratio;
    this.tableCanvas.width = Math.floor(WORLD_W * ratio);
    this.tableCanvas.height = Math.floor(WORLD_H * ratio);
    const tc = this.tableCanvas.getContext("2d");
    if (!tc) return;
    tc.setTransform(ratio, 0, 0, ratio, 0, 0);
    tc.clearRect(0, 0, WORLD_W, WORLD_H);
    this.drawTable(tc);
  }

  setCueStyle(style: string) {
    if (style in CUE_STYLES) this.cueStyle = style as CueStyleName;
  }

  setFeltTheme(theme: string) {
    if (theme in FELT_THEMES && theme !== this.feltTheme) {
      this.feltTheme = theme as FeltThemeName;
      this.rebuildTableCache();
    }
  }

  setReducedMotion(value: boolean) {
    this.reducedMotion = value;
  }

  playCueStrike(shot: {
    angle: number;
    power: number;
    spinX?: number;
    cueX: number;
    cueY: number;
    shotId?: number;
  }) {
    if (this.cueStrike?.shotId === shot.shotId) return;
    this.cueStrike = {
      angle: shot.angle,
      power: shot.power,
      spinX: shot.spinX ?? 0,
      cueX: shot.cueX,
      cueY: shot.cueY,
      shotId: shot.shotId,
      startedAt: performance.now(),
    };
    if (!this.reducedMotion) {
      this.effects.push({
        kind: "chalk",
        x: shot.cueX - Math.cos(shot.angle) * BALL_RADIUS_PX,
        y: shot.cueY - Math.sin(shot.angle) * BALL_RADIUS_PX,
        startedAt: performance.now() + 85,
        duration: 280,
        strength: Math.max(0.25, Math.min(1, shot.power)),
        particles: Array.from({ length: 6 }, (_, i) => ({
          angle: shot.angle + Math.PI + (i - 2.5) * 0.34,
          distance: 10 + shot.power * 16,
        })),
      });
    }
  }

  addImpact(x: number, y: number, intensity = 0.6) {
    if (this.reducedMotion) return;
    const strength = Math.max(0.2, Math.min(1, intensity));
    if (this.effects.length > 26) this.effects.shift();
    this.effects.push({
      kind: "impact",
      x,
      y,
      startedAt: performance.now(),
      duration: 290,
      strength,
      particles: Array.from({ length: 6 }, (_, i) => ({
        angle: (i * Math.PI) / 3 + (Math.random() - 0.5) * 0.25,
        distance: 10 + strength * 18,
      })),
    });
    if (strength > 0.55) {
      this.shakeAt = performance.now();
      this.shakeStrength = Math.max(this.shakeStrength, strength * 3.4);
    }
  }

  addPocket(x: number, y: number) {
    if (this.reducedMotion) return;
    this.effects.push({
      kind: "pocket",
      x,
      y,
      startedAt: performance.now(),
      duration: 480,
      strength: 0.9,
      particles: Array.from({ length: 10 }, (_, i) => ({
        angle: (i * Math.PI) / 5,
        distance: 16 + (i % 2) * 8,
      })),
    });
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    if (ratio !== this.tableRatio) this.rebuildTableCache();
    const width = Math.max(1, this.canvas.clientWidth || WORLD_W);
    const height = Math.max(1, this.canvas.clientHeight || WORLD_H);
    const pixelWidth = Math.floor(width * ratio);
    const pixelHeight = Math.floor(height * ratio);
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  /** Uses clientWidth/clientHeight so CSS rotate(90deg) portrait mode keeps unrotated layout metrics. */
  layout() {
    const width = Math.max(1, this.canvas.clientWidth || WORLD_W);
    const height = Math.max(1, this.canvas.clientHeight || WORLD_H);
    const pad = 4;
    const scale = Math.min((width - pad * 2) / WORLD_W, (height - pad * 2) / WORLD_H);
    return {
      width,
      height,
      scale,
      ox: (width - WORLD_W * scale) / 2,
      oy: (height - WORLD_H * scale) / 2,
    };
  }

  poolToWorld(point: PoolPoint): PoolPoint {
    return {
      x: TABLE_BOUNDS.left + point.x * UNIT_PX,
      y: TABLE_BOUNDS.top + point.y * UNIT_PX,
    };
  }

  worldToPool(point: PoolPoint): PoolPoint {
    return {
      x: (point.x - TABLE_BOUNDS.left) / UNIT_PX,
      y: (point.y - TABLE_BOUNDS.top) / UNIT_PX,
    };
  }

  /** Maps viewport pointer coordinates into WORLD coordinates, supporting 90° CW rotated portrait containers. */
  screenToWorld(clientX: number, clientY: number, rotatedPortrait = false): PoolPoint {
    const rect = this.canvas.getBoundingClientRect();
    const layout = this.layout();
    let localX: number;
    let localY: number;
    if (rotatedPortrait) {
      const relX = rect.width > 0 ? (clientX - rect.left) / rect.width : 0.5;
      const relY = rect.height > 0 ? (clientY - rect.top) / rect.height : 0.5;
      localX = relY * layout.width;
      localY = (1 - relX) * layout.height;
    } else {
      localX = clientX - rect.left;
      localY = clientY - rect.top;
    }
    return {
      x: (localX - layout.ox) / layout.scale,
      y: (localY - layout.oy) / layout.scale,
    };
  }

  canPlaceCueBall(room: RenderRoom, position: PoolPoint): boolean {
    const minX = TABLE_BOUNDS.left + BALL_RADIUS_PX;
    const maxX = TABLE_BOUNDS.right - BALL_RADIUS_PX;
    const minY = TABLE_BOUNDS.top + BALL_RADIUS_PX;
    const maxY = TABLE_BOUNDS.bottom - BALL_RADIUS_PX;
    if (position.x < minX || position.x > maxX || position.y < minY || position.y > maxY) {
      return false;
    }
    for (const w of POCKET_WELLS) {
      const wp = this.poolToWorld(w);
      if (Math.hypot(position.x - wp.x, position.y - wp.y) < w.r * UNIT_PX + BALL_RADIUS_PX * 0.25) {
        return false;
      }
    }
    return !room.match.balls.some(
      (ball) =>
        !ball.isCue &&
        !ball.pocketed &&
        Math.hypot(ball.x - position.x, ball.y - position.y) < BALL_RADIUS_PX * 2
    );
  }

  private turnGroup(room: RenderRoom): string | null {
    const p = room.players?.find((pl) => pl.seat === room.match.turnIndex);
    return p?.group ?? null;
  }

  isAimLegal(room: RenderRoom, angle: number): { legal: boolean; hitBall: RenderBall | null } {
    const cue = room.match.balls.find((b) => b.isCue && !b.pocketed);
    if (!cue) return { legal: true, hitBall: null };
    const { hit } = this.findAimTarget(cue, room.match.balls, angle);
    if (!hit) return { legal: true, hitBall: null };
    const group = this.turnGroup(room);
    const eightOpen = !!group && !room.match.balls.some((b) => b.type === group && !b.pocketed);
    const legal = hit.number === 8 ? eightOpen : !group || hit.type === group;
    return { legal, hitBall: hit };
  }

  /** Full-table raycast stopping at the earliest object ball OR cushion boundary. */
  findAimTarget(cue: RenderBall, balls: RenderBall[], angle: number) {
    const ux = Math.cos(angle);
    const uy = Math.sin(angle);
    const r = BALL_RADIUS_PX;

    // Distance to straight cushion planes (exact playing bounds inset by BALL_RADIUS_PX)
    let railDist = 1600;
    let railNormal: { nx: number; ny: number; rail: "top" | "bottom" | "left" | "right" } | null = null;
    if (ux < -1e-6) {
      const t = (TABLE_BOUNDS.left + r - cue.x) / ux;
      if (t > 0 && t < railDist) {
        railDist = t;
        railNormal = { nx: 1, ny: 0, rail: "left" };
      }
    } else if (ux > 1e-6) {
      const t = (TABLE_BOUNDS.right - r - cue.x) / ux;
      if (t > 0 && t < railDist) {
        railDist = t;
        railNormal = { nx: -1, ny: 0, rail: "right" };
      }
    }
    if (uy < -1e-6) {
      const t = (TABLE_BOUNDS.top + r - cue.y) / uy;
      if (t > 0 && t < railDist) {
        railDist = t;
        railNormal = { nx: 0, ny: 1, rail: "top" };
      }
    } else if (uy > 1e-6) {
      const t = (TABLE_BOUNDS.bottom - r - cue.y) / uy;
      if (t > 0 && t < railDist) {
        railDist = t;
        railNormal = { nx: 0, ny: -1, rail: "bottom" };
      }
    }

    // Distance to closest object ball contact
    let ballDist = railDist;
    let hit: RenderBall | null = null;
    const combined = r * 2;
    for (const ball of balls) {
      if (ball.isCue || ball.pocketed) continue;
      const dx = ball.x - cue.x;
      const dy = ball.y - cue.y;
      const along = dx * ux + dy * uy;
      if (along <= 0) continue;
      const perp = Math.abs(dx * uy - dy * ux);
      if (perp >= combined) continue;
      const candidate = along - Math.sqrt(combined * combined - perp * perp);
      if (candidate >= 0 && candidate < ballDist) {
        ballDist = candidate;
        hit = ball;
      }
    }

    // Check if the rail hit actually heads straight into a pocket mouth (skip bounce if so).
    let inPocketMouth = false;
    if (!hit && railNormal) {
      const hx = cue.x + ux * railDist;
      const hy = cue.y + uy * railDist;
      if (railNormal.rail === "top" || railNormal.rail === "bottom") {
        const nearLeft = hx - TABLE_BOUNDS.left < CORNER_OPEN_PX;
        const nearRight = TABLE_BOUNDS.right - hx < CORNER_OPEN_PX;
        const nearMid = Math.abs(hx - WORLD_W / 2) < SIDE_OPEN_PX;
        inPocketMouth = nearLeft || nearRight || nearMid;
      } else {
        const nearTop = hy - TABLE_BOUNDS.top < CORNER_OPEN_PX;
        const nearBot = TABLE_BOUNDS.bottom - hy < CORNER_OPEN_PX;
        inPocketMouth = nearTop || nearBot;
      }
    }

    return {
      distance: hit ? ballDist : railDist,
      hit,
      railNormal: hit || inPocketMouth ? null : railNormal,
      inPocketMouth,
    };
  }

  /** Clip a ray starting inside the cloth to the table rail boundary. */
  private clipRayToCloth(x: number, y: number, ux: number, uy: number, maxLen: number): number {
    let tMax = maxLen;
    const pad = BALL_RADIUS_PX * 0.45;
    if (ux < -1e-6) tMax = Math.min(tMax, (TABLE_BOUNDS.left + pad - x) / ux);
    else if (ux > 1e-6) tMax = Math.min(tMax, (TABLE_BOUNDS.right - pad - x) / ux);
    if (uy < -1e-6) tMax = Math.min(tMax, (TABLE_BOUNDS.top + pad - y) / uy);
    else if (uy > 1e-6) tMax = Math.min(tMax, (TABLE_BOUNDS.bottom - pad - y) / uy);
    return Math.max(0, tMax);
  }

  draw(
    room: RenderRoom,
    aim: PoolAim | null = null,
    cuePlacement: PoolPoint | null = null,
    pocketCall?: { invite: boolean; called: number | null; verdict: "won" | "lost" | null } | null
  ) {
    const ctx = this.ctx;
    const layout = this.layout();
    const { width, height } = layout;
    const theme = FELT_THEMES[this.feltTheme];

    ctx.clearRect(0, 0, width, height);
    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      20,
      width * 0.5,
      height * 0.5,
      Math.max(width, height) * 0.72
    );
    bg.addColorStop(0, theme.bgInner);
    bg.addColorStop(1, theme.bgOuter);
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    const shakeElapsed = performance.now() - this.shakeAt;
    const shake =
      !this.reducedMotion && shakeElapsed < 140
        ? Math.sin(shakeElapsed * 0.14) * this.shakeStrength * (1 - shakeElapsed / 140)
        : 0;
    if (!shake) this.shakeStrength = 0;

    ctx.save();
    ctx.translate(layout.ox + shake, layout.oy - shake * 0.35);
    ctx.scale(layout.scale, layout.scale);

    ctx.drawImage(
      this.tableCanvas,
      0,
      0,
      this.tableCanvas.width,
      this.tableCanvas.height,
      0,
      0,
      WORLD_W,
      WORLD_H
    );

    const balls = room.match.balls || [];
    const cue = balls.find((b) => b.isCue && !b.pocketed);
    const showInHandHandle =
      room.state === "playing" &&
      !room.match.shotInProgress &&
      room.match.isMyTurn &&
      (room.match.ballInHand || !!room.match.canRepositionCue);

    // Draw aim prediction under balls so number markings stay crystal clear.
    if (aim && room.state === "playing" && !room.match.shotInProgress && cue && !cuePlacement) {
      this.drawPrediction(ctx, cue, balls, aim, room);
    }

    // Subtle target ring around your group's balls when it's first assigned? No — keep table clean like real billiards.

    // Draw dropping (potted) balls first, then active balls on felt.
    for (const ball of balls) {
      if (ball.pocketed && (ball.dropProgress ?? 0) > 0 && (ball.dropProgress ?? 0) < 1) {
        this.drawBall(ctx, ball);
      }
    }
    for (const ball of balls) {
      if (ball.pocketed) continue;
      if (ball.isCue && cuePlacement) continue;
      this.drawBall(ctx, ball);
    }

    // Ball-in-hand handle: ALWAYS visible when player has ball-in-hand (never invisible!).
    if (showInHandHandle) {
      const cueRef = balls.find((b) => b.isCue);
      if (cueRef) {
        if (cuePlacement) {
          this.drawCuePlacement(
            ctx,
            cueRef,
            cuePlacement,
            this.canPlaceCueBall(room, cuePlacement),
            true
          );
        } else if (!cueRef.pocketed) {
          this.drawBallInHandHalo(
            ctx,
            cueRef,
            room.match.ballInHand
          );
        }
      }
    }

    // Draw cue stick (live aim or follow-through strike)
    if (aim && room.state === "playing" && !room.match.shotInProgress && cue && !cuePlacement) {
      this.drawCue(ctx, cue, aim.angle, aim.power, aim.spinX ?? 0, null, !!aim.pulling);
    } else if (this.cueStrike) {
      const progress = (performance.now() - this.cueStrike.startedAt) / 225;
      if (progress < 1) {
        const alpha = progress > 0.8 ? Math.max(0, (1 - progress) / 0.2) : 1;
        ctx.save();
        ctx.globalAlpha = alpha;
        this.drawCue(
          ctx,
          { x: this.cueStrike.cueX, y: this.cueStrike.cueY, radius: BALL_RADIUS_PX },
          this.cueStrike.angle,
          this.cueStrike.power,
          this.cueStrike.spinX,
          progress,
          false
        );
        ctx.restore();
      } else {
        this.cueStrike = null;
      }
    }

    // Called-pocket highlight: pulsing amber invites, red call, green verdict.
    if (pocketCall) {
      const ringAt = (idx: number, color: string, width: number, scalePulse: number) => {
        const p = POCKETS[idx];
        if (!p) return;
        const w = this.poolToWorld({ x: p[0], y: p[1] });
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.shadowColor = color;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(w.x, w.y, BALL_RADIUS_PX * 2.6 * scalePulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      };
      const pulse = this.reducedMotion ? 1 : 0.85 + 0.15 * Math.sin(performance.now() / 240);
      if (pocketCall.invite) {
        POCKETS.forEach((_, i) => ringAt(i, "rgba(245,158,11,0.8)", 3, pulse));
      }
      if (pocketCall.called !== null) {
        ringAt(pocketCall.called, pocketCall.verdict === "won" ? "#22c55e" : "#f43f5e", 5, pulse);
      }
    }

    this.drawEffects(ctx);
    ctx.restore();
  }

  private drawBallInHandHalo(ctx: CanvasRenderingContext2D, cue: RenderBall, unplaced: boolean) {
    const pulse = this.reducedMotion ? 1 : 1 + Math.sin(performance.now() * 0.0065) * 0.1;
    const r = (BALL_RADIUS_PX + (unplaced ? 8 : 5)) * pulse;
    ctx.save();
    ctx.strokeStyle = unplaced ? "#c9f04b" : "rgba(201, 240, 75, 0.55)";
    ctx.lineWidth = unplaced ? 2.4 : 1.6;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    ctx.arc(cue.x, cue.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Small four-way drag pips when awaiting placement
    if (unplaced) {
      ctx.fillStyle = "#c9f04b";
      const d = r + 5;
      for (const [dx, dy, ang] of [
        [d, 0, 0],
        [-d, 0, Math.PI],
        [0, d, Math.PI / 2],
        [0, -d, -Math.PI / 2],
      ] as const) {
        ctx.save();
        ctx.translate(cue.x + dx, cue.y + dy);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.moveTo(4.2, 0);
        ctx.lineTo(-2.2, -3);
        ctx.lineTo(-2.2, 3);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawCuePlacement(
    ctx: CanvasRenderingContext2D,
    cue: RenderBall,
    position: PoolPoint,
    valid: boolean,
    dragging: boolean
  ) {
    ctx.save();
    ctx.globalAlpha = dragging ? 0.88 : 0.78;
    this.drawBall(ctx, {
      ...cue,
      x: position.x,
      y: position.y,
      pocketed: false,
      dropProgress: 0,
      rotation: 0,
    });
    const stroke = valid ? "#c9f04b" : "#ff4d61";
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(position.x, position.y, BALL_RADIUS_PX + 7, 0, Math.PI * 2);
    ctx.stroke();
    if (!valid) {
      // Crisp X indicator when spot overlaps a ball or rail/pocket
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      const s = 5.5;
      ctx.beginPath();
      ctx.moveTo(position.x - s, position.y - s);
      ctx.lineTo(position.x + s, position.y + s);
      ctx.moveTo(position.x + s, position.y - s);
      ctx.lineTo(position.x - s, position.y + s);
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Crisp reference-style outlined white prediction line + ghost ball + object & cue paths. */
  private drawPrediction(
    ctx: CanvasRenderingContext2D,
    cue: RenderBall,
    balls: RenderBall[],
    aim: PoolAim,
    room: RenderRoom
  ) {
    const ux = Math.cos(aim.angle);
    const uy = Math.sin(aim.angle);
    const spinX = aim.spinX ?? 0;
    const spinY = aim.spinY ?? 0;
    const { distance, hit, railNormal, inPocketMouth } = this.findAimTarget(cue, balls, aim.angle);
    const group = this.turnGroup(room);
    const eightOpen = !!group && !balls.some((b) => b.type === group && !b.pocketed);
    const illegal = !!hit && (hit.number === 8 ? !eightOpen : !!group && hit.type !== group);

    const endX = cue.x + ux * distance;
    const endY = cue.y + uy * distance;
    const lineColor = illegal ? "#ff4760" : "#ffffff";
    const startX = cue.x + ux * (BALL_RADIUS_PX + 1);
    const startY = cue.y + uy * (BALL_RADIUS_PX + 1);
    const stopDist = Math.max(0, distance - BALL_RADIUS_PX);
    const lineEndX = cue.x + ux * stopDist;
    const lineEndY = cue.y + uy * stopDist;

    const strokeOutlined = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      innerColor: string,
      width = 2.6,
      alpha = 0.94
    ) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.lineCap = "round";
      ctx.strokeStyle = "rgba(8, 13, 18, 0.72)";
      ctx.lineWidth = width + 2.6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = innerColor;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.restore();
    };

    ctx.save();
    if (stopDist > BALL_RADIUS_PX) {
      strokeOutlined(startX, startY, lineEndX, lineEndY, lineColor, 2.7, 0.95);
    }

    if (hit) {
      const nx = hit.x - endX;
      const ny = hit.y - endY;
      const nLen = Math.hypot(nx, ny) || 1;
      const hx = nx / nLen;
      const hy = ny / nLen;
      const fullness = Math.max(0, Math.min(1, ux * hx + uy * hy));

      if (!illegal) {
        // Object ball travel path
        const objLen = this.clipRayToCloth(
          hit.x,
          hit.y,
          hx,
          hy,
          52 + fullness * 120
        );
        if (objLen > BALL_RADIUS_PX) {
          strokeOutlined(
            hit.x + hx * (BALL_RADIUS_PX * 0.9),
            hit.y + hy * (BALL_RADIUS_PX * 0.9),
            hit.x + hx * objLen,
            hit.y + hy * objLen,
            "#ffffff",
            2.4,
            0.9
          );
        }

        // Cue ball deflection path (tangent shifted softly by follow / draw)
        const perpX = ux - fullness * hx;
        const perpY = uy - fullness * hy;
        const spinBlend = spinY * Math.pow(fullness, 0.65) * 0.58;
        const defX = perpX + ux * spinBlend;
        const defY = perpY + uy * spinBlend;
        const defMag = Math.hypot(defX, defY);
        if (defMag > 0.08) {
          const dux = defX / defMag;
          const duy = defY / defMag;
          const cueLen = this.clipRayToCloth(
            endX,
            endY,
            dux,
            duy,
            Math.min(78, 22 + defMag * 58)
          );
          if (cueLen > 8) {
            strokeOutlined(
              endX + dux * (BALL_RADIUS_PX * 0.9),
              endY + duy * (BALL_RADIUS_PX * 0.9),
              endX + dux * cueLen,
              endY + duy * cueLen,
              Math.abs(spinY) > 0.15 ? "#c9f04b" : "rgba(255, 255, 255, 0.9)",
              2.1,
              0.82
            );
          }
        }
      }

      // Ghost ball circle at exact impact center
      ctx.strokeStyle = "rgba(8, 13, 18, 0.78)";
      ctx.lineWidth = 4.6;
      ctx.beginPath();
      ctx.arc(endX, endY, BALL_RADIUS_PX - 0.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 2.3;
      ctx.beginPath();
      ctx.arc(endX, endY, BALL_RADIUS_PX - 0.5, 0, Math.PI * 2);
      ctx.stroke();

      // Tiny center pip inside ghost ball
      ctx.fillStyle = lineColor;
      ctx.beginPath();
      ctx.arc(endX, endY, 2.3, 0, Math.PI * 2);
      ctx.fill();

      // Illegal target indicator: pulsing red ring + X badge over wrong ball
      if (illegal) {
        const pulse = this.reducedMotion ? 1 : 1 + Math.sin(performance.now() * 0.012) * 0.09;
        ctx.strokeStyle = "#ff4760";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(hit.x, hit.y, (BALL_RADIUS_PX + 5) * pulse, 0, Math.PI * 2);
        ctx.stroke();

        // Crisp prohibition X right on ghost ball center
        const s = 4.6;
        ctx.strokeStyle = "#ff4760";
        ctx.lineWidth = 2.4;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(endX - s, endY - s);
        ctx.lineTo(endX + s, endY + s);
        ctx.moveTo(endX + s, endY - s);
        ctx.lineTo(endX - s, endY + s);
        ctx.stroke();
      }
    } else if (railNormal) {
      // Bank / kick cushion rebound preview (with side english hint!)
      let rx = ux - 2 * (ux * railNormal.nx + uy * railNormal.ny) * railNormal.nx;
      let ry = uy - 2 * (ux * railNormal.nx + uy * railNormal.ny) * railNormal.ny;
      if (Math.abs(spinX) > 0.05) {
        const kick = spinX * 0.34;
        if (railNormal.rail === "top") rx += kick;
        else if (railNormal.rail === "bottom") rx -= kick;
        else if (railNormal.rail === "left") ry -= kick;
        else if (railNormal.rail === "right") ry += kick;
      }
      const rMag = Math.hypot(rx, ry) || 1;
      const rux = rx / rMag;
      const ruy = ry / rMag;
      const bounceLen = this.clipRayToCloth(endX, endY, rux, ruy, 84);
      if (bounceLen > 10) {
        strokeOutlined(
          endX,
          endY,
          endX + rux * bounceLen,
          endY + ruy * bounceLen,
          Math.abs(spinX) > 0.15 ? "#c9f04b" : "rgba(255, 255, 255, 0.88)",
          2.0,
          0.72
        );
      }

      // Cushion contact ring
      ctx.strokeStyle = "rgba(8, 13, 18, 0.72)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(endX, endY, BALL_RADIUS_PX * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.9)";
      ctx.lineWidth = 1.9;
      ctx.beginPath();
      ctx.arc(endX, endY, BALL_RADIUS_PX * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    } else if (inPocketMouth) {
      // Warning amber ring when aiming cue straight into an open pocket!
      ctx.strokeStyle = "#f5b83b";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(endX, endY, BALL_RADIUS_PX * 0.75, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawEffects(ctx: CanvasRenderingContext2D) {
    const now = performance.now();
    this.effects = this.effects.filter((e) => now - e.startedAt < e.duration);
    for (const effect of this.effects) {
      if (now < effect.startedAt) continue;
      const progress = Math.max(0, Math.min(1, (now - effect.startedAt) / effect.duration));
      const alpha = (1 - progress) ** 1.5;
      ctx.save();
      ctx.globalAlpha = alpha * (effect.kind === "chalk" ? 0.55 : 0.78);
      const color =
        effect.kind === "pocket"
          ? "#c9f04b"
          : effect.kind === "chalk"
            ? "#d9eef8"
            : "#fff5dc";
      ctx.strokeStyle = color;
      ctx.lineWidth = effect.kind === "pocket" ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.arc(
        effect.x,
        effect.y,
        3 + progress * (effect.kind === "pocket" ? 24 : 18 * effect.strength),
        0,
        Math.PI * 2
      );
      ctx.stroke();

      ctx.lineWidth = 1.4;
      for (const p of effect.particles) {
        const s = progress * p.distance * 0.45;
        const e = progress * p.distance;
        ctx.beginPath();
        ctx.moveTo(effect.x + Math.cos(p.angle) * s, effect.y + Math.sin(p.angle) * s);
        ctx.lineTo(effect.x + Math.cos(p.angle) * e, effect.y + Math.sin(p.angle) * e);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  /** Pre-rendered championship table aligned 1:1 with `lib/games/pool.ts` rails & pocket jaws. */
  private drawTable(ctx: CanvasRenderingContext2D) {
    const t = FELT_THEMES[this.feltTheme];
    const { left: L, right: R, top: T, bottom: B } = TABLE_BOUNDS;
    const midX = (L + R) / 2;
    const outerX = L - 60;
    const outerY = T - 56;
    const outerW = R - L + 120;
    const outerH = B - T + 112;

    // 1. Deep outer ambient drop shadow
    ctx.save();
    ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
    ctx.shadowBlur = 28;
    ctx.shadowOffsetY = 12;
    const wood = ctx.createLinearGradient(outerX, outerY, outerX + outerW, outerY + outerH);
    wood.addColorStop(0, t.wood[0]);
    wood.addColorStop(0.24, t.wood[1]);
    wood.addColorStop(0.52, t.wood[2]);
    wood.addColorStop(0.78, t.wood[3]);
    wood.addColorStop(1, t.wood[4]);
    ctx.fillStyle = wood;
    ctx.beginPath();
    ctx.roundRect(outerX, outerY, outerW, outerH, 34);
    ctx.fill();
    ctx.restore();

    // 2. Sculpted inner wood rail bevel & grain
    const railX = outerX + 10;
    const railY = outerY + 10;
    const railW = outerW - 20;
    const railH = outerH - 20;
    const bevel = ctx.createLinearGradient(0, railY, 0, railY + railH);
    bevel.addColorStop(0, t.woodBevel[0]);
    bevel.addColorStop(0.08, t.woodBevel[1]);
    bevel.addColorStop(0.92, t.woodBevel[2]);
    bevel.addColorStop(1, t.woodBevel[1]);
    ctx.fillStyle = bevel;
    ctx.beginPath();
    ctx.roundRect(railX, railY, railW, railH, 26);
    ctx.fill();

    // Fine wood grain lines clipped to frame
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(railX, railY, railW, railH, 26);
    ctx.clip();
    for (let gy = railY + 4; gy < railY + railH; gy += 6) {
      ctx.strokeStyle = gy % 12 === 0 ? "rgba(255, 228, 190, 0.035)" : "rgba(15, 6, 2, 0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(railX, gy);
      ctx.bezierCurveTo(railX + railW * 0.3, gy - 2, railX + railW * 0.7, gy + 2, railX + railW, gy);
      ctx.stroke();
    }
    ctx.restore();

    // Hairline inlay borders
    ctx.strokeStyle = t.inlay;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(outerX + 5, outerY + 5, outerW - 10, outerH - 10, 30);
    ctx.stroke();
    ctx.strokeStyle = "rgba(0, 0, 0, 0.45)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(L - CUSHION_THICK - 2, T - CUSHION_THICK - 2, R - L + (CUSHION_THICK + 2) * 2, B - T + (CUSHION_THICK + 2) * 2, 14);
    ctx.stroke();

    // 3. Brushed metallic corner & side pocket castings (chrome / brass)
    const metalGrad = (cx: number, cy: number, rad: number) => {
      const g = ctx.createLinearGradient(cx - rad, cy - rad, cx + rad, cy + rad);
      g.addColorStop(0, t.metal[0]);
      g.addColorStop(0.35, t.metal[1]);
      g.addColorStop(0.68, t.metal[2]);
      g.addColorStop(1, t.metal[3]);
      return g;
    };
    const drawCornerCasting = (cx: number, cy: number, sx: number, sy: number) => {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(outerX, outerY, outerW, outerH, 34);
      ctx.clip();
      ctx.fillStyle = metalGrad(cx, cy, 52);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + sx * 86, cy);
      ctx.quadraticCurveTo(cx + sx * 86, cy + sy * 20, cx + sx * 68, cy + sy * 24);
      ctx.lineTo(cx + sx * 24, cy + sy * 68);
      ctx.quadraticCurveTo(cx + sx * 20, cy + sy * 86, cx, cy + sy * 86);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    };
    drawCornerCasting(outerX, outerY, 1, 1);
    drawCornerCasting(outerX + outerW, outerY, -1, 1);
    drawCornerCasting(outerX, outerY + outerH, 1, -1);
    drawCornerCasting(outerX + outerW, outerY + outerH, -1, -1);

    // Side pocket metal plates
    for (const py of [outerY, outerY + outerH - 22]) {
      ctx.save();
      ctx.fillStyle = metalGrad(midX, py + 11, 44);
      ctx.beginPath();
      ctx.roundRect(midX - 42, py, 84, 22, 6);
      ctx.fill();
      ctx.strokeStyle = "rgba(0,0,0,0.35)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // 4. Playing cloth bed (extends under cushions for seamless pocket openings)
    const bedX = L - CUSHION_THICK;
    const bedY = T - CUSHION_THICK;
    const bedW = R - L + CUSHION_THICK * 2;
    const bedH = B - T + CUSHION_THICK * 2;
    const cloth = ctx.createRadialGradient(
      midX,
      (T + B) * 0.48,
      30,
      midX,
      (T + B) * 0.5,
      540
    );
    cloth.addColorStop(0, t.cloth[0]);
    cloth.addColorStop(0.58, t.cloth[1]);
    cloth.addColorStop(1, t.cloth[2]);
    ctx.fillStyle = cloth;
    ctx.beginPath();
    ctx.roundRect(bedX, bedY, bedW, bedH, 12);
    ctx.fill();

    // Subtle woven baize texture + overhead lamp sheen
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(bedX, bedY, bedW, bedH, 12);
    ctx.clip();
    for (let yy = bedY; yy < bedY + bedH; yy += 4) {
      ctx.strokeStyle = yy % 8 === 0 ? "rgba(255,255,255,0.018)" : "rgba(0,0,0,0.024)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bedX, yy);
      ctx.lineTo(bedX + bedW, yy);
      ctx.stroke();
    }
    for (let xx = bedX; xx < bedX + bedW; xx += 6) {
      ctx.strokeStyle = "rgba(255,255,255,0.012)";
      ctx.beginPath();
      ctx.moveTo(xx, bedY);
      ctx.lineTo(xx, bedY + bedH);
      ctx.stroke();
    }
    const lamp = ctx.createRadialGradient(midX, (T + B) / 2, 20, midX, (T + B) / 2, 370);
    lamp.addColorStop(0, "rgba(255, 255, 232, 0.08)");
    lamp.addColorStop(0.65, "rgba(255, 255, 232, 0.01)");
    lamp.addColorStop(1, "rgba(0, 0, 0, 0.16)");
    ctx.fillStyle = lamp;
    ctx.fillRect(bedX, bedY, bedW, bedH);

    // 5. Head string (baulk line at x = 0.24 * TABLE_W) & spots
    const headX = L + TABLE_W * 0.24 * UNIT_PX;
    const footX = L + TABLE_W * 0.72 * UNIT_PX;
    const midY = (T + B) / 2;
    ctx.strokeStyle = t.lineMark;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(headX, T);
    ctx.lineTo(headX, B);
    ctx.stroke();

    // Spots (break, centre, foot rack apex)
    for (const [sx, sy, big] of [
      [headX, midY, false],
      [midX, midY, false],
      [footX, midY, true],
    ] as const) {
      ctx.fillStyle = t.lineMark;
      ctx.beginPath();
      ctx.arc(sx, sy, big ? 3.4 : 2.5, 0, Math.PI * 2);
      ctx.fill();
      if (big) {
        ctx.strokeStyle = t.lineMark;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(sx, sy, 7.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Subtle inset drop shadow under all 6 cushion noses
    ctx.fillStyle = "rgba(0, 0, 0, 0.22)";
    ctx.fillRect(L, T, R - L, 6);
    ctx.fillRect(L, B - 5, R - L, 5);
    ctx.fillRect(L, T, 6, B - T);
    ctx.fillRect(R - 6, T, 6, B - T);
    ctx.restore();

    // 6. Sculpted 3D Cushions + exact angled pocket jaws (1:1 with `CUSHION_SEGMENTS`!)
    const drawCushionPoly = (pts: [number, number][], grad: CanvasGradient) => {
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.42)";
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = grad;
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Dark underside lip + faint top specular nose edge
      ctx.strokeStyle = t.cushionJaw;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      pts.forEach(([px, py], i) => (i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
      ctx.closePath();
      ctx.stroke();
    };

    const jawCorner = CUSHION_THICK;
    const jawSide = 6.5;

    // Top-left cushion
    const gTop = ctx.createLinearGradient(0, T - CUSHION_THICK, 0, T);
    gTop.addColorStop(0, t.cushionSide);
    gTop.addColorStop(0.7, t.cushionTop);
    gTop.addColorStop(1, t.cushionJaw);
    drawCushionPoly(
      [
        [L + CORNER_OPEN_PX - jawCorner, T - CUSHION_THICK],
        [midX - SIDE_OPEN_PX + jawSide, T - CUSHION_THICK],
        [midX - SIDE_OPEN_PX, T],
        [L + CORNER_OPEN_PX, T],
      ],
      gTop
    );
    // Top-right cushion
    drawCushionPoly(
      [
        [midX + SIDE_OPEN_PX - jawSide, T - CUSHION_THICK],
        [R - CORNER_OPEN_PX + jawCorner, T - CUSHION_THICK],
        [R - CORNER_OPEN_PX, T],
        [midX + SIDE_OPEN_PX, T],
      ],
      gTop
    );

    // Bottom-left & bottom-right cushions
    const gBot = ctx.createLinearGradient(0, B + CUSHION_THICK, 0, B);
    gBot.addColorStop(0, t.cushionSide);
    gBot.addColorStop(0.7, t.cushionTop);
    gBot.addColorStop(1, t.cushionJaw);
    drawCushionPoly(
      [
        [L + CORNER_OPEN_PX - jawCorner, B + CUSHION_THICK],
        [midX - SIDE_OPEN_PX + jawSide, B + CUSHION_THICK],
        [midX - SIDE_OPEN_PX, B],
        [L + CORNER_OPEN_PX, B],
      ],
      gBot
    );
    drawCushionPoly(
      [
        [midX + SIDE_OPEN_PX - jawSide, B + CUSHION_THICK],
        [R - CORNER_OPEN_PX + jawCorner, B + CUSHION_THICK],
        [R - CORNER_OPEN_PX, B],
        [midX + SIDE_OPEN_PX, B],
      ],
      gBot
    );

    // Left continuous short cushion (NO fake middle gap!)
    const gLeft = ctx.createLinearGradient(L - CUSHION_THICK, 0, L, 0);
    gLeft.addColorStop(0, t.cushionSide);
    gLeft.addColorStop(0.72, t.cushionTop);
    gLeft.addColorStop(1, t.cushionJaw);
    drawCushionPoly(
      [
        [L - CUSHION_THICK, T + CORNER_OPEN_PX - jawCorner],
        [L, T + CORNER_OPEN_PX],
        [L, B - CORNER_OPEN_PX],
        [L - CUSHION_THICK, B - CORNER_OPEN_PX + jawCorner],
      ],
      gLeft
    );

    // Right continuous short cushion (NO fake middle gap!)
    const gRight = ctx.createLinearGradient(R + CUSHION_THICK, 0, R, 0);
    gRight.addColorStop(0, t.cushionSide);
    gRight.addColorStop(0.72, t.cushionTop);
    gRight.addColorStop(1, t.cushionJaw);
    drawCushionPoly(
      [
        [R + CUSHION_THICK, T + CORNER_OPEN_PX - jawCorner],
        [R, T + CORNER_OPEN_PX],
        [R, B - CORNER_OPEN_PX],
        [R + CUSHION_THICK, B - CORNER_OPEN_PX + jawCorner],
      ],
      gRight
    );

    // 7. Crisp bright nose specular line on each cushion
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(L + CORNER_OPEN_PX, T - 1);
    ctx.lineTo(midX - SIDE_OPEN_PX, T - 1);
    ctx.moveTo(midX + SIDE_OPEN_PX, T - 1);
    ctx.lineTo(R - CORNER_OPEN_PX, T - 1);
    ctx.moveTo(L + CORNER_OPEN_PX, B + 1);
    ctx.lineTo(midX - SIDE_OPEN_PX, B + 1);
    ctx.moveTo(midX + SIDE_OPEN_PX, B + 1);
    ctx.lineTo(R - CORNER_OPEN_PX, B + 1);
    ctx.moveTo(L - 1, T + CORNER_OPEN_PX);
    ctx.lineTo(L - 1, B - CORNER_OPEN_PX);
    ctx.moveTo(R + 1, T + CORNER_OPEN_PX);
    ctx.lineTo(R + 1, B - CORNER_OPEN_PX);
    ctx.stroke();
    ctx.restore();

    // 8. Six deep leather-lined pockets aligned 1:1 with `POCKET_WELLS`
    for (const well of POCKET_WELLS) {
      const wp = this.poolToWorld(well);
      const pr = well.corner ? 28.5 : 23.5;

      // Outer leather drop bezel
      ctx.save();
      const rim = ctx.createRadialGradient(wp.x, wp.y, pr * 0.52, wp.x, wp.y, pr + 6);
      rim.addColorStop(0, "#020404");
      rim.addColorStop(0.62, "#0c0f10");
      rim.addColorStop(0.84, "#241710");
      rim.addColorStop(1, "rgba(10, 6, 4, 0.0)");
      ctx.fillStyle = rim;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, pr + 6, 0, Math.PI * 2);
      ctx.fill();

      // Deep dark pocket hole
      const hole = ctx.createRadialGradient(wp.x - 2, wp.y - 3, 2, wp.x, wp.y, pr);
      hole.addColorStop(0, "#000000");
      hole.addColorStop(0.75, "#050708");
      hole.addColorStop(1, "#181d1e");
      ctx.fillStyle = hole;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, pr, 0, Math.PI * 2);
      ctx.fill();

      // Subtle inner rim highlight
      ctx.strokeStyle = "rgba(255, 240, 210, 0.14)";
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(wp.x, wp.y, pr - 0.8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 9. Pearl diamond sights at exact standard billiard 1/8th & 1/4th stations
    const spanX = R - L;
    const spanY = B - T;
    const sightTopY = outerY + 21;
    const sightBotY = outerY + outerH - 21;
    const sightLeftX = outerX + 21;
    const sightRightX = outerX + outerW - 21;
    for (const frac of [1 / 8, 2 / 8, 3 / 8, 5 / 8, 6 / 8, 7 / 8]) {
      const dx = L + spanX * frac;
      this.drawSight(ctx, dx, sightTopY);
      this.drawSight(ctx, dx, sightBotY);
    }
    for (const frac of [1 / 4, 2 / 4, 3 / 4]) {
      const dy = T + spanY * frac;
      this.drawSight(ctx, sightLeftX, dy);
      this.drawSight(ctx, sightRightX, dy);
    }
  }

  private drawSight(ctx: CanvasRenderingContext2D, x: number, y: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "rgba(18, 12, 8, 0.55)";
    ctx.fillRect(-3.8, -3.8, 7.6, 7.6);
    const pearl = ctx.createLinearGradient(-3, -3, 3, 3);
    pearl.addColorStop(0, "#fffdf5");
    pearl.addColorStop(1, "#d9ccb2");
    ctx.fillStyle = pearl;
    ctx.fillRect(-2.6, -2.6, 5.2, 5.2);
    ctx.restore();
  }

  private drawCue(
    ctx: CanvasRenderingContext2D,
    ball: { x: number; y: number; radius: number },
    angle: number,
    power: number,
    spinX: number,
    strikeProgress: number | null,
    pulling: boolean
  ) {
    const style = CUE_STYLES[this.cueStyle];
    const { x, y } = ball;
    const pull = pulling ? 6 + Math.max(0, Math.min(1, power)) * 78 : 10;
    const restingGap = ball.radius + 5 + pull;
    let start = restingGap;
    if (strikeProgress !== null) {
      const ease = (p: number) => 1 - (1 - Math.max(0, Math.min(1, p))) ** 3;
      const launchGap = ball.radius + 5 + (6 + Math.max(0, Math.min(1, power)) * 78);
      if (strikeProgress <= 0.42) {
        start = launchGap - (launchGap - ball.radius - 0.5) * ease(strikeProgress / 0.42);
      } else {
        start =
          ball.radius +
          0.5 +
          (launchGap - ball.radius - 0.5) * 0.25 * ease((strikeProgress - 0.42) / 0.58);
      }
    }

    const lateralOffset = spinX * (ball.radius * 0.36);
    const length = 335;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.translate(0, lateralOffset);
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    const tip = -start;
    const shaftBack = tip - 210;
    const buttBack = tip - length;

    // Grounded soft shadow under cue stick
    ctx.save();
    ctx.translate(2, 5);
    ctx.fillStyle = "rgba(0, 0, 0, 0.36)";
    ctx.beginPath();
    ctx.moveTo(tip, -2.2);
    ctx.lineTo(tip - 10, -3.1);
    ctx.lineTo(shaftBack, -4.3);
    ctx.lineTo(buttBack, -7.8);
    ctx.lineTo(buttBack, 7.8);
    ctx.lineTo(shaftBack, 4.3);
    ctx.lineTo(tip - 10, 3.1);
    ctx.lineTo(tip, 2.2);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Butt handle
    const butt = ctx.createLinearGradient(0, -8, 0, 8);
    style.butt.forEach((c, i) => butt.addColorStop(i / (style.butt.length - 1), c));
    ctx.fillStyle = butt;
    ctx.beginPath();
    ctx.moveTo(shaftBack - 3, -4.3);
    ctx.lineTo(buttBack, -7.8);
    ctx.quadraticCurveTo(buttBack - 4, 0, buttBack, 7.8);
    ctx.lineTo(shaftBack - 3, 4.3);
    ctx.closePath();
    ctx.fill();

    // Tapered maple/composite shaft
    const shaft = ctx.createLinearGradient(0, -4.3, 0, 4.3);
    style.shaft.forEach((c, i) => shaft.addColorStop(i / (style.shaft.length - 1), c));
    ctx.fillStyle = shaft;
    ctx.beginPath();
    ctx.moveTo(tip - 11, -2.85);
    ctx.lineTo(shaftBack, -4.3);
    ctx.lineTo(shaftBack, 4.3);
    ctx.lineTo(tip - 11, 2.85);
    ctx.closePath();
    ctx.fill();

    // Overhead glossy highlight streak
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(buttBack + 12, -3.8);
    ctx.lineTo(tip - 12, -1.6);
    ctx.stroke();

    // Accent inlays
    ctx.globalAlpha = 0.85;
    this.drawCueInlay(ctx, style, buttBack, shaftBack);
    ctx.globalAlpha = 1;

    const band = (at: number, hw: number, color: string) => {
      ctx.fillStyle = color;
      ctx.fillRect(at - hw, -4.5, hw * 2, 9);
      ctx.fillStyle = "rgba(255,255,255,0.48)";
      ctx.fillRect(at - hw, -4.5, 1, 9);
    };
    band(shaftBack - 2, 2.3, style.ring);
    band(shaftBack - 10, 1.4, style.contrast);
    band(buttBack + 8, 2.6, style.ring);
    band(buttBack + 16, 1.6, style.contrast);

    // Ferrule + blue chalked leather tip
    ctx.fillStyle = "#f2ecda";
    ctx.fillRect(tip - 9, -2.75, 6.8, 5.5);
    ctx.fillStyle = "#2b3340";
    ctx.fillRect(tip - 2.3, -2.4, 1.6, 4.8);
    ctx.fillStyle = style.tip;
    ctx.beginPath();
    ctx.roundRect(tip - 1, -2.3, 2.4, 4.6, [0, 2, 2, 0]);
    ctx.fill();

    // Subtle bumper cap
    ctx.fillStyle = "#181a20";
    ctx.beginPath();
    ctx.arc(buttBack - 1, 0, 5.5, Math.PI * 0.5, Math.PI * 1.5);
    ctx.fill();

    ctx.restore();
  }

  private drawCueInlay(
    ctx: CanvasRenderingContext2D,
    style: (typeof CUE_STYLES)[CueStyleName],
    buttBack: number,
    shaftBack: number
  ) {
    ctx.save();
    ctx.strokeStyle = style.accent;
    ctx.lineWidth = 1;
    if (style.inlay === "diamonds") {
      for (let i = 0; i < 3; i++) {
        const x = buttBack + 32 + i * 21;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + 6, -3);
        ctx.lineTo(x + 12, 0);
        ctx.lineTo(x + 6, 3);
        ctx.closePath();
        ctx.stroke();
      }
    } else if (style.inlay === "chevrons") {
      for (let i = 0; i < 3; i++) {
        const x = buttBack + 28 + i * 20;
        ctx.beginPath();
        ctx.moveTo(x, -3);
        ctx.lineTo(x + 8, 0);
        ctx.lineTo(x, 3);
        ctx.stroke();
      }
    } else {
      for (const y of [-2.4, 2.4]) {
        ctx.beginPath();
        ctx.moveTo(buttBack + 26, y);
        ctx.lineTo(shaftBack - 24, y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** Glossy 3D-lit billiard ball with directional lamp shadow, pseudo-sphere roll, and pocket-drop animation. */
  private drawBall(ctx: CanvasRenderingContext2D, ball: RenderBall) {
    let radius = ball.radius || BALL_RADIUS_PX;
    let x = ball.x;
    let y = ball.y;
    let alpha = 1;
    let drop = 0;

    if ((ball.dropProgress ?? 0) > 0) {
      drop = Math.max(0, Math.min(1, ball.dropProgress ?? 0));
      const ease = drop * drop * (3 - 2 * drop);
      if (Number.isFinite(ball.pocketX) && Number.isFinite(ball.pocketY)) {
        x += ((ball.pocketX as number) - x) * ease;
        y += ((ball.pocketY as number) - y) * ease;
      }
      radius *= 1 - 0.68 * ease;
      alpha = 1 - 0.94 * ease;
    }

    if (radius < 1.5 || alpha <= 0.02) return;

    // Directional soft drop shadow projecting gently away from overhead center lamp
    const cx = WORLD_W * 0.5;
    const cy = WORLD_H * 0.5;
    const sx = Math.max(-3.2, Math.min(3.2, (x - cx) * 0.008)) + 1.4;
    const sy = Math.max(-2.4, Math.min(2.4, (y - cy) * 0.008)) + 3.2;

    ctx.save();
    ctx.globalAlpha = alpha;

    if (drop < 0.7) {
      ctx.fillStyle = `rgba(0, 0, 0, ${0.38 * (1 - drop)})`;
      ctx.beginPath();
      ctx.ellipse(
        x + sx,
        y + sy + radius * 0.14,
        radius * 1.02,
        radius * 0.88,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
    }

    const color = ball.isCue ? "#f7f5eb" : BALL_COLORS[ball.number] ?? "#ffffff";
    const speed = Math.hypot(ball.vx, ball.vy);
    const phase = ball.rollPhase ?? 0;
    const rot = ball.rotation ?? 0;

    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.clip();

    if (ball.type === "stripe") {
      // Ivory white base sphere
      ctx.fillStyle = "#faf8f0";
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      // Colored equatorial band that rotates & shifts subtly as the ball rolls
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      const bandShift = Math.sin(phase) * radius * 0.28;
      ctx.fillStyle = color;
      ctx.fillRect(-radius * 1.2, bandShift - radius * 0.54, radius * 2.4, radius * 1.08);
      ctx.restore();
    } else {
      ctx.fillStyle = color;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    // Number disc (tracks subtle roll phase while moving, clean & sharp at rest)
    if (!ball.isCue && ball.number) {
      const discShift = speed > 12 ? Math.sin(phase * 0.9) * radius * 0.22 : 0;
      const dx = Math.cos(rot) * discShift;
      const dy = Math.sin(rot) * discShift;
      const foreshorten = speed > 12 ? Math.max(0.72, Math.cos(discShift / radius)) : 1;

      ctx.save();
      ctx.translate(x + dx, y + dy);
      ctx.rotate(rot * (speed > 20 ? 0.35 : 0.15));
      ctx.scale(foreshorten, 1);
      ctx.fillStyle = "#fffdf6";
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.43, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#12151a";
      ctx.font = `800 ${Math.max(7.5, radius * 0.68)}px "Barlow Condensed", "Barlow", Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(ball.number), 0, 0.4);
      ctx.restore();
    } else if (ball.isCue) {
      // Iconic Aramith red training dot that visibly rolls on the cue ball!
      const dotX = Math.cos(rot) * Math.sin(phase) * radius * 0.48;
      const dotY = Math.sin(rot) * Math.sin(phase) * radius * 0.48;
      if (Math.cos(phase) > -0.25) {
        ctx.fillStyle = "rgba(210, 42, 42, 0.72)";
        ctx.beginPath();
        ctx.arc(x + dotX, y + dotY, Math.max(1.3, radius * 0.13), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Stationary overhead 3D spherical shading dome (gives rich phenolic depth)
    const shade = ctx.createRadialGradient(
      x - radius * 0.34,
      y - radius * 0.38,
      radius * 0.08,
      x + radius * 0.08,
      y + radius * 0.12,
      radius * 1.18
    );
    shade.addColorStop(0, "rgba(255, 255, 255, 0.42)");
    shade.addColorStop(0.26, "rgba(255, 255, 255, 0.04)");
    shade.addColorStop(0.68, "rgba(0, 0, 0, 0.10)");
    shade.addColorStop(1, "rgba(0, 0, 0, 0.54)");
    ctx.fillStyle = shade;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);

    // Sharp dual overhead lamp specular glint
    ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
    ctx.beginPath();
    ctx.ellipse(
      x - radius * 0.34,
      y - radius * 0.36,
      radius * 0.25,
      radius * 0.15,
      -Math.PI / 4,
      0,
      Math.PI * 2
    );
    ctx.fill();

    ctx.restore();

    // Subtle crisp edge rim for strong silhouette on every felt color
    ctx.strokeStyle = ball.number === 8 ? "rgba(255, 255, 255, 0.28)" : "rgba(0, 0, 0, 0.32)";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(x, y, radius - 0.35, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }
}
