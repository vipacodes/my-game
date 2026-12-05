import Link from "next/link";
import type { ReactNode } from "react";

/**
 * Vertical store-style card: square artwork on top, title + meta + CTA chip
 * below. Mirrors how apps/games are presented in a store shelf.
 */
export function StoreCard({
  href,
  img,
  icon,
  title,
  meta,
  badge,
  cta,
  width = "w-40 sm:w-44",
}: {
  href: string;
  img?: string;
  icon?: ReactNode;
  title: string;
  meta: string;
  badge?: ReactNode;
  cta?: string;
  width?: string;
}) {
  return (
    <Link href={href} className={`group shrink-0 snap-start ${width} transition hover:-translate-y-0.5`}>
      <div className="relative overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60 transition group-hover:border-zinc-600">
        <div className="aspect-square w-full overflow-hidden bg-zinc-900">
          {img ? (
            <img src={img} alt="" draggable={false} className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
          ) : (
            <div className="grid h-full w-full place-items-center bg-gradient-to-br from-zinc-800 to-zinc-950 text-zinc-500">
              {icon}
            </div>
          )}
        </div>
        {badge && <div className="absolute left-2 top-2">{badge}</div>}
      </div>
      <div className="mt-2 px-0.5">
        <div className="truncate text-sm font-semibold text-white transition group-hover:text-emerald-300">{title}</div>
        <div className="mt-0.5 truncate text-[11px] text-zinc-500">{meta}</div>
        {cta && (
          <div className="mt-2 inline-flex rounded-md border border-zinc-700/70 bg-zinc-900 px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-zinc-300 transition group-hover:border-emerald-400/50 group-hover:text-emerald-300">
            {cta}
          </div>
        )}
      </div>
    </Link>
  );
}