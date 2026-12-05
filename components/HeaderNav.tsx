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
    `rounded-lg px-2.5 py-2 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D5F26E] ${
      pathname === href
        ? "bg-white/10 text-[#D5F26E]"
        : "text-white/75 hover:bg-white/10 hover:text-white"
    }`;

  return (
    <nav className="ml-auto hidden items-center gap-1 md:flex" aria-label="Main navigation">
      <Link href="/games" className={linkCls("/games")}>Games</Link>
      <Link href="/tournaments" className={linkCls("/tournaments")}>Tournaments</Link>
      <Link href="/practice" className={linkCls("/practice")}>Practice</Link>
      {signedIn && <Link href="/create" className={linkCls("/create")}>Host</Link>}
      {signedIn && <Link href="/wallet" className={linkCls("/wallet")}>Wallet</Link>}
      {isAdmin && <Link href="/admin" className={linkCls("/admin")}>Admin</Link>}

      <span className="mx-1.5 h-6 w-px bg-white/15" aria-hidden />

      {signedIn ? (
        <div className="flex items-center gap-2 pl-1">
          <Link
            href="/profile"
            aria-label="Open profile and choose your mascot avatar"
            title="Profile and avatar"
            className="flex min-w-0 items-center gap-2 rounded-lg border border-white/10 bg-white/5 py-1 pl-1 pr-2.5 transition-colors hover:border-[#D5F26E]/40 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D5F26E]"
          >
            <PlayerAvatar avatarKey={avatarKey} label={`${username} avatar`} size={30} className="border border-white/70" />
            <span className="max-w-28 truncate text-xs font-medium text-[#BFC1D0]">@{username}</span>
          </Link>
          {guest ? (
            <Link href="/login" className="rounded-lg bg-[#D5F26E] px-3 py-2 text-xs font-extrabold text-[#171821] transition-colors hover:bg-[#C2E65A]">
              Sign in
            </Link>
          ) : (
            <form action={logout}>
              <button className="cursor-pointer rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-white/80 transition-colors hover:border-white/35 hover:bg-white/8 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D5F26E]">
                Sign out
              </button>
            </form>
          )}
        </div>
      ) : (
        <Link
          href="/login"
          className="rounded-lg bg-[#D5F26E] px-4 py-2 text-xs font-extrabold text-[#171821] transition-colors hover:bg-[#C2E65A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          Sign in
        </Link>
      )}
    </nav>
  );
}
