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
  return (
    <Link href={href} className={`royal-mode-button royal-mode-button--${variant}`}>
      <span>{title}</span>
      <span className="royal-mode-detail">{detail}</span>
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
  const joinDetail = openRooms === 0
    ? "No rooms"
    : `${openRooms} room${openRooms === 1 ? "" : "s"}`;

  const toggle = () => setOpen((current) => !current);

  if (unavailable) {
    return (
      <article
        id={`game-card-${game}`}
        aria-label={`${name} — coming soon`}
        className="overflow-hidden rounded-[18px] border-2 border-[#d8c78f] bg-gradient-to-b from-white via-white to-[#fff9e8] shadow-[0_12px_24px_-18px_rgba(73,47,9,0.55)]"
      >
        <div className="relative block aspect-[1.28] w-full overflow-hidden bg-[#171727]">
          <img src={image} alt="" draggable={false} className={`h-full w-full object-cover ${scale}`} />
          <span className="absolute inset-0 bg-gradient-to-t from-[#090b20]/90 via-[#090b20]/10 to-[#090b20]/10" />
          <span className={`absolute left-2.5 top-2.5 rounded-md border border-white/30 px-2 py-1 text-[9px] font-black uppercase tracking-[0.08em] text-white shadow-md ${accent}`}>
            {tag}
          </span>
          <span className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
            <span className="font-display text-[24px] font-extrabold leading-none text-white drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)] sm:text-[27px]">
              {name}
            </span>
            <span className="rounded-md border border-white/40 bg-[#090b20]/70 px-2 py-1 text-[9px] font-black uppercase tracking-[0.08em] text-white">
              Soon
            </span>
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 px-2.5 py-2.5 sm:px-3">
          <span className="min-w-0 truncate text-[11px] font-bold text-[#585565]">{name} · 1v1</span>
          <span className="min-w-[78px] rounded-lg border border-dashed border-[#d8c78f] px-4 py-1.5 text-center text-[11px] font-bold text-[#8a7a4a]">
            Coming soon
          </span>
        </div>
      </article>
    );
  }

  return (
    <article
      id={`game-card-${game}`}
      className="group overflow-hidden rounded-[18px] border-2 border-[#d8c78f] bg-gradient-to-b from-white via-white to-[#fff9e8] shadow-[0_12px_24px_-18px_rgba(73,47,9,0.55)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_28px_-18px_rgba(73,47,9,0.6)]"
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${open ? "Close" : "Choose how to play"} ${name}`}
        className="relative block aspect-[1.28] w-full overflow-hidden bg-[#171727] text-left focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#ffe477]"
      >
        <img
          src={image}
          alt=""
          draggable={false}
          className={`h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.045] ${scale}`}
        />
        <span className="absolute inset-0 bg-gradient-to-t from-[#090b20]/90 via-[#090b20]/10 to-[#090b20]/10" />
        <span className={`absolute left-2.5 top-2.5 rounded-md border border-white/30 px-2 py-1 text-[9px] font-black uppercase tracking-[0.08em] text-white shadow-md ${accent}`}>
          {tag}
        </span>
        <span className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
          <span className="font-display text-[24px] font-extrabold leading-none text-white drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)] sm:text-[27px]">
            {name}
          </span>
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-[#fff0a8] bg-gradient-to-b from-[#fff6b4] via-[#f7c63b] to-[#db7b05] text-[#562e00] shadow-[inset_0_2px_2px_rgba(255,255,255,0.85),0_3px_0_#764100,0_5px_10px_rgba(0,0,0,0.35)] transition-transform group-hover:scale-105" aria-hidden>
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 10h11m-4-4 4 4-4 4" />
            </svg>
          </span>
        </span>
      </button>

      <div className="flex items-center justify-between gap-2 px-2.5 py-2.5 sm:px-3">
        <span className="min-w-0 truncate text-[11px] font-bold text-[#585565]">{name} · 1v1</span>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={panelId}
          className="royal-play-button min-w-[78px] px-4 text-sm"
        >
          Play
        </button>
      </div>

      {open && (
        <div id={panelId} className="animate-pop px-2.5 pb-3 sm:px-3">
          <div className="royal-play-frame p-1.5">
            <p className="mb-1.5 text-center text-[9px] font-black uppercase tracking-[0.16em] text-[#fff6ca] drop-shadow-[0_1px_2px_rgba(0,0,0,0.65)]">
              Choose how to play
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              <ModeLink
                href={`/games?join=${encodeURIComponent(game)}#open`}
                variant="join"
                title="Join"
                detail={joinDetail}
              />
              <ModeLink
                href={`/games?host=${encodeURIComponent(game)}#host`}
                variant="host"
                title="Host"
                detail="Choose fee"
              />
              <PracticeButton
                game={game}
                action={practiceAction}
                loadingLabel="Starting free practice…"
                className="royal-mode-button royal-mode-button--practice"
              >
                <span>Practice</span>
                <span className="royal-mode-detail">Free · 0 credits</span>
              </PracticeButton>
            </div>
          </div>
          <p className="mt-2 text-center text-[9px] leading-snug text-[#655a3a]">
            Join uses the room&apos;s displayed entry amount. Practice never spends credits.
          </p>
        </div>
      )}
    </article>
  );
}
