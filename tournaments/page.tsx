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
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Tournaments</h1>
        </div>
        <Link href="/create" className={btn.primary}>
          + Host an event
        </Link>
      </div>

      {rows.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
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
              className="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs transition-all hover:border-[#4B3BA8]/40 hover:shadow-md"
            >
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-[#F7F7F8] px-4 py-2.5">
                <span className="truncate text-xs font-bold text-[#4B3BA8]">{t.game_name}</span>
                <StatusBadge state={t.state} />
              </div>
              <div className="p-4">
                <h2 className="font-display text-lg font-extrabold text-slate-900 transition-colors group-hover:text-[#4B3BA8]">
                  {t.title}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {t.format === "solo_practice" ? "Practice" : `${t.format} · team of ${t.team_size}`}
                </p>
                <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                  <PlayerAvatar avatarKey={t.host_avatar_key} userId={Number(t.host_id)} label={`Tournament host ${t.host} avatar`} size={23} />
                  <span>Hosted by @{t.host}</span>
                </div>

                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl bg-[#F7F7F8] px-2 py-2.5">
                    <div className="font-display text-sm font-extrabold tabular-nums text-slate-900">
                      {t.entry_fee === 0 ? "Free" : `${t.entry_fee} cr`}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">Entry fee</div>
                  </div>
                  <div className="rounded-xl bg-amber-50 px-2 py-2.5">
                    <div className="font-display text-sm font-extrabold tabular-nums text-amber-800">
                      {t.entry_fee === 0 ? "—" : `${pool}`}
                    </div>
                    <div className="mt-0.5 text-[11px] text-amber-700">{locked ? "Prize pool" : "Pool so far"}</div>
                  </div>
                  <div className="rounded-xl bg-[#F7F7F8] px-2 py-2.5">
                    <div className="font-display text-sm font-extrabold tabular-nums text-slate-900">
                      {t.regs}/{t.capacity}
                    </div>
                    <div className="mt-0.5 text-[11px] text-slate-500">Players</div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between text-xs">
                  {!locked && needed > 0 && t.format !== "solo_practice" ? (
                    <span className="font-semibold text-amber-700">{needed} more players needed</span>
                  ) : locked ? (
                    <span className="font-semibold text-[#35297D]">Field locked</span>
                  ) : (
                    <span className="text-slate-500">Open for registration</span>
                  )}
                  <span className="font-bold text-[#4B3BA8]">Open event</span>
                </div>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
