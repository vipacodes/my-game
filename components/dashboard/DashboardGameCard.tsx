"use client";

import { useState } from "react";
import Link from "next/link";
import { PracticeButton } from "@/components/games/PracticeButton";

type PracticeAction = (formData: FormData) => void | Promise<void>;

const SHORT: Record<string, string> = {
  chess: "Chess",
  match3: "Gem Rush",
  quiz: "Quiz",
  pool: "Pool",
  penalty: "Penalty",
};

function ModeLink({
  href,
  variant,
  title,
  detail,
}: {
  href: string;
  variant: "join" | "host";
  title: string;
  detail: string;
}) {
  const tone =
    variant === "join"
      ? "border-[#39D0FF]/50 bg-[#39D0FF]/15 text-[#7FE3FF] hover:bg-[#39D0FF]/25"
      : "border-amber-200/40 bg-amber-300/10 text-amber-200 hover:bg-amber-300/20";
  return (
    <Link
      href={href}
      className={`flex min-h-[52px] flex-col items-center justify-center rounded-[8px] border px-1 py-2 text-center text-[11px] font-bold leading-tight transition-all active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7FF3F] ${tone}`}
    >
      <span>{title}</span>
      <span className="mt-0.5 text-[9px] font-semibold opacity-80">{detail}</span>
    </Link>
  );
}

export function DashboardGameCard({
  game,
  name,
  image,
  accent,
  scale,
  tag,
  tagline,
  openRooms,
  entryRange,
  practiceAction,
  initialOpen = false,
  unavailable = null,
}: {
  game: string;
  name: string;
  image: string;
  accent: string;
  scale: string;
  tag: string;
  tagline?: string;
  openRooms: number;
  entryRange?: string | null;
  practiceAction: PracticeAction;
  initialOpen?: boolean;
  /** Catalogue placeholder: show name + cover only, no way to play. */
  unavailable?: string | null;
}) {
  const [open, setOpen] = useState(initialOpen);
  const panelId = `play-options-${game}`;
  const joinDetail = openRooms === 0 ? "No rooms" : `${openRooms} room${openRooms === 1 ? "" : "s"}`;
  const short = SHORT[game] ?? name;

  if (unavailable) {
    return (
      <article id={`game-card-${game}`} aria-label={`${name} — coming soon`} className="nz-card overflow-hidden opacity-90">
        <div className="relative block aspect-[4/5] w-full overflow-hidden bg-[#10382b] sm:aspect-[3/4]">
          <img src={image} alt="" draggable={false} className={`absolute inset-0 h-full w-full object-cover opacity-80 ${scale}`} />
          <span className="absolute inset-0 bg-gradient-to-t from-[#0B0F14]/95 via-[#0B0F14]/15 to-transparent" />
          <span className={`absolute left-3 top-3 rounded-[6px] border border-white/30 px-2 py-1 text-[9px] font-black uppercase tracking-[0.08em] text-white ${accent}`}>
            {tag}
          </span>
          <span className="absolute bottom-3 left-3 right-3">
            <span className="block font-display text-[26px] font-extrabold italic uppercase leading-none text-[#F5F7FA] drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{name}</span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <span className="min-w-0 truncate text-[11px] font-semibold text-[#F5F7FA]/60">1v1</span>
          <span className="min-w-[78px] rounded-[8px] border border-dashed border-white/25 px-3 py-1.5 text-center text-[11px] font-bold text-[#F5F7FA]/50">
            Coming soon
          </span>
        </div>
      </article>
    );
  }

  return (
    <article id={`game-card-${game}`} className="nz-card group flex flex-col overflow-hidden transition-colors hover:border-[#D7FF3F]/50">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`${open ? "Close" : "Choose how to play"} ${name}`}
        className="relative block aspect-[4/5] w-full overflow-hidden bg-[#10382b] text-left transition-transform duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D7FF3F] sm:aspect-[3/4]"
      >
        <img
          src={image}
          alt=""
          draggable={false}
          className={`absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04] ${scale}`}
        />
        <span className="absolute inset-0 bg-gradient-to-t from-[#0B0F14]/95 via-[#0B0F14]/10 to-transparent" />
        <span className={`absolute left-3 top-3 rounded-[6px] border border-white/30 px-2 py-1 text-[9px] font-black uppercase tracking-[0.08em] text-white shadow-sm ${accent}`}>
          {tag}
        </span>
        <span className="absolute bottom-3 left-3 right-3">
          <span className="block font-display text-[26px] font-extrabold italic uppercase leading-none text-[#F5F7FA] drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
            {name}
          </span>
          {tagline && (
            <span className="mt-1 block text-[11px] font-semibold uppercase tracking-wider text-[#F5F7FA]/75">
              {tagline}
            </span>
          )}
          <span
            className={`mt-2 grid h-8 w-8 place-items-center rounded-full border border-white/40 bg-white/10 text-white backdrop-blur-sm transition-transform ${open ? "rotate-45" : "group-hover:scale-105"}`}
            aria-hidden
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round">
              <path d="M10 4v12M4 10h12" />
            </svg>
          </span>
        </span>
      </button>

      <div className="flex flex-1 flex-col px-3 pb-3 pt-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#F5F7FA]/60">
          <span className="tabular-nums">
            {openRooms > 0 ? `${openRooms} open lobby${openRooms === 1 ? "" : "ies"}` : "No open lobbies"}
          </span>
          {entryRange && <span className="tabular-nums text-[#D7FF3F]">{entryRange}</span>}
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          className="club-matchpoint mt-2.5 min-h-11 w-full px-4 text-sm uppercase"
        >
          Play {short} <span aria-hidden>→</span>
        </button>
      </div>

      {open && (
        <div id={panelId} className="animate-pop border-t border-white/10 bg-white/[0.04] px-3 pb-3 pt-2.5">
          <p className="mb-2 text-[11px] font-semibold text-[#F5F7FA]/60">Choose how to play</p>
          <div className="grid grid-cols-3 gap-1.5">
            <ModeLink href={`/games?join=${encodeURIComponent(game)}#open`} variant="join" title="Join" detail={joinDetail} />
            <ModeLink href={`/games?host=${encodeURIComponent(game)}#host`} variant="host" title="Host" detail="Choose fee" />
            <PracticeButton
              game={game}
              action={practiceAction}
              loadingLabel="Starting free practice…"
              className="flex min-h-[52px] flex-col items-center justify-center rounded-[8px] border border-[#D7FF3F]/60 bg-[#D7FF3F]/15 px-1 py-2 text-center text-[11px] font-bold leading-tight text-[#D7FF3F] transition-all hover:bg-[#D7FF3F]/25 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7FF3F]"
            >
              <span>Practice</span>
              <span className="mt-0.5 text-[9px] font-semibold opacity-80">Free · 0 credits</span>
            </PracticeButton>
          </div>
          <p className="mt-2 text-center text-[10px] leading-snug text-[#F5F7FA]/45">
            Join uses the room&apos;s entry fee. Practice never spends credits.
          </p>
        </div>
      )}
    </article>
  );
}
