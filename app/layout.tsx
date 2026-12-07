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
import { MobileNav } from "@/components/MobileNav";
import { HeaderNav } from "@/components/HeaderNav";
import { avatarKeyForUser } from "@/lib/avatars";

export const metadata: Metadata = {
  title: "ArenaHub — Competitive Game Circuit",
  description: "Play head-to-head, enter live brackets, or sharpen your game in free practice.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f2efe6] font-sans text-[#14171c] antialiased">
        <header className="sticky top-0 z-30 border-b border-[#14171c] bg-[#f2efe6]/92 backdrop-blur-md">
          <div className="h-[3px] bg-[#10382b]" />
          <div className="mx-auto flex h-[64px] max-w-[1440px] items-center gap-3 px-4 sm:gap-6 sm:px-6">
            <Link
              href="/"
              className="flex shrink-0 items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2"
              aria-label="ArenaHub home"
            >
              <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-[#10382b] text-[#c9f04b]">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path
                    d="M4.5 18.5 12 5l7.5 13.5M7.6 13h8.8M9.7 18.5l2.3-4.2 2.3 4.2"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="square"
                    strokeLinejoin="miter"
                  />
                </svg>
              </span>
              <span className="font-display text-[25px] leading-none tracking-[-0.02em] text-[#14171c]">
                ArenaHub
              </span>
              <span className="mt-1 hidden font-data text-[10px] font-semibold uppercase tracking-[0.22em] text-[#8b887b] sm:inline">
                Circuit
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
            />
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] px-4 py-6 sm:px-6 lg:py-10">{children}</main>

        <footer className="mx-auto mt-10 w-full max-w-[1440px] border-t border-[#d6cfbe] px-4 py-6 text-xs text-[#8b887b] sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-display text-base text-[#14171c]">ArenaHub</span>
            <span>Chess, pool, match-3, quiz and more. Virtual credits only — no cash prizes.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
