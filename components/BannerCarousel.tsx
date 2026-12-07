"use client";

import Link from "next/link";
import { useRef, useState, type PointerEvent } from "react";
import { btn } from "./ui";

export type Slide = {
  key: string;
  eyebrow: string;
  title: string;
  sub: string;
  ctaHref?: string;
  ctaLabel?: string;
  img?: string;
  sponsored?: boolean;
};

/** Swipeable, manually controlled feature rail. Never advances without user input. */
export function BannerCarousel({ slides }: { slides: Slide[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; left: number } | null>(null);
  const [idx, setIdx] = useState(0);

  const go = (i: number) => {
    const el = ref.current;
    if (!el || el.clientWidth === 0 || slides.length === 0) return;
    const next = ((i % slides.length) + slides.length) % slides.length;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: next * el.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
    setIdx(next);
  };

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
        className="no-scrollbar flex touch-pan-y snap-x snap-mandatory overflow-x-auto rounded-xl border border-white/10"
        aria-live="off"
        aria-roledescription="carousel"
      >
        {slides.map((s, i) => (
          <article
            key={s.key}
            aria-label={`${i + 1} of ${slides.length}`}
            aria-roledescription="slide"
            className="relative min-w-full snap-center overflow-hidden bg-[#191923]"
          >
            {s.img && (
              <>
                <img
                  src={s.img}
                  alt=""
                  draggable={false}
                  className="pointer-events-none absolute right-0 top-0 h-full w-[46%] object-cover opacity-70 sm:right-4 sm:top-1/2 sm:h-[132%] sm:w-auto sm:-translate-y-1/2 sm:rounded-lg sm:opacity-90"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#191923] via-[#191923]/85 to-[#191923]/20 sm:via-[#191923]/60 sm:to-transparent" />
              </>
            )}
            {s.sponsored && (
              <span className="absolute right-4 top-4 z-20 rounded-md border border-white/20 bg-black/40 px-2 py-1 text-xs font-semibold text-white/75">
                Sponsored
              </span>
            )}
            <div className="relative z-10 flex min-h-[250px] max-w-[88%] flex-col justify-center gap-3 py-8 pl-5 pr-3 sm:min-h-56 sm:max-w-[66%] sm:py-10 sm:pl-10 sm:pr-0">
              <p className="text-xs font-semibold text-[#D5F26E]">{s.eyebrow}</p>
              <h2 className="font-display text-2xl font-bold leading-tight text-white sm:text-3xl">{s.title}</h2>
              <p className="max-w-md text-sm leading-relaxed text-white/75">{s.sub}</p>
              <div className="mt-1">
                {s.ctaHref && s.ctaLabel ? (
                  <Link href={s.ctaHref} className={btn.matchpoint} draggable={false}>
                    {s.ctaLabel}
                  </Link>
                ) : (
                  <span className="inline-flex min-h-11 items-center rounded-lg border border-white/20 px-3.5 py-2 text-sm font-semibold text-white/75">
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
            onClick={() => go(idx - 1)}
            className="grid h-10 w-10 place-items-center rounded-lg text-lg text-[#686C79] transition-colors hover:bg-[#E9EAEE] hover:text-[#171821] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821]"
          >
            ‹
          </button>
          {slides.map((s, i) => (
            <button
              key={s.key}
              type="button"
              aria-label={`Show featured item ${i + 1} of ${slides.length}`}
              aria-current={i === idx ? "true" : undefined}
              onClick={() => go(i)}
              className="grid h-10 w-7 place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821]"
            >
              <span className={`h-1.5 rounded-full transition-[width,background-color] ${i === idx ? "w-5 bg-[#171821]" : "w-1.5 bg-[#B9BBC3]"}`} />
            </button>
          ))}
          <button
            type="button"
            aria-label="Next featured item"
            onClick={() => go(idx + 1)}
            className="grid h-10 w-10 place-items-center rounded-lg text-lg text-[#686C79] transition-colors hover:bg-[#E9EAEE] hover:text-[#171821] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821]"
          >
            ›
          </button>
        </div>
      )}
    </section>
  );
}
