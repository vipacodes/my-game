import { redirect } from "next/navigation";
import { all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { adminFinalize, adminSettle, adminMarkPaid, adminSettleRoomAction, adminAdjustPointsAction, adminApproveTournamentAction, adminRejectTournamentAction } from "../actions";
import { listOpenRooms, roomPlayers } from "@/lib/gameRuntime";
import { getGlobalLeaderboard } from "@/lib/leaderboard";
import { GAME_LIST } from "@/lib/games";
import { GameIcon } from "@/components/GameIcon";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { QuizBankManager } from "@/components/admin/QuizBankManager";
import { SlidesManager } from "@/components/admin/SlidesManager";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const user = await currentUser();
  if (!user || Number(user.is_admin) !== 1) redirect("/?error=admin+only");
  const sp = await searchParams;
  const error = sp.error ? String(sp.error) : null;
  const saved = sp.saved ? String(sp.saved) : null;

  const tournaments = (await all(
    `SELECT t.*, u.id AS host_id, u.avatar_key AS host_avatar_key, u.username AS host FROM tournaments t JOIN users u ON u.id=t.host_id
       WHERE t.state IN ('ready','in_progress','awaiting_results') ORDER BY t.id DESC`
  )) as any[];

  const finishedRooms = (await all(
    `SELECT r.*, u.username AS host, w.username AS winner, w.avatar_key AS winner_avatar_key, w.display_name AS winner_display_name
       FROM game_rooms r JOIN users u ON u.id=r.host_id
       LEFT JOIN users w ON w.id=r.winner_user_id
       WHERE r.state='finished' ORDER BY r.id DESC LIMIT 30`
  )) as any[];

  const payouts = (await all(
    `SELECT p.*, u.id AS user_id, u.avatar_key, u.display_name, u.username FROM payouts p JOIN users u ON u.id=p.user_id
       ORDER BY p.status ASC, p.id DESC LIMIT 40`
  )) as any[];

  const openRooms = await listOpenRooms({ state: "lobby", includeHidden: true });
  const seatedByRoom = new Map<number, number>();
  for (const r of openRooms) {
    seatedByRoom.set(Number(r.id), (await roomPlayers(Number(r.id))).length);
  }

  const pendingTournaments = (await all(
    `SELECT t.*, g.name AS game_name, u.username AS host FROM tournaments t
     JOIN games g ON g.id=t.game_id JOIN users u ON u.id=t.host_id
     WHERE t.state='pending_approval' ORDER BY t.id ASC`
  )) as any[];

  const topGlobal = (await getGlobalLeaderboard("all")).rows.slice(0, 15);
  let adjustments: any[] = [];
  try {
    adjustments = (await all(
      `SELECT a.*, u.username AS target_name, c.username AS creator_name
       FROM ranking_adjustments a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN users c ON c.id = a.created_by
       ORDER BY a.id DESC LIMIT 20`
    )) as any[];
  } catch {
    adjustments = [];
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="club-rule pb-4 pt-5">
        <p className="club-kicker">Operations</p>
        <h1 className="mt-2 font-display text-[40px] leading-none text-[#F5F7FA] sm:text-[50px]">Admin</h1>
        <p className="mt-2 text-sm text-[#93A1B3]">
          Settlement controls. Commission figures stay private and never appear on public pages or receipts.
        </p>
      </div>

      {error && (
        <div className="rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>
      )}

      {saved && (
        <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-semibold text-[#2EC5FF]">
          Saved{saved === "adjustment" ? " — ranking adjustment recorded with audit trail." : "."}
        </div>
      )}

      {/* Tournament verification queue */}
      <section className="club-card overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Tournament approvals</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Player-hosted events stay hidden until you approve them here. Your own events open immediately.
          </p>
        </div>
        {pendingTournaments.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">Nothing awaiting verification.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {pendingTournaments.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-[220px] flex-1">
                  <p className="truncate text-sm font-bold text-[#F5F7FA]">{t.title}</p>
                  <p className="mt-0.5 text-xs tabular-nums text-[#93A1B3]">
                    {t.game_name} · hosted by @{t.host} · entry {t.entry_fee} cr · capacity {t.capacity} · starts{" "}
                    {t.starts_at ? new Date(t.starts_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "TBC"}
                  </p>
                </div>
                <form action={adminApproveTournamentAction}>
                  <input type="hidden" name="tournament_id" value={t.id} />
                  <button className="club-matchpoint px-3.5 py-1.5 text-xs">Approve &amp; publish</button>
                </form>
                <form action={adminRejectTournamentAction}>
                  <input type="hidden" name="tournament_id" value={t.id} />
                  <button className="rounded-[8px] border border-rose-400/50 px-3.5 py-1.5 text-xs font-bold text-rose-300 transition-colors hover:bg-rose-500/10">
                    Reject
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Game room settlement */}
      <section className="club-card overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Finished matches</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Settle moves the winner&apos;s Pending Credits into Prize Coins and queues the payout.
          </p>
        </div>
        {finishedRooms.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">No finished matches awaiting settlement.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {finishedRooms.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-[#2EC5FF]">
                  <GameIcon slug={r.game} className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[#F5F7FA]">{r.title}</p>
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#93A1B3]">
                    <span>Room #{r.id} · entry {r.entry_fee} · winner:</span>
                    {r.winner ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#2EC5FF]">
                        <PlayerAvatar avatarKey={r.winner_avatar_key} userId={r.winner_user_id} label={`${r.winner_display_name || r.winner} avatar`} size={23} />
                        {r.winner_display_name || `@${r.winner}`}
                      </span>
                    ) : (
                      <span className="font-semibold text-[#93A1B3]">draw — entries refunded</span>
                    )}
                  </p>
                </div>
                {r.winner_user_id && (
                  <form action={adminSettleRoomAction}>
                    <input type="hidden" name="room_id" value={r.id} />
                    <button className="club-solid px-3.5 py-1.5 text-xs">
                      Settle prize
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Tournament settlement */}
      <section className="club-card overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Tournaments</h2>
        </div>
        {tournaments.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">Nothing awaiting settlement.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {tournaments.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[#F5F7FA]">{t.title}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#93A1B3]">
                    <span>#{t.id} · {t.state} ·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <PlayerAvatar avatarKey={t.host_avatar_key} userId={Number(t.host_id)} label={`Host ${t.host} avatar`} size={22} />
                      host @{t.host}
                    </span>
                  </div>
                </div>
                {["ready", "in_progress"].includes(t.state) && (
                  <form action={adminFinalize}>
                    <input type="hidden" name="tournament_id" value={t.id} />
                    <button className="club-ghost px-3.5 py-1.5 text-xs">
                      Record results
                    </button>
                  </form>
                )}
                {t.state === "awaiting_results" && (
                  <form action={adminSettle}>
                    <input type="hidden" name="tournament_id" value={t.id} />
                    <button className="club-solid px-3.5 py-1.5 text-xs">
                      Settle
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Payout queue */}
      <section className="club-card overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Payout queue</h2>
        </div>
        {payouts.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">Queue is empty.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <PlayerAvatar avatarKey={p.avatar_key} userId={Number(p.user_id)} label={`${p.display_name || p.username} avatar`} size={34} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#F5F7FA]">{p.display_name || `@${p.username}`}</p>
                    <p className="text-xs text-[#93A1B3]">
                      {p.amount_credits} credits · {p.status.replace(/_/g, " ")}
                    </p>
                  </div>
                </div>
                {p.status !== "paid" && (
                  <form action={adminMarkPaid}>
                    <input type="hidden" name="payout_id" value={p.id} />
                    <button className="club-ghost px-3.5 py-1.5 text-xs">
                      Mark paid
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {openRooms.length > 0 && (
        <section className="club-card p-5">
          <h2 className="mb-3 font-display text-[22px] leading-none text-[#F5F7FA]">
            Live lobbies ({openRooms.length})
          </h2>
          <ul className="space-y-1 text-xs text-[#93A1B3]">
            {openRooms.map((r) => (
              <li key={r.id}>
                #{r.id} · {r.title} · {seatedByRoom.get(Number(r.id)) ?? 0}/{r.max_players} seated · entry {r.entry_fee}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Homepage promo slides */}
      <section className="club-card p-5">
        <div className="club-rule mb-4 pb-3">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Homepage slides</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Promotional carousel shown at the top of the homepage. Real announcements only — no invented prizes.
          </p>
        </div>
        <SlidesManager />
      </section>

      {/* Leaderboard inspection + audited adjustments */}
      <section className="club-card overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Global rankings (live)</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Verified points from finished matches. Corrections below are stored with author and reason — nothing is changed silently.
          </p>
        </div>
        {topGlobal.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">No verified ranked players yet.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {topGlobal.map((r, i) => (
              <li key={r.userId} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                <span className="w-7 shrink-0 font-data text-base font-black tabular-nums text-[#93A1B3]">{i + 1}</span>
                <PlayerAvatar avatarKey={r.avatarKey} userId={r.userId} label={`${r.name} avatar`} size={30} />
                <span className="min-w-[140px] flex-1">
                  <span className="block truncate font-bold text-[#F5F7FA]">{r.name}</span>
                  <span className="block text-xs tabular-nums text-[#93A1B3]">@{r.username}</span>
                </span>
                <span className="tabular-nums text-[#93A1B3]">{r.points.toLocaleString()} pts</span>
                <span className="tabular-nums text-[#93A1B3]">Lv {r.level}</span>
                <span className="tabular-nums text-[#93A1B3]">{r.wins}W/{r.matches}M</span>
                <span className="tabular-nums text-[#93A1B3]">{r.hours.toFixed(1)}h</span>
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-white/10 px-5 py-4">
          <h3 className="text-sm font-bold text-[#F5F7FA]">Record a points adjustment</h3>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Use only to correct verified data errors. Every adjustment is public in this audit list with its reason.
          </p>
          <form action={adminAdjustPointsAction} className="mt-3 grid gap-2 sm:grid-cols-[1fr_180px_140px_1fr_auto]">
            <input required name="username" placeholder="Player username (no @)" className="club-field" autoComplete="off" />
            <select name="game" className="club-field" defaultValue="">
              <option value="">Global only</option>
              {GAME_LIST.map((g) => (
                <option key={g.slug} value={g.slug}>{g.name}</option>
              ))}
            </select>
            <input required name="points_delta" type="number" step="1" placeholder="± points" className="club-field" />
            <input required name="reason" placeholder="Reason (required, audited)" className="club-field" maxLength={280} />
            <button type="submit" className="club-solid px-4 py-2 text-sm">Record</button>
          </form>

          {adjustments.length > 0 && (
            <ul className="mt-4 space-y-1.5 text-xs text-[#93A1B3]">
              {adjustments.map((a) => (
                <li key={a.id} className="rounded-lg border border-[#e7e1d3] bg-[#121821] px-3 py-2">
                  <span className={`font-data font-black tabular-nums ${Number(a.points_delta) >= 0 ? "text-[#2EC5FF]" : "text-rose-300"}`}>
                    {Number(a.points_delta) >= 0 ? "+" : ""}{Number(a.points_delta).toLocaleString()} pts
                  </span>{" "}
                  @{a.target_name} · {a.game ?? "Global"} — “{a.reason}” · by @{a.creator_name ?? "admin"} ·{" "}
                  {new Date(a.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <QuizBankManager />
    </div>
  );
}
