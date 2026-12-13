"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { PracticeButton } from "@/components/games/PracticeButton";
import { readPrefsCookie, setPreference } from "@/lib/preferencesClient";

const BOT_LEVELS = ["easy", "medium", "hard"] as const;
type BotLevel = (typeof BOT_LEVELS)[number];

type PracticeAction = (formData: FormData) => void | Promise<void>;

const rowCls =
  "group flex w-full items-center justify-between gap-3 rounded-[8px] border border-white/12 bg-white/[0.03] px-4 py-3.5 text-left transition-all hover:border-[#2EC5FF]/60 hover:bg-white/[0.06] active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]";

function ModeRow({ href, title, detail }: { href: string; title: string; detail: string }) {
  return (
    <Link href={href} className={rowCls}>
      <span className="min-w-0">
        <span className="block text-[15px] font-bold text-[#F5F7FA]">{title}</span>
        <span className="mt-0.5 block text-xs text-[#93A1B3]">{detail}</span>
      </span>
      <span aria-hidden className="shrink-0 text-lg text-[#F5F7FA]/40 transition-transform group-hover:translate-x-0.5">
        ›
      </span>
    </Link>
  );
}

/**
 * Centred rectangular mode picker: Join match / Host a room / Free practice.
 * Rendered in a portal so it always sits dead-centre over the page.
 */
export function GameModeModal({
  open,
  onClose,
  game,
  name,
  image,
  openRooms,
  practiceAction,
}: {
  open: boolean;
  onClose: () => void;
  game: string;
  name: string;
  image: string;
  openRooms: number;
  practiceAction: PracticeAction;
}) {
  // Practice is a two-step flow: tap "Free practice" first, THEN the bot
  // level picker appears — the level is chosen after selecting practice,
  // before the game starts.
  const [practiceOpen, setPracticeOpen] = useState(false);
  const [botLevel, setBotLevel] = useState<BotLevel>("medium");

  useEffect(() => {
    if (!open) {
      setPracticeOpen(false);
      return;
    }
    const saved = readPrefsCookie().difficulty;
    if (saved === "easy" || saved === "medium" || saved === "hard") setBotLevel(saved);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  const joinDetail =
    openRooms === 0 ? "No open lobbies — host one instead" : `${openRooms} open lobby${openRooms === 1 ? "" : "ies"} waiting`;

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center p-3 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={`${name} — choose how to play`}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute inset-0 cursor-default bg-black/75 backdrop-blur-sm" />
      <div className="animate-pop relative w-full max-w-md overflow-hidden rounded-[8px] border border-white/15 bg-[#121821] shadow-[0_32px_80px_-24px_rgba(0,0,0,0.9)]">
        <div className="relative h-36 overflow-hidden bg-[#10382b]">
          <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#121821] via-transparent to-transparent" />
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${name} options`}
            className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-[8px] border border-white/25 bg-black/55 text-lg font-bold text-white transition-all hover:bg-black/80 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
          >
            ×
          </button>
          <div className="absolute bottom-3 left-4 right-4">
            <h2 className="font-display text-[32px] font-extrabold italic uppercase leading-none text-[#F5F7FA] drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
              {name}
            </h2>
            <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#D7FF3F]">Choose how to play</p>
          </div>
        </div>

        <div className="space-y-2 p-4">
          <ModeRow href={`/games?join=${encodeURIComponent(game)}#open`} title="Join match" detail={joinDetail} />
          <ModeRow href={`/games?host=${encodeURIComponent(game)}#host`} title="Host a room" detail="Pick your entry fee" />
          {game === "match3" && (
            <ModeRow href="/levels" title="Adventure levels" detail="24 levels · stars, coins & lives" />
          )}
          {!practiceOpen ? (
            <button type="button" onClick={() => setPracticeOpen(true)} aria-expanded={practiceOpen} className={rowCls}>
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-[#F5F7FA]">Free practice</span>
                <span className="mt-0.5 block text-xs text-[#93A1B3]">Against the house bot · no entry fee</span>
              </span>
              <span aria-hidden className="shrink-0 text-lg text-[#F5F7FA]/40 transition-transform group-hover:translate-x-0.5">
                ›
              </span>
            </button>
          ) : (
            <div className="animate-pop rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/[0.06] p-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold text-[#F5F7FA]">Choose bot level</p>
                <button
                  type="button"
                  onClick={() => setPracticeOpen(false)}
                  className="text-xs font-bold text-[#93A1B3] transition-colors hover:text-white"
                >
                  Back
                </button>
              </div>
              <div className="mt-2.5 grid grid-cols-3 gap-1.5" role="group" aria-label="Practice bot level">
                {BOT_LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    aria-pressed={botLevel === lvl}
                    onClick={() => {
                      setBotLevel(lvl);
                      setPreference({ difficulty: lvl });
                    }}
                    className={`min-h-11 cursor-pointer rounded-[8px] border px-2 py-2 text-sm font-bold capitalize transition-all active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
                      botLevel === lvl
                        ? "border-[#2EC5FF] bg-[#2EC5FF] text-[#0B0F14]"
                        : "border-white/15 bg-white/[0.04] text-[#F5F7FA]/70 hover:border-[#2EC5FF]/60 hover:text-white"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
              <PracticeButton
                game={game}
                action={practiceAction}
                loadingLabel="Starting free practice…"
                className="club-matchpoint mt-3 min-h-11 w-full px-4 text-sm uppercase"
              >
                Start practice — {botLevel} bot
              </PracticeButton>
              <p className="mt-2 text-center text-[11px] text-[#F5F7FA]/50">Level applies when the match starts. Remembered for next time.</p>
            </div>
          )}
          <p className="px-1 pt-1 text-center text-[11px] leading-snug text-[#F5F7FA]/45">
            Join uses the room&apos;s entry fee. Practice never spends credits.
          </p>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Trigger button + modal, for server pages that need the picker (Games page). */
export function GameModeLauncher({
  game,
  name,
  image,
  openRooms,
  practiceAction,
  triggerClassName,
  children,
}: {
  game: string;
  name: string;
  image: string;
  openRooms: number;
  practiceAction: PracticeAction;
  triggerClassName?: string;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={triggerClassName} aria-haspopup="dialog">
        {children ?? "Play"}
      </button>
      <GameModeModal
        open={open}
        onClose={() => setOpen(false)}
        game={game}
        name={name}
        image={image}
        openRooms={openRooms}
        practiceAction={practiceAction}
      />
    </>
  );
}
