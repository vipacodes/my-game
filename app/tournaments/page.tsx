import Link from "next/link";
import { all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { isPlatformOwner } from "@/lib/owner";
import { btn, StatusBadge } from "@/components/ui";
import { PlayerAvatar } from "@/components/PlayerAvatar";

export const dynamic = "force-dynamic";

export default async function TournamentsPage() {
  const user = await currentUser();
  const uid = user ? Number(user.id) : -1;
  const isAdmin = isPlatformOwner(user);
  // Public list: never show unverified player-hosted events. Hosts (and
  // admins) still see their own pending events, badged for review.
  const rows = (await all(
    `SELECT t.*, g.name AS game_name, u.id AS host_id, u.avatar_key AS host_avatar_key, u.username AS host,
        (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id=t.id) AS regs,
        (SELECT COALESCE(SUM(paid_credits),0) FROM registrations r WHERE r.tournament_id=t.id) AS gross
       FROM tournaments t JOIN games g ON g.id=t.game_id JOIN users u ON u.id=t.host_id
       WHERE t.state NOT IN ('draft','rejected')
         AND (t.state != 'pending_approval' OR t.host_id = $1 OR $2 = 1)
       ORDER BY t.id DESC`,
    [uid, isAdmin ? 1 : 0]
  )) as any[];

  return (
    <div className="w-full space-y-8">
      <div className="club-enter club-rule flex flex-wrap items-end justify-between gap-3 pb-4 pt-5">
        <div>
          <p className="club-kicker">The schedule</p>
          <h1 className="mt-2 font-display text-[40px] leading-none text-[#F5F7FA] sm:text-[52px]">Tournaments</h1>
          <p className="mt-2 text-sm text-[#93A1B3]">Tournaments, leagues and one-night cups across every discipline.</p>
        </div>
        <Link href="/create" className={btn.primary}>
          + Host an event
        </Link>
      </div>

      {rows.length === 0 && (
        <div className="nz-card px-5 py-8">
          <h2 className="font-display text-[26px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">
            No tournaments yet
          </h2>
          <p className="mt-2 max-w-md text-sm text-[#93A1B3]">
            Player-hosted events are verified by the NUZEK team before they open. Host the first one:
          </p>
          <ol className="mt-4 grid gap-2 text-sm text-[#F5F7FA]/80 sm:grid-cols-3">
            {["1 · Pick a game", "2 · Set entry fee & capacity", "3 · Get verified, then share the event"].map((s) => (
              <li key={s} className="rounded-[8px] border border-white/10 bg-white/[0.04] px-3.5 py-3 font-semibold">
                {s}
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {rows.map((t) => {
          const pool = Math.floor((t.gross as number) * 0.8);
          const needed = Math.max(0, (t.min_players as number) - (t.regs as number));
          const locked =
            t.state === "ready" || t.state === "in_progress" || t.state === "awaiting_results" || t.state === "completed";
          return (
            <Link
              key={t.id}
              href={`/tournaments/${t.id}`}
              className="club-card group overflow-hidden transition-colors hover:border-white/20"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 bg-[#121821]/70 px-4 py-2.5">
                <span className="truncate text-xs font-bold text-[#2EC5FF]">{t.game_name}</span>
                <StatusBadge state={t.state} />
              </div>
              <div className="p-4">
                <h2 className="font-display text-[24px] leading-tight text-[#F5F7FA] transition-colors group-hover:text-[#2EC5FF]">
                  {t.title}
                </h2>
                <p className="mt-1 text-xs text-[#93A1B3]">
                  {t.format === "solo_practice" ? "Practice" : `${t.format} · team of ${t.team_size}`}
                </p>
                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-[#93A1B3]">
                  <PlayerAvatar avatarKey={t.host_avatar_key} userId={Number(t.host_id)} label={`Tournament host ${t.host} avatar`} size={23} />
                  <span>Hosted by @{t.host}</span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-[#e2dccd] bg-[#18212C] px-2 py-2.5">
                    <div className="font-data text-[17px] font-bold tabular-nums text-[#F5F7FA]">
                      {t.entry_fee === 0 ? "Free" : `${t.entry_fee} cr`}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#93A1B3]">Entry fee</div>
                  </div>
                  <div className="rounded-lg border border-amber-200/30 bg-amber-300/10 px-2 py-2.5">
                    <div className="font-data text-[17px] font-bold tabular-nums text-amber-200">
                      {t.entry_fee === 0 ? "—" : `${pool}`}
                    </div>
                    <div className="mt-0.5 text-[11px] text-amber-200/70">{locked ? "Prize pool" : "Pool so far"}</div>
                  </div>
                  <div className="rounded-lg border border-[#e2dccd] bg-[#18212C] px-2 py-2.5">
                    <div className="font-data text-[17px] font-bold tabular-nums text-[#F5F7FA]">
                      {t.regs}/{t.capacity}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#93A1B3]">Players</div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs">
                  {!locked && needed > 0 && t.format !== "solo_practice" ? (
                    <span className="font-semibold text-amber-200/70">{needed} more players needed</span>
                  ) : locked ? (
                    <span className="font-semibold text-[#2EC5FF]">Field locked</span>
                  ) : (
                    <span className="text-[#93A1B3]">Open for registration</span>
                  )}
                  <span className="font-bold text-[#2EC5FF]">Open event</span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
