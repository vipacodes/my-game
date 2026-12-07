"use client";

import { useState } from "react";
import Link from "next/link";
import { PracticeButton } from "@/components/games/PracticeButton";

type PracticeAction = (formData: FormData) => void | Promise<void>;

type Mode = "join" | "host";

function ModeLink({
  href,
  variant,
  title,
  detail,
}: {
  href: string;
  variant: Mode;
  title: string;
  detail: string;
}) {
  return (
    <Link href={href} className={`dashboard-mode-button dashboard-mode-button--${variant}`}>
      <span>{title}</span>
      <span className="dashboard-mode-detail">{detail}</span>
    </Link>
  );
}

export function DashboardGameCard({
  game,
  name,
  image,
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
        className="overflow-hidden rounded-xl border border-[#D8DAE2] bg-white shadow-sm"
      >
        <div className="relative block aspect-[1.28] w-full overflow-hidden bg-[#171727]">
          <img src={image} alt="" draggable={false} className={`h-full w-full object-cover ${scale}`} />
          <span className="absolute inset-0 bg-gradient-to-t from-[#090b20]/90 via-[#090b20]/10 to-[#090b20]/10" />
          <span className="absolute left-2.5 top-2.5 rounded-md bg-[#191923]/80 px-2 py-1 text-xs font-semibold text-white">
            {tag}
          </span>
          <span className="absolute bottom-2.5 left-3 right-3 font-display text-[24px] font-bold leading-none text-white drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)] sm:text-[27px]">
            {name}
          </span>
        </div>
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <span className="min-w-0 truncate text-xs font-medium text-[#5C6070]">{name} · 1v1</span>
          <span className="shrink-0 rounded-md border border-[#D8DAE2] px-2.5 py-1 text-xs font-semibold text-[#5C6070]">
            Coming soon
          </span>
        </div>
      </article>
    );
  }

  return (
    <article
      id={`game-card-${game}`}
      className="group overflow-hidden rounded-xl border border-[#D8DAE2] bg-white shadow-sm transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:border-[#AEB2C0] hover:shadow-md"
    >
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`${open ? "Close" : "Choose how to play"} ${name}`}
        className="relative block aspect-[1.28] w-full overflow-hidden bg-[#171727] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D5F26E]"
      >
        <img
          src={image}
          alt=""
          draggable={false}
          className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${scale}`}
        />
        <span className="absolute inset-0 bg-gradient-to-t from-[#090b20]/85 via-[#090b20]/5 to-transparent" />
        <span className="absolute left-2.5 top-2.5 rounded-md bg-[#191923]/80 px-2 py-1 text-xs font-semibold text-white">
          {tag}
        </span>
        <span className="absolute bottom-2.5 left-3 right-3 flex items-end justify-between gap-2">
          <span className="font-display text-[24px] font-bold leading-none text-white drop-shadow-[0_2px_3px_rgba(0,0,0,0.85)] sm:text-[27px]">
            {name}
          </span>
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#D5F26E] text-[#171821] transition-colors group-hover:bg-[#C2E65A]" aria-hidden>
            <svg viewBox="0 0 20 20" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 10h11m-4-4 4 4-4 4" />
            </svg>
          </span>
        </span>
      </button>

      <div className="flex min-h-12 items-center justify-between gap-2 px-3 py-2.5">
        <span className="min-w-0 truncate text-xs font-medium text-[#5C6070]">{name} · 1v1</span>
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          className="dashboard-play-button min-h-11 px-3.5 text-sm"
        >
          {open ? "Close" : "Play"}
        </button>
      </div>

      {open && (
        <div id={panelId} className="animate-pop border-t border-[#E7E8EC] bg-[#F7F7F8] px-3 pb-3 pt-2.5">
          <p className="mb-2 text-center text-xs font-semibold text-[#454856]">Choose how to play</p>
          <div className="grid grid-cols-3 gap-2">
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
              detail="Set entry"
            />
            <PracticeButton
              game={game}
              action={practiceAction}
              loadingLabel="Starting free practice…"
              className="dashboard-mode-button dashboard-mode-button--practice"
            >
              <span>Practice</span>
              <span className="dashboard-mode-detail">Free</span>
            </PracticeButton>
          </div>
          <p className="mt-2 text-center text-xs leading-snug text-[#5C6070]">
            Joining uses the room&apos;s displayed entry amount. Practice never spends credits.
          </p>
        </div>
      )}
    </article>
  );
}
