"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { updateProfileAction, purchaseBioStyleAction } from "@/app/actions";
import { BIO_STYLES, bioStyleClass, parseOwnedStyles } from "@/lib/bioStyles";
import { COUNTRIES } from "@/lib/countries";

/** Edit Profile modal: fields + animated bio styles (bought with Style Points). */
export function EditProfileButton({
  displayName,
  country,
  bio,
  bioStyle = "plain",
  ownedStylesRaw = "plain",
  stylePoints = 0,
  className,
  children,
}: {
  displayName: string;
  country: string;
  bio: string;
  bioStyle?: string;
  ownedStylesRaw?: string;
  stylePoints?: number;
  className?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const owned = parseOwnedStyles(ownedStylesRaw);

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
            <div className="animate-pop relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[16px] border border-white/15 bg-[#121821] p-5 pb-6 shadow-[0_32px_80px_-24px_rgba(0,0,0,0.9)] sm:rounded-[8px]">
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

              <form action={updateProfileAction} className="mt-4 grid gap-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Display name</span>
                  <input name="display_name" defaultValue={displayName} maxLength={40} required className="club-field min-h-11" />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Country / region</span>
                  <input name="country" defaultValue={country} maxLength={60} placeholder="e.g. Nigeria" className="club-field min-h-11" list="nuzek-countries" autoComplete="off" />
                  <datalist id="nuzek-countries">
                    {COUNTRIES.map((c) => (
                      <option key={c.code2} value={c.name} />
                    ))}
                  </datalist>
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Bio</span>
                  <textarea name="bio" defaultValue={bio} rows={3} maxLength={280} placeholder="A line about you — playstyle, favourite game, call-outs…" className="club-field resize-none" />
                  <span className="mt-1 block text-[11px] text-[#93A1B3]">Shown on your public profile. Max 280 characters.</span>
                </label>
                <div className="mt-1 flex gap-2">
                  <button type="submit" className="club-matchpoint min-h-11 flex-1 px-4 text-sm uppercase">
                    Save changes
                  </button>
                  <button type="button" onClick={() => setOpen(false)} className="nz-ghost min-h-11 px-4 text-sm">
                    Cancel
                  </button>
                </div>
              </form>

              <div className="mt-6 border-t border-white/10 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-[19px] font-bold italic uppercase text-[#F5F7FA]">Bio style</h3>
                  <span className="rounded-[6px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2 py-1 text-[11px] font-black tabular-nums text-[#2EC5FF]">
                    {stylePoints.toLocaleString()} Style Points
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#93A1B3]">Cosmetic animation for your bio text. Style Points come from practice play.</p>
                <div className="mt-3 space-y-2">
                  {BIO_STYLES.map((s) => {
                    const isOwned = owned.includes(s.id);
                    const isCurrent = bioStyle === s.id;
                    return (
                      <div key={s.id} className={`flex items-center gap-3 rounded-[8px] border px-3 py-2.5 ${isCurrent ? "border-[#2EC5FF]/60 bg-[#2EC5FF]/[0.07]" : "border-white/10 bg-white/[0.03]"}`}>
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate text-sm font-bold ${bioStyleClass(s.id)}`}>{bio || "Your bio preview"}</span>
                          <span className="mt-0.5 block text-[11px] text-[#93A1B3]">
                            {s.label} · {s.description}
                          </span>
                        </span>
                        <form action={purchaseBioStyleAction}>
                          <input type="hidden" name="style" value={s.id} />
                          <button
                            type="submit"
                            disabled={isCurrent}
                            className={`min-h-9 shrink-0 rounded-[8px] border px-3 text-xs font-bold transition-all active:translate-y-px disabled:opacity-60 ${
                              isCurrent
                                ? "border-[#2EC5FF] bg-[#2EC5FF] text-[#0B0F14]"
                                : isOwned
                                  ? "border-white/25 bg-white/[0.06] text-[#F5F7FA] hover:border-[#2EC5FF]/60"
                                  : "border-[#F5C542]/60 bg-[#F5C542]/10 text-[#F5C542] hover:bg-[#F5C542]/20"
                            }`}
                          >
                            {isCurrent ? "Equipped" : isOwned ? "Equip" : `Buy · ${s.cost} SP`}
                          </button>
                        </form>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
