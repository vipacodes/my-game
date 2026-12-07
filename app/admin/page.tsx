import { redirect } from "next/navigation";
import { all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { adminFinalize, adminSettle, adminMarkPaid, adminSettleRoomAction } from "../actions";
import { listOpenRooms, roomPlayers } from "@/lib/gameRuntime";
import { GameIcon } from "@/components/GameIcon";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { QuizBankManager } from "@/components/admin/QuizBankManager";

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

  const openRooms = await listOpenRooms({ state: "lobby" });
  const seatedByRoom = new Map<number, number>();
  for (const r of openRooms) {
    seatedByRoom.set(Number(r.id), (await roomPlayers(Number(r.id))).length);
  }

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Admin</h1>
        <p className="mt-1 text-sm text-slate-500">
          Settlement controls. Commission figures stay private and never appear on public pages or receipts.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      {/* Game room settlement */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-display text-base font-extrabold text-slate-900">Finished matches</h2>
          <p className="text-xs text-slate-500">
            Settle moves the winner&apos;s Pending Credits into Prize Coins and queues the payout.
          </p>
        </div>
        {finishedRooms.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">No finished matches awaiting settlement.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {finishedRooms.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#EEEBFA] text-[#4B3BA8]">
                  <GameIcon slug={r.game} className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">{r.title}</p>
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500">
                    <span>Room #{r.id} · entry {r.entry_fee} · winner:</span>
                    {r.winner ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                        <PlayerAvatar avatarKey={r.winner_avatar_key} userId={r.winner_user_id} label={`${r.winner_display_name || r.winner} avatar`} size={23} />
                        {r.winner_display_name || `@${r.winner}`}
                      </span>
                    ) : (
                      <span className="font-semibold text-slate-500">draw — entries refunded</span>
                    )}
                  </p>
                </div>
                {r.winner_user_id && (
                  <form action={adminSettleRoomAction}>
                    <input type="hidden" name="room_id" value={r.id} />
                    <button className="cursor-pointer rounded-xl bg-[#4B3BA8] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#3B2E8C]">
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
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-display text-base font-extrabold text-slate-900">Tournaments</h2>
        </div>
        {tournaments.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">Nothing awaiting settlement.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {tournaments.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">{t.title}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-slate-500">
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
                    <button className="cursor-pointer rounded-xl border border-slate-200 bg-[#F7F7F8] px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:border-[#4B3BA8]/40 hover:text-[#35297D]">
                      Record results
                    </button>
                  </form>
                )}
                {t.state === "awaiting_results" && (
                  <form action={adminSettle}>
                    <input type="hidden" name="tournament_id" value={t.id} />
                    <button className="cursor-pointer rounded-xl bg-[#4B3BA8] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#3B2E8C]">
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
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="font-display text-base font-extrabold text-slate-900">Payout queue</h2>
        </div>
        {payouts.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-slate-500">Queue is empty.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <PlayerAvatar avatarKey={p.avatar_key} userId={Number(p.user_id)} label={`${p.display_name || p.username} avatar`} size={34} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">{p.display_name || `@${p.username}`}</p>
                    <p className="text-xs text-slate-500">
                      {p.amount_credits} credits · {p.status.replace(/_/g, " ")}
                    </p>
                  </div>
                </div>
                {p.status !== "paid" && (
                  <form action={adminMarkPaid}>
                    <input type="hidden" name="payout_id" value={p.id} />
                    <button className="cursor-pointer rounded-xl border border-slate-200 bg-[#F7F7F8] px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:border-[#4B3BA8]/40 hover:text-[#35297D]">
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
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <h2 className="mb-3 font-display text-base font-extrabold text-slate-900">
            Live lobbies ({openRooms.length})
          </h2>
          <ul className="space-y-1 text-xs text-slate-600">
            {openRooms.map((r) => (
              <li key={r.id}>
                #{r.id} · {r.title} · {seatedByRoom.get(Number(r.id)) ?? 0}/{r.max_players} seated · entry {r.entry_fee}
              </li>
            ))}
          </ul>
        </section>
      )}

      <QuizBankManager />
    </div>
  );
}
