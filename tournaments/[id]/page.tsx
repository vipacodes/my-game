import Link from "next/link";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { get, all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { registerAction } from "@/app/actions";
import { StatusBadge } from "@/components/ui";
import { PlayerAvatar } from "@/components/PlayerAvatar";

export const dynamic = "force-dynamic";

export default async function TournamentPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const t = await get<any>(
    `SELECT t.*, g.name AS game_name, g.note AS game_note, u.id AS host_id, u.avatar_key AS host_avatar_key, u.username AS host
       FROM tournaments t JOIN games g ON g.id=t.game_id JOIN users u ON u.id=t.host_id WHERE t.id=$1`,
    [Number(id)]
  );
  if (!t) notFound();

  const user = await currentUser();
  const regs = (await all(
    "SELECT r.*, u.username, u.display_name, u.avatar_key FROM registrations r JOIN users u ON u.id=r.user_id WHERE r.tournament_id=$1 ORDER BY r.joined_at ASC",
    [t.id]
  )) as any[];
  const gross = regs.reduce((a, r) => a + (r.paid_credits || 0), 0);
  const pool = Math.floor(gross * 0.8);
  const structure = JSON.parse(t.prize_structure) as { place: number; pct: number }[];
  const allocs = structure.map((s) => ({ ...s, amount: Math.floor((pool * s.pct) / 100) }));
  if (allocs.length) {
    const used = allocs.reduce((a, r) => a + r.amount, 0);
    const i = allocs.findIndex((r) => r.place === 1);
    if (i >= 0) allocs[i].amount += pool - used;
  }
  const isPractice = (t.entry_fee as number) === 0;
  const isRegistered = !!user && regs.some((r) => r.user_id === user.id);
  const open = ["registration_open", "gathering_players"].includes(t.state);
  const locked = ["ready", "in_progress", "awaiting_results", "completed"].includes(t.state);
  const needed = Math.max(0, (t.min_players as number) - regs.length);
  const pct = Math.min(100, Math.round((regs.length / Math.max(1, t.min_players)) * 100));
  const h = await headers();
  const origin = h.get("origin") || `http://${h.get("host") || "localhost:3000"}`;
  const inviteUrl = `${origin}/join/${t.share_code}`;
  const showRoom = isRegistered && locked && t.room_code;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {sp.error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{String(sp.error)}</div>
      )}
      {sp.registered && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          You&apos;re in! Entry credits committed. Watch for notifications when the field locks.
        </div>
      )}
      {sp.created && (
        <div className="rounded-xl border border-[#DAD4F6] bg-[#EEEBFA] px-4 py-3 text-sm text-[#35297D]">
          Tournament published. Share the invitation link below to fill the waiting room.
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="text-xs font-bold text-[#4B3BA8]">
              {t.game_name} · {t.mode || t.format}
            </div>
            <h1 className="mt-1 font-display text-2xl font-extrabold text-slate-900">{t.title}</h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <PlayerAvatar avatarKey={t.host_avatar_key} userId={Number(t.host_id)} label={`Tournament host ${t.host} avatar`} size={23} />
                Hosted by @{t.host}
              </span>
              <span>· Region {t.region} · Starts {new Date(t.starts_at).toUTCString().replace("GMT+00:00 (Coordinated Universal Time)", "UTC")}</span>
            </div>
          </div>
          <StatusBadge state={t.state} />
        </div>

        {/* Waiting room */}
        <div className="mt-6 rounded-2xl border border-slate-200 bg-[#F7F7F8] p-4">
          <div className="flex items-center justify-between text-xs text-slate-600">
            <span className="font-bold text-slate-900">Waiting room</span>
            <span className="font-mono font-semibold tabular-nums">
              {regs.length}/{t.capacity} players · minimum {t.min_players}
            </span>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-200">
            <div className={`h-full rounded-full ${locked ? "bg-emerald-500" : "bg-[#4B3BA8]"}`} style={{ width: `${pct}%` }} />
          </div>
          <div className="mt-2.5 text-sm">
            {!isPractice && needed > 0 && !locked && (
              <span className="font-semibold text-amber-800">
                {needed} more player{needed > 1 ? "s" : ""} needed before this event can start.
              </span>
            )}
            {!isPractice && needed <= 0 && locked && (
              <span className="font-semibold text-[#35297D]">Field locked — minimum reached. Participants notified.</span>
            )}
            {isPractice && (
              <span className="text-slate-500">Free practice event — Style Points rewards only.</span>
            )}
          </div>
          {regs.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {regs.map((r) => (
                <span key={r.id} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white py-1 pl-1 pr-2.5 text-xs font-medium text-slate-700">
                  <PlayerAvatar avatarKey={r.avatar_key} userId={Number(r.user_id)} label={`${r.display_name || r.username} avatar`} size={25} className="border border-white" />
                  @{r.username}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Join / invite */}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {open &&
            (user ? (
              isRegistered ? (
                <span className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2 text-sm font-bold text-emerald-700">
                  Registered
                </span>
              ) : (
                <form action={registerAction}>
                  <input type="hidden" name="tournament_id" value={t.id} />
                  <button className="cursor-pointer rounded-xl bg-[#4B3BA8] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#3B2E8C]">
                    {isPractice ? "Join free practice" : `Enter for ${t.entry_fee} credits`}
                  </button>
                </form>
              )
            ) : (
              <Link
                href="/login?error=Sign+in+to+enter"
                className="rounded-xl bg-[#4B3BA8] px-5 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#3B2E8C]"
              >
                Sign in to enter
              </Link>
            ))}
          <div className="ml-auto rounded-xl border border-slate-200 bg-[#F7F7F8] px-3.5 py-2 text-xs text-slate-600">
            <span className="font-bold text-slate-900">Invitation link:</span>{" "}
            <span className="break-all font-medium text-[#4B3BA8]">{inviteUrl}</span>
          </div>
        </div>

        {showRoom && (
          <div className="mt-4 rounded-xl border border-[#DAD4F6] bg-[#EEEBFA] px-4 py-3 text-sm">
            <span className="font-bold text-[#35297D]">In-game room details</span>{" "}
            <span className="text-slate-700">(visible to registered participants only):</span>
            <div className="mt-1 font-mono font-semibold text-slate-900">
              Room: {t.room_code} · Password: {t.room_password}
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <h2 className="font-display text-base font-extrabold text-slate-900">Prize distribution</h2>
          {!isPractice && structure.length > 0 ? (
            <>
              <p className="mt-1 text-xs text-slate-500">
                {locked ? "Final — field locked." : "Estimate — recalculates as players join; final when the field locks."}
              </p>
              <table className="mt-3 w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="pb-2 font-semibold">Place</th>
                    <th className="pb-2 font-semibold">Share</th>
                    <th className="pb-2 text-right font-semibold">Credits</th>
                  </tr>
                </thead>
                <tbody>
                  {allocs.map((a) => (
                    <tr key={a.place} className="border-t border-slate-100">
                      <td className="py-2 font-bold text-slate-900">#{a.place}</td>
                      <td className="py-2 text-slate-600">{a.pct}%</td>
                      <td className="py-2 text-right font-mono font-bold tabular-nums text-amber-800">{a.amount}</td>
                    </tr>
                  ))}
                  <tr className="border-t border-slate-200">
                    <td className="py-2 font-bold text-slate-900">Pool</td>
                    <td className="py-2 text-slate-600">100%</td>
                    <td className="py-2 text-right font-mono font-bold tabular-nums text-[#4B3BA8]">{pool}</td>
                  </tr>
                </tbody>
              </table>
            </>
          ) : (
            <p className="mt-3 text-sm text-slate-600">
              Practice event — rewards are <span className="font-semibold text-[#4B3BA8]">Style Points only</span> for cosmetic items.
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <h2 className="font-display text-base font-extrabold text-slate-900">Rules &amp; notes</h2>
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-slate-600">{t.rules || "No extra rules provided."}</p>
          <div className="mt-4 rounded-xl border border-slate-200 bg-[#F7F7F8] px-3.5 py-2.5 text-xs text-slate-600">
            <span className="font-bold text-slate-800">Game note:</span> {t.game_note}
          </div>
          <div className="mt-2 rounded-xl border border-slate-200 bg-[#F7F7F8] px-3.5 py-2.5 text-xs text-slate-600">
            <span className="font-bold text-slate-800">Minimum-player rule:</span> no paid event starts with fewer than 2 genuine human
            players — and this event&apos;s configured minimum of {t.min_players} always applies.
          </div>
        </div>
      </div>
    </div>
  );
}
