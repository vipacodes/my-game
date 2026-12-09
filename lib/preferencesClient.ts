"use client";

/**
 * Client writer for the `nuzek_prefs` cookie (read server-side in
 * lib/preferences). First-write-wins merge with whatever is stored now.
 */

const KEY = "nuzek_prefs";
const MAX_AGE = 60 * 60 * 24 * 365; // 1 year

export function readPrefsCookie(): Record<string, unknown> {
  try {
    const match = document.cookie.match(new RegExp(`(?:^|; )${KEY}=([^;]*)`));
    if (!match) return {};
    const parsed = JSON.parse(decodeURIComponent(match[1]));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function setPreference(patch: Record<string, unknown>): void {
  try {
    const next = { ...readPrefsCookie(), ...patch };
    document.cookie = `${KEY}=${encodeURIComponent(JSON.stringify(next))}; path=/; max-age=${MAX_AGE}; SameSite=Lax`;
  } catch {
    /* private mode — preferences simply won't persist */
  }
}

/** Returned-visitor marker (30 days): the launch splash shows once per window. */
export function hasVisited(): boolean {
  try {
    return document.cookie.split("; ").some((c) => c.startsWith("nuzek_visited=1"));
  } catch {
    return false;
  }
}

export function markVisited(): void {
  try {
    document.cookie = `nuzek_visited=1; path=/; max-age=${60 * 60 * 24 * 30}; SameSite=Lax`;
  } catch {
    /* ignore */
  }
}
