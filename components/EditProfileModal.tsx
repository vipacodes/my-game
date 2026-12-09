"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { updateProfileAction } from "@/app/actions";

/** Edit Profile: dedicated modal sheet with save/cancel (mobile-first). */
export function EditProfileButton({
  displayName,
  country,
  bio,
  className,
  children,
}: {
  displayName: string;
  country: string;
  bio: string;
  className?: string;
  children: ReactNode;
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
      <button type="button" onClick={() => setOpen(true)} className={className} aria-haspopup="dialog">
        {children}
      </button>
      {open &&
        createPortal(
          <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Edit profile">
            <button type="button" aria-label="Close" onClick={() => setOpen(false)} className="absolute inset-0 cursor-default bg-black/75 backdrop-blur-sm" />
            <form
              action={updateProfileAction}
              className="animate-pop relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[16px] border border-white/15 bg-[#121821] p-5 pb-6 shadow-[0_32px_80px_-24px_rgba(0,0,0,0.9)] sm:rounded-[8px]"
            >
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-[26px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">Edit profile</h2>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Cancel editing"
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-white/20 bg-white/[0.05] text-lg font-bold text-white transition-all hover:bg-white/10 active:scale-95"
                >
                  ×
                </button>
              </div>

              <div className="mt-4 grid gap-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Display name</span>
                  <input name="display_name" defaultValue={displayName} maxLength={40} required className="club-field min-h-11" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Country / region</span>
                  <input name="country" defaultValue={country} maxLength={60} placeholder="e.g. Nigeria" className="club-field min-h-11" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Bio</span>
                  <textarea name="bio" defaultValue={bio} rows={4} maxLength={280} placeholder="A line about you — playstyle, favourite game, call-outs…" className="club-field resize-none" />
                  <span className="mt-1 block text-[11px] text-[#93A1B3]">Shown on your public profile. Max 280 characters.</span>
                </label>
              </div>

              <div className="mt-5 flex gap-2">
                <button type="submit" className="club-matchpoint min-h-11 flex-1 px-4 text-sm uppercase">
                  Save changes
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="nz-ghost min-h-11 px-4 text-sm"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </>
  );
}
