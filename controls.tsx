"use client";

import { useRef, useState } from "react";

/** Broadcast-style power channel: dark inset track, gradient fill, tick marks. */
export function PowerBar({
  value,
  onChange,
  disabled,
  min = 0.1,
}: {
  value: number; // 0..1
  onChange: (v: number) => void;
  disabled?: boolean;
  min?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);

  function setFromClientX(clientX: number) {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const p = Math.min(1, Math.max(min, (clientX - r.left) / r.width));
    onChange(Math.round(p * 20) / 20);
  }

  return (
    <div
      ref={ref}
      role="slider"
      aria-label="Shot power"
      aria-valuemin={Math.round(min * 100)}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      tabIndex={disabled ? -1 : 0}
      onKeyDown={(e) => {
        if (disabled) return;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(Math.min(1, value + 0.05));
        if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(Math.max(min, value - 0.05));
      }}
      onPointerDown={(e) => {
        if (disabled) return;
        (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        setFromClientX(e.clientX);
      }}
      onPointerMove={(e) => {
        if (disabled || e.buttons === 0) return;
        setFromClientX(e.clientX);
      }}
      className={`relative h-5 touch-none overflow-hidden rounded-full border shadow-inner outline-none ${
        disabled ? "border-zinc-800 bg-zinc-900/60 opacity-60" : "cursor-pointer border-zinc-700 bg-zinc-950 focus-visible:ring-2 focus-visible:ring-emerald-400/60"
      }`}
    >
      <div
        className="h-full rounded-full"
        style={{
          width: `${value * 100}%`,
          background: "linear-gradient(90deg,#34d399,#a3e635 40%,#fbbf24 65%,#f43f5e)",
          boxShadow: "inset 0 1px 0 rgba(255,255,255,0.35)",
          transition: "width 80ms linear",
        }}
      />
      {[25, 50, 75].map((t) => (
        <span key={t} className="absolute top-0 h-full w-px bg-black/40" style={{ left: `${t}%` }} />
      ))}
    </div>
  );
}

/**
 * Miniclip-style pull bar: drag the handle back across the bar to charge
 * power, release to fire. `min` maps the raw pull onto a legal power floor
 * (pool: 0, penalty: 0.4) — the handle and fill always show raw pull, the
 * readout shows the mapped power.
 */
export function PullSlider({
  value,
  onChange,
  onRelease,
  disabled,
  min = 0,
}: {
  value: number; // raw pull 0..1
  onChange: (v: number) => void;
  onRelease: (mapped: number) => void;
  disabled?: boolean;
  min?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pulling, setPulling] = useState(false);
  const mapped = min + value * (1 - min);

  function setFromClientX(clientX: number) {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    onChange(Math.round(p * 100) / 100);
  }

  return (
    <div className="select-none">
      <div className="mb-1 flex items-center justify-between text-[11px] text-zinc-400">
        <span className="font-bold uppercase tracking-wider">Pull back to power</span>
        <span className="font-mono text-zinc-200">{Math.round(mapped * 100)}%</span>
      </div>
      <div
        ref={ref}
        role="slider"
        aria-label="Shot power — pull back and release to fire"
        aria-valuemin={Math.round(min * 100)}
        aria-valuemax={100}
        aria-valuenow={Math.round(mapped * 100)}
        tabIndex={disabled ? -1 : 0}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === "ArrowRight" || e.key === "ArrowUp") onChange(Math.min(1, value + 0.05));
          if (e.key === "ArrowLeft" || e.key === "ArrowDown") onChange(Math.max(0, value - 0.05));
          if (e.key === "Enter" && value >= 0.05) onRelease(mapped);
        }}
        onPointerDown={(e) => {
          if (disabled) return;
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
          setPulling(true);
          setFromClientX(e.clientX);
        }}
        onPointerMove={(e) => {
          if (!disabled && pulling) setFromClientX(e.clientX);
        }}
        onPointerUp={() => {
          if (disabled || !pulling) return;
          setPulling(false);
          if (value >= 0.05) onRelease(mapped);
        }}
        onPointerCancel={() => setPulling(false)}
        className={`relative h-9 touch-none overflow-hidden rounded-xl border shadow-inner outline-none ${
          disabled
            ? "border-zinc-800 bg-zinc-900/60 opacity-60"
            : "cursor-grab border-zinc-700 bg-zinc-950 focus-visible:ring-2 focus-visible:ring-emerald-400/60 active:cursor-grabbing"
        }`}
      >
        <div
          className="h-full rounded-xl"
          style={{
            width: `${value * 100}%`,
            background: "linear-gradient(90deg,#34d399,#a3e635 40%,#fbbf24 65%,#f43f5e)",
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.35)",
            transition: pulling ? "none" : "width 120ms ease-out",
          }}
        />
        {[25, 50, 75].map((t) => (
          <span key={t} className="absolute top-0 h-full w-px bg-black/40" style={{ left: `${t}%` }} />
        ))}
        <div
          className="absolute top-0.5 h-8 w-4 -translate-x-1/2 rounded-md border border-white/50 bg-zinc-100 shadow-[0_2px_6px_rgba(0,0,0,0.6)]"
          style={{ left: `${value * 100}%`, transition: pulling ? "none" : "left 120ms ease-out" }}
        >
          <span className="absolute left-1/2 top-1/2 h-4 w-px -translate-x-1/2 -translate-y-1/2 bg-zinc-400" />
        </div>
      </div>
      <p className="mt-1 text-[10px] text-zinc-500">
        {pulling ? "Release to shoot" : "Drag the handle back, let go to fire"}
      </p>
    </div>
  );
}

/** Cue-ball spin dial: a mini cue ball with a contact dot + fine slider. */
export function SpinDial({
  spin,
  onChange,
  disabled,
}: {
  spin: number; // -1 draw .. +1 follow
  onChange: (v: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 40 40" className="h-11 w-11 shrink-0" aria-hidden>
        <defs>
          <radialGradient id="tpSpinBall" cx="0.35" cy="0.3" r="0.85">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="70%" stopColor="#d4d4d8" />
            <stop offset="100%" stopColor="#71717a" />
          </radialGradient>
        </defs>
        <circle cx={20} cy={20} r={17} fill="url(#tpSpinBall)" stroke="rgba(0,0,0,0.5)" strokeWidth={1} />
        <circle cx={20} cy={20 - spin * 9.5} r={3.6} fill="#dc2626" stroke="#7f1d1d" strokeWidth={0.8} />
      </svg>
      <div className="min-w-0 flex-1">
        <input
          type="range"
          min={-1}
          max={1}
          step={0.1}
          value={spin}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label="Cue spin"
          className="w-full accent-emerald-500 disabled:opacity-50"
        />
        <p className="mt-0.5 text-[10px] text-zinc-500">
          {spin < -0.2 ? "Draw — cue pulls back" : spin > 0.2 ? "Follow — cue rolls on" : "Centre ball"}
        </p>
      </div>
    </div>
  );
}