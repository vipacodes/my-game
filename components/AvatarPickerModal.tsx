"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { setAvatarAction } from "@/app/actions";
import { avatarPrice } from "@/lib/avatars";

export interface AvatarOption {
  key: string;
  name: string;
  title: string;
}

/** Pencil button under the current avatar — avatar picker opens as a popup sheet. */
export function AvatarPickerButton({
  avatars,
  selectedKey,
  userId,
  ownedKeys,
}: {
  avatars: readonly AvatarOption[];
  selectedKey: string;
  userId: number;
  ownedKeys?: readonly string[];
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Change avatar"
        aria-haspopup="dialog"
        className="absolute -bottom-1 -right-1 grid h-8 w-8 place-items-center rounded-full border border-white/25 bg-[#18212C] text-[#F5F7FA] transition-all hover:bg-[#2EC5FF] hover:text-[#0B0F14] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
      >
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M17 3a2.8 2.8 0 1 1 4 4L8 20l-5 1 1-5Z" />
        </svg>
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Choose your avatar">
            <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="absolute inset-0 cursor-default bg-black/75 backdrop-blur-sm" />
            <div className="animate-pop relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[16px] border border-white/15 bg-[#121821] p-5 pb-6 shadow-[0_32px_80px_-24px_rgba(0,0,0,0.9)] sm:rounded-[8px]">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-[24px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">Choose avatar</h2>
                  <p className="mt-1 text-xs text-[#93A1B3]">Cosmetic only — tap one to equip it everywhere.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close avatar picker"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-white/20 bg-white/[0.05] text-lg font-bold text-white transition-all hover:bg-white/10 active:scale-95"
                >
                  ×
                </button>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
                {avatars.map((a) => {
                  const isSelected = a.key === selectedKey;
                  const locked = ownedKeys ? !ownedKeys.includes(a.key) : false;
                  if (locked) {
                    return (
                      <div
                        key={a.key}
                        className="flex min-h-[118px] w-full flex-col items-center justify-center gap-1.5 rounded-[8px] border border-white/[0.07] bg-white/[0.02] p-2.5 opacity-70"
                        aria-label={`${a.name} locked, ${avatarPrice(a.key)} Style Points in Wallet`}
                      >
                        <span className="relative">
                          <PlayerAvatar avatarKey={a.key} userId={userId} label={a.name} size={60} className="grayscale" />
                          <span className="absolute -bottom-1 -right-1 grid h-6 w-6 place-items-center rounded-full bg-[#18212C] text-[11px]" aria-hidden>🔒</span>
                        </span>
                        <span className="max-w-full truncate text-[11px] font-bold text-[#F5F7FA]/70">{a.name}</span>
                        <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[9px] font-black uppercase tracking-wide text-[#93A1B3]">{avatarPrice(a.key)} SP · Wallet</span>
                      </div>
                    );
                  }
                  return (
                    <form key={a.key} action={setAvatarAction}>
                      <input type="hidden" name="avatar_key" value={a.key} />
                      <button
                        type="submit"
                        aria-label={isSelected ? `${a.name} — equipped` : `Equip ${a.name}`}
                        aria-pressed={isSelected}
                        className={`flex min-h-[118px] w-full flex-col items-center justify-center gap-1.5 rounded-[8px] border p-2.5 transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
                          isSelected ? "border-[#2EC5FF] bg-[#2EC5FF]/10" : "border-white/10 bg-white/[0.03] hover:border-white/30"
                        }`}
                      >
                        <PlayerAvatar avatarKey={a.key} userId={userId} label={a.name} size={60} />
                        <span className="max-w-full truncate text-[11px] font-bold text-[#F5F7FA]/85">{a.name}</span>
                        {isSelected ? (
                          <span className="rounded-full bg-[#2EC5FF] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#0B0F14]">Equipped</span>
                        ) : (
                          <span className="text-[10px] font-semibold text-[#93A1B3]">Tap to equip</span>
                        )}
                      </button>
                    </form>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
