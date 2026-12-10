import { cookies } from "next/headers";
import crypto from "crypto";
import { get, run, hashPassword } from "./db";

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

const GUEST_COOKIE = "guest_id";
const guestCache = new Map<string, { u: any; t: number }>();
const GUEST_TTL_MS = 30_000;

/**
 * Testing mode (GUEST_PLAY=1): anonymous visitors get a stable per-browser
 * guest identity. The middleware issues a random `guest_id` cookie; here it is
 * exchanged for a real (non-admin) user row + wallet on first use, so guests
 * can create/join matches exactly like signed-in players. Remove the flag to
 * switch sign-in back on as the only way in.
 */
async function ensureGuest(gid: string): Promise<any | null> {
  const username = `guest_${gid.slice(0, 8)}`;
  const cols = "id, username, display_name, country, trust_badge, is_admin, avatar_key";
  const cached = guestCache.get(username);
  if (cached && Date.now() - cached.t < GUEST_TTL_MS) return cached.u;
  if (cached) {
    const latest = await get(`SELECT ${cols} FROM users WHERE id=$1`, [cached.u.id]);
    if (latest) {
      guestCache.set(username, { u: latest, t: Date.now() });
      return latest;
    }
  }
  let u = await get(`SELECT ${cols} FROM users WHERE username=$1`, [username]);
  if (!u) {
    await run(
      "INSERT INTO users (username, display_name, password_hash, is_admin) VALUES ($1,$2,$3,0) ON CONFLICT (username) DO NOTHING",
      [username, `Guest ${gid.slice(0, 4)}`, hashPassword(crypto.randomUUID())]
    );
    u = await get(`SELECT ${cols} FROM users WHERE username=$1`, [username]);
    if (u) {
      await run(
        "INSERT INTO wallets (user_id, entry_credits) VALUES ($1, 500) ON CONFLICT (user_id) DO NOTHING",
        [u.id]
      );
    }
  }
  if (u) guestCache.set(username, { u, t: Date.now() });
  return u;
}

export async function currentUser(): Promise<any | null> {
  try {
    const c = await cookies();
    const uid = readSessionValue(c.get(COOKIE)?.value);
    if (uid) {
      const u = await get(
        "SELECT id, username, display_name, country, trust_badge, is_admin, avatar_key FROM users WHERE id=$1",
        [uid]
      );
      return u ?? null;
    }
    if (process.env.GUEST_PLAY !== "1") return null;
    // Deleted-account marker: never resurrect a guest from the old cookie.
    if (c.get("nuzek_deleted")?.value === "1") return null;
    const gid = c.get(GUEST_COOKIE)?.value;
    if (!gid || !/^[a-f0-9]{24}$/.test(gid)) return null;
    return await ensureGuest(gid);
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
 * After account deletion: kill the guest cookie and set the 30-day
 * suppression marker so middleware/session never resurrect the deleted
 * guest (the old bug: guest_id cookie alone recreated the same account).
 */
export async function suppressGuestAfterDeletion() {
  const c = await cookies();
  c.set(GUEST_COOKIE, "", { httpOnly: true, sameSite: "lax", path: "/", expires: new Date(0) });
  c.set("nuzek_deleted", "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  c.set("nuzek_visited", "1", { sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
}