"use client";

import Link from "next/link";
import { useRef, type ReactNode } from "react";

/**
 * Play-Store-style horizontal shelf: snap-scrolling row of cards with arrow
 * controls and an optional "see all" link. Swipe on touch, arrows on desktop.
 */
export function StoreRow({
  title,
  seeAllHref,
  seeAllLabel = "See all",
  children,
}: {
  title: string;
  seeAllHref?: string;
  seeAllLabel?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) => {
    const el = ref.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.8, behavior: "smooth" });
  };
  return (
    <section>
      <div className="mb-3 flex items-end justify-between gap-3">
        <h2 className="font-display text-lg font-bold text-white">{title}</h2>
        <div className="flex items-center gap-2">
          {seeAllHref && (
            <Link href={seeAllHref} className="text-xs font-semibold text-emerald-300 transition hover:text-emerald-200">
              {seeAllLabel} →
            </Link>
          )}
          <button
            onClick={() => scroll(-1)}
            aria-label="Scroll left"
            className="grid h-7 w-7 place-items-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-400 transition hover:text-white"
          >
            ‹
          </button>
          <button
            onClick={() => scroll(1)}
            aria-label="Scroll right"
            className="grid h-7 w-7 place-items-center rounded-md border border-zinc-800 bg-zinc-900 text-zinc-400 transition hover:text-white"
          >
            ›
          </button>
        </div>
      </div>
      <div ref={ref} className="no-scrollbar -mx-4 flex snap-x gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
        {children}
      </div>
    </section>
  );
}