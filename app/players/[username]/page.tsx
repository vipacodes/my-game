import Link from "next/link";
import { notFound } from "next/navigation";
import { get } from "@/lib/db";
import { avatarKeyForUser, AVATARS } from "@/lib/avatars";
import { currentUser } from "@/lib/session";
import { getPlayerStats } from "@/lib/leaderboard";
import { badgesFor } from "@/lib/leaderboardMath";
import { followUserAction, reportUserAction } from "@/app/actions";
import { getFollowCounts, isFollowing } from "@/lib/profileData";
import { bioStyleClass } from "@/lib/bioStyles";
import { CountryFlag } from "@/components/CountryFlag";
import { levelProgress, pointsForLevel } from "@/lib/achievements";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { GameIcon } from "@/components/GameIcon";
import { CopyUsername } from "@/components/CopyUsername";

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
    "SELECT id, username, display_name, avatar_key, country, trust_badge, bio, bio_style, is_admin, last_seen_at, created_at FROM users WHERE username=$1",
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
  const followCounts = await getFollowCounts(userId);
  const viewerFollowing = viewer && Number(viewer.id) !== userId ? await isFollowing(Number(viewer.id), userId) : false;
  const onlineNow = user.last_seen_at ? Date.now() - new Date(user.last_seen_at).getTime() <= 90_000 : false;
  const joinedLabel = user.created_at
    ? new Date(user.created_at).toLocaleDateString("en-GB", { month: "short", year: "numeric" })
    : null;
  const bioText = String(user.bio ?? "").trim();
  const xpProgress = levelProgress(g?.points ?? 0, g?.level ?? 1);

  return (
    <div className="w-full space-y-5">
      <section className="nz-panel p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-4 sm:gap-5">
          <div className="relative shrink-0">
            <div className="rounded-full bg-gradient-to-tr from-[#2EC5FF] via-[#7C3AED] to-[#D7FF3F] p-[3px]">
              <PlayerAvatar avatarKey={avatarKey} userId={userId} label={`${displayName} avatar`} size={96} className="border-4 border-[#0B0F14]" />
            </div>
            <span aria-hidden className={`absolute bottom-1.5 right-1.5 h-4 w-4 rounded-full border-2 border-[#0B0F14] ${onlineNow ? "bg-[#3DDC84]" : "bg-zinc-500"}`} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="club-kicker club-kicker--light">Public player profile</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <h1 className="max-w-full truncate pr-2 font-display text-[36px] leading-none text-[#f7f4e9] sm:text-[44px]">
                {displayName}
              </h1>
              {(Number(user.is_admin) === 1 || (g?.wins ?? 0) >= 50) && (
                <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-[#2EC5FF]" fill="currentColor" aria-label="Verified player" role="img">
                  <title>Verified — platform admin or 50+ wins</title>
                  <path d="M12 1.8 14.5 4l3.2-.3.9 3.1 2.9 1.6-1.3 3 1.3 3-2.9 1.6-.9 3.1-3.2-.3L12 21l-2.5-2.2-3.2.3-.9-3.1L2.5 14.4l1.3-3-1.3-3 2.9-1.6.9-3.1 3.2.3Z" />
                  <path d="m8.8 12.2 2.1 2.1 4.3-4.4" stroke="#0B0F14" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[#f7f4e9]/60">
              <CopyUsername username={String(user.username)} textClassName="text-[#f7f4e9]/80" />
              <span aria-hidden>·</span>
              <span>{avatarName}{user.trust_badge ? ` · ${user.trust_badge}` : ""}</span>
            </p>
            {bioText && (
              <p className="mt-1.5 max-w-xl text-sm leading-relaxed text-[#f7f4e9]/75">
                <span className={bioStyleClass(user.bio_style)}>{bioText}</span>
              </p>
            )}
            <p className="mt-1.5 flex flex-wrap gap-x-3 text-xs font-semibold text-[#f7f4e9]/50">
              <span className={onlineNow ? "text-[#3DDC84]" : ""}>{onlineNow ? "Online now" : "Offline"}</span>
              {user.country ? <CountryFlag country={user.country} size={15} withName /> : null}
              {joinedLabel ? <span>Joined {joinedLabel}</span> : null}
              <span>
                Global rank {g ? `#${g.rank}` : "—"} · {(g?.hours ?? 0).toFixed(1)}h verified · NUZEK ID #{userId}
              </span>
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
          <div className="flex shrink-0 flex-col gap-2">
            <Link href="/leaderboard" className="nz-ghost min-h-10 text-xs">
              Full rankings
            </Link>
            {viewer && Number(viewer.id) !== userId && (
              <form action={followUserAction}>
                <input type="hidden" name="target_id" value={userId} />
                <input type="hidden" name="follow" value={viewerFollowing ? "0" : "1"} />
                <input type="hidden" name="back" value={`/players/${encodeURIComponent(String(user.username))}`} />
                <button
                  type="submit"
                  className={`min-h-10 w-full rounded-[8px] border px-4 text-xs font-bold uppercase transition-all active:translate-y-px ${
                    viewerFollowing
                      ? "border-white/20 bg-white/[0.06] text-[#F5F7FA] hover:border-rose-400/60 hover:text-rose-200"
                      : "border-[#1FB6F2] bg-[#2EC5FF] text-[#0B0F14] hover:bg-[#1FB6F2]"
                  }`}
                >
                  {viewerFollowing ? "Following" : "Follow"}
                </button>
              </form>
            )}
            {viewer && Number(viewer.id) !== userId && (
              <Link href={`/messages/${encodeURIComponent(String(user.username))}`} className="nz-ghost min-h-10 text-xs uppercase">
                Message
              </Link>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ["Total points", g ? g.points.toLocaleString() : "0"],
            ["Total wins", g ? String(g.wins) : "0"],
            ["Games played", g ? String(g.matches) : "0"],
            ["Followers", String(followCounts.followers)],
            ["Following", String(followCounts.following)],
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

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="font-display text-[20px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">
            Level {g?.level ?? 1}
          </span>
          <div className="h-2.5 min-w-[160px] flex-1 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Level progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(xpProgress * 100)}>
            <div className="h-full rounded-full bg-gradient-to-r from-[#2EC5FF] to-[#D7FF3F]" style={{ width: `${Math.round(xpProgress * 100)}%` }} />
          </div>
          <span className="text-xs font-semibold tabular-nums text-[#F5F7FA]/55">
            {(g?.points ?? 0).toLocaleString()} / {pointsForLevel((g?.level ?? 1) + 1).toLocaleString()} XP
          </span>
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
