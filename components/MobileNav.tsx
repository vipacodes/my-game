"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logout } from "@/app/actions";
import { PlayerAvatar } from "@/components/PlayerAvatar";

/** Compact menu for narrow screens. */
const LINKS: [string, string, React.ReactNode][] = [
  ["/", "Home", <path key="home" d="M3 10.5 12 3l9 7.5V21h-6v-6h-6v6H3Z" />],
  ["/games", "Games", <path key="games" d="M6 9h2m8 0h2M7 15h4m3 0h1M8 5h8a5 5 0 0 1 5 5v3a4 4 0 0 1-7 2.6l-.6-.6H9.6L9 15.6A4 4 0 0 1 3 13v-3a5 5 0 0 1 5-5Z" />],
  ["/tournaments", "Tournaments", <path key="tournaments" d="M7 4h10v4a5 5 0 0 1-10 0Zm2 9h6l-1 4h2v3H8v-3h2Zm-5-9h2a4 4 0 0 1-2-3.5V4m14 0h-2a4 4 0 0 0 2-3.5V4" />],
  ["/leaderboard", "Leaderboard", <><path key="lb-bars" d="M5 20v-6m7 6V10m7 10v-9" strokeLinecap="round" /><path key="lb-star" d="M12 3l1.7 3.5L17.5 7l-2.8 2.7.7 3.8L12 11.7l-3.4 1.8.7-3.8L6.5 7l3.8-.5Z" strokeLinejoin="round" /></>],
  ["/practice", "Practice", <><path key="practice-rays" d="M12 2.5v3m0 13v3M2.5 12h3m13 0h3" /><circle key="practice-center" cx="12" cy="12" r="5.5" /></>],
  ["/wallet", "Wallet", <path key="wallet" d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1h-2V7H5v10h12v-1h2v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm14 3h4v4h-4a2 2 0 0 1 0-4Z" />],
];

export function MobileNav({
  isAdmin,
  signedIn,
  guest,
  username,
  avatarKey,
}: {
  isAdmin: boolean;
  signedIn: boolean;
  guest: boolean;
  username: string;
  avatarKey: string;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  const links = isAdmin
    ? ([...LINKS, ["/admin", "Admin", <path key="admin" d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z" />]] as [string, string, React.ReactNode][])
    : LINKS;

  const accountAction = signedIn ? (
    <div className="space-y-2.5">
      <Link href="/profile" className="flex items-center gap-3 rounded-xl border border-[#d6cfbe] bg-[#fffdf8] p-3 transition hover:border-[#b8b09c]">
        <PlayerAvatar avatarKey={avatarKey} label={`${username} avatar`} size={42} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold text-[#14171c]">@{username}</span>
          <span className="block text-[11px] text-[#8b887b]">Profile and mascot avatar</span>
        </span>
      </Link>
      {guest ? (
        <Link href="/login" className="club-matchpoint block w-full py-2.5 text-sm">
          Sign in
        </Link>
      ) : (
        <form action={logout}>
          <button className="w-full cursor-pointer rounded-lg border border-[#d6cfbe] px-3 py-2.5 text-sm font-semibold text-[#4c4b43] hover:bg-[#14171c]/[0.05]">
            Sign out
          </button>
        </form>
      )}
    </div>
  ) : (
    <Link href="/login" className="club-matchpoint block w-full py-2.5 text-sm">
      Sign in
    </Link>
  );

  return (
    <>
      <button
        type="button"
        aria-label="Open menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="ml-auto grid h-10 w-10 cursor-pointer place-items-center rounded-xl border border-[#d5f26e] bg-[#d5f26e] text-[#14171c] shadow-[0_3px_12px_rgba(16,56,43,0.16)] transition duration-150 hover:-translate-y-px hover:border-[#c2e65a] hover:bg-[#c2e65a] hover:shadow-[0_5px_16px_rgba(16,56,43,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f2efe6] focus-visible:ring-offset-2 focus-visible:ring-offset-[#10382b] active:translate-y-0 active:scale-95 md:hidden"
      >
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-[#14171c]/70 backdrop-blur-sm transition-opacity" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-0 isolate flex h-full w-[min(22rem,90vw)] flex-col border-l border-[#275242] bg-[#10382b] p-5 text-[#f2efe6] shadow-[-20px_0_60px_rgba(20,23,28,0.38)] sm:p-6">
            <div className="mb-6 flex items-center justify-between border-b border-white/15 pb-5">
              <div>
                <span className="block font-display text-[25px] font-bold leading-none tracking-wide text-[#f2efe6]">NU<span className="text-[#d5f26e]">ZEK</span></span>
                <span className="mt-1.5 block text-[10px] font-bold uppercase tracking-[0.18em] text-[#c6d1c8]">Navigation</span>
              </div>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
                className="grid h-10 w-10 cursor-pointer place-items-center rounded-xl border border-white/20 bg-[#fffdf8] text-[#4c4b43] shadow-sm transition-colors hover:border-[#d5f26e] hover:bg-white hover:text-[#14171c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d5f26e]"
              >
                <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <nav className="space-y-2" aria-label="Mobile navigation">
              {links.map(([href, label, icon]) => {
                const active = pathname === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    onClick={() => setOpen(false)}
                    className={`group flex min-h-[54px] items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#d5f26e] ${
                      active
                        ? "border-[#d5f26e] bg-[#d5f26e] text-[#14171c] shadow-[0_4px_14px_rgba(213,242,110,0.2)]"
                        : "border-[#d6cfbe] bg-[#fffdf8] text-[#4c4b43] shadow-sm hover:border-[#d5f26e] hover:bg-white hover:text-[#14171c]"
                    }`}
                  >
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${active ? "bg-white/65 text-[#10382b]" : "bg-[#f2efe6] text-[#777467] group-hover:bg-[#f2efe6] group-hover:text-[#10382b]"}`}>
                      <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        {icon}
                      </svg>
                    </span>
                    <span className="flex-1">{label}</span>
                    <svg viewBox="0 0 20 20" className={`h-4 w-4 ${active ? "text-[#10382b]" : "text-[#aaa697] group-hover:text-[#10382b]"}`} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="m7.5 4.5 5.5 5.5-5.5 5.5" />
                    </svg>
                  </Link>
                );
              })}
            </nav>
            <div className="mt-auto space-y-3 border-t border-white/15 pt-5">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#c6d1c8]">Your account</p>
              {accountAction}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
