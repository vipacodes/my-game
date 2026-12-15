"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { GameModeModal } from "@/components/games/ModeModal";

type PracticeAction = (formData: FormData) => void | Promise<void>;

const SHORT: Record<string, string> = {
  chess: "Chess",
  match3: "Gem Rush",
  quiz: "Quiz",
  pool: "Pool",
  penalty: "Penalty",
  wordfrenzy: "Word Frenzy",
};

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
  signedIn = true,
  unavailable = null,
  unavailableLabel = "Coming soon",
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
  /** Anonymous visitors can browse the card but must sign up before playing. */
  signedIn?: boolean;
  /** Owner switch/catalogue placeholder: show name + cover only, no way to play. */
  unavailable?: string | null;
  /** Badge text used when unavailable (e.g. "Coming soon" or "Paused"). */
  unavailableLabel?: string;
}) {
  const [modalOpen, setModalOpen] = useState(initialOpen);
  const router = useRouter();
  const short = SHORT[game] ?? name;
  const start = () => {
    if (signedIn) setModalOpen(true);
    else router.push("/login?error=Sign+in+to+play");
  };

  if (unavailable) {
    return (
      <article id={`game-card-${game}`} aria-label={`${name} — ${unavailableLabel.toLowerCase()}`} className="nz-card overflow-hidden opacity-90">
        <div className="relative block aspect-[4/5] w-full overflow-hidden bg-[#18212C] sm:aspect-[3/4]">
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
            {unavailableLabel}
          </span>
        </div>
      </article>
    );
  }

  return (
    <article id={`game-card-${game}`} className="nz-card group flex flex-col overflow-hidden transition-colors hover:border-[#2EC5FF]/50">
      <button
        type="button"
        onClick={start}
        aria-haspopup={signedIn ? "dialog" : undefined}
        aria-label={signedIn ? `Choose how to play ${name}` : `Sign in to play ${name}`}
        className="relative block aspect-[4/5] w-full overflow-hidden bg-[#18212C] text-left transition-transform duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2EC5FF] sm:aspect-[3/4]"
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
        </span>
      </button>

      <div className="flex flex-1 flex-col px-3 pb-3 pt-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#F5F7FA]/60">
          <span className="tabular-nums">
            {openRooms > 0 ? `${openRooms} open lobby${openRooms === 1 ? "" : "ies"}` : "No open lobbies"}
          </span>
          {entryRange && <span className="tabular-nums text-[#2EC5FF]">{entryRange}</span>}
        </div>
        <button
          type="button"
          onClick={start}
          aria-haspopup={signedIn ? "dialog" : undefined}
          className="club-matchpoint mt-2.5 min-h-11 w-full px-4 text-sm uppercase"
        >
          {signedIn ? `Play ${short}` : "Sign in to play"} <span aria-hidden>→</span>
        </button>
      </div>

      {signedIn && (
        <GameModeModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          game={game}
          name={name}
          image={image}
          openRooms={openRooms}
          practiceAction={practiceAction}
        />
      )}
    </article>
  );
}
