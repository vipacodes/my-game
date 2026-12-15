import { get, run } from "./db";
import { HOST_ONLINE_WINDOW_MS } from "./presence";

/**
 * Real platform traffic + player totals for the owner-only admin overview.
 * Nothing here is exposed on public pages.
 *
 * - total visits: incremented on player-host page loads (admin host and
 *   prefetch requests are skipped in app/layout.tsx).
 * - players online: signed-in accounts whose presence heartbeat is inside
 *   the same 90s window used by the lobby presence guard.
 * - players registered: real accounts only; the house practice bot is never
 *   counted.
 */

export const SITE_VISITS_KEY = "visits";

export async function recordSiteVisit(): Promise<void> {
  await run(
    `INSERT INTO site_stats (key, value, updated_at)
     VALUES ($1, 1, now())
     ON CONFLICT (key) DO UPDATE
       SET value = site_stats.value + 1, updated_at = now()`,
    [SITE_VISITS_KEY]
  );
}

export interface SiteStats {
  totalVisits: number;
  onlinePlayers: number;
  registeredPlayers: number;
}

export async function getSiteStats(): Promise<SiteStats> {
  const [visits, online, registered] = await Promise.all([
    get<{ value: number }>("SELECT value FROM site_stats WHERE key=$1", [SITE_VISITS_KEY]).catch(() => null),
    get<{ n: number }>(
      `SELECT COUNT(*)::int AS n FROM users
        WHERE username <> 'practice_bot'
          AND last_seen_at IS NOT NULL
          AND last_seen_at >= now() - ($1::double precision * interval '1 millisecond')`,
      [HOST_ONLINE_WINDOW_MS]
    ).catch(() => null),
    get<{ n: number }>("SELECT COUNT(*)::int AS n FROM users WHERE username <> 'practice_bot'").catch(() => null),
  ]);

  return {
    totalVisits: Number(visits?.value ?? 0),
    onlinePlayers: Number(online?.n ?? 0),
    registeredPlayers: Number(registered?.n ?? 0),
  };
}
