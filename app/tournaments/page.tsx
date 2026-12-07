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
          <h1 className="mt-2 font-display text-[40px] leading-none text-[#14171c] sm:text-[52px]">Tournaments</h1>
          <p className="mt-2 text-sm text-[#6b6a60]">Brackets, leagues and one-night cups across every discipline.</p>
        </div>
        <Link href="/create" className={btn.primary}>
          + Host an event
        </Link>
      </div>

      {rows.length === 0 && (
        <div className="rounded-xl border border-dashed border-[#b8b09c] bg-[#fffdf8]/60 p-8 text-center text-sm text-[#6b6a60]">
          No tournaments yet — host the first event.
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
              className="club-card group overflow-hidden transition-colors hover:border-[#b8b09c]"
            >
              <div className="flex items-center justify-between gap-2 border-b border-[#d6cfbe] bg-[#e9e4d6]/70 px-4 py-2.5">
                <span className="truncate text-xs font-bold text-[#10382b]">{t.game_name}</span>
                <StatusBadge state={t.state} />
              </div>
              <div className="p-4">
                <h2 className="font-display text-[24px] leading-tight text-[#14171c] transition-colors group-hover:text-[#10382b]">
                  {t.title}
                </h2>
                <p className="mt-1 text-xs text-[#8b887b]">
                  {t.format === "solo_practice" ? "Practice" : `${t.format} · team of ${t.team_size}`}
                </p>
                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-[#6b6a60]">
                  <PlayerAvatar avatarKey={t.host_avatar_key} userId={Number(t.host_id)} label={`Tournament host ${t.host} avatar`} size={23} />
                  <span>Hosted by @{t.host}</span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg border border-[#e2dccd] bg-[#f7f4ea] px-2 py-2.5">
                    <div className="font-data text-[17px] font-bold tabular-nums text-[#14171c]">
                      {t.entry_fee === 0 ? "Free" : `${t.entry_fee} cr`}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#8b887b]">Entry fee</div>
                  </div>
                  <div className="rounded-lg border border-[#e2cf9f] bg-[#f4e8c9] px-2 py-2.5">
                    <div className="font-data text-[17px] font-bold tabular-nums text-[#6b4c18]">
                      {t.entry_fee === 0 ? "—" : `${pool}`}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#8a6a2e]">{locked ? "Prize pool" : "Pool so far"}</div>
                  </div>
                  <div className="rounded-lg border border-[#e2dccd] bg-[#f7f4ea] px-2 py-2.5">
                    <div className="font-data text-[17px] font-bold tabular-nums text-[#14171c]">
                      {t.regs}/{t.capacity}
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#8b887b]">Players</div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs">
                  {!locked && needed > 0 && t.format !== "solo_practice" ? (
                    <span className="font-semibold text-[#8a6a2e]">{needed} more players needed</span>
                  ) : locked ? (
                    <span className="font-semibold text-[#10382b]">Field locked</span>
                  ) : (
                    <span className="text-[#6b6a60]">Open for registration</span>
                  )}
                  <span className="font-bold text-[#10382b]">Open event</span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
