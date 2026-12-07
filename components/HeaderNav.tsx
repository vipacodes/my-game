"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { logout } from "@/app/actions";
import { PlayerAvatar } from "@/components/PlayerAvatar";

/** Desktop route rail and account actions. */
export function HeaderNav({
  signedIn,
  guest,
  username,
  avatarKey,
  isAdmin,
}: {
  signedIn: boolean;
  guest: boolean;
  username: string;
  avatarKey: string;
  isAdmin: boolean;
}) {
  const pathname = usePathname();

  const linkCls = (href: string) =>
    `rounded-lg px-2.5 py-2 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 ${
      pathname === href
        ? "bg-[#14171c] text-[#f2efe6]"
        : "text-[#4c4b43] hover:bg-[#14171c]/[0.06] hover:text-[#14171c]"
    }`;

  return (
    <nav className="ml-auto hidden items-center gap-1 md:flex" aria-label="Main navigation">
      <Link href="/games" className={linkCls("/games")}>Games</Link>
      <Link href="/tournaments" className={linkCls("/tournaments")}>Tournaments</Link>
      <Link href="/practice" className={linkCls("/practice")}>Practice</Link>
      {signedIn && <Link href="/create" className={linkCls("/create")}>Host</Link>}
      {signedIn && <Link href="/wallet" className={linkCls("/wallet")}>Wallet</Link>}
      {isAdmin && <Link href="/admin" className={linkCls("/admin")}>Admin</Link>}

      <span className="mx-2 h-5 w-px bg-[#d6cfbe]" aria-hidden />

      {signedIn ? (
        <div className="flex items-center gap-2 pl-0.5">
          <Link
            href="/profile"
            aria-label="Open profile and choose your mascot avatar"
            title="Profile and avatar"
            className="flex min-w-0 items-center gap-2 rounded-lg border border-[#d6cfbe] bg-[#fffdf8] py-1 pl-1 pr-2.5 transition-colors hover:border-[#b8b09c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2"
          >
            <PlayerAvatar avatarKey={avatarKey} label={`${username} avatar`} size={28} className="border border-[#d6cfbe]" />
            <span className="max-w-28 truncate text-xs font-semibold text-[#4c4b43]">@{username}</span>
          </Link>
          {guest ? (
            <Link href="/login" className="club-matchpoint px-3 py-2 text-xs">
              Sign in
            </Link>
          ) : (
            <form action={logout}>
              <button className="cursor-pointer rounded-lg border border-[#d6cfbe] px-3 py-2 text-xs font-semibold text-[#4c4b43] transition-colors hover:border-[#b8b09c] hover:bg-[#14171c]/[0.05] hover:text-[#14171c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2">
                Sign out
              </button>
            </form>
          )}
        </div>
      ) : (
        <Link
          href="/login"
          className="club-matchpoint px-4 py-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2"
        >
          Sign in
        </Link>
      )}
    </nav>
  );
}
