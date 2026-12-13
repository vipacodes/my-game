import { NextRequest, NextResponse } from "next/server";

/**
 * Anonymous visitors only get the landing page. Every account route is gated
 * here, before rendering, so they are redirected instantly instead of seeing a
 * client-side hop. The session cookie is fully verified in `lib/session.ts` on
 * every page; this check only decides whether rendering can start at all.
 *
 * Keep in sync with the page-level `currentUser()` guards.
 */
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
};

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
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
