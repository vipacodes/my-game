"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/actions";
import { PlayerAvatar } from "@/components/PlayerAvatar";

/** Desktop route rail and account actions (dark NUZEK header). */
export function HeaderNav({
  signedIn,
  guest,
  username,
  avatarKey,
  isAdmin,
  entryCredits = null,
  level = null,
  unread = 0,
}: {
  signedIn: boolean;
  guest: boolean;
  username: string;
  avatarKey: string;
  isAdmin: boolean;
  entryCredits?: number | null;
  level?: number | null;
  unread?: number;
}) {
  const pathname = usePathname();

  const linkCls = (href: string) =>
    `rounded-lg px-2.5 py-2 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
      pathname === href || (href !== "/" && pathname.startsWith(href + "/"))
        ? "bg-[#2EC5FF] text-[#0B0F14]"
        : "text-[#f7f4e9]/70 hover:bg-white/10 hover:text-white"
    }`;

  return (
    <nav className="ml-auto hidden items-center gap-1 lg:flex" aria-label="Main navigation">
      <Link href="/games" className={linkCls("/games")}>Games</Link>
      <Link href="/tournaments" className={linkCls("/tournaments")}>Tournaments</Link>
      <Link href="/leaderboard" className={linkCls("/leaderboard")}>Leaderboard</Link>
      <Link href="/practice" className={linkCls("/practice")}>Practice</Link>
      {signedIn && <Link href="/messages" className={linkCls("/messages")}>Messages</Link>}
      {signedIn && <Link href="/create" className={linkCls("/create")}>Host</Link>}
      {signedIn && <Link href="/wallet" className={linkCls("/wallet")}>Wallet</Link>}
      {isAdmin && <Link href="/admin" className={linkCls("/admin")}>Admin</Link>}

      <form action="/search" method="get" className="relative mx-2 hidden w-56 xl:block" role="search">
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#93A1B3]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
          <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
        </svg>
        <input
          name="q"
          type="search"
          placeholder="Search players, games, rooms…"
          aria-label="Search players, games and rooms"
          className="club-field min-h-9 py-1.5 pl-8 text-xs"
        />
      </form>

      <span className="mx-2 h-5 w-px bg-white/15" aria-hidden />

      {signedIn ? (
        <div className="flex items-center gap-2 pl-0.5">
          {entryCredits !== null && (
            <Link
              href="/wallet"
              className="hidden items-center gap-1.5 rounded-lg border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2.5 py-1.5 text-xs font-bold tabular-nums text-[#2EC5FF] transition-colors hover:bg-[#2EC5FF]/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] lg:inline-flex"
              title="Entry Credits balance"
            >
              <span className="font-data text-[13px] font-black">cr</span>
              {entryCredits.toLocaleString()}
            </Link>
          )}
          {level !== null && (
            <Link
              href="/profile"
              className="hidden rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 font-data text-[13px] font-bold tabular-nums text-[#f7f4e9] transition-colors hover:border-[#2EC5FF]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] lg:inline-flex"
              title="Your gaming level — see rankings on your profile"
            >
              Lv {level}
            </Link>
          )}
          <Link
            href="/notifications"
            aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
            title="Your notifications"
            className="relative grid h-9 w-9 place-items-center rounded-lg border border-white/15 bg-white/[0.06] text-[#f7f4e9]/80 transition-colors hover:border-[#2EC5FF]/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
          >
            <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden>
              <path d="M6 16v-5a6 6 0 1 1 12 0v5l1.5 3h-15Z" strokeLinejoin="round" />
              <path d="M10 21a2.2 2.2 0 0 0 4 0" />
            </svg>
            {unread > 0 && (
              <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-[#2EC5FF] px-1 font-data text-[11px] font-black tabular-nums text-[#0B0F14]">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
          <Link
            href="/profile"
            aria-label="Open profile and choose your mascot avatar"
            title="Profile and avatar"
            className="flex min-w-0 items-center gap-2 rounded-lg border border-white/15 bg-white/[0.06] py-1 pl-1 pr-2.5 transition-colors hover:border-[#2EC5FF]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
          >
            <PlayerAvatar avatarKey={avatarKey} label={`${username} avatar`} size={28} className="border border-white/20" />
            <span className="max-w-28 truncate text-xs font-semibold text-[#f7f4e9]">@{username}</span>
          </Link>
          {guest ? (
            <Link href="/login" className="club-matchpoint px-3 py-2 text-xs">
              Sign in
            </Link>
          ) : (
            <form action={logout}>
              <button className="cursor-pointer rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-[#f7f4e9]/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]">
                Sign out
              </button>
            </form>
          )}
        </div>
      ) : (
        <Link
          href="/login"
          className="club-matchpoint px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
        >
          Sign in
        </Link>
      )}
    </nav>
  );
}
