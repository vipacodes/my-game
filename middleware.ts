import { NextRequest, NextResponse } from "next/server";

/**
 * Testing mode only (GUEST_PLAY=1): give every fresh browser a stable random
 * `guest_id` cookie. lib/session.ts exchanges it for a guest user on first
 * use, so visitors can play without signing in. With the flag unset this
 * middleware is a no-op and sign-in is required again.
 */
export function middleware(req: NextRequest) {
  if (process.env.GUEST_PLAY !== "1") return NextResponse.next();
  // Recently deleted account: do NOT resurrect a guest identity (session.ts
  // honours the same marker) and drop any stale guest cookie.
  if (req.cookies.get("nuzek_deleted")?.value === "1") {
    const res = NextResponse.next();
    if (req.cookies.get("guest_id")?.value) res.cookies.set("guest_id", "", { path: "/", maxAge: 0 });
    return res;
  }
  if (req.cookies.get("guest_id")?.value) return NextResponse.next();

  const res = NextResponse.next();
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  res.cookies.set("guest_id", id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 90,
    secure: req.nextUrl.protocol === "https:",
  });
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};