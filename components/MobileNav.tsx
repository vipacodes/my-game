"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { logout } from "@/app/actions";
import { PlayerAvatar } from "@/components/PlayerAvatar";

/** Home shortcut and compact menu for narrow screens. */
const LINKS: [string, string, React.ReactNode][] = [
  ["/", "Home", <path d="M3 10.5 12 3l9 7.5V21h-6v-6h-6v6H3Z" />],
  ["/games", "Games", <path d="M6 9h2m8 0h2M7 15h4m3 0h1M8 5h8a5 5 0 0 1 5 5v3a4 4 0 0 1-7 2.6l-.6-.6H9.6L9 15.6A4 4 0 0 1 3 13v-3a5 5 0 0 1 5-5Z" />],
  ["/tournaments", "Tournaments", <path d="M7 4h10v4a5 5 0 0 1-10 0Zm2 9h6l-1 4h2v3H8v-3h2Zm-5-9h2a4 4 0 0 1-2-3.5V4m14 0h-2a4 4 0 0 0 2-3.5V4" />],
  ["/practice", "Practice", <><path d="M12 2.5v3m0 13v3M2.5 12h3m13 0h3" /><circle cx="12" cy="12" r="5.5" /></>],
  ["/wallet", "Wallet", <path d="M3 7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v1h-2V7H5v10h12v-1h2v1a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Zm14 3h4v4h-4a2 2 0 0 1 0-4Z" />],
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
  useEffect(() => setOpen(false), [pathname]);

  const links = isAdmin
    ? ([...LINKS, ["/admin", "Admin", <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6Z" />]] as [string, string, React.ReactNode][])
    : LINKS;

  const accountAction = signedIn ? (
    <div className="space-y-2.5">
      <Link href="/profile" className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/5 p-3 transition hover:border-[#D5F26E]/40 hover:bg-white/8">
        <PlayerAvatar avatarKey={avatarKey} label={`${username} avatar`} size={42} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-bold text-white">@{username}</span>
          <span className="block text-[11px] text-white/55">Profile · choose your mascot</span>
        </span>
      </Link>
      {guest ? (
        <Link href="/login" className="block rounded-lg bg-[#D5F26E] px-3 py-2.5 text-center text-sm font-extrabold text-[#171821] hover:bg-[#C2E65A]">
          Sign in
        </Link>
      ) : (
        <form action={logout}>
          <button className="w-full cursor-pointer rounded-lg border border-white/20 px-3 py-2.5 text-sm font-semibold text-white hover:bg-white/8">
            Sign out
          </button>
        </form>
      )}
    </div>
  ) : (
    <Link href="/login" className="block rounded-lg bg-[#D5F26E] px-3 py-2.5 text-center text-sm font-extrabold text-[#171821] hover:bg-[#C2E65A]">
      Sign in
    </Link>
  );

  return (
    <>
      <Link
        href="/"
        aria-label="Home"
        title="Home"
        className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-white/15 bg-white/5 text-white/80 transition-colors hover:border-[#D5F26E]/60 hover:bg-white/10 hover:text-[#D5F26E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D5F26E] md:hidden"
      >
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M3 10.5 12 3l9 7.5V21h-6v-6h-6v6H3Z" />
        </svg>
      </Link>
      <button
        type="button"
        aria-label="Open menu"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="ml-auto grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-white/15 bg-white/5 text-white/80 transition-colors hover:border-[#D5F26E]/60 hover:bg-white/10 hover:text-[#D5F26E] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D5F26E] md:hidden"
      >
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Menu">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-black/55 backdrop-blur-[2px]" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-0 flex h-full w-[min(21rem,88vw)] flex-col border-l border-white/10 bg-[#191923] p-5 text-white shadow-2xl">
            <div className="mb-7 flex items-center justify-between">
              <span className="font-display text-[23px] font-bold leading-none">Arena<span className="text-[#D5F26E]">Hub</span></span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setOpen(false)}
                className="grid h-9 w-9 cursor-pointer place-items-center rounded-lg border border-white/15 text-white/70 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D5F26E]"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <nav className="space-y-1" aria-label="Mobile navigation">
              {links.map(([href, label, icon]) => {
                const active = pathname === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    className={`flex min-h-[48px] items-center gap-3 rounded-lg px-3.5 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D5F26E] ${
                      active ? "bg-white/10 text-[#D5F26E]" : "text-white/75 hover:bg-white/8 hover:text-white"
                    }`}
                  >
                    <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      {icon}
                    </svg>
                    {label}
                  </Link>
                );
              })}
            </nav>
            <div className="mt-auto space-y-3 border-t border-white/10 pt-5">
              {accountAction}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
