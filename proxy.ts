import { NextRequest, NextResponse } from "next/server";

/**
 * Two jobs:
 *
 * 1. Host routing. The same codebase is deployed twice: the player site and a
 *    separate admin project. On the admin host only /admin (and the sign-in
 *    pages needed to reach it) render — everything else bounces to /admin.
 *    On the player host, /admin bounces to the admin project.
 *
 * 2. Anonymous gate. Signed-out visitors only get the landing page; every
 *    account route redirects to /login before rendering. The session cookie
 *    is fully verified in `lib/session.ts` on every page (signature + owner
 *    check for admin); this only decides whether rendering can start.
 *
 * Keep PROTECTED in sync with the page-level `currentUser()` guards.
 */
const ADMIN_HOST = (process.env.NEXT_PUBLIC_ADMIN_HOST || "nuzek-platform-admin.vercel.app").toLowerCase();
const ADMIN_URL = process.env.NEXT_PUBLIC_ADMIN_URL || `https://${ADMIN_HOST}/admin`;

const PROTECTED = [
  "/games",
  "/practice",
  "/play",
  "/wallet",
  "/profile",
  "/messages",
  "/notifications",
  "/admin",
  "/create",
  "/tournaments",
  "/leaderboard",
  "/search",
  "/players",
  "/levels",
  "/join",
] as const;

const MESSAGES: Record<string, string> = {
  "/practice": "Sign in to practice",
  "/games": "Sign in to play",
  "/play": "Sign in to join a match",
  "/wallet": "Sign in to view your wallet",
  "/profile": "Sign in to view your profile",
  "/messages": "Sign in to see your messages",
  "/notifications": "Sign in to see notifications",
  "/tournaments": "Sign in to play tournaments",
  "/leaderboard": "Sign in to see the leaderboard",
  "/search": "Sign in to search",
  "/players": "Sign in to view player profiles",
  "/create": "Sign in to create a tournament",
  "/admin": "Sign in as the platform owner",
  "/join": "Sign in to join a match",
  "/levels": "Sign in to continue",
};

function isAdminHost(host: string): boolean {
  return host === ADMIN_HOST || host.startsWith("nuzek-platform-admin.");
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const host = (req.headers.get("host") ?? "").toLowerCase().split(":")[0];

  if (isAdminHost(host)) {
    // Sign-in pages are public; the control panel itself still requires a
    // session before rendering so signed-out visitors get a clean 307 instead
    // of a streamed shell that has to redirect in the browser.
    if (pathname === "/login" || pathname === "/forgot-password") {
      return NextResponse.next();
    }
    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
      if (!req.cookies.get("sid")?.value) {
        const url = req.nextUrl.clone();
        url.pathname = "/login";
        url.search = `?error=${encodeURIComponent(MESSAGES["/admin"])}`;
        return NextResponse.redirect(url);
      }
      return NextResponse.next();
    }
    const url = req.nextUrl.clone();
    url.pathname = "/admin";
    url.search = "";
    return NextResponse.redirect(url);
  }

  // Player host: the control panel lives on its own project/domain.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    const target = new URL(ADMIN_URL);
    const rest = pathname.slice("/admin".length);
    if (rest) target.pathname = `${target.pathname.replace(/\/$/, "")}${rest}`;
    target.search = req.nextUrl.search;
    return NextResponse.redirect(target);
  }

  const match = PROTECTED.find((p) => pathname === p || pathname.startsWith(`${p}/`));
  if (!match) return NextResponse.next();
  if (req.cookies.get("sid")?.value) return NextResponse.next();

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = `?error=${encodeURIComponent(MESSAGES[match] ?? "Sign in to continue")}`;
  return NextResponse.redirect(url);
}

export const config = {
  // Skip Next internals, API routes and public files (anything with a dot).
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
