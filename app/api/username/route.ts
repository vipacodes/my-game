import { NextRequest, NextResponse } from "next/server";
import { get } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Live username availability for the sign-up form.
 *
 * GET /api/username?u=<name> → { available: boolean }
 *
 * Privacy: answers only "is this name free?" for the exact rules sign-up
 * enforces (3–20 letters/numbers/underscores, case-insensitive, some names
 * reserved). It never returns account details, emails, or whether a similar
 * name exists. This is an early signal only — registerUser re-checks against
 * the database (and the unique index decides simultaneous sign-ups).
 */
export async function GET(req: NextRequest) {
  const raw = (req.nextUrl.searchParams.get("u") ?? "").trim().toLowerCase();

  if (!/^[a-z0-9_]{3,20}$/.test(raw)) {
    return NextResponse.json(
      { available: false, error: "Use 3–20 characters: letters, numbers or underscores." },
      { status: 400 }
    );
  }
  if (raw.startsWith("guest_") || raw === "practice_bot") {
    return NextResponse.json({ available: false, error: "That username is reserved." });
  }

  try {
    const taken = await get("SELECT 1 FROM users WHERE lower(username)=$1", [raw]);
    return NextResponse.json({ available: !taken, username: raw });
  } catch {
    return NextResponse.json(
      { available: false, error: "Couldn’t check that name right now." },
      { status: 500 }
    );
  }
}
