import Link from "next/link";
import { notFound } from "next/navigation";
import { get } from "@/lib/db";
import { avatarKeyForUser, AVATARS } from "@/lib/avatars";
import { currentUser } from "@/lib/session";
import { getPlayerStats } from "@/lib/leaderboard";
import { badgesFor } from "@/lib/leaderboardMath";
import { reportUserAction } from "@/app/actions";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { GameIcon } from "@/components/GameIcon";

export const dynamic = "force-dynamic";

export default async function PublicPlayerPage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { username } = await params;
  const sp = await searchParams;
  const viewer = await currentUser();
  const decoded = decodeURIComponent(username);
  const user = await get<any>(
    "SELECT id, username, display_name, avatar_key, country, trust_badge, created_at FROM users WHERE username=$1",
    [decoded]
  );
  if (!user || String(user.username).startsWith("guest_")) notFound();

  const userId = Number(user.id);
  const stats = await getPlayerStats(userId);
  const avatarKey = avatarKeyForUser(user.avatar_key, userId);
  const avatarName = AVATARS.find((a) => a.key === avatarKey)?.name ?? "Player";
  const displayName = String(user.display_name || user.username);
  const g = stats.global;
  const badges = badgesFor({
    wins: g?.wins ?? 0,
    matches: g?.matches ?? 0,
    gamesPlayed: g?.gamesPlayed ?? 0,
    level: g?.level ?? 1,
  });

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <section className="nz-panel p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-4 sm:gap-5">
          <PlayerAvatar
            avatarKey={avatarKey}
            userId={userId}
            label={`${displayName} avatar`}
            size={88}
            className="border-2 border-[#2EC5FF] shadow-[0_0_0_4px_rgba(201,240,75,0.14)]"
          />
          <div className="min-w-0 flex-1">
            <p className="club-kicker club-kicker--light">Public player profile</p>
            <h1 className="mt-2 truncate font-display text-[36px] leading-none text-[#f7f4e9] sm:text-[44px]">
              {displayName}
            </h1>
            <p className="mt-1.5 text-sm text-[#f7f4e9]/60">
              @{user.username} · {avatarName}
              {user.country ? ` · ${user.country}` : ""}
              {user.trust_badge ? ` · ${user.trust_badge}` : ""}
            </p>
            {badges.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Achievements">
                {badges.map((b) => (
                  <span key={b} className="rounded-full border border-[#2EC5FF]/50 bg-[#2EC5FF]/10 px-2.5 py-1 text-[11px] font-bold text-[#2EC5FF]">
                    {b}
                  </span>
                ))}
              </div>
            )}
          </div>
          <Link href="/leaderboard" className="nz-ghost min-h-10 text-xs">
            Full rankings
          </Link>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ["Global rank", g ? `#${g.rank}` : "—"],
            ["Overall level", g ? `Lv ${g.level}` : "Lv 1"],
            ["Verified hours", g ? `${g.hours.toFixed(1)}h` : "0.0h"],
            ["Games played", g ? String(g.gamesPlayed) : "0"],
            ["Verified points", g ? g.points.toLocaleString() : "0"],
          ].map(([label, value], i) => (
            <div
              key={label}
              className={`rounded-[8px] border border-white/10 bg-white/[0.04] px-3 py-2.5 text-center ${i === 4 ? "col-span-2 sm:col-span-1" : ""}`}
            >
              <div className="font-data text-xl font-black tabular-nums text-[#2EC5FF]">{value}</div>
              <div className="mt-0.5 text-[10px] font-semibold text-[#f7f4e9]/50">{label}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="nz-card overflow-hidden" aria-labelledby="per-game-heading">
        <div className="border-b border-white/10 px-4 py-3.5 sm:px-5">
          <h2 id="per-game-heading" className="font-display text-[22px] leading-none text-[#f7f4e9]">
            Game levels &amp; rankings
          </h2>
          <p className="mt-1 text-xs text-[#f7f4e9]/50">From verified finished matches only.</p>
        </div>
        <ul className="divide-y divide-white/[0.06]">
          {stats.perGame.map(({ slug, name, row }) => (
            <li key={slug}>
              <Link
                href={`/leaderboard?game=${encodeURIComponent(slug)}`}
                className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2EC5FF] sm:px-5"
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-[#2EC5FF]">
                  <GameIcon slug={slug} className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-[#f7f4e9]">{name}</span>
                  <span className="block text-xs tabular-nums text-[#f7f4e9]/50">
                    {row
                      ? `${row.points.toLocaleString()} pts · ${row.wins}W / ${row.matches}M · ${row.winRate}% wins`
                      : "No verified matches yet"}
                  </span>
                </span>
                {row ? (
                  <span className="shrink-0 text-right">
                    <span className="rounded-md border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2 py-0.5 font-data text-sm font-bold tabular-nums text-[#2EC5FF]">
                      Lv {row.level}
                    </span>
                    <span className="block text-[11px] font-semibold tabular-nums text-[#f7f4e9]/50">Rank #{row.rank}</span>
                  </span>
                ) : (
                  <span className="shrink-0 text-xs font-semibold text-[#f7f4e9]/40">Unranked</span>
                )}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      {viewer && Number(viewer.id) !== userId && (
        <section aria-labelledby="report-heading" className="rounded-[8px] border border-white/10 bg-[#121821] p-4 sm:p-5">
          <h2 id="report-heading" className="font-display text-[22px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">
            Report {displayName}
          </h2>
          <p className="mt-1.5 text-sm text-[#93A1B3]">
            Reports go to the platform admin queue. The NUZEK team can restrict or delete abusive accounts.
          </p>
          {sp.reported && (
            <p role="status" className="mt-3 rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-3.5 py-2.5 text-sm font-semibold text-[#2EC5FF]">
              Report submitted. Thank you — an admin will review it.
            </p>
          )}
          {typeof sp.error === "string" && (
            <p role="alert" className="mt-3 rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-300">
              {String(sp.error)}
            </p>
          )}
          <form action={reportUserAction} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto]">
            <input type="hidden" name="reported_id" value={userId} />
            <input type="hidden" name="back" value={`/players/${encodeURIComponent(String(user.username))}`} />
            <input required name="reason" minLength={10} maxLength={500} placeholder="What happened? (cheating, abuse, spam…)" className="club-field" />
            <button type="submit" className="min-h-11 rounded-[8px] border border-rose-400/50 bg-rose-500/10 px-4 text-sm font-bold text-rose-200 transition-all hover:bg-rose-500/20 active:translate-y-px">
              Submit report
            </button>
          </form>
        </section>
      )}

      <p className="text-center text-xs text-[#93A1B3]">
        Points and hours come only from finished, verified matches. Practice play never affects rankings.
      </p>
    </div>
  );
}
