"use client";

import { useState } from "react";
import Link from "next/link";
import { PracticeButton } from "@/components/games/PracticeButton";

type PracticeAction = (formData: FormData) => void | Promise<void>;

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
      ? "border-[#c9f04b]/60 bg-[#c9f04b]/15 text-[#c9f04b] hover:bg-[#c9f04b]/25"
      : "border-amber-200/40 bg-amber-200/10 text-amber-100 hover:bg-amber-200/20";
  return (
    <Link
      href={href}
      className={`flex min-h-[52px] flex-col items-center justify-center rounded-lg border px-1 py-2 text-center text-[11px] font-bold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 ${tone}`}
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
  openRooms,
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
  openRooms: number;
  practiceAction: PracticeAction;
  initialOpen?: boolean;
  /** Catalogue placeholder: show name + cover only, no way to play. */
  unavailable?: string | null;
}) {
  const [open, setOpen] = useState(initialOpen);
  const panelId = `play-options-${game}`;
  const joinDetail = openRooms === 0 ? "No rooms" : `${openRooms} room${openRooms === 1 ? "" : "s"}`;

  const toggle = () => setOpen((current) => !current);

  if (unavailable) {
    return (
      <article
        id={`game-card-${game}`}
        aria-label={`${name} — coming soon`}
        className="nz-card overflow-hidden opacity-90"
      >
        <div className="relative block aspect-[4/3] w-full overflow-hidden bg-[#10382b]">
          <img src={image} alt="" draggable={false} className={`h-full w-full object-cover opacity-80 ${scale}`} />
          <span className="absolute inset-0 bg-gradient-to-t from-[#0a241c]/95 via-[#0a241c]/15 to-transparent" />
          <span className={`absolute left-3 top-3 rounded-md border border-white/30 px-2 py-1 text-[9px] font-black uppercase tracking-[0.08em] text-white ${accent}`}>
            {tag}
          </span>
          <span className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
            <span className="font-display text-[26px] leading-none text-[#f7f4e9] drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
              {name}
            </span>
            <span className="rounded-md border border-white/25 bg-[#14171c]/70 px-2 py-1 text-[9px] font-black uppercase tracking-[0.08em] text-[#f7f4e9]">
              Soon
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <span className="min-w-0 truncate text-[11px] font-semibold text-[#f7f4e9]/60">1v1</span>
          <span className="min-w-[78px] rounded-lg border border-dashed border-white/25 px-3 py-1.5 text-center text-[11px] font-bold text-[#f7f4e9]/50">
            Coming soon
          </span>
        </div>
      </article>
    );
  }

  return (
    <article
      id={`game-card-${game}`}
      className="nz-card group overflow-hidden transition-colors hover:border-[#c9f04b]/50"
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`${open ? "Close" : "Choose how to play"} ${name}`}
        className="relative block aspect-[4/3] w-full overflow-hidden bg-[#10382b] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#c9f04b]"
      >
        <img
          src={image}
          alt=""
          draggable={false}
          className={`h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04] ${scale}`}
        />
        <span className="absolute inset-0 bg-gradient-to-t from-[#0a241c]/95 via-[#0a241c]/10 to-transparent" />
        <span className={`absolute left-3 top-3 rounded-md border border-white/30 px-2 py-1 text-[9px] font-black uppercase tracking-[0.08em] text-white shadow-sm ${accent}`}>
          {tag}
        </span>
        <span className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
          <span className="font-display text-[26px] leading-none text-[#f7f4e9] drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">
            {name}
          </span>
          <span
            className={`grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#f2efe6]/60 bg-[#f2efe6]/15 text-[#f7f4e9] backdrop-blur-sm transition-transform ${open ? "rotate-45" : "group-hover:scale-105"}`}
            aria-hidden
          >
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round">
              <path d="M10 4v12M4 10h12" />
            </svg>
          </span>
        </span>
      </button>

      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <span className="min-w-0 truncate text-[11px] font-semibold text-[#f7f4e9]/60">1v1 match</span>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          className="club-matchpoint min-w-[78px] px-4 text-sm"
        >
          Play
        </button>
      </div>

      {open && (
        <div id={panelId} className="animate-pop border-t border-white/10 bg-white/[0.04] px-3 pb-3 pt-2.5">
          <p className="mb-2 text-[11px] font-semibold text-[#f7f4e9]/60">Choose how to play</p>
          <div className="grid grid-cols-3 gap-1.5">
            <ModeLink href={`/games?join=${encodeURIComponent(game)}#open`} variant="join" title="Join" detail={joinDetail} />
            <ModeLink href={`/games?host=${encodeURIComponent(game)}#host`} variant="host" title="Host" detail="Choose fee" />
            <PracticeButton
              game={game}
              action={practiceAction}
              loadingLabel="Starting free practice…"
              className="flex min-h-[52px] flex-col items-center justify-center rounded-lg border border-[#a9d128] bg-[#c9f04b] px-1 py-2 text-center text-[11px] font-bold leading-tight text-[#14171c] transition-colors hover:bg-[#b2da31] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2"
            >
              <span>Practice</span>
              <span className="mt-0.5 text-[9px] font-semibold opacity-80">Free · 0 credits</span>
            </PracticeButton>
          </div>
          <p className="mt-2 text-center text-[10px] leading-snug text-[#f7f4e9]/45">
            Join uses the room&apos;s displayed entry amount. Practice never spends credits.
          </p>
        </div>
      )}
    </article>
  );
}
