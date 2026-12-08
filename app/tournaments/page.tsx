import Link from "next/link";
import { all } from "@/lib/db";
import { btn, StatusBadge } from "@/components/ui";
import { PlayerAvatar } from "@/components/PlayerAvatar";

export const dynamic = "force-dynamic";

export default async function TournamentsPage() {
  const rows = (await all(
    `SELECT t.*, g.name AS game_name, u.id AS host_id, u.avatar_key AS host_avatar_key, u.username AS host,
        (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id=t.id) AS regs,
        (SELECT COALESCE(SUM(paid_credits),0) FROM registrations r WHERE r.tournament_id=t.id) AS gross
       FROM tournaments t JOIN games g ON g.id=t.game_id JOIN users u ON u.id=t.host_id
       WHERE t.state != 'draft' ORDER BY t.id DESC`
  )) as any[];

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="club-enter club-rule flex flex-wrap items-end justify-between gap-3 pb-4 pt-5">
        <div>
          <p className="club-kicker">The schedule</p>
          <h1 className="mt-2 font-display text-[40px] leading-none text-[#F5F7FA] sm:text-[52px]">Tournaments</h1>
          <p className="mt-2 text-sm text-[#93A1B3]">Brackets, leagues and one-night cups across every discipline.</p>
        </div>
        <Link href="/create" className={btn.primary}>
          + Host an event
        </Link>
      </div>

      {rows.length === 0 && (
        <div className="rounded-xl border border-dashed border-white/20 bg-[#121821]/60 p-8 text-center text-sm text-[#93A1B3]">
          No tournaments yet â€” host the first event.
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
                <span className="truncate text-xs font-bold text-[#D7FF3F]">{t.game_name}</span>
                <StatusBadge state={t.state} />
              </div>
              <div className="p-4">
                <h2 className="font-display text-[24px] leading-tight text-[#F5F7FA] transition-colors group-hover:text-[#D7FF3F]">
                  {t.title}
                </h2>
                <p className="mt-1 text-xs text-[#93A1B3]">
                  {t.format === "solo_practice" ? "Practice" : `${t.format} Â· team of ${t.team_size}`}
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
                      {t.entry_fee === 0 ? "â€”" : `${pool}`}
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
                    <span className="font-semibold text-[#D7FF3F]">Field locked</span>
                  ) : (
                    <span className="text-[#93A1B3]">Open for registration</span>
                  )}
                  <span className="font-bold text-[#D7FF3F]">Open event</span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
