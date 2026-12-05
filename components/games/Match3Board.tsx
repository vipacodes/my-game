"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useCountdown } from "./useCountdown";
import { sfx } from "./sound";
import { GemSvg, GEM_NAMES } from "./pieces";
import { PlayerAvatar } from "@/components/PlayerAvatar";

const TILE_A = "#3b4364"; // obsidian arena — jewels read brighter against it
const TILE_B = "#333b59";

export function Match3Board({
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
  const [selected, setSelected] = useState<[number, number] | null>(null);
  // Token = match start time: the bar glides between polls and only re-bases
  // when a brand-new match begins (fixes the back-and-forth jitter).
  const remaining = useCountdown(gs?.msLeft, gs?.startedAt);

  const prevMeters = useRef<[number, number] | null>(null);
  // Cascade replay: the server records every chain stage; we play them back so
  // clears, gravity and refills animate instead of teleporting.
  const [replay, setReplay] = useState<{ stages: any[][][]; i: number } | null>(null);
  const [swapAnim, setSwapAnim] = useState<{ a: [number, number]; b: [number, number]; id: number } | null>(null);
  const [floatMy, setFloatMy] = useState<{ id: number; n: number } | null>(null);
  const [floatOpp, setFloatOpp] = useState<{ id: number; n: number } | null>(null);
  const lastFxAt = useRef(0);

  useEffect(() => {
    if (!gs) return;
    const prev = prevMeters.current;
    if (prev && (gs.meters[0] > prev[0] || gs.meters[1] > prev[1])) sfx.pop(0);
    if (prev) {
      const seat = view.yourSeat ?? 0;
      const dMy = gs.meters[seat] - prev[seat];
      const dOpp = gs.meters[seat === 0 ? 1 : 0] - prev[seat === 0 ? 1 : 0];
      if (dMy > 0) setFloatMy({ id: Date.now(), n: dMy });
      if (dOpp > 0) setFloatOpp({ id: Date.now() + 1, n: dOpp });
    }
    prevMeters.current = [gs.meters[0], gs.meters[1]];
  }, [gs?.meters?.[0], gs?.meters?.[1]]);

  useLayoutEffect(() => {
    const fx = gs?.fx;
    if (!fx || fx.at === lastFxAt.current) return;
    lastFxAt.current = fx.at;
    if (fx.seat !== (view.yourSeat ?? 0)) return; // the opponent's cascade never touches my board
    if (!Array.isArray(fx.stages) || fx.stages.length === 0) return;
    setReplay({ stages: fx.stages, i: 0 });
  }, [gs?.fx?.at]);

  useEffect(() => {
    if (!replay) return;
    if (replay.i >= replay.stages.length - 1) {
      const t = setTimeout(() => setReplay(null), 170);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setReplay((rr) => (rr ? { ...rr, i: rr.i + 1 } : rr)), 175);
    return () => clearTimeout(t);
  }, [replay]);

  // Snap to server truth if the board moved on while a replay was running.
  useEffect(() => {
    if (!replay) return;
    const last = replay.stages[replay.stages.length - 1];
    const cur = gs?.board;
    if (cur && last && JSON.stringify(last) !== JSON.stringify(cur)) setReplay(null);
  }, [gs?.board]);

  useEffect(() => {
    if (!floatMy) return;
    const t = setTimeout(() => setFloatMy(null), 1000);
    return () => clearTimeout(t);
  }, [floatMy]);
  useEffect(() => {
    if (!floatOpp) return;
    const t = setTimeout(() => setFloatOpp(null), 1000);
    return () => clearTimeout(t);
  }, [floatOpp]);

  if (!gs) return <p className="py-10 text-center text-sm text-zinc-500">Loading board…</p>;

  const board: any[][] = gs.board;
  const size = board.length;
  const finished = view.state === "finished";
  const mySeat: number = view.yourSeat ?? 0;
  const oppSeat = mySeat === 0 ? 1 : 0;
  const myPlayer = view.players?.find((player: any) => Number(player.seat) === mySeat) ?? me;
  const opponentPlayer = view.players?.find((player: any) => Number(player.seat) === oppSeat);
  const targetGem = gs.targetColour ?? 0;
  const totalMs = Math.max(1, (gs.deadline ?? 0) - (gs.startedAt ?? 0), gs.msLeft ?? 1);
  const shown: any[][] = (replay && replay.stages[replay.i]) || board;

  function click(r: number, c: number) {
    if (finished || busy || replay) return;
    if (!selected) {
      sfx.select();
      setSelected([r, c]);
      return;
    }
    const [sr, sc] = selected;
    if (sr === r && sc === c) {
      sfx.tap();
      setSelected(null);
      return;
    }
    if (Math.abs(sr - r) + Math.abs(sc - c) !== 1) {
      sfx.select();
      setSelected([r, c]);
      return;
    }
    sfx.swap();
    setSwapAnim({ a: [sr, sc], b: [r, c], id: Date.now() });
    window.setTimeout(() => setSwapAnim(null), 360);
    onAct({ from: [sr, sc], to: [r, c] });
    setSelected(null);
  }

  return (
    <div className="space-y-3">
      {/* Objective cards - YOU vs OPPONENT, like a level-goal header */}
      <div className="grid grid-cols-2 gap-2">
        <GoalCard
          label={myPlayer?.name ?? "You"}
          avatarKey={myPlayer?.avatarKey}
          userId={myPlayer?.userId}
          gems={gs.meters[mySeat]}
          target={gs.target}
          score={gs.scores[mySeat]}
          gem={targetGem}
          highlight
          float={floatMy}
        />
        <GoalCard
          label={opponentPlayer?.name ?? "Opponent"}
          avatarKey={opponentPlayer?.avatarKey}
          userId={opponentPlayer?.userId}
          gems={gs.meters[oppSeat]}
          target={gs.target}
          score={gs.scores[oppSeat]}
          gem={targetGem}
          float={floatOpp}
          flash={!!floatOpp}
        />
      </div>

      {/* Timer - denominator is the FIXED round length, so it only ever counts down */}
      {!finished && (
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Time</span>
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full rounded-full transition-[width] duration-100 ease-linear ${
                remaining < 15000 ? "bg-rose-500" : remaining < 30000 ? "bg-amber-400" : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(100, (remaining / totalMs) * 100)}%` }}
            />
          </div>
          <span className="w-12 text-right font-mono text-xs tabular-nums text-zinc-300">{(remaining / 1000).toFixed(1)}s</span>
        </div>
      )}

      {/* Board - flat gold frame over lavender checker tiles, glossy shaped gems */}
      <div className="mx-auto w-full max-w-[480px]">
        <div
          className="rounded-[20px] p-[7px]"
          style={{
            background: "linear-gradient(160deg,#94a3b8,#475569 45%,#1e293b)",
            boxShadow: "inset 0 2px 3px rgba(255,255,255,0.45), inset 0 -3px 6px rgba(0,0,0,0.35), 0 24px 44px -12px rgba(0,0,0,0.7)",
          }}
        >
          <div
            className="grid aspect-square gap-0 overflow-hidden rounded-[14px] p-[6px]"
            style={{
              gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
              gridTemplateRows: `repeat(${size}, minmax(0, 1fr))`,
              background: "linear-gradient(180deg,#161c30,#101527)",
              boxShadow: "inset 0 2px 10px rgba(0,0,0,0.35)",
            }}
          >
            {shown.map((row, r) =>
              row.map((cell, c) => {
                const gemC = cell?.c ?? 0;
                const isSel = selected?.[0] === r && selected?.[1] === c;
                const prevStage = replay && replay.i > 0 ? replay.stages[replay.i - 1] : null;
                const burst = !!prevStage && !!prevStage[r]?.[c] && !cell;
                const isA = !!swapAnim && swapAnim.a[0] === r && swapAnim.a[1] === c;
                const isB = !!swapAnim && swapAnim.b[0] === r && swapAnim.b[1] === c;
                const sw = isA || isB ? swapAnim : null;
                const dir = isA ? 1 : -1;
                return (
                  <button
                    key={`${r}-${c}-${gemC}-${cell?.s ?? ""}`}
                    onClick={() => click(r, c)}
                    disabled={finished || busy}
                    aria-label={`${GEM_NAMES[gemC % 6]} at row ${r + 1}, column ${c + 1}`}
                    className={`press relative grid place-items-center ${isSel ? "z-10" : ""}`}
                    style={{
                      background: (r + c) % 2 === 0 ? TILE_A : TILE_B,
                      borderRadius: "22%",
                      boxShadow: "inset 0 1px 0 rgba(255,255,255,0.14), inset 0 -2px 4px rgba(0,0,0,0.3)",
                    }}
                  >
                    {isSel && (
                      <span className="pointer-events-none absolute inset-[4%] rounded-lg ring-[3px] ring-white shadow-[0_0_14px_rgba(255,255,255,0.8)]" />
                    )}
                    {burst && (
                      <span
                        className="animate-burst pointer-events-none absolute inset-[8%] rounded-full"
                        style={{
                          background:
                            "radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(255,214,102,0.55) 45%, transparent 72%)",
                        }}
                      />
                    )}
                    {cell && (
                      <span
                        key={sw ? `sw-${sw.id}` : "g"}
                        className="grid h-[92%] w-[92%] place-items-center"
                        style={
                          sw
                            ? ({
                                animation: "tp-swap 340ms ease",
                                "--sx": `${(sw.b[1] - sw.a[1]) * dir * 108.7}%`,
                                "--sy": `${(sw.b[0] - sw.a[0]) * dir * 108.7}%`,
                              } as any)
                            : undefined
                        }
                      >
                        <GemSvg c={gemC} special={cell.s ?? null} className={`animate-pop h-full w-full ${isSel ? "scale-110" : ""}`} />
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      <p className="text-center text-xs text-zinc-500">
        {finished
          ? "Match complete."
          : `Tap a piece, then a neighbour to swap. Collect ${gs.target} × ${GEM_NAMES[targetGem % 6]} — first to fill the goal wins.`}
      </p>
      {!finished && (
        <p className="text-center text-[11px] text-zinc-600">
          Power-ups: 4 in a line → <span className="text-zinc-400">Rocket</span> · L/T shape →{" "}
          <span className="text-zinc-400">TNT</span> · 5 in a line → <span className="text-zinc-400">Light Ball</span> ·
          2×2 square → <span className="text-zinc-400">Propeller</span> — blast them together for combos.
        </p>
      )}
    </div>
  );
}

function GoalCard({
  label,
  avatarKey,
  userId,
  gems,
  target,
  score,
  gem,
  highlight,
  float,
  flash,
}: {
  label: string;
  avatarKey?: string | null;
  userId?: number | string | null;
  gems: number;
  target: number;
  score: number;
  gem: number;
  highlight?: boolean;
  float?: { id: number; n: number } | null;
  flash?: boolean;
}) {
  const pct = Math.min(100, (gems / target) * 100);
  return (
    <div
      className={`relative rounded-xl border p-2.5 transition-shadow ${
        highlight ? "border-amber-400/50 bg-amber-400/5" : "border-zinc-800 bg-zinc-900/50"
      } ${flash ? "ring-2 ring-fuchsia-400/60" : ""}`}
    >
      {float && (
        <span
          key={float.id}
          className="animate-float pointer-events-none absolute -top-2 right-2 z-10 rounded-full bg-emerald-400 px-2 py-0.5 text-[11px] font-black text-zinc-950 shadow-lg"
        >
          +{float.n}
        </span>
      )}
      <div className="flex items-center gap-2">
        <span
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${
            highlight ? "bg-amber-400/15" : "bg-zinc-800"
          }`}
        >
          <GemSvg c={gem} className="h-6 w-6" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span className="flex min-w-0 items-center gap-1.5">
              <PlayerAvatar avatarKey={avatarKey} userId={userId} label={`${label} avatar`} size={23} />
              <span className="truncate text-[11px] font-bold uppercase tracking-wider text-zinc-400">{label}</span>
            </span>
            <span className="font-mono text-sm font-bold text-white tabular-nums">
              {gems}
              <span className="text-zinc-500">/{target}</span>
            </span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-zinc-800">
            <div
              className={`h-full rounded-full transition-[width] duration-300 ${
                highlight ? "bg-gradient-to-r from-amber-400 to-emerald-400" : "bg-gradient-to-r from-fuchsia-500 to-violet-500"
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="mt-0.5 text-right font-mono text-[10px] text-zinc-500 tabular-nums">{score.toLocaleString()} pts</p>
        </div>
      </div>
    </div>
  );
}