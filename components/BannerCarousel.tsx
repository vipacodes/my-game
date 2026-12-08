"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { Countdown } from "./dashboard/Countdown";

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
  countdownTo?: string | null;
  countdownLabel?: string;
};

const BG: Record<string, string> = {
  emerald: "from-[#174b39] via-[#10382b] to-[#0a241c]",
  fuchsia: "from-[#3a2b45] via-[#241d2e] to-[#14121a]",
  sky: "from-[#173f4a] via-[#103038] to-[#0a1d22]",
  amber: "from-[#4a3a1e] via-[#2e2618] to-[#1a1710]",
  zinc: "from-[#2b3038] via-[#20242b] to-[#14171c]",
};

/** Auto-rotating promo rail: advances every 5.5s, pauses 8s after any
 *  interaction, while the tab is hidden, or when reduced motion is preferred.
 *  Swipe/drag and manual controls always work. */
export function BannerCarousel({ slides }: { slides: Slide[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number } | null>(null);
  const interactRef = useRef(0);
  const [idx, setIdx] = useState(0);

  const go = (i: number, manual = false) => {
    if (manual) interactRef.current = Date.now();
    const el = ref.current;
    if (!el || el.clientWidth === 0 || slides.length === 0) return;
    const next = ((i % slides.length) + slides.length) % slides.length;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: next * el.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
    setIdx(next);
  };

  useEffect(() => {
    if (slides.length <= 1) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = setInterval(() => {
      if (document.hidden) return;
      if (Date.now() - interactRef.current < 8000) return;
      const el = ref.current;
      if (!el || el.clientWidth === 0) return;
      go(Math.round(el.scrollLeft / el.clientWidth) + 1);
    }, 5500);
    return () => clearInterval(t);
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
    interactRef.current = Date.now();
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
    go(Math.round(el.scrollLeft / el.clientWidth), true);
  };

  if (slides.length === 0) return null;

  return (
    <section className="relative" aria-label="Featured games and events">
      <div
        ref={ref}
        onScroll={onScroll}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerLeave={up}
        role="group"
        aria-label={`${slides.length} featured items`}
        aria-live="off"
        aria-roledescription="carousel"
        className="no-scrollbar flex touch-pan-y snap-x snap-mandatory overflow-x-auto rounded-xl border border-white/12"
      >
        {slides.map((s, i) => (
          <article
            key={s.key}
            aria-label={`${i + 1} of ${slides.length}`}
            aria-roledescription="slide"
            className={`relative min-w-full snap-center overflow-hidden bg-gradient-to-br ${BG[s.tone ?? "zinc"]}`}
          >
            {s.img && (
              <>
                <img
                  src={s.img}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute right-0 top-0 h-full w-[46%] object-cover opacity-45 sm:right-5 sm:top-1/2 sm:h-[132%] sm:w-auto sm:-translate-y-1/2 sm:rotate-2 sm:rounded-lg sm:opacity-90 sm:shadow-[0_24px_50px_-24px_rgba(0,0,0,0.8)]"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0a241c]/96 via-[#0a241c]/70 to-[#0a241c]/15 sm:from-[#0a241c]/92 sm:via-[#0a241c]/55 sm:to-transparent" />
              </>
            )}
            {s.sponsored && (
              <span className="absolute right-4 top-4 z-20 rounded border border-white/25 bg-[#14171c]/70 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-widest text-[#f2efe6]/60">
                Sponsored
              </span>
            )}
            <div className="relative z-10 flex min-h-[250px] max-w-[86%] flex-col justify-center gap-3 py-8 pl-5 pr-2 sm:min-h-[264px] sm:max-w-[62%] sm:py-10 sm:pl-10 sm:pr-0">
              <p className="text-[11px] font-bold tracking-[0.02em] text-[#c9f04b]">{s.eyebrow}</p>
              <h2 className="font-display text-[28px] leading-[1.02] text-[#f7f4e9] sm:text-[36px]">{s.title}</h2>
              <p className="max-w-md text-sm leading-relaxed text-[#e7e2d2]/70">{s.sub}</p>
              {s.countdownTo && (
                <div className="flex items-center gap-2 text-[11px] font-bold text-[#c9f04b]">
                  <span>{s.countdownLabel ?? "Starts in"}</span>
                  <Countdown target={s.countdownTo} />
                </div>
              )}
              <div className="mt-1">
                {s.ctaHref && s.ctaLabel ? (
                  <Link href={s.ctaHref} className="club-matchpoint" draggable={false}>
                    {s.ctaLabel}
                  </Link>
                ) : (
                  <span className="inline-flex items-center rounded-lg border border-white/20 bg-[#14171c]/40 px-3 py-2 text-[11px] font-bold text-white/70">
                    Sponsored slot reserved
                  </span>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>

      {slides.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-1" role="group" aria-label="Choose featured item">
          <button
            type="button"
            aria-label="Previous featured item"
            onClick={() => go(idx - 1, true)}
            className="grid h-10 w-10 place-items-center rounded-lg text-lg text-[#f7f4e9]/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9f04b]"
          >
            ‹
          </button>
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              aria-label={`Show featured item ${i + 1} of ${slides.length}`}
              aria-current={i === idx ? "true" : undefined}
              onClick={() => go(i, true)}
              className="grid h-10 w-7 place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9f04b]"
            >
              <span className={`h-1.5 rounded-full transition-[width,background-color] ${i === idx ? "w-5 bg-[#c9f04b]" : "w-1.5 bg-white/35"}`} />
            </button>
          ))}
          <button
            type="button"
            aria-label="Next featured item"
            onClick={() => go(idx + 1, true)}
            className="grid h-10 w-10 place-items-center rounded-lg text-lg text-[#f7f4e9]/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9f04b]"
          >
            ›
          </button>
        </div>
      )}
    </section>
  );
}
