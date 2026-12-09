"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS: [string, string, React.ReactNode][] = [
  ["/", "Home", <path key="home" d="M3 10.5 12 3l9 7.5V21h-6v-6h-6v6H3Z" />],
  ["/games", "Games", <path key="games" d="M6 9h2m8 0h2M7 15h4m3 0h1M8 5h8a5 5 0 0 1 5 5v3a4 4 0 0 1-7 2.6l-.6-.6H9.6L9 15.6A4 4 0 0 1 3 13v-3a5 5 0 0 1 5-5Z" />],
  ["/tournaments", "Tournaments", <path key="tournaments" d="M7 4h10v4a5 5 0 0 1-10 0Zm2 9h6l-1 4h2v3H8v-3h2Zm-5-9h2a4 4 0 0 1-2-3.5V4m14 0h-2a4 4 0 0 0 2-3.5V4" />],
  ["/leaderboard", "Leaderboard", <><path key="lb-bars" d="M5 20v-6m7 6V10m7 10v-9" strokeLinecap="round" /><path key="lb-star" d="M12 3l1.7 3.5L17.5 7l-2.8 2.7.7 3.8L12 11.7l-3.4 1.8.7-3.8L6.5 7l3.8-.5Z" strokeLinejoin="round" /></>],
  ["/profile", "Profile", <><circle key="pf-head" cx="12" cy="8" r="3.5" /><path key="pf-body" d="M4.5 20c1.2-3.2 4-4.5 7.5-4.5s6.3 1.3 7.5 4.5" strokeLinecap="round" /></>],
];

/** Professional mobile bottom navigation (hidden on desktop and inside live gameplay). */
export function BottomNav() {
  const pathname = usePathname();
  if (pathname.startsWith("/play/") || pathname.startsWith("/levels/play")) return null;

  return (
    <nav
      aria-label="Main navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0b0e0c]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <div className="grid grid-cols-5">
        {ITEMS.map(([href, label, icon]) => {
          const active = href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-[58px] flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2EC5FF] ${
                active ? "text-[#2EC5FF]" : "text-[#f7f4e9]/60 hover:text-white"
              }`}
            >
              <svg viewBox="0 0 24 24" className="h-[22px] w-[22px]" fill="none" stroke="currentColor" strokeWidth={1.9} aria-hidden>
                {icon}
              </svg>
              <span className="leading-none">{label}</span>
              {active && <span className="h-1 w-6 rounded-full bg-[#2EC5FF]" aria-hidden />}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
