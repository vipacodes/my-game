"use client";

import { useState } from "react";
import Link from "next/link";
import { PlayerAvatar } from "./PlayerAvatar";
import { transferCreditsAction } from "@/app/actions";

export type FollowedPlayer = { id: number; username: string; avatar_key: string | null };

/**
 * Hero actions for the wallet: Earn (primary) + Send Credits (toggleable
 * inline form). The send form lives here beside the balance — no separate
 * section further down the page.
 */
export function WalletSendPanel({
  prefillTo,
  available,
  followed,
}: {
  prefillTo: string;
  available: number;
  followed: FollowedPlayer[];
}) {
  const [open, setOpen] = useState(!!prefillTo);
  const [name, setName] = useState(prefillTo);

  return (
    <div className="mt-5">
      <div className="grid gap-2.5 sm:grid-cols-3">
        <Link
          href="/wallet/deposit"
          className="press inline-flex min-h-12 items-center justify-center gap-2 rounded-[10px] bg-[#D7FF3F] px-5 text-[15px] font-black text-[#04222e] transition-all hover:brightness-105 active:scale-[0.98]"
        >
          <span aria-hidden className="grid h-6 w-6 place-items-center rounded-full bg-[#04222e] text-base font-black leading-none text-[#D7FF3F]">+</span>
          Add credits
        </Link>
        <Link
          href="/games"
          className="press inline-flex min-h-12 items-center justify-center gap-2 rounded-[10px] bg-[#2EC5FF] px-5 text-[15px] font-black text-[#04222e] transition-all hover:bg-[#1FB6F2] active:scale-[0.98]"
        >
          <span aria-hidden className="grid h-6 w-6 place-items-center rounded-full bg-[#04222e] text-base font-black leading-none text-[#2EC5FF]">+</span>
          Earn credits
        </Link>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="press inline-flex min-h-12 items-center justify-center gap-2 rounded-[10px] border-2 border-[#2EC5FF]/60 px-5 text-[15px] font-black text-[#7FE3FF] transition-all hover:bg-[#2EC5FF]/10 active:scale-[0.98]"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden>
            <path d="M3.4 20.4 21.8 12 3.4 3.6l2.9 6.6 9.3 1.8-9.3 1.8-2.9 6.6Z" />
          </svg>
          Send Credits
        </button>
      </div>

      {open && (
        <form action={transferCreditsAction} className="animate-pop mt-3 rounded-[10px] border border-[#2EC5FF]/25 bg-[#0B0F14]/70 p-3">
          {followed.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-[#93A1B3]">Send to</span>
              {followed.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setName(f.username)}
                  aria-pressed={name === f.username}
                  className={`press inline-flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-2.5 text-xs font-bold transition-all active:scale-95 ${name === f.username ? "border-[#2EC5FF] bg-[#2EC5FF]/15 text-[#7FE3FF]" : "border-white/15 bg-white/[0.04] text-zinc-200 hover:border-white/40"}`}
                >
                  <PlayerAvatar avatarKey={f.avatar_key} userId={f.id} label={`@${f.username}`} size={22} />
                  @{f.username}
                </button>
              ))}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-[1fr_130px_auto]">
            <input
              required
              name="username"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Friend's exact username"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="club-field min-h-11 font-semibold"
            />
            <input required name="amount" type="number" min="1" step="1" placeholder="Amount" className="club-field min-h-11 font-semibold tabular-nums" />
            <button type="submit" className="club-matchpoint min-h-11 px-5 text-sm font-black uppercase">
              Send
            </button>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[#93A1B3]">
            Uses your available balance ({available.toLocaleString()} cr). The receiver sees your username on the receipt.
          </p>
        </form>
      )}
    </div>
  );
}
