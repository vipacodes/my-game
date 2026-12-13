import { cookies } from "next/headers";
import crypto from "crypto";
import { get } from "./db";

/**
 * Session auth - signed, HTTP-only cookie.
 *
 * The cookie value is "<userId>.<issuedAt>.<hmac>" where the HMAC is computed
 * with SESSION_SECRET. A forged or tampered value fails verification, so a
 * client can no longer impersonate another user (or the admin) by setting a
 * plain cookie by hand.
 */

const COOKIE = "sid";
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function secret(): string {
  return process.env.SESSION_SECRET || "dev-only-insecure-session-secret";
}

function sign(payload: string): string {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function makeSessionValue(userId: number): string {
  const payload = `${userId}.${Date.now()}`;
  return `${payload}.${sign(payload)}`;
}

export function readSessionValue(value: string | undefined): number | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3) return null;
  const [uid, ts, sig] = parts;
  if (!/^\d+$/.test(uid) || !/^\d+$/.test(ts)) return null;
  const expected = sign(`${uid}.${ts}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  if (Date.now() - Number(ts) > MAX_AGE_SECONDS * 1000) return null;
  return Number(uid);
}

/**
 * The signed-in player, or null. There is no anonymous/guest identity: hosting,
 * joining, practising and messaging all require an account, so the landing page
 * is the only page an anonymous visitor can use.
 */
export async function currentUser(): Promise<any | null> {
  try {
    const c = await cookies();
    const uid = readSessionValue(c.get(COOKIE)?.value);
    if (!uid) return null;
    const u = await get(
      "SELECT id, username, display_name, country, trust_badge, is_admin, avatar_key FROM users WHERE id=$1",
      [uid]
    );
    return u ?? null;
  } catch {
    return null;
  }
}

export async function currentUserId(): Promise<number | null> {
  const u = await currentUser();
  return u ? Number(u.id) : null;
}

/**
 * Cheap identity for hot polling endpoints: a valid signed `sid` cookie is
 * authoritative on its own (HMAC-verified), so signed-in players cost zero DB
 * round-trips per poll. Falls back to the full lookup for guests. Callers
 * must still enforce membership/restriction rules against the DB.
 */
export async function fastUserId(): Promise<number | null> {
  try {
    const c = await cookies();
    const uid = readSessionValue(c.get(COOKIE)?.value);
    if (uid) return uid;
  } catch {
    /* fall through to the full lookup */
  }
  return currentUserId();
}

export async function setSession(userId: number) {
  const c = await cookies();
  // Signing in again lifts the deleted-account guest suppression marker.
  c.set("nuzek_deleted", "", { path: "/", expires: new Date(0) });
  c.set(COOKIE, makeSessionValue(userId), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE_SECONDS,
    // Secure only where the site is certainly served over HTTPS (Vercel).
    secure: process.env.VERCEL === "1",
  });
}

export async function clearSession() {
  const c = await cookies();
  c.set(COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", expires: new Date(0) });
}

/**
 * After account deletion: clear any legacy guest cookie and set the 30-day
 * signed-out marker so an old browser cookie can never resurrect the account.
 */
export async function suppressGuestAfterDeletion() {
  const c = await cookies();
  c.set("guest_id", "", { httpOnly: true, sameSite: "lax", path: "/", expires: new Date(0) });
  c.set("nuzek_deleted", "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  c.set("nuzek_visited", "1", { sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
}