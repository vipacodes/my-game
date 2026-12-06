const WORLD_W = 980;
const WORLD_H = 560;
const TABLE_BOUNDS = { left: 98, right: 882, top: 87, bottom: 473 };
const BALL_RADIUS = 14;

export const CUE_STYLES = {
  maple: { label: "Maple & Brass", butt: ["#2a130d", "#985126", "#31170e"], shaft: ["#62401e", "#f0d59a", "#c48b4c", "#f5dca7", "#4e2b17"], accent: "#d5a45e", contrast: "#8bc4c7", ring: "#d9c69c", tip: "#2679a0", inlay: "diamonds" },
  ocean: { label: "Ocean Glass", butt: ["#071827", "#126678", "#071522"], shaft: ["#253a4a", "#deedf0", "#82afba", "#f0faf6", "#29414d"], accent: "#4de3d4", contrast: "#b4e8f4", ring: "#bfd7de", tip: "#237eaa", inlay: "parallel" },
  ember: { label: "Emberline", butt: ["#280b0a", "#a93420", "#30100b"], shaft: ["#502115", "#f1c68f", "#c8753d", "#f8dfad", "#432015"], accent: "#ff8254", contrast: "#f3d48f", ring: "#e8c292", tip: "#563a37", inlay: "chevrons" },
  jade: { label: "Jade Regent", butt: ["#081b13", "#176044", "#071710"], shaft: ["#39412d", "#e6d9a6", "#b69a5b", "#f8e9bd", "#352719"], accent: "#55d7a0", contrast: "#e2c36f", ring: "#d9c98f", tip: "#25866b", inlay: "diamonds" },
  carbon: { label: "Carbon Pulse", butt: ["#090d16", "#303b50", "#070a11"], shaft: ["#4c5361", "#e3e7eb", "#929eac", "#fafcff", "#353d49"], accent: "#61dfff", contrast: "#ff9b63", ring: "#ccd7e4", tip: "#398bb2", inlay: "parallel" },
} as const;

export type CueStyleName = keyof typeof CUE_STYLES;
export type PoolAim = { angle: number; power: number };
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
  spin?: number;
  rotation?: number;
  radius: number;
  pocketed: boolean;
  dropProgress?: number;
  pocketX?: number | null;
  pocketY?: number | null;
};

type RenderRoom = {
  state: string;
  players?: { group?: string | null }[];
  match: {
    balls: RenderBall[];
    turnIndex: number;
    status: string;
    shotInProgress: boolean;
    ballInHand: boolean;
    cueBallPlaced: boolean;
  };
};

/** Canvas renderer adapted from the supplied pool source for ArenaHub's room view. */
export class PoolRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private tableCanvas: HTMLCanvasElement;
  private cueStyle: CueStyleName = "maple";
  private effects: { kind: "impact" | "pocket"; x: number; y: number; startedAt: number; duration: number; strength: number; particles: { angle: number; distance: number }[] }[] = [];
  private cueStrike: { angle: number; power: number; cueX: number; cueY: number; shotId?: number; startedAt: number } | null = null;
  private previousBalls = new Map<number, { x: number; y: number; vx: number; vy: number; pocketed: boolean }>();
  private pocketedIds = new Set<number>();
  private shakeAt = 0;
  private shakeStrength = 0;
  private pixelRatio = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is not supported in this browser.");
    this.ctx = ctx;
    this.tableCanvas = document.createElement("canvas");
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.tableCanvas.width = Math.floor(WORLD_W * ratio);
    this.tableCanvas.height = Math.floor(WORLD_H * ratio);
    const tableContext = this.tableCanvas.getContext("2d");
    if (!tableContext) throw new Error("Canvas is not supported in this browser.");
    tableContext.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.drawTable(tableContext);
    this.resize();
  }

  setCueStyle(style: string) {
    if (style in CUE_STYLES) this.cueStyle = style as CueStyleName;
  }

  playCueStrike(shot: { angle: number; power: number; cueX: number; cueY: number; shotId?: number }) {
    if (this.cueStrike?.shotId === shot.shotId) return;
    this.cueStrike = { ...shot, startedAt: performance.now() };
  }

  addImpact(x: number, y: number, intensity = 1) {
    const strength = Math.max(0.25, Math.min(1, intensity));
    this.effects.push({
      kind: "impact", x, y, startedAt: performance.now(), duration: 460, strength,
      particles: Array.from({ length: 12 }, (_, index) => ({ angle: index * Math.PI / 6 + (Math.random() - 0.5) * 0.16, distance: 26 + Math.random() * 28 })),
    });
    this.shakeAt = performance.now();
    this.shakeStrength = Math.max(this.shakeStrength, 2 + strength * 5);
  }

  addPocket(x: number, y: number) {
    this.effects.push({
      kind: "pocket", x, y, startedAt: performance.now(), duration: 720, strength: 1,
      particles: Array.from({ length: 16 }, (_, index) => ({ angle: index * Math.PI / 8, distance: 24 + (index % 4) * 9 })),
    });
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.pixelRatio = ratio;
    const width = this.canvas.clientWidth || WORLD_W;
    const height = this.canvas.clientHeight || WORLD_H;
    const pixelWidth = Math.floor(width * ratio);
    const pixelHeight = Math.floor(height * ratio);
    if (this.canvas.width !== pixelWidth || this.canvas.height !== pixelHeight) {
      this.canvas.width = pixelWidth;
      this.canvas.height = pixelHeight;
    }
    this.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  layout() {
    const rect = this.canvas.getBoundingClientRect();
    const width = rect.width || WORLD_W;
    const height = rect.height || WORLD_H;
    const scale = Math.min((width - 12) / WORLD_W, (height - 12) / WORLD_H);
    return { width, height, scale, ox: (width - WORLD_W * scale) / 2, oy: (height - WORLD_H * scale) / 2 };
  }

  poolToWorld(point: PoolPoint): PoolPoint {
    return {
      x: TABLE_BOUNDS.left + (point.x / 2) * (TABLE_BOUNDS.right - TABLE_BOUNDS.left),
      y: TABLE_BOUNDS.top + point.y * (TABLE_BOUNDS.bottom - TABLE_BOUNDS.top),
    };
  }

  worldToPool(point: PoolPoint): PoolPoint {
    return {
      x: ((point.x - TABLE_BOUNDS.left) / (TABLE_BOUNDS.right - TABLE_BOUNDS.left)) * 2,
      y: (point.y - TABLE_BOUNDS.top) / (TABLE_BOUNDS.bottom - TABLE_BOUNDS.top),
    };
  }

  screenToWorld(clientX: number, clientY: number): PoolPoint {
    const rect = this.canvas.getBoundingClientRect();
    const layout = this.layout();
    return {
      x: (clientX - rect.left - layout.ox) / layout.scale,
      y: (clientY - rect.top - layout.oy) / layout.scale,
    };
  }

  canPlaceCueBall(room: RenderRoom, position: PoolPoint) {
    const cue = room.match.balls.find((ball) => ball.isCue);
    if (!cue || position.x < TABLE_BOUNDS.left + BALL_RADIUS || position.x > TABLE_BOUNDS.right - BALL_RADIUS || position.y < TABLE_BOUNDS.top + BALL_RADIUS || position.y > TABLE_BOUNDS.bottom - BALL_RADIUS) return false;
    return !room.match.balls.some((ball) => !ball.isCue && !ball.pocketed && Math.hypot(ball.x - position.x, ball.y - position.y) < ball.radius + cue.radius);
  }

  canShoot(room: RenderRoom, angle: number) {
    const cue = room.match.balls.find((ball) => ball.isCue && !ball.pocketed);
    if (!cue) return false;
    const { hit } = this.findAimTarget(cue, room.match.balls, angle);
    if (!hit) return true;
    const group = room.players?.[room.match.turnIndex]?.group;
    const eightOpen = !!group && !room.match.balls.some((ball) => ball.type === group && !ball.pocketed);
    return hit.number === 8 ? eightOpen : !group || hit.type === group;
  }

  findAimTarget(cue: RenderBall, balls: RenderBall[], angle: number) {
    const ux = Math.cos(angle), uy = Math.sin(angle);
    let distance = 520;
    let hit: RenderBall | null = null;
    for (const ball of balls) {
      if (ball.isCue || ball.pocketed) continue;
      const dx = ball.x - cue.x, dy = ball.y - cue.y;
      const along = dx * ux + dy * uy;
      if (along <= 0) continue;
      const perpendicular = Math.abs(dx * uy - dy * ux);
      const combinedRadius = cue.radius + ball.radius;
      if (perpendicular >= combinedRadius) continue;
      const candidateDistance = along - Math.sqrt(combinedRadius ** 2 - perpendicular ** 2);
      if (candidateDistance < distance) { distance = candidateDistance; hit = ball; }
    }
    return { distance, hit };
  }

  draw(room: RenderRoom, aim: PoolAim | null = null, cuePlacement: PoolPoint | null = null) {
    const ctx = this.ctx;
    const layout = this.layout();
    const width = layout.width;
    const height = layout.height;
    ctx.clearRect(0, 0, width, height);
    const background = ctx.createRadialGradient(width / 2, height / 2, 20, width / 2, height / 2, Math.max(width, height) * 0.7);
    background.addColorStop(0, "#173b2b");
    background.addColorStop(1, "#06120e");
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);

    const shakeElapsed = performance.now() - this.shakeAt;
    const shake = shakeElapsed < 170 ? Math.sin(shakeElapsed * 0.11) * this.shakeStrength * (1 - shakeElapsed / 170) : 0;
    if (!shake) this.shakeStrength = 0;
    ctx.save();
    ctx.translate(layout.ox + shake, layout.oy - shake * 0.35);
    ctx.scale(layout.scale, layout.scale);
    ctx.drawImage(this.tableCanvas, 0, 0, this.tableCanvas.width, this.tableCanvas.height, 0, 0, WORLD_W, WORLD_H);

    const balls = room.match.balls || [];
    const cue = balls.find((ball) => ball.isCue && !ball.pocketed);
    const hasBallInHand = room.match.ballInHand && !room.match.cueBallPlaced;
    if (aim && room.state === "playing" && !room.match.shotInProgress && cue) this.drawPrediction(ctx, cue, balls, aim.angle, layout.scale, room);

    for (const ball of balls) {
      if (ball.isCue && hasBallInHand) continue;
      if (!ball.pocketed || ((ball.dropProgress ?? 0) > 0 && (ball.dropProgress ?? 0) < 1)) this.drawBall(ctx, ball);
      if (ball.pocketed && !this.pocketedIds.has(ball.id)) {
        this.pocketedIds.add(ball.id);
        this.addPocket(ball.pocketX ?? ball.x, ball.pocketY ?? ball.y);
      } else if (!ball.pocketed) {
        this.pocketedIds.delete(ball.id);
      }
      const previous = this.previousBalls.get(ball.id);
      if (previous && !previous.pocketed && !ball.pocketed) {
        const velocityDelta = Math.hypot(ball.vx - previous.vx, ball.vy - previous.vy);
        if (velocityDelta > 80) this.addImpact(ball.x, ball.y, Math.min(1, velocityDelta / 500));
      }
      this.previousBalls.set(ball.id, { x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy, pocketed: ball.pocketed });
    }

    if (cuePlacement && hasBallInHand) {
      const cueBall = balls.find((ball) => ball.isCue);
      if (cueBall) this.drawCuePlacement(ctx, cueBall, cuePlacement, this.canPlaceCueBall(room, cuePlacement), layout.scale);
    }

    if (aim && room.state === "playing" && !room.match.shotInProgress && cue) {
      this.drawCue(ctx, cue, aim.angle, aim.power);
    } else if (this.cueStrike) {
      const progress = (performance.now() - this.cueStrike.startedAt) / 240;
      if (progress < 1) {
        const alpha = progress > 0.88 ? Math.max(0, (1 - progress) / 0.12) : 1;
        ctx.save();
        ctx.globalAlpha = alpha;
        this.drawCue(ctx, { x: this.cueStrike.cueX, y: this.cueStrike.cueY, radius: BALL_RADIUS } as RenderBall, this.cueStrike.angle, this.cueStrike.power, progress);
        ctx.restore();
      } else this.cueStrike = null;
    }

    this.drawEffects(ctx, layout.scale);
    ctx.restore();
  }

  private drawCuePlacement(ctx: CanvasRenderingContext2D, cue: RenderBall, position: PoolPoint, valid: boolean, scale: number) {
    ctx.save();
    ctx.globalAlpha = 0.76;
    this.drawBall(ctx, { ...cue, ...position, pocketed: false, dropProgress: 0, rotation: 0 });
    ctx.strokeStyle = valid ? "#b8f58a" : "#ff5267";
    ctx.lineWidth = 2.4 / scale;
    ctx.setLineDash([5 / scale, 4 / scale]);
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 10 / scale;
    ctx.beginPath();
    ctx.arc(position.x, position.y, cue.radius + 5 / scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawPrediction(ctx: CanvasRenderingContext2D, cue: RenderBall, balls: RenderBall[], angle: number, scale: number, room: RenderRoom) {
    const ux = Math.cos(angle), uy = Math.sin(angle);
    const { distance, hit } = this.findAimTarget(cue, balls, angle);
    const group = room.players?.[room.match.turnIndex]?.group;
    const eightOpen = !!group && !balls.some((ball) => ball.type === group && !ball.pocketed);
    const illegal = !!hit && (hit.number === 8 ? !eightOpen : !!group && hit.type !== group);
    const color = illegal ? "#ff405c" : "#c6ff9f";
    const endX = cue.x + ux * distance, endY = cue.y + uy * distance;
    ctx.save();
    ctx.setLineDash([8 / scale, 7 / scale]);
    ctx.lineWidth = 2.8 / scale;
    ctx.strokeStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = illegal ? 13 / scale : 5 / scale;
    ctx.beginPath();
    ctx.moveTo(cue.x, cue.y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.setLineDash([]);
    if (hit) {
      const nx = hit.x - endX, ny = hit.y - endY, n = Math.hypot(nx, ny) || 1;
      const hx = nx / n, hy = ny / n;
      ctx.strokeStyle = illegal ? "rgba(255,64,92,.9)" : "rgba(139,255,211,.78)";
      ctx.lineWidth = 2 / scale;
      ctx.setLineDash([5 / scale, 8 / scale]);
      ctx.beginPath();
      ctx.moveTo(hit.x, hit.y);
      ctx.lineTo(hit.x + hx * 100, hit.y + hy * 100);
      ctx.stroke();
      ctx.setLineDash([]);
      const pulse = 1 + Math.sin(performance.now() * 0.014) * 0.12;
      ctx.lineWidth = 2.8 / scale;
      ctx.beginPath();
      ctx.arc(hit.x, hit.y, (hit.radius + 7 / scale) * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(endX, endY, 4 / scale, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
    }
    ctx.restore();
  }

  private drawEffects(ctx: CanvasRenderingContext2D, scale: number) {
    const now = performance.now();
    this.effects = this.effects.filter((effect) => now - effect.startedAt < effect.duration);
    for (const effect of this.effects) {
      const progress = Math.max(0, Math.min(1, (now - effect.startedAt) / effect.duration));
      const alpha = (1 - progress) ** 1.35;
      const impact = effect.kind === "impact";
      const color = impact ? "#b8f58a" : "#f0ca7e";
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.shadowColor = impact ? "#6dffcf" : "#e3b967";
      ctx.shadowBlur = 16 / scale;
      for (let ring = 0; ring < 2; ring += 1) {
        ctx.lineWidth = (impact ? 3.2 : 2.6) / scale;
        ctx.beginPath();
        ctx.arc(effect.x, effect.y, 5 + progress * (impact ? 58 : 42) + ring * 7, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.lineWidth = 2 / scale;
      for (const particle of effect.particles) {
        const start = progress * particle.distance * 0.58, end = progress * particle.distance;
        ctx.beginPath();
        ctx.moveTo(effect.x + Math.cos(particle.angle) * start, effect.y + Math.sin(particle.angle) * start);
        ctx.lineTo(effect.x + Math.cos(particle.angle) * end, effect.y + Math.sin(particle.angle) * end);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawTable(ctx: CanvasRenderingContext2D) {
    const x = 24, y = 22, w = 932, h = 516;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,.75)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 13;
    const wood = ctx.createLinearGradient(x, y, x + w, y + h);
    wood.addColorStop(0, "#9b6637"); wood.addColorStop(0.22, "#56331d"); wood.addColorStop(0.5, "#24170f"); wood.addColorStop(0.8, "#714522"); wood.addColorStop(1, "#301d12");
    ctx.fillStyle = wood; this.roundRect(ctx, x, y, w, h, 30); ctx.fill(); ctx.restore();
    ctx.strokeStyle = "rgba(237,190,124,.48)"; ctx.lineWidth = 2; this.roundRect(ctx, x + 7, y + 7, w - 14, h - 14, 25); ctx.stroke();
    ctx.strokeStyle = "rgba(255,224,169,.2)"; ctx.lineWidth = 1; this.roundRect(ctx, x + 12, y + 12, w - 24, h - 24, 22); ctx.stroke();
    const rail = ctx.createLinearGradient(0, y + 18, 0, y + 83);
    rail.addColorStop(0, "#79502e"); rail.addColorStop(0.45, "#bc8650"); rail.addColorStop(1, "#593820");
    ctx.fillStyle = rail; this.roundRect(ctx, 46, 39, 888, 482, 20); ctx.fill();
    ctx.save(); this.roundRect(ctx, 46, 39, 888, 482, 20); ctx.clip();
    for (let grain = 0; grain < 12; grain += 1) {
      const gy = 44 + grain * 5;
      ctx.strokeStyle = grain % 3 ? "rgba(255,220,163,.035)" : "rgba(35,17,8,.11)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(52, gy); ctx.bezierCurveTo(245, gy - 3, 660, gy + 4, 928, gy - 2); ctx.stroke();
    }
    ctx.restore();
    const cloth = ctx.createLinearGradient(100, 90, 850, 475);
    cloth.addColorStop(0, "#14764d"); cloth.addColorStop(0.48, "#0d6340"); cloth.addColorStop(1, "#08472f");
    ctx.fillStyle = cloth; this.roundRect(ctx, 78, 67, 824, 426, 15); ctx.fill();
    ctx.save(); this.roundRect(ctx, 78, 67, 824, 426, 15); ctx.clip();
    for (let yy = 70; yy < 495; yy += 5) {
      ctx.strokeStyle = yy % 10 ? "rgba(214,255,226,.025)" : "rgba(0,18,9,.035)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(78, yy); ctx.lineTo(902, yy); ctx.stroke();
    }
    for (let xx = 80; xx < 902; xx += 7) {
      ctx.strokeStyle = "rgba(220,255,225,.018)"; ctx.beginPath(); ctx.moveTo(xx, 68); ctx.lineTo(xx, 493); ctx.stroke();
    }
    const light = ctx.createRadialGradient(470, 260, 50, 490, 280, 510);
    light.addColorStop(0, "rgba(255,255,220,.055)"); light.addColorStop(1, "rgba(0,0,0,.13)"); ctx.fillStyle = light; ctx.fillRect(78, 67, 824, 426); ctx.restore();
    ctx.save(); this.roundRect(ctx, 78, 67, 824, 426, 15); ctx.clip();
    ctx.strokeStyle = "rgba(235,244,218,.14)"; ctx.lineWidth = 1.1; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.moveTo(300, 98); ctx.lineTo(300, 462); ctx.stroke(); ctx.setLineDash([]);
    for (const [sx, sy] of [[300, 280], [700, 280], [490, 280]]) {
      ctx.fillStyle = "rgba(230,241,216,.25)"; ctx.beginPath(); ctx.arc(sx, sy, 2.3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(230,241,216,.14)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sx, sy, 6, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
    ctx.strokeStyle = "#12432e"; ctx.lineWidth = 10; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(111, 87); ctx.lineTo(443, 87); ctx.moveTo(537, 87); ctx.lineTo(869, 87);
    ctx.moveTo(111, 473); ctx.lineTo(443, 473); ctx.moveTo(537, 473); ctx.lineTo(869, 473);
    ctx.moveTo(98, 111); ctx.lineTo(98, 222); ctx.moveTo(98, 338); ctx.lineTo(98, 449);
    ctx.moveTo(882, 111); ctx.lineTo(882, 222); ctx.moveTo(882, 338); ctx.lineTo(882, 449); ctx.stroke();
    for (const [px, py, radius] of this.pocketPoints()) {
      ctx.save(); ctx.globalCompositeOperation = "destination-out"; ctx.beginPath(); ctx.arc(px, py, radius + 5, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.save(); ctx.shadowColor = "rgba(0,0,0,.8)"; ctx.shadowBlur = 12;
      const rim = ctx.createRadialGradient(px - 2, py - 3, radius * 0.28, px, py, radius + 10);
      rim.addColorStop(0, "#070a0a"); rim.addColorStop(0.45, "#0d110f"); rim.addColorStop(0.7, "#312311"); rim.addColorStop(1, "#1f1208");
      ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(px, py, radius + 9, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      ctx.fillStyle = "#010403"; ctx.beginPath(); ctx.ellipse(px, py + 3, radius * 0.78, radius * 0.66, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "rgba(255,236,191,.14)"; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.arc(px, py, radius * 0.82, 0, Math.PI * 2); ctx.stroke();
    }
    for (const dx of [180, 285, 390, 590, 695, 800]) for (const dy of [51, 509]) this.drawSight(ctx, dx, dy);
    for (const dy of [155, 260, 365]) for (const dx of [61, 919]) this.drawSight(ctx, dx, dy);
  }

  private pocketPoints(): [number, number, number][] {
    return [[82, 72, 21], [490, 68, 18], [898, 72, 21], [82, 488, 21], [490, 492, 18], [898, 488, 21]];
  }

  private drawSight(ctx: CanvasRenderingContext2D, x: number, y: number) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
    ctx.fillStyle = "rgba(32,20,13,.72)"; ctx.fillRect(-4.2, -4.2, 8.4, 8.4);
    ctx.strokeStyle = "rgba(250,221,166,.9)"; ctx.lineWidth = 1; ctx.strokeRect(-3, -3, 6, 6);
    ctx.fillStyle = "rgba(255,245,217,.82)"; ctx.fillRect(-1, -1, 2, 2); ctx.restore();
  }

  private roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, radius: number) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
  }

  private drawCue(ctx: CanvasRenderingContext2D, ball: { x: number; y: number; radius: number }, angle: number, power: number, strikeProgress: number | null = null) {
    const style = CUE_STYLES[this.cueStyle];
    const { x, y } = ball;
    const pull = 12 + Math.max(0, Math.min(1, power)) * 47;
    const restingGap = ball.radius + 5 + pull;
    let start = restingGap;
    if (strikeProgress !== null) {
      const ease = (t: number) => 1 - (1 - Math.max(0, Math.min(1, t))) ** 3;
      if (strikeProgress <= 0.5) start = restingGap - (restingGap - ball.radius - 1) * ease(strikeProgress / 0.5);
      else start = ball.radius + 1 + (restingGap - ball.radius - 1) * 0.58 * ease((strikeProgress - 0.5) / 0.38);
    }
    const length = 310;
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.lineJoin = "round"; ctx.lineCap = "round";
    const tip = -start, shaftBack = tip - 200, buttBack = tip - length;
    ctx.save(); ctx.translate(2, 4); ctx.fillStyle = "rgba(0,0,0,.38)";
    ctx.beginPath(); ctx.moveTo(tip, -2.5); ctx.lineTo(tip - 10, -3.3); ctx.lineTo(shaftBack, -4.4); ctx.lineTo(shaftBack - 7, -6.5); ctx.lineTo(buttBack, -8.1); ctx.lineTo(buttBack, 8.1); ctx.lineTo(shaftBack - 7, 6.5); ctx.lineTo(shaftBack, 4.4); ctx.lineTo(tip - 10, 3.3); ctx.lineTo(tip, 2.5); ctx.closePath(); ctx.fill(); ctx.restore();
    const lacquer = ctx.createLinearGradient(0, -9, 0, 9);
    style.butt.forEach((color, index) => lacquer.addColorStop(index / (style.butt.length - 1), color));
    ctx.fillStyle = lacquer;
    ctx.beginPath(); ctx.moveTo(shaftBack - 4, -4.2); ctx.lineTo(buttBack, -8.2); ctx.quadraticCurveTo(buttBack - 3, 0, buttBack, 8.2); ctx.lineTo(shaftBack - 4, 4.2); ctx.closePath(); ctx.fill();
    const shaft = ctx.createLinearGradient(0, -4.5, 0, 4.5);
    style.shaft.forEach((color, index) => shaft.addColorStop(index / (style.shaft.length - 1), color));
    ctx.fillStyle = shaft;
    ctx.beginPath(); ctx.moveTo(tip - 12, -3.1); ctx.lineTo(shaftBack, -4.35); ctx.lineTo(shaftBack, 4.35); ctx.lineTo(tip - 12, 3.1); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 0.38; ctx.strokeStyle = "#fff"; ctx.lineWidth = 0.75; ctx.beginPath(); ctx.moveTo(shaftBack - 5, -2.7); ctx.lineTo(tip - 15, -1.8); ctx.stroke();
    ctx.globalAlpha = 0.8; ctx.strokeStyle = style.accent; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(buttBack + 8, -4.8); ctx.lineTo(shaftBack - 15, -2.4); ctx.stroke();
    ctx.strokeStyle = style.contrast; ctx.lineWidth = 1.25; ctx.beginPath(); ctx.moveTo(buttBack + 10, 5.2); ctx.lineTo(shaftBack - 15, 2.5); ctx.stroke();
    this.drawCueInlay(ctx, style, buttBack, shaftBack);
    ctx.globalAlpha = 1;
    const band = (at: number, halfWidth: number, color: string) => { ctx.fillStyle = color; ctx.fillRect(at - halfWidth, -4.7, halfWidth * 2, 9.4); ctx.fillStyle = "rgba(255,255,255,.56)"; ctx.fillRect(at - halfWidth, -4.7, 1.1, 9.4); };
    band(shaftBack - 2, 2.2, style.ring); band(shaftBack - 10, 1.4, style.contrast); band(shaftBack - 15, 1.1, style.accent); band(tip - 12, 2.1, style.ring);
    ctx.fillStyle = "#e6dfca"; ctx.fillRect(tip - 8, -3.05, 7, 6.1); ctx.fillStyle = "#303845"; ctx.fillRect(tip - 2.4, -2.45, 2.1, 4.9); ctx.fillStyle = style.tip; ctx.fillRect(tip - 0.4, -2.25, 1.4, 4.5);
    band(buttBack + 7, 2.8, style.ring); band(buttBack + 15, 1.8, style.contrast); band(shaftBack - 25, 2.2, style.accent);
    ctx.strokeStyle = "rgba(255,237,193,.55)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(buttBack + 20, -5.7); ctx.lineTo(buttBack + 23, 0); ctx.lineTo(buttBack + 20, 5.7); ctx.stroke();
    if (strikeProgress !== null && strikeProgress > 0.42 && strikeProgress < 0.65) {
      const progress = (strikeProgress - 0.42) / 0.23; ctx.save(); ctx.globalAlpha = (1 - progress) * 0.82;
      ctx.strokeStyle = style.contrast; ctx.lineWidth = 2.1; ctx.shadowColor = style.accent; ctx.shadowBlur = 9;
      ctx.beginPath(); ctx.arc(tip - 1, 0, 3 + progress * 12, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    ctx.restore();
  }

  private drawCueInlay(ctx: CanvasRenderingContext2D, style: typeof CUE_STYLES[CueStyleName], buttBack: number, shaftBack: number) {
    ctx.save(); ctx.strokeStyle = style.accent; ctx.lineWidth = 0.9; ctx.globalAlpha = 0.88;
    if (style.inlay === "diamonds") {
      for (let index = 0; index < 3; index += 1) { const x = buttBack + 34 + index * 18; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 5, -2.8); ctx.lineTo(x + 10, 0); ctx.lineTo(x + 5, 2.8); ctx.closePath(); ctx.stroke(); }
    } else if (style.inlay === "chevrons") {
      for (let index = 0; index < 3; index += 1) { const x = buttBack + 30 + index * 17; ctx.beginPath(); ctx.moveTo(x, -2.8); ctx.lineTo(x + 7, 0); ctx.lineTo(x, 2.8); ctx.stroke(); }
    } else {
      for (const y of [-2.3, 2.3]) { ctx.beginPath(); ctx.moveTo(buttBack + 28, y); ctx.lineTo(shaftBack - 29, y); ctx.stroke(); }
    }
    ctx.restore();
  }

  private drawBall(ctx: CanvasRenderingContext2D, ball: RenderBall) {
    let radius = ball.radius || BALL_RADIUS;
    let x = ball.x, y = ball.y, fade = 1, drop = 0;
    if ((ball.dropProgress ?? 0) > 0) {
      drop = Math.min(ball.dropProgress ?? 0, 1);
      const ease = drop * drop * (3 - 2 * drop);
      if (Number.isFinite(ball.pocketX) && Number.isFinite(ball.pocketY)) {
        x += ((ball.pocketX as number) - x) * ease;
        y += ((ball.pocketY as number) - y) * ease;
      }
      y += drop * 34;
      radius *= 1 - 0.78 * drop;
      fade = 1 - 0.92 * drop;
    }
    ctx.save(); ctx.globalAlpha = fade;
    ctx.fillStyle = "rgba(0,0,0,.32)"; ctx.beginPath(); ctx.ellipse(x + 2, y + radius * 0.84, radius * 1.12 * (1 - drop * 0.5), radius * 0.48 * (1 - drop * 0.65), 0, 0, Math.PI * 2); ctx.fill();
    const colors: Record<number, string> = { 1: "#f5d32f", 2: "#1357b5", 3: "#d5222b", 4: "#67238c", 5: "#f28020", 6: "#198347", 7: "#852525", 8: "#101316", 9: "#f5d32f", 10: "#1357b5", 11: "#d5222b", 12: "#67238c", 13: "#f28020", 14: "#198347", 15: "#852525" };
    const color = ball.isCue ? "#f8f7ef" : (colors[ball.number] || "#fff");
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.clip();
    const base = ctx.createRadialGradient(x - radius * 0.38, y - radius * 0.46, radius * 0.06, x, y, radius * 1.25);
    base.addColorStop(0, "#fff"); base.addColorStop(0.16, color); base.addColorStop(0.73, color); base.addColorStop(1, "#171a19"); ctx.fillStyle = base; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    if (ball.type === "stripe") {
      ctx.save(); ctx.translate(x, y); ctx.rotate(ball.rotation || 0);
      ctx.fillStyle = "#faf9f1"; ctx.fillRect(-radius, -radius * 0.48, radius * 2, radius * 0.96);
      ctx.fillStyle = color; ctx.fillRect(-radius, -radius * 0.32, radius * 2, radius * 0.64);
      const shade = ctx.createLinearGradient(0, -radius, 0, radius); shade.addColorStop(0, "rgba(255,255,255,.36)"); shade.addColorStop(0.45, "rgba(255,255,255,0)"); shade.addColorStop(1, "rgba(0,0,0,.34)"); ctx.fillStyle = shade; ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
      ctx.restore();
    }
    if (!ball.isCue && ball.number) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(ball.rotation || 0);
      ctx.beginPath(); ctx.fillStyle = "#fffdf5"; ctx.arc(0, 0, radius * 0.39, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#111"; ctx.font = `bold ${Math.max(8, radius * 0.75)}px Arial`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(String(ball.number), 0, 0.5); ctx.restore();
    }
    ctx.restore();
    ctx.strokeStyle = "rgba(255,255,255,.32)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, radius - 0.5, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }
}
