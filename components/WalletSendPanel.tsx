"use client";

import { useState } from "react";
import Link from "next/link";
import { PlayerAvatar } from "./PlayerAvatar";
import { transferCreditsAction } from "@/app/actions";

export type FollowedPlayer = { id: number; username: string; avatar_key: string | null };

/**
 * Wallet actions: Add credits (primary) + Send credits (toggleable inline
 * form, with quick picks for followed players). One quiet row under the
 * balance — no competing buttons.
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
      <div className="grid gap-2.5 sm:grid-cols-[1fr_auto]">
        <Link
          href="/wallet/deposit"
          className="press inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] bg-[#2EC5FF] px-5 text-sm font-bold text-[#04222e] transition-all hover:bg-[#1FB6F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0F14] active:scale-[0.98]"
        >
          <span aria-hidden className="grid h-5 w-5 place-items-center rounded-full bg-[#04222e]/15 text-sm font-black leading-none">+</span>
          Add credits
        </Link>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="press inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border border-white/20 px-5 text-sm font-bold text-[#F5F7FA] transition-all hover:border-white/45 hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0F14] active:scale-[0.98]"
        >
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
            <path d="M3.4 20.4 21.8 12 3.4 3.6l2.9 6.6 9.3 1.8-9.3 1.8-2.9 6.6Z" />
          </svg>
          Send credits
        </button>
      </div>

      {open && (
        <form action={transferCreditsAction} className="animate-pop mt-3 rounded-[8px] border border-white/12 bg-[#0B0F14]/70 p-3.5">
          {followed.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-[#93A1B3]">Send to</span>
              {followed.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setName(f.username)}
                  aria-pressed={name === f.username}
                  className={`press inline-flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-2.5 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] active:scale-95 ${name === f.username ? "border-[#2EC5FF]/70 bg-[#2EC5FF]/10 text-[#7FE3FF]" : "border-white/15 bg-white/[0.04] text-zinc-200 hover:border-white/40"}`}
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
            <button type="submit" className="club-matchpoint min-h-11 px-5 text-sm font-bold">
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
