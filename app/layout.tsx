import type { Metadata } from "next";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow/700.css";
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource/dm-serif-display/400.css";
import Link from "next/link";
import "./globals.css";
import { currentUser } from "@/lib/session";
import { get as dbGet } from "@/lib/db";
import { getUserLevel } from "@/lib/leaderboard";
import { MobileNav } from "@/components/MobileNav";
import { HeaderNav } from "@/components/HeaderNav";
import { BottomNav } from "@/components/BottomNav";
import { avatarKeyForUser } from "@/lib/avatars";

export const metadata: Metadata = {
  title: "NUZEK — Competitive Game Circuit",
  description: "Play head-to-head, enter live brackets, climb the global rankings, or sharpen your game in free practice.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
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
      <body className="min-h-screen bg-[#f2efe6] font-sans text-[#14171c] antialiased">
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0b0e0c]/95 backdrop-blur-md">
          <div className="h-[3px] bg-[#c9f04b]" />
          <div className="mx-auto flex h-[64px] max-w-[1440px] items-center gap-3 px-4 sm:gap-6 sm:px-6">
            <Link
              href="/"
              className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9f04b]"
              aria-label="NUZEK home"
            >
              <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-[#c9f04b] font-display text-[19px] font-black leading-none text-[#14171c]">
                N
              </span>
              <span className="font-display text-[25px] leading-none tracking-[-0.02em] text-[#f7f4e9]">
                NUZEK
              </span>
              <span className="mt-1 hidden font-data text-[10px] font-semibold uppercase tracking-[0.22em] text-[#f7f4e9]/50 sm:inline">
                Games
              </span>
            </Link>

            <MobileNav
              isAdmin={!!user && Number(user.is_admin) === 1}
              signedIn={!!user}
              guest={!!user && String(user.username ?? "").startsWith("guest_")}
              username={String(user?.username ?? "")}
              avatarKey={avatarKeyForUser(user?.avatar_key, user?.id)}
            />

            <HeaderNav
              signedIn={!!user}
              guest={!!user && String(user.username ?? "").startsWith("guest_")}
              username={String(user?.username ?? "")}
              avatarKey={avatarKeyForUser(user?.avatar_key, user?.id)}
              isAdmin={!!user && Number(user.is_admin) === 1}
              entryCredits={entryCredits}
              level={level}
              unread={unread}
            />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 pb-24 pt-6 sm:px-6 md:pb-10 lg:pt-10">{children}</main>

        <footer className="border-t border-white/10 bg-[#0b0e0c] text-[#f7f4e9]/60">
          <div className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-6 text-xs sm:px-6">
            <span className="font-display text-base text-[#c9f04b]">NUZEK</span>
            <span>Head-to-head gaming, tournaments and rankings. Virtual credits only — no cash prizes.</span>
          </div>
        </footer>

        <BottomNav />
      </body>
    </html>
  );
}
