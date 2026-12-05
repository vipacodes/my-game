"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { btn } from "./ui";

export type Slide = {
  key: string;
  eyebrow: string;
  title: string;
  sub: string;
  ctaHref?: string;
  ctaLabel?: string;
  img?: string;
  tone?: "emerald" | "fuchsia" | "sky" | "amber" | "zinc";
  sponsored?: boolean;
};

const BG: Record<string, string> = {
  emerald: "from-emerald-500/25 via-zinc-900 to-zinc-950",
  fuchsia: "from-fuchsia-500/25 via-zinc-900 to-zinc-950",
  sky: "from-sky-500/25 via-zinc-900 to-zinc-950",
  amber: "from-amber-500/25 via-zinc-900 to-zinc-950",
  zinc: "from-zinc-700/40 via-zinc-900 to-zinc-950",
};

/**
 * Rectangular swipeable banner. Native touch swipe + desktop pointer drag +
 * arrows + dots; auto-advances every 6s and pauses while the user drags.
 */
export function BannerCarousel({ slides }: { slides: Slide[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number } | null>(null);
  const [idx, setIdx] = useState(0);

  const go = (i: number) => {
    const el = ref.current;
    if (!el || el.clientWidth === 0) return;
    const n = slides.length;
    const next = ((i % n) + n) % n;
    el.scrollTo({ left: next * el.clientWidth, behavior: "smooth" });
    setIdx(next);
  };

  useEffect(() => {
    if (slides.length < 2) return;
    const id = window.setInterval(() => {
      const el = ref.current;
      if (!el || drag.current) return;
      go(Math.round(el.scrollLeft / el.clientWidth) + 1);
    }, 6000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides.length]);

  const onScroll = () => {
    const el = ref.current;
    if (!el || el.clientWidth === 0) return;
    setIdx(Math.round(el.scrollLeft / el.clientWidth));
  };

  const down = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    const target = e.target as HTMLElement;
    if (!el || target.closest("a, button")) return;
    drag.current = { x: e.clientX, left: el.scrollLeft };
    el.style.scrollSnapType = "none";
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el || !drag.current) return;
    el.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
  };
  const up = () => {
    const el = ref.current;
    if (!el || !drag.current) return;
    drag.current = null;
    el.style.scrollSnapType = "";
    go(Math.round(el.scrollLeft / el.clientWidth));
  };

  if (slides.length === 0) return null;

  return (
    <section className="relative" aria-label="Featured games, events, and sponsored content">
      <div
        ref={ref}
        onScroll={onScroll}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        className="no-scrollbar flex touch-pan-y snap-x snap-mandatory overflow-x-auto rounded-2xl border border-white/15"
      >
        {slides.map((s) => (
          <div
            key={s.key}
            className={`relative min-w-full snap-center overflow-hidden bg-gradient-to-br ${BG[s.tone ?? "zinc"]}`}
          >
            {s.img && (
              <>
                <img
                  src={s.img}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute right-0 top-0 h-full w-[47%] object-cover opacity-50 sm:right-4 sm:top-1/2 sm:h-[135%] sm:w-auto sm:-translate-y-1/2 sm:rotate-3 sm:rounded-xl sm:opacity-90 sm:shadow-2xl"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#101017]/95 via-[#101017]/72 to-[#101017]/20 sm:from-[#101017]/90 sm:via-[#101017]/52 sm:to-transparent" />
              </>
            )}
            {s.sponsored && (
              <span className="absolute right-4 top-4 z-20 rounded border border-zinc-600/60 bg-zinc-950/70 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-zinc-400">
                Sponsored
              </span>
            )}
            <div className="relative z-10 flex min-h-[250px] max-w-[84%] flex-col justify-center gap-3 py-8 pl-5 pr-2 sm:min-h-56 sm:max-w-[62%] sm:py-10 sm:pl-10 sm:pr-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300/90">{s.eyebrow}</p>
              <h2 className="font-display text-2xl font-bold leading-tight text-white sm:text-3xl">{s.title}</h2>
              <p className="max-w-md text-sm leading-relaxed text-zinc-400">{s.sub}</p>
              <div className="mt-1">
                {s.ctaHref && s.ctaLabel ? (
                  <Link href={s.ctaHref} className={btn.primarySm} draggable={false}>
                    {s.ctaLabel}
                  </Link>
                ) : (
                  <span className="inline-flex items-center rounded-lg border border-white/20 bg-zinc-950/40 px-3 py-2 text-[11px] font-bold text-white/70">
                    Sponsored slot reserved
                  </span>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
      {slides.length > 1 && (
        <>
          <button
            aria-label="Previous banner"
            onClick={() => go(idx - 1)}
            className="absolute left-3 top-1/2 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-zinc-700 bg-zinc-950/80 text-lg text-zinc-300 transition hover:text-white sm:grid"
          >
            ‹
          </button>
          <button
            aria-label="Next banner"
            onClick={() => go(idx + 1)}
            className="absolute right-3 top-1/2 hidden h-9 w-9 -translate-y-1/2 place-items-center rounded-full border border-zinc-700 bg-zinc-950/80 text-lg text-zinc-300 transition hover:text-white sm:grid"
          >
            ›
          </button>
          <div className="mt-3 flex justify-center gap-1.5">
            {slides.map((s, i) => (
              <button
                key={s.key}
                aria-label={`Go to banner ${i + 1}`}
                onClick={() => go(i)}
                className={`h-1.5 rounded-full transition-all ${i === idx ? "w-6 bg-emerald-400" : "w-1.5 bg-zinc-700 hover:bg-zinc-500"}`}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}