import type { Metadata } from "next";
import { headers } from "next/headers";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow/700.css";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import Link from "next/link";
import "./globals.css";
import { currentUser } from "@/lib/session";
import { get as dbGet } from "@/lib/db";
import { getUserLevel } from "@/lib/leaderboard";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { HeaderNav } from "@/components/HeaderNav";
import { BottomNav } from "@/components/BottomNav";
import { LogoLockup } from "@/components/Logo";
import { LoadingSplash } from "@/components/LoadingSplash";
import { PresenceBeacon } from "@/components/PresenceBeacon";
import { ClickFeedback } from "@/components/ClickFeedback";
import { avatarKeyForUser } from "@/lib/avatars";
import { getSettings } from "@/lib/settings";
import { isPlatformOwner } from "@/lib/owner";
import { recordSiteVisit } from "@/lib/siteStats";
import { logout } from "./actions";

export const metadata: Metadata = {
  title: "NUZEK GAMES — Play. Compete. Win.",
  description: "Chess, Gem Rush, Quiz Duel, 8 Ball Pool and Penalty Shootout. Head-to-head matches, tournaments and global rankings.",
  icons: { icon: "/nuzek-logo.svg" },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  const settings = await getSettings();
  const requestHeaders = await headers();
  const host = requestHeaders.get("host")?.toLowerCase().split(":")[0] ?? "";
  const adminHost = (process.env.NEXT_PUBLIC_ADMIN_HOST || "nuzek-platform-admin.vercel.app").toLowerCase();
  const isAdminHost = host === adminHost || host.startsWith("nuzek-platform-admin.");
  const playerUrl = process.env.NEXT_PUBLIC_PLAYER_URL || "https://nuzek-games.vercel.app";
  // Real visit counter: player-site page loads only. Admin host, build-time
  // rendering and Next.js prefetch/data prefetches are never counted.
  const isPrefetch =
    requestHeaders.get("next-router-prefetch") === "1" ||
    requestHeaders.get("x-middleware-prefetch") === "1" ||
    /prefetch/i.test(requestHeaders.get("purpose") ?? "") ||
    /prefetch/i.test(requestHeaders.get("sec-purpose") ?? "");
  if (!isAdminHost && !isPrefetch && process.env.NEXT_PHASE !== "phase-production-build") {
    await recordSiteVisit().catch(() => {});
  }
  let entryCredits: number | null = null;
  let level: number | null = null;
  let unread = 0;
  if (user) {
    try {
      const wallet = await dbGet<any>("SELECT entry_credits FROM wallets WHERE user_id=$1", [user.id]);
      entryCredits = wallet ? Number(wallet.entry_credits) : null;
      const notif = await dbGet<any>("SELECT COUNT(*)::int AS c FROM notifications WHERE user_id=$1 AND is_read=0", [user.id]);
      unread = Number(notif?.c ?? 0);
      level = (await getUserLevel(Number(user.id))).level;
    } catch {
      entryCredits = null;
      level = null;
      unread = 0;
    }
  }
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#0B0F14] font-sans text-[#F5F7FA] antialiased">
        <LoadingSplash variant={isAdminHost ? "admin" : "player"} />
        <PresenceBeacon signedIn={!!user && !isAdminHost} />
        <ClickFeedback />
        {!isAdminHost && settings["announcement.enabled"] === "1" && settings["announcement.text"] && (
          <div className="border-b border-white/10 bg-[#2EC5FF] text-[#04222e]">
            <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-center gap-x-3 gap-y-1 px-4 py-2 text-center text-xs font-bold sm:px-6">
              <span>{settings["announcement.text"]}</span>
              {settings["announcement.href"] && (
                <a href={settings["announcement.href"]} className="font-black underline decoration-2 underline-offset-2 hover:opacity-80">
                  View →
                </a>
              )}
            </div>
          </div>
        )}
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B0F14]/95 backdrop-blur-md">
          <div className={`h-[3px] ${isAdminHost ? "bg-[#A855F7]" : "bg-[#2EC5FF]"}`} />
          <div className="mx-auto flex h-[64px] max-w-[1440px] items-center gap-3 px-4 sm:gap-6 sm:px-6">
            <Link
              href={isAdminHost ? "/admin" : "/"}
              className={`flex shrink-0 items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 ${
                isAdminHost ? "focus-visible:ring-[#A855F7]" : "focus-visible:ring-[#2EC5FF]"
              }`}
              aria-label={isAdminHost ? "NUZEK Platform Admin home" : "NUZEK home"}
            >
              <LogoLockup markSize={38} variant={isAdminHost ? "admin" : "player"} />
            </Link>

            {isAdminHost ? (
              <div className="ml-auto flex items-center gap-2 sm:gap-3">
                <span className="hidden font-display text-sm font-extrabold uppercase tracking-[0.18em] text-[#F5F7FA]/70 sm:inline">
                  Platform Admin
                </span>
                <a href={playerUrl} className="nz-ghost min-h-10 px-3 text-xs uppercase">
                  Player site
                </a>
                {user && (
                  <form action={logout}>
                    <button type="submit" className="club-matchpoint min-h-10 px-4 text-xs uppercase">
                      Sign out
                    </button>
                  </form>
                )}
              </div>
            ) : (
              <>
            {/* Mobile header action: notifications + profile (navigation lives in the bottom bar) */}
            <div className="ml-auto flex items-center gap-2 lg:hidden">
              {user ? (
                <>
                  <Link
                    href="/notifications"
                    aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
                    className="relative grid h-10 w-10 place-items-center rounded-[8px] border border-white/15 bg-[#18212C] text-[#F5F7FA] transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
                  >
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" aria-hidden>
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
                    aria-label="Open your profile"
                    className="grid h-10 w-10 place-items-center overflow-hidden rounded-[8px] border border-white/15 transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
                  >
                    <PlayerAvatar avatarKey={avatarKeyForUser(user.avatar_key, user.id)} label={`${String(user.username ?? "Player")} avatar`} size={40} />
                  </Link>
                </>
              ) : (
                <Link href="/login" className="club-matchpoint min-h-10 px-4 text-xs">
                  Sign in
                </Link>
              )}
            </div>

            <HeaderNav
              signedIn={!!user}
              guest={!!user && String(user.username ?? "").startsWith("guest_")}
              username={String(user?.username ?? "")}
              avatarKey={avatarKeyForUser(user?.avatar_key, user?.id)}
              isAdmin={isPlatformOwner(user)}
              entryCredits={entryCredits}
              level={level}
              unread={unread}
            />
              </>
            )}
          </div>
        </header>

        <main className={`mx-auto w-full max-w-[1440px] px-4 pt-5 sm:px-6 lg:pt-6 ${isAdminHost ? "pb-10" : "pb-24 lg:pb-10"}`}>{children}</main>

        <footer className="border-t border-white/10 bg-[#0b0e0c] text-[#f7f4e9]/60">
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs sm:px-6">
            <span className={`font-display text-base ${isAdminHost ? "text-[#C084FC]" : "text-[#2EC5FF]"}`}>NUZEK</span>
            <span>{isAdminHost ? "NUZEK Platform Admin — private control panel." : settings["brand.footer_tagline"]}</span>
          </div>
        </footer>

        {!isAdminHost && <BottomNav />}
      </body>
    </html>
  );
}
