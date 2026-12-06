import type { Metadata } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import "./globals.css";
import "./pool-mobile.css";
import { currentUser } from "@/lib/session";
import { MobileNav } from "@/components/MobileNav";
import { HeaderNav } from "@/components/HeaderNav";
import { avatarKeyForUser } from "@/lib/avatars";

const barlow = Barlow({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-barlow",
  display: "swap",
});

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-barlow-condensed",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ArenaHub — Competitive Game Circuit",
  description: "Play head-to-head, enter live brackets, or sharpen your game in free practice.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await currentUser();
  return (
    <html lang="en">
      <body className={`${barlow.variable} ${barlowCondensed.variable} min-h-screen bg-[#F2F3F5] font-sans text-[#171821] antialiased`}>
        <header className="sticky top-0 z-20 border-b border-white/10 bg-[#191923] text-white shadow-[0_4px_18px_rgba(15,15,25,0.12)]">
          <div className="h-[2px] bg-[#D5F26E]" />
          <div className="mx-auto flex h-[66px] max-w-[1440px] items-center gap-3 px-4 sm:gap-5 sm:px-6">
            <span className="flex shrink-0 items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-[11px] bg-[#D5F26E] text-[#171821]">
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none" aria-hidden>
                  <path d="M4.5 18.5 12 5l7.5 13.5M7.6 13h8.8M9.7 18.5l2.3-4.2 2.3 4.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" strokeLinejoin="miter" />
                </svg>
              </span>
              <span className="font-display text-[23px] font-bold leading-none tracking-[0.01em] text-white sm:text-[25px]">
                Arena<span className="text-[#D5F26E]">Hub</span>
              </span>
            </span>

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

        <main className="mx-auto w-full max-w-[1440px] px-4 py-5 sm:px-6 lg:py-8">{children}</main>

      </body>
    </html>
  );
}
