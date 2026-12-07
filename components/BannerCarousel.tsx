"use client";

import Link from "next/link";
import { useRef, useState, type PointerEvent } from "react";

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
  emerald: "from-[#174b39] via-[#10382b] to-[#0a241c]",
  fuchsia: "from-[#3a2b45] via-[#241d2e] to-[#14121a]",
  sky: "from-[#173f4a] via-[#103038] to-[#0a1d22]",
  amber: "from-[#4a3a1e] via-[#2e2618] to-[#1a1710]",
  zinc: "from-[#2b3038] via-[#20242b] to-[#14171c]",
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
            onClick={() => go(idx - 1)}
            className="grid h-10 w-10 place-items-center rounded-lg text-lg text-[#8b887b] transition-colors hover:bg-[#e9e4d6] hover:text-[#14171c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b]"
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
              className="grid h-10 w-7 place-items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b]"
            >
              <span className={`h-1.5 rounded-full transition-[width,background-color] ${i === idx ? "w-5 bg-[#10382b]" : "w-1.5 bg-[#c4bda9]"}`} />
            </button>
          ))}
          <button
            type="button"
            aria-label="Next featured item"
            onClick={() => go(idx + 1)}
            className="grid h-10 w-10 place-items-center rounded-lg text-lg text-[#8b887b] transition-colors hover:bg-[#e9e4d6] hover:text-[#14171c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b]"
          >
            ›
          </button>
        </div>
      )}
    </section>
  );
}
