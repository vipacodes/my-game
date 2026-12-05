"use client";

import { useEffect, useRef, useState } from "react";
import { useCountdown } from "./useCountdown";
import { sfx } from "./sound";
import { PullSlider } from "./controls";
import { PlayerAvatar } from "@/components/PlayerAvatar";

const OUTCOME_DOT: Record<string, string> = {
  goal: "bg-emerald-400",
  save: "bg-rose-400",
  miss: "bg-amber-400",
  void: "bg-zinc-600",
};

const OUTCOME_FLASH: Record<string, { text: string; cls: string }> = {
  goal: { text: "GOAL!", cls: "text-emerald-300" },
  save: { text: "SAVED!", cls: "text-rose-300" },
  miss: { text: "MISSED", cls: "text-amber-300" },
  void: { text: "NO KICK", cls: "text-zinc-400" },
};

/** Zone index (0-5, row-major 3x2) -> position inside the goal scene, in %. */
function zonePos(z: number): { x: number; y: number } {
  const col = z % 3;
  const row = z >= 3 ? 1 : 0;
  return { x: 23.3 + col * 26.7, y: row === 0 ? 27 : 44 };
}

/** Camera-flash blips in the crowd: fixed spots, staggered timing. */
const CROWD_FLASHES = [
  { l: "6%", t: "18%", d: "0s", dur: "1.9s" },
  { l: "17%", t: "55%", d: "0.7s", dur: "2.3s" },
  { l: "29%", t: "30%", d: "1.3s", dur: "1.7s" },
  { l: "44%", t: "62%", d: "0.4s", dur: "2.6s" },
  { l: "58%", t: "22%", d: "1.8s", dur: "2.1s" },
  { l: "71%", t: "58%", d: "0.9s", dur: "1.8s" },
  { l: "84%", t: "34%", d: "1.5s", dur: "2.4s" },
  { l: "93%", t: "60%", d: "0.2s", dur: "2s" },
];

export function PenaltyBoard({
  view,
  me,
  onAct,
  busy,
}: {
  view: any;
  me: { userId: number; seat: number; name: string; avatarKey?: string } | null;
  onAct: (payload: any) => Promise<any>;
  busy: boolean;
}) {
  const [zone, setZone] = useState<number | null>(null);
  const [pull, setPull] = useState(0.5); // raw pull 0..1 -> power 0.4..1
  const [hint, setHint] = useState<string | null>(null);
  const msLeft = useCountdown(view.msLeft, view.kick);

  const kicks: any[] = view.kicks ?? [];
  const lastKick = kicks.length ? kicks[kicks.length - 1] : null;
  const mySeat: number = me?.seat ?? 0;
  const opponentPlayer = view.players?.find((player: any) => Number(player.seat) === 1 - mySeat);
  const myScore = view.scores?.[mySeat] ?? 0;
  const oppScore = view.scores?.[1 - mySeat] ?? 0;

  // Slide-to-aim over the goal: pointer position -> free reticle + nearest zone.
  const goalRef = useRef<HTMLDivElement>(null);
  const aiming = useRef(false);
  const [aim, setAim] = useState<{ rx: number; ry: number; z: number } | null>(null);

  // Kick resolution: striker run-up, ball flight, keeper dive, net ripple, shake.
  const prevKickCount = useRef(kicks.length);
  const [flash, setFlash] = useState<{ id: number; outcome: string } | null>(null);
  const [ballAt, setBallAt] = useState<"spot" | "zone">("spot");
  const [dive, setDive] = useState<number | null>(null);
  const [kicking, setKicking] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [ballSnap, setBallSnap] = useState(false);
  const [ripple, setRipple] = useState<{ x: number; y: number; id: number } | null>(null);

  useEffect(() => {
    const prev = prevKickCount.current;
    prevKickCount.current = kicks.length;
    if (kicks.length <= prev) return undefined; // mount / no new resolution

    setZone(null);
    setAim(null);
    setHint(null);
    const last = kicks[kicks.length - 1];
    if (!last) return undefined;

    if (last.outcome === "goal") sfx.goal();
    else if (last.outcome === "save") sfx.saveSfx();
    else sfx.invalid();
    setFlash({ id: kicks.length, outcome: last.outcome });
    // Snap the ball back to the spot without a slide, then strike it.
    setBallSnap(true);
    setBallAt("spot");

    const timers: ReturnType<typeof setTimeout>[] = [];
    if (last.zone != null) {
      setKicking(true);
      timers.push(setTimeout(() => setBallSnap(false), 30));
      timers.push(setTimeout(() => setBallAt("zone"), 150));
      if (last.dive != null) timers.push(setTimeout(() => setDive(last.dive), 320));
      timers.push(setTimeout(() => setKicking(false), 560));
      if (last.outcome === "goal") {
        setRipple({ ...zonePos(last.zone), id: kicks.length });
        setShaking(true);
        timers.push(setTimeout(() => setShaking(false), 460));
        timers.push(setTimeout(() => setRipple(null), 950));
      }
    }
    // Flash and the keeper's dive clear together; the ball stays down until the
    // next resolution snaps it back to the spot.
    timers.push(
      setTimeout(() => {
        setFlash(null);
        setDive(null);
      }, 1500)
    );
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kicks.length]);

  if (view.phase === "done") {
    return (
      <div className="space-y-4 text-center">
        <div className="font-display text-4xl font-bold text-white">
          {view.scores[0]} <span className="text-zinc-600">–</span> {view.scores[1]}
        </div>
        <p className="text-sm text-zinc-400">{view.suddenDeath ? "Settled in sudden death." : "Full time."}</p>
        <KickDots view={view} />
      </div>
    );
  }

  const isShooter = view.myRole === "shooter";
  const myPick = view.myPick;
  const locked = !!myPick;
  const canPick = !locked && !busy;
  const power = 0.4 + pull * 0.6;

  function updateAim(e: React.PointerEvent) {
    const el = goalRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const rx = Math.min(0.999, Math.max(0, (e.clientX - r.left) / r.width));
    const ry = Math.min(0.999, Math.max(0, (e.clientY - r.top) / r.height));
    const z = Math.floor(ry * 2) * 3 + Math.floor(rx * 3);
    setAim({ rx, ry, z });
    setZone(z);
    setHint(null);
  }

  function fire(mapped?: number) {
    if (zone === null) {
      sfx.invalid();
      setHint("Slide across the goal to pick your spot first.");
      return;
    }
    sfx.kick();
    setZone(null);
    setAim(null);
    onAct({ zone, power: mapped ?? power });
  }

  function commitDive() {
    if (zone === null) {
      sfx.invalid();
      setHint("Slide across the goal to pick your dive first.");
      return;
    }
    sfx.tap();
    setZone(null);
    setAim(null);
    onAct({ dive: zone });
  }

  const ballPos = lastKick && lastKick.zone != null && ballAt === "zone" ? zonePos(lastKick.zone) : { x: 50, y: 86 };
  const keeperCol = dive === null ? 0 : (dive % 3) - 1;
  const keeperRow = dive !== null && dive >= 3 ? 1 : 0;
  const zoneLabel = zone !== null ? view.zoneLabels?.[zone] : null;

  return (
    <div className="space-y-4">
      {/* Broadcast scoreboard — always visible during the match */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-950/80 px-4 py-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${isShooter ? "animate-pulse-soft bg-emerald-400" : "bg-zinc-600"}`}
          />
          <PlayerAvatar avatarKey={me?.avatarKey} userId={me?.userId} label={`${me?.name ?? "You"} avatar`} size={28} />
          <div className="min-w-0">
            <div className="truncate text-[11px] font-bold uppercase tracking-wider text-zinc-200">
              {me?.name ?? "You"}
            </div>
            <div className="text-[10px] text-zinc-500">{isShooter ? "shooting" : "keeping"}</div>
          </div>
          <span className="font-mono text-3xl font-bold tabular-nums text-white">{myScore}</span>
        </div>

        <div className="shrink-0 text-center">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
            Kick {view.kick} / {view.regulationKicks}
            {view.suddenDeath && <span className="ml-1.5 font-bold text-amber-300">SD</span>}
          </div>
          <div
            className={`font-mono text-2xl font-bold tabular-nums ${msLeft < 6000 ? "text-amber-300" : "text-white"}`}
          >
            {Math.ceil(msLeft / 1000)}s
          </div>
        </div>

        <div className="flex min-w-0 items-center gap-2.5">
          <span className="font-mono text-3xl font-bold tabular-nums text-white">{oppScore}</span>
          <div className="min-w-0 text-right">
            <div className="truncate text-[11px] font-bold uppercase tracking-wider text-zinc-200">{opponentPlayer?.name ?? "Opponent"}</div>
            <div className="text-[10px] text-zinc-500">{isShooter ? "keeping" : "shooting"}</div>
          </div>
          <PlayerAvatar avatarKey={opponentPlayer?.avatarKey} userId={opponentPlayer?.userId} label={`${opponentPlayer?.name ?? "Opponent"} avatar`} size={28} />
          <span
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${!isShooter ? "animate-pulse-soft bg-sky-400" : "bg-zinc-600"}`}
          />
        </div>
      </div>

      {kicks.length === 0 && me && (
        <p key={`toss-${view.firstKickSeat}`} className="animate-pop text-center text-[11px] text-zinc-400">
          Coin toss: {me.seat === view.firstKickSeat ? "you kick first" : "opponent kicks first"}
        </p>
      )}

      {/* Night-stadium scene */}
      <div
        className={`relative mx-auto max-w-md overflow-hidden rounded-2xl pb-12 pt-6 ${shaking ? "animate-shake" : ""}`}
        style={{
          background: "linear-gradient(180deg,#0b1230 0%,#101a3f 30%,#0d2b1d 56%,#0a3d26 76%,#08301f 100%)",
        }}
      >
        {/* Crowd + camera flashes + ad boards */}
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-9 opacity-50"
          style={{
            backgroundImage: "radial-gradient(rgba(255,255,255,0.4) 1px, transparent 1.5px)",
            backgroundSize: "7px 5px",
          }}
        />
        {CROWD_FLASHES.map((f, i) => (
          <span
            key={i}
            className="animate-pulse-soft pointer-events-none absolute h-1 w-1 rounded-full bg-white blur-[1px]"
            style={{ left: f.l, top: f.t, animationDelay: f.d, animationDuration: f.dur }}
          />
        ))}
        <div className="pointer-events-none absolute inset-x-0 top-9 h-2.5 bg-gradient-to-r from-sky-600 via-rose-600 to-sky-600 opacity-70" />
        {/* Floodlights */}
        <div className="animate-pulse-soft pointer-events-none absolute -top-6 left-6 h-16 w-16 rounded-full bg-white/25 blur-2xl" />
        <div
          className="animate-pulse-soft pointer-events-none absolute -top-6 right-6 h-16 w-16 rounded-full bg-white/25 blur-2xl"
          style={{ animationDelay: "0.8s" }}
        />
        {/* Pitch stripes */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-10 top-1/2 opacity-40"
          style={{ background: "repeating-linear-gradient(90deg, rgba(255,255,255,0.07) 0 26px, transparent 26px 52px)" }}
        />
        {/* Penalty arc + spot */}
        <div className="pointer-events-none absolute bottom-8 left-1/2 h-16 w-40 -translate-x-1/2 rounded-t-full border-2 border-b-0 border-white/20" />

        {/* Result flash */}
        {flash && (
          <div className="pointer-events-none absolute inset-0 z-30 grid place-items-center">
            <span
              className={`animate-pop font-display text-4xl font-bold drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] ${
                OUTCOME_FLASH[flash.outcome]?.cls ?? "text-white"
              }`}
            >
              {OUTCOME_FLASH[flash.outcome]?.text}
            </span>
          </div>
        )}

        <div className="relative px-5">
          {/* Goal frame + net + slide-to-aim surface */}
          <div className="relative">
            <div className="h-2 rounded-t-sm bg-zinc-100/95 shadow-[0_0_14px_rgba(255,255,255,0.4)]" />
            <div
              ref={goalRef}
              className={`grid touch-none grid-cols-3 gap-1 border-x-4 border-b-4 border-zinc-100/95 bg-zinc-950/40 p-1.5 ${
                canPick ? "cursor-crosshair" : ""
              }`}
              style={{
                backgroundImage:
                  "linear-gradient(rgba(255,255,255,0.09) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.09) 1px, transparent 1px)",
                backgroundSize: "12px 12px",
              }}
              onPointerDown={(e) => {
                if (!canPick) return;
                (e.currentTarget as HTMLDivElement).setPointerCapture?.(e.pointerId);
                aiming.current = true;
                updateAim(e);
              }}
              onPointerMove={(e) => {
                if (aiming.current && canPick) updateAim(e);
              }}
              onPointerUp={() => {
                aiming.current = false;
              }}
              onPointerCancel={() => {
                aiming.current = false;
              }}
              role="group"
              aria-label={isShooter ? "Slide across the goal to pick your shot spot" : "Slide across the goal to pick your dive"}
            >
              {[0, 1, 2, 3, 4, 5].map((z) => {
                const selected = zone === z;
                const mine = myPick?.zone === z;
                const aimed = aim?.z === z && !locked;
                const wasShot = lastKick?.zone === z && ballAt === "zone";
                const wasDive = lastKick?.dive === z && dive !== null;
                return (
                  <button
                    key={z}
                    type="button"
                    disabled={locked || busy}
                    onClick={() => setZone(z)}
                    className={`press relative aspect-[4/3] rounded-sm border transition ${
                      mine
                        ? "border-emerald-400 bg-emerald-400/25"
                        : selected
                          ? "border-emerald-300 bg-emerald-300/15"
                          : "border-zinc-400/30 bg-white/5 hover:border-zinc-200/70"
                    } ${locked || busy ? "cursor-default opacity-90" : ""} ${aimed && !selected ? "border-emerald-200/60" : ""} ${
                      wasShot ? "ring-2 ring-emerald-400/80" : ""
                    } ${wasDive ? "ring-2 ring-rose-400/80" : ""}`}
                    aria-label={view.zoneLabels?.[z] ?? `zone ${z}`}
                  >
                    <span className="absolute bottom-0.5 right-1 text-[9px] uppercase tracking-wider text-zinc-300/60">
                      {view.zoneLabels?.[z]?.replace("bottom ", "").replace("top ", "")}
                    </span>
                    {mine && (
                      <span className="absolute inset-0 grid place-items-center text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                        {isShooter ? "shot" : "dive"}
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Free-aim reticle following the finger */}
              {aim && canPick && (
                <div
                  className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${aim.rx * 100}%`, top: `${aim.ry * 100}%` }}
                >
                  <div className="h-9 w-9 rounded-full border-2 border-emerald-300/90 shadow-[0_0_14px_rgba(52,211,153,0.65)]" />
                  <div className="absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-emerald-300" />
                </div>
              )}
            </div>

            {/* Keeper — idle bob, dives toward the chosen zone on resolution */}
            <div className="animate-bob pointer-events-none absolute bottom-[-6px] left-1/2 z-10">
              <div
                style={{
                  transform: `translateX(${keeperCol * 74}px) translateY(${keeperRow * 9}px) rotate(${keeperCol * 24}deg)`,
                  transition: "transform 340ms cubic-bezier(0.25,0.9,0.35,1.15)",
                }}
              >
                <svg viewBox="0 0 40 46" className="h-12 w-11 drop-shadow-[0_3px_3px_rgba(0,0,0,0.6)]" aria-hidden>
                  <circle cx={20} cy={7} r={5} fill="#fbbf24" stroke="#78350f" strokeWidth={1.2} />
                  <rect x={12.5} y={12.5} width={15} height={16} rx={5} fill="#f59e0b" stroke="#78350f" strokeWidth={1.2} />
                  <path d="M13 15 L4 8" stroke="#f59e0b" strokeWidth={4.4} strokeLinecap="round" />
                  <path d="M27 15 L36 8" stroke="#f59e0b" strokeWidth={4.4} strokeLinecap="round" />
                  <path d="M16 28 L14 42" stroke="#1e293b" strokeWidth={4.6} strokeLinecap="round" />
                  <path d="M24 28 L26 42" stroke="#1e293b" strokeWidth={4.6} strokeLinecap="round" />
                </svg>
              </div>
            </div>
          </div>

          {/* Striker — plants and swings as the kick resolves */}
          <div
            className="pointer-events-none absolute z-10 transition-transform duration-200 ease-out"
            style={{ left: "30%", top: "68%", transform: kicking ? "translateX(18px) rotate(7deg)" : "translateX(0)" }}
            aria-hidden
          >
            <svg viewBox="0 0 34 52" className="h-14 w-9 drop-shadow-[0_3px_3px_rgba(0,0,0,0.55)]">
              <circle cx={17} cy={7} r={5.5} fill="#fcd9b8" stroke="#7c4a21" strokeWidth={1.1} />
              <rect x={10} y={14} width={14} height={17} rx={5} fill="#0ea5e9" stroke="#075985" strokeWidth={1.1} />
              <path d="M11 18 L5 26" stroke="#0ea5e9" strokeWidth={4} strokeLinecap="round" />
              <path d="M23 18 L29 25" stroke="#0ea5e9" strokeWidth={4} strokeLinecap="round" />
              <path d="M14 31 L13 47" stroke="#1e293b" strokeWidth={5} strokeLinecap="round" />
              {kicking ? (
                <path d="M20 31 L28 37 L33 41" stroke="#1e293b" strokeWidth={5} strokeLinecap="round" fill="none" />
              ) : (
                <path d="M20 31 L21 47" stroke="#1e293b" strokeWidth={5} strokeLinecap="round" />
              )}
            </svg>
          </div>

          {/* Ball — struck from the spot toward the chosen zone, with spin */}
          <div
            className="pointer-events-none absolute z-20"
            style={{
              left: `${ballPos.x}%`,
              top: `${ballPos.y}%`,
              transform: `translate(-50%,-50%) scale(${ballAt === "zone" ? 0.62 : 1}) rotate(${ballAt === "zone" ? 540 : 0}deg)`,
              transition: ballSnap
                ? "none"
                : "left 480ms cubic-bezier(0.3,0.7,0.4,1), top 480ms cubic-bezier(0.3,0.7,0.4,1), transform 480ms",
            }}
          >
            <svg viewBox="0 0 24 24" className="h-7 w-7 drop-shadow-[0_3px_3px_rgba(0,0,0,0.6)]" aria-hidden>
              <circle cx={12} cy={12} r={10.5} fill="#f8fafc" stroke="#334155" strokeWidth={1} />
              <path d="M12 5.5 L16.5 9 L14.8 14.5 H9.2 L7.5 9 Z" fill="#1e293b" />
              <path d="M12 2.2 V5.5 M16.5 9 L21.5 7.5 M14.8 14.5 L17.5 19 M9.2 14.5 L6.5 19 M7.5 9 L2.5 7.5" stroke="#334155" strokeWidth={0.9} />
            </svg>
            <span className="absolute left-1/2 top-full h-1 w-6 -translate-x-1/2 rounded-full bg-black/45 blur-[2px]" />
          </div>

          {/* Net ripple where a goal lands */}
          {ripple && (
            <div
              key={ripple.id}
              className="animate-burst pointer-events-none absolute z-20 h-10 w-10 rounded-full border-2 border-white/80"
              style={{
                left: `calc(${ripple.x}% - 20px)`,
                top: `calc(${ripple.y}% - 20px)`,
                transformBox: "fill-box",
                transformOrigin: "center",
              }}
            />
          )}
        </div>

        {/* Broadcast strip — live pick readout */}
        <div className="absolute inset-x-0 bottom-0 z-30 flex items-center gap-3 border-t border-white/10 bg-zinc-950/75 px-4 py-2.5 backdrop-blur">
          <span className="w-full text-center text-[11px] text-zinc-300">
            {locked
              ? view.opponentPicked
                ? "Both in — resolving…"
                : "Pick locked — waiting for opponent"
              : isShooter
              ? zoneLabel
                ? `Spot: ${zoneLabel} — pull the power bar back to fire`
                : "Slide across the goal to pick your spot"
              : zoneLabel
                ? `Dive: ${zoneLabel} — commit when ready`
                : "Slide across the goal, then commit your dive"}
          </span>
        </div>
      </div>

      {/* Control dock */}
      <div className="space-y-2.5">
        {hint && <p className="text-center text-[11px] font-semibold text-amber-300">{hint}</p>}
        {isShooter && !locked ? (
          <div className="mx-auto w-full max-w-sm">
            <PullSlider value={pull} min={0.4} onChange={setPull} onRelease={(v) => fire(v)} disabled={busy} />
          </div>
        ) : locked ? (
          <div className="flex justify-center">
            <span className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-sm text-zinc-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              {view.opponentPicked ? "Both in — resolving…" : "Pick locked — waiting for opponent"}
            </span>
          </div>
        ) : (
          <div className="flex justify-center">
            <button
              onClick={commitDive}
              disabled={zone === null || busy}
              className="press rounded-lg bg-sky-400 px-8 py-2.5 text-sm font-bold text-zinc-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] transition hover:bg-sky-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Dive{zoneLabel ? ` — ${zoneLabel}` : ""}
            </button>
          </div>
        )}

        {isShooter && !locked && (
          <p className="text-center text-[11px] leading-relaxed text-zinc-500">
            Slide across the goal to aim, then pull the bar back and release. High power beats a close dive — below
            50% the keeper reaches even an adjacent zone.
          </p>
        )}
      </div>

      <KickDots view={view} />
    </div>
  );
}

function KickDots({ view }: { view: any }) {
  const kicks: any[] = view.kicks ?? [];
  const total = view.regulationKicks + (view.suddenDeath ? view.extraKicks * 2 : 0);
  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap justify-center gap-1.5">
        {Array.from({ length: Math.max(total, kicks.length) }).map((_, i) => {
          const k = kicks[i];
          return (
            <span
              key={i}
              title={k ? `Kick ${i + 1}: ${k.outcome}` : `Kick ${i + 1}`}
              className={`h-2.5 w-2.5 rounded-full ${k ? OUTCOME_DOT[k.outcome] ?? "bg-zinc-600" : "border border-zinc-700"}`}
            />
          );
        })}
      </div>
      <p className="text-center text-[10px] uppercase tracking-wider text-zinc-600">
        <span className="text-emerald-400">●</span> goal&nbsp;&nbsp;
        <span className="text-rose-400">●</span> save&nbsp;&nbsp;
        <span className="text-amber-400">●</span> miss/void
      </p>
    </div>
  );
}