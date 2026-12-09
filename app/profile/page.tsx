import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { all, get } from "@/lib/db";
import { AVATARS, avatarKeyForUser } from "@/lib/avatars";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { GameIcon } from "@/components/GameIcon";
import { getPlayerStats } from "@/lib/leaderboard";
import { earnedAchievements, levelProgress, pointsForLevel, recordAndGetUnlocks } from "@/lib/achievements";
import { getFollowCounts, getFollowers, getFollowing, getRecentMatches } from "@/lib/profileData";
import { AchievementGrid } from "@/components/AchievementGrid";
import { EditProfileButton } from "@/components/EditProfileModal";
import { setAvatarAction, deleteAccountAction } from "@/app/actions";

export const dynamic = "force-dynamic";

const TABS: [string, string][] = [
  ["overview", "Overview"],
  ["achievements", "Achievements"],
  ["inventory", "Inventory"],
  ["history", "History"],
  ["friends", "Friends"],
];

function StatIcon({ kind }: { kind: "trophy" | "star" | "pad" | "users" }) {
  const cls = "h-6 w-6";
  if (kind === "trophy")
    return (
      <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
        <path d="M7 6H4a2 2 0 0 0 0 4h3M17 6h3a2 2 0 0 1 0 4h-3M12 14v3M8.5 20h7M10 20v-3h4v3" />
      </svg>
    );
  if (kind === "star")
    return (
      <svg viewBox="0 0 24 24" className={cls} fill="currentColor" aria-hidden>
        <path d="M12 2.6l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.4l-5.8 3.1 1.1-6.5L2.6 9.4l6.5-.9Z" />
      </svg>
    );
  if (kind === "pad")
    return (
      <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
        <path d="M6 9h2m8 0h2M7 15h4m3 0h1M8 5h8a5 5 0 0 1 5 5v3a4 4 0 0 1-7 2.6l-.6-.6H9.6L9 15.6A4 4 0 0 1 3 13v-3a5 5 0 0 1 5-5Z" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" className={cls} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19c.8-2.8 2.9-4 5.5-4s4.7 1.2 5.5 4" />
      <path d="M16 5.5a3.2 3.2 0 0 1 0 5.9M17.5 15.2c1.5.6 2.5 1.7 3 3.8" />
    </svg>
  );
}

function AchIcon({ id }: { id: string }) {
  const cls = "h-9 w-9";
  const common = { viewBox: "0 0 24 24", className: cls, fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (id) {
    case "first-victory":
    case "ten-wins":
    case "twentyfive-wins":
    case "fifty-wins":
      return (<svg {...common}><path d="M12 3l1.8 3.7 4.1.6-3 2.9.7 4.1L12 12.4l-3.6 1.9.7-4.1-3-2.9 4.1-.6Z" /></svg>);
    case "fifty-matches":
      return (<svg {...common}><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.5 2" /></svg>);
    case "all-rounder":
      return (<svg {...common}><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.8-2.8 2.9-4 5.5-4s4.7 1.2 5.5 4M16 5.5a3.2 3.2 0 0 1 0 5.9" /></svg>);
    case "rising-star":
    case "pro-gamer":
      return (<svg {...common}><path d="M8 4h8v5a4 4 0 0 1-8 0V4Z" /><path d="M4 5h4M4 5a4 4 0 0 0 4 4M20 5h-4M20 5a4 4 0 0 1-4 4M12 13v3M8.5 20h7M10 16h4v4h-4z" /></svg>);
    case "centurion":
      return (<svg {...common}><path d="M7 3h10l4 6-9 12L3 9l4-6Z" /><path d="M3 9h18M12 21 8.5 9l1.8-6h3.4L15.5 9Z" /></svg>);
    case "marathon":
      return (<svg {...common}><path d="M12 3c3 3.5 6 6.6 6 10a6 6 0 1 1-12 0c0-3.4 3-6.5 6-10Z" /><path d="M9.5 13.5a2.5 2.5 0 0 0 2 2.5" /></svg>);
    default:
      return (<svg {...common}><circle cx="12" cy="12" r="9" /></svg>);
  }
}

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+view+your+profile");
  const params = await searchParams;
  const tabParam = typeof params.tab === "string" ? params.tab : "overview";
  const tab = TABS.some(([k]) => k === tabParam) ? tabParam : "overview";

  const fresh = await get<any>(
    "SELECT display_name, country, trust_badge, bio, avatar_key, is_admin, last_seen_at, created_at FROM users WHERE id=$1",
    [Number(user.id)]
  );
  const selected = avatarKeyForUser(fresh?.avatar_key ?? user.avatar_key, user.id);
  const selectedAvatar = AVATARS.find((a) => a.key === selected)!;
  const displayName = String(fresh?.display_name ?? user.display_name ?? user.username ?? "Player");
  const username = String(user.username ?? "player");
  const bio = String(fresh?.bio ?? "").trim() || "A NUZEK player, always ready for the next challenge.";
  const country = String(fresh?.country ?? "").trim();
  const isGuestAccount = username.startsWith("guest_");
  const joined = fresh?.created_at
    ? new Date(fresh.created_at).toLocaleDateString("en-GB", { month: "short", year: "numeric" })
    : null;
  const lastSeenMs = fresh?.last_seen_at ? new Date(fresh.last_seen_at).getTime() : 0;
  const onlineNow = Date.now() - lastSeenMs <= 90_000;
  const verified = Boolean(String(fresh?.trust_badge ?? "").trim()) || Number(fresh?.is_admin) === 1;

  const rankStats = await getPlayerStats(Number(user.id));
  const myGlobal = rankStats.global;
  const stats = {
    wins: myGlobal?.wins ?? 0,
    matches: myGlobal?.matches ?? 0,
    points: myGlobal?.points ?? 0,
    level: myGlobal?.level ?? 1,
    gamesPlayed: myGlobal?.gamesPlayed ?? 0,
    hours: myGlobal?.hours ?? 0,
  };
  const unlockDates = await recordAndGetUnlocks(Number(user.id), stats);
  const achievements = earnedAchievements(stats).map((a) => ({ ...a, earnedAt: unlockDates[a.id] ?? null }));
  const earnedOnly = achievements.filter((a) => a.earned);
  const progress = levelProgress(stats.points, stats.level);
  const nextLevelPoints = pointsForLevel(stats.level + 1);
  const follows = await getFollowCounts(Number(user.id));
  const favourites = rankStats.perGame
    .filter((p) => p.row)
    .sort((a, b) => (b.row!.points - a.row!.points) || (b.row!.matches - a.row!.matches))
    .slice(0, 4);
  const recentActivity = (await all("SELECT * FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 5", [
    Number(user.id),
  ])) as any[];
  const wallet = await get<any>("SELECT * FROM wallets WHERE user_id=$1", [Number(user.id)]);
  const ledger = (await all("SELECT * FROM ledger_entries WHERE user_id=$1 ORDER BY id DESC LIMIT 6", [Number(user.id)])) as any[];
  const history = tab === "history" ? await getRecentMatches(Number(user.id)) : [];
  const followingList = tab === "friends" ? await getFollowing(Number(user.id)) : [];
  const followersList = tab === "friends" ? await getFollowers(Number(user.id)) : [];

  const statRow: [string, string, "trophy" | "star" | "pad" | "users", string][] = [
    ["Total Points", stats.points.toLocaleString(), "trophy", "text-[#F5C542]"],
    ["Total Wins", String(stats.wins), "star", "text-[#2EC5FF]"],
    ["Games Played", String(stats.matches), "pad", "text-[#7FE3FF]"],
    ["Followers", String(follows.followers), "users", "text-[#C792FF]"],
    ["Following", String(follows.following), "users", "text-[#2EC5FF]"],
  ];

  const tabCls = (active: boolean) =>
    `inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-2 rounded-[8px] border px-4 py-2 text-sm font-bold transition-all active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
      active
        ? "border-[#2EC5FF] bg-[#2EC5FF] text-[#0B0F14]"
        : "border-white/15 bg-white/[0.04] text-[#F5F7FA]/70 hover:border-[#2EC5FF]/60 hover:text-white"
    }`;

  return (
    <div className="w-full space-y-5">
      {/* Banner header */}
      <section
        className="nz-panel club-enter relative overflow-hidden p-5 sm:p-7"
        style={{
          backgroundImage:
            "radial-gradient(70% 120% at 85% 0%, rgba(124,58,237,0.35), transparent 60%), radial-gradient(50% 100% at 10% 0%, rgba(46,197,255,0.20), transparent 55%), linear-gradient(120deg, #121821 0%, #0B0F14 100%)",
        }}
      >
        <div className="flex flex-col items-center gap-4 text-center sm:flex-row sm:gap-6 sm:text-left">
          <div className="relative shrink-0">
            <div className="rounded-full bg-gradient-to-tr from-[#2EC5FF] via-[#7C3AED] to-[#D7FF3F] p-[3px]">
              <PlayerAvatar avatarKey={selected} userId={Number(user.id)} label={`${selectedAvatar.name} avatar`} size={128} className="border-4 border-[#0B0F14]" />
            </div>
            <span
              aria-hidden
              className={`absolute bottom-1.5 right-1.5 h-4 w-4 rounded-full border-2 border-[#0B0F14] ${onlineNow ? "bg-[#3DDC84]" : "bg-zinc-500"}`}
            />
            <a
              href="#avatar-picker-heading"
              aria-label="Change avatar"
              className="absolute -bottom-1 -right-1 grid h-8 w-8 place-items-center rounded-full border border-white/25 bg-[#18212C] text-[#F5F7FA] transition-all hover:bg-[#2EC5FF] hover:text-[#0B0F14] active:scale-95"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M17 3a2.8 2.8 0 1 1 4 4L8 20l-5 1 1-5Z" />
              </svg>
            </a>
          </div>

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <h1 className="truncate font-display text-[36px] font-extrabold italic leading-none text-[#F5F7FA] sm:text-[44px]">{displayName}</h1>
              {verified && (
                <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0 text-[#2EC5FF]" fill="currentColor" aria-label="Verified player" role="img">
                  <path d="M12 1.8 14.5 4l3.2-.3.9 3.1 2.9 1.6-1.3 3 1.3 3-2.9 1.6-.9 3.1-3.2-.3L12 21l-2.5-2.2-3.2.3-.9-3.1L2.5 14.4l1.3-3-1.3-3 2.9-1.6.9-3.1 3.2.3Z" />
                  <path d="m8.8 12.2 2.1 2.1 4.3-4.4" stroke="#0B0F14" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
              {stats.level >= 10 && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#7C3AED]/70 bg-[#7C3AED]/25 px-3 py-1 text-xs font-black text-[#C9A7FF]">
                  ♛ Pro Gamer
                </span>
              )}
            </div>
            <p className="mt-1.5 text-sm text-[#F5F7FA]/70">
              @{username} · {bio}
            </p>
            <p className="mt-2 flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs font-semibold text-[#F5F7FA]/55 sm:justify-start">
              <span>{onlineNow ? <span className="text-[#3DDC84]">● Online now</span> : "Offline"}</span>
              {country && <span>{country}</span>}
              {joined && <span>Joined {joined}</span>}
              <span>Level {stats.level}</span>
            </p>
          </div>

          <EditProfileButton
            displayName={displayName}
            country={country}
            bio={String(fresh?.bio ?? "")}
            className="club-matchpoint min-h-12 w-full shrink-0 px-5 text-sm uppercase sm:w-auto"
          >
            ✎ Edit profile
          </EditProfileButton>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-[8px] border border-white/10 bg-white/[0.06] sm:grid-cols-5">
          {statRow.map(([label, value, icon, tone], i) => (
            <div
              key={label}
              className={`flex items-center gap-3 bg-[#0E141E]/90 px-4 py-4 ${i === 0 ? "col-span-2 justify-center sm:col-span-1 sm:justify-start" : ""}`}
            >
              <span className={tone}><StatIcon kind={icon} /></span>
              <span className="min-w-0">
                <span className="block font-data text-[26px] font-black leading-none tabular-nums text-[#F5F7FA]">{value}</span>
                <span className="mt-1 block text-[11px] font-semibold uppercase tracking-wider text-[#F5F7FA]/50">{label}</span>
              </span>
            </div>
          ))}
        </div>
      </section>

      {params.saved && (
        <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-semibold text-[#2EC5FF]">
          {params.saved === "profile" ? "Profile saved." : "Avatar saved — you'll see it across the arena."}
        </div>
      )}
      {params.error && (
        <div role="alert" className="rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{String(params.error)}</div>
      )}

      {/* Tabs */}
      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Profile sections">
        {TABS.map(([key, label]) => (
          <Link key={key} href={`/profile?tab=${key}`} className={tabCls(tab === key)} aria-pressed={tab === key}>
            {label}
          </Link>
        ))}
      </nav>

      {tab === "overview" && (
        <>
          <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
            <div className="space-y-4">
              <section className="nz-card p-4 sm:p-5" aria-labelledby="about-heading">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="about-heading" className="font-display text-[20px] font-bold italic uppercase text-[#F5F7FA]">About me</h2>
                  <EditProfileButton displayName={displayName} country={country} bio={String(fresh?.bio ?? "")} className="nz-ghost min-h-9 px-3 py-1.5 text-[11px]">
                    Edit
                  </EditProfileButton>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-[#F5F7FA]/75">{bio}</p>
                <p className="mt-2 text-xs font-bold text-[#2EC5FF]">
                  #NUZEK{favourites[0] ? ` #${favourites[0].name.replace(/[^A-Za-z0-9]/g, "")}` : ""} #Gaming
                </p>
              </section>

              <section className="nz-card p-4 sm:p-5" aria-labelledby="avatar-picker-heading">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="avatar-picker-heading" className="font-display text-[20px] font-bold italic uppercase text-[#F5F7FA]">Avatar</h2>
                  <span className="text-[11px] font-bold text-[#93A1B3]">{selectedAvatar.name} · current</span>
                </div>
                <div className="mt-3 grid grid-cols-4 gap-2">
                  {AVATARS.map((avatar) => {
                    const isSelected = avatar.key === selected;
                    return (
                      <form key={avatar.key} action={setAvatarAction}>
                        <input type="hidden" name="avatar_key" value={avatar.key} />
                        <button
                          type="submit"
                          aria-label={isSelected ? `${avatar.name} — selected` : `Choose ${avatar.name}`}
                          aria-pressed={isSelected}
                          className={`flex min-h-[118px] w-full flex-col items-center justify-center gap-1.5 rounded-[8px] border p-2.5 transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
                            isSelected ? "border-[#2EC5FF] bg-[#2EC5FF]/10" : "border-white/10 bg-white/[0.03] hover:border-white/30"
                          }`}
                        >
                          <PlayerAvatar avatarKey={avatar.key} userId={Number(user.id)} label={avatar.name} size={60} />
                          <span className="max-w-full truncate text-[11px] font-bold text-[#F5F7FA]/85">{avatar.name}</span>
                          {isSelected ? (
                            <span className="rounded-full bg-[#2EC5FF] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#0B0F14]">Equipped</span>
                          ) : (
                            <span className="text-[10px] font-semibold text-[#93A1B3]">Cosmetic · free</span>
                          )}
                        </button>
                      </form>
                    );
                  })}
                </div>
              </section>

              <section className="nz-card p-4 sm:p-5" aria-labelledby="progress-heading">
                <h2 id="progress-heading" className="font-display text-[20px] font-bold italic uppercase text-[#F5F7FA]">Player progress</h2>
                <div className="mt-3 flex items-end justify-between gap-3">
                  <span className="font-display text-[34px] font-extrabold italic leading-none text-[#F5F7FA]">Level {stats.level}</span>
                  <span className="text-xs font-semibold tabular-nums text-[#93A1B3]">
                    {stats.points.toLocaleString()} / {nextLevelPoints.toLocaleString()} XP
                  </span>
                </div>
                <div className="mt-3 h-3.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={`Level ${stats.level} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
                  <div className="h-full rounded-full bg-gradient-to-r from-[#2EC5FF] to-[#D7FF3F]" style={{ width: `${Math.round(progress * 100)}%` }} />
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#93A1B3]">
                    {Math.max(0, nextLevelPoints - stats.points).toLocaleString()} XP to Level {stats.level + 1}
                  </p>
                  <span className="font-data text-sm font-black tabular-nums text-[#2EC5FF]">{Math.round(progress * 100)}%</span>
                </div>
              </section>
            </div>

            <div className="space-y-4">
              <section className="nz-card p-4 sm:p-5" aria-labelledby="ach-preview-heading">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="ach-preview-heading" className="font-display text-[20px] font-bold italic uppercase text-[#F5F7FA]">Achievements</h2>
                  <Link href="/profile?tab=achievements" className="nz-ghost min-h-8 px-2.5 py-1 text-[11px]">View all →</Link>
                </div>
                {earnedOnly.length === 0 ? (
                  <p className="mt-2 text-sm text-[#93A1B3]">No achievements yet — win your first verified match to earn First Victory.</p>
                ) : (
                  <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {earnedOnly.slice(0, 8).map((a) => (
                      <li key={a.id} className="flex flex-col items-center gap-1.5 rounded-[8px] border border-[#F5C542]/30 bg-[#F5C542]/[0.06] px-2 py-3.5 text-center">
                        <span className="text-[#F5C542]"><AchIcon id={a.id} /></span>
                        <span className="text-xs font-bold leading-tight text-[#F5F7FA]">{a.label}</span>
                        <span className="text-[10px] text-[#F5F7FA]/50">
                          {a.earnedAt ? new Date(a.earnedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "Earned"}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="nz-card p-4 sm:p-5" aria-labelledby="fav-heading">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="fav-heading" className="font-display text-[20px] font-bold italic uppercase text-[#F5F7FA]">Favourite games</h2>
                  <Link href="/leaderboard" className="nz-ghost min-h-8 px-2.5 py-1 text-[11px]">Rankings →</Link>
                </div>
                {favourites.length === 0 ? (
                  <p className="mt-2 text-sm text-[#93A1B3]">Play verified matches and your top games will show up here.</p>
                ) : (
                  <ul className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {favourites.map(({ slug, name, row }) => (
                      <li key={slug}>
                        <Link href={`/leaderboard?game=${encodeURIComponent(slug)}`} className="group flex h-full flex-col overflow-hidden rounded-[8px] border border-white/10 bg-white/[0.03] text-center transition-colors hover:border-[#2EC5FF]/60">
                          <img src={`/games/${slug}.jpg`} alt="" className="h-20 w-full object-cover transition-transform group-hover:scale-105" />
                          <span className="px-2 pt-2 text-xs font-bold text-[#F5F7FA]">{name}</span>
                          <span className="px-2 pb-2.5 text-[11px] font-semibold tabular-nums text-[#93A1B3]">{row!.points.toLocaleString()} pts · Lv {row!.level}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="nz-card p-4 sm:p-5" aria-labelledby="activity-heading">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="activity-heading" className="font-display text-[20px] font-bold italic uppercase text-[#F5F7FA]">Recent activity</h2>
                  <Link href="/notifications" className="nz-ghost min-h-8 px-2.5 py-1 text-[11px]">View all →</Link>
                </div>
                {recentActivity.length === 0 ? (
                  <p className="mt-2 text-sm text-[#93A1B3]">Nothing yet — match results and credit movements will appear here.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-white/[0.06]">
                    {recentActivity.map((n) => (
                      <li key={n.id} className="flex items-start gap-2.5 py-2.5">
                        <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#2EC5FF]" />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm text-[#F5F7FA]/85">{String(n.body)}</span>
                          <span className="block text-[11px] tabular-nums text-[#93A1B3]">
                            {new Date(n.created_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </div>

          <section aria-labelledby="my-rankings-heading" className="nz-card p-4 sm:p-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="club-kicker club-kicker--light">Your rankings</p>
                <h2 id="my-rankings-heading" className="mt-2 font-display text-[26px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">Competitive record</h2>
              </div>
              <Link href="/leaderboard" className="nz-ghost min-h-9 text-xs">Full rankings</Link>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
              {[
                ["Global rank", myGlobal ? `#${myGlobal.rank}` : "—"],
                ["Overall level", `Lv ${stats.level}`],
                ["Verified hours", `${stats.hours.toFixed(1)}h`],
                ["Games played", String(stats.gamesPlayed)],
                ["Verified points", stats.points.toLocaleString()],
              ].map(([label, value], i) => (
                <div key={label} className={`rounded-[8px] border border-white/10 bg-white/[0.04] px-3 py-2.5 text-center ${i === 4 ? "col-span-2 sm:col-span-1" : ""}`}>
                  <div className="font-data text-xl font-black tabular-nums text-[#2EC5FF]">{value}</div>
                  <div className="mt-0.5 text-[10px] font-semibold text-[#F5F7FA]/50">{label}</div>
                </div>
              ))}
            </div>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {rankStats.perGame.map(({ slug, name, row }) => (
                <li key={slug}>
                  <Link
                    href={`/leaderboard?game=${encodeURIComponent(slug)}`}
                    className="flex h-full flex-col gap-2.5 rounded-[8px] border border-white/10 bg-white/[0.03] p-3.5 transition-colors hover:border-[#2EC5FF]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
                  >
                    <span className="flex items-center gap-2.5">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] bg-white/[0.06] text-[#2EC5FF]">
                        <GameIcon slug={slug} className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm font-bold text-[#F5F7FA]">{name}</span>
                      {row ? (
                        <span className="shrink-0 rounded-md border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2 py-0.5 font-data text-sm font-bold tabular-nums text-[#2EC5FF]">Lv {row.level}</span>
                      ) : (
                        <span className="shrink-0 text-[11px] font-semibold text-[#F5F7FA]/40">Unranked</span>
                      )}
                    </span>
                    {row ? (
                      <>
                        <span className="flex items-baseline gap-2">
                          <span className="font-data text-[26px] font-black leading-none tabular-nums text-[#F5F7FA]">{row.points.toLocaleString()}</span>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#93A1B3]">points · rank #{row.rank}</span>
                        </span>
                        <span className="grid grid-cols-3 gap-1.5 text-center">
                          {[
                            ["Wins", row.wins],
                            ["Matches", row.matches],
                            ["Win rate", `${row.winRate}%`],
                          ].map(([label, value]) => (
                            <span key={label} className="rounded-[6px] bg-white/[0.04] px-1 py-1.5">
                              <span className="block font-data text-sm font-bold tabular-nums text-[#F5F7FA]">{value}</span>
                              <span className="block text-[9px] font-semibold uppercase tracking-wider text-[#93A1B3]">{label}</span>
                            </span>
                          ))}
                        </span>
                      </>
                    ) : (
                      <span className="text-xs text-[#93A1B3]">No verified matches yet — play one to get ranked.</span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-[#F5F7FA]/45">Earned from finished credit matches only. Practice rooms never affect rankings.</p>
          </section>
        </>
      )}

      {tab === "achievements" && (
        <section className="nz-card p-4 sm:p-5" aria-labelledby="achievements-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="achievements-heading" className="font-display text-[26px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">
              Achievements <span className="text-[#2EC5FF]">{earnedOnly.length}/{achievements.length}</span>
            </h2>
            <span className="text-xs font-semibold text-[#93A1B3]">Earned from verified play only</span>
          </div>
          <div className="mt-4">
            <AchievementGrid achievements={achievements} />
          </div>

        </section>
      )}

      {tab === "inventory" && (
        <section className="nz-card p-4 sm:p-5" aria-labelledby="inventory-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="inventory-heading" className="font-display text-[26px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">Inventory</h2>
            <Link href="/wallet" className="nz-ghost min-h-9 text-xs">Open wallet →</Link>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
            {[
              ["Entry Credits", Number(wallet?.entry_credits ?? 0).toLocaleString(), "For match and tournament entries"],
              ["Pending Credits", Number(wallet?.pending_credits ?? 0).toLocaleString(), "Winnings awaiting confirmation"],
              ["Prize Coins", Number(wallet?.prize_coins ?? 0).toLocaleString(), "Settled rewards"],
              ["Style Points", Number(wallet?.style_points ?? 0).toLocaleString(), "Cosmetic rewards from practice"],
            ].map(([label, value, desc]) => (
              <div key={label} className="rounded-[8px] border border-white/10 bg-white/[0.04] px-4 py-3.5">
                <div className="font-data text-[26px] font-black leading-none tabular-nums text-[#2EC5FF]">{value}</div>
                <div className="mt-1 text-xs font-bold text-[#F5F7FA]">{label}</div>
                <div className="mt-0.5 text-[11px] text-[#93A1B3]">{desc}</div>
              </div>
            ))}
          </div>
          <h3 className="mt-6 font-display text-[20px] font-bold italic uppercase text-[#F5F7FA]">Cosmetics</h3>
          <p className="mt-1 text-xs text-[#93A1B3]">Avatar mascots — purely cosmetic, no gameplay advantages. Tap one to equip it.</p>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {AVATARS.map((avatar) => {
              const isSelected = avatar.key === selected;
              return (
                <form key={avatar.key} action={setAvatarAction}>
                  <input type="hidden" name="avatar_key" value={avatar.key} />
                  <button
                    type="submit"
                    aria-label={isSelected ? `${avatar.name} — equipped` : `Equip ${avatar.name}`}
                    aria-pressed={isSelected}
                    className={`flex min-h-[128px] w-full flex-col items-center justify-center gap-1.5 rounded-[8px] border p-2.5 transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
                      isSelected ? "border-[#2EC5FF] bg-[#2EC5FF]/10" : "border-white/10 bg-white/[0.03] hover:border-white/30"
                    }`}
                  >
                    <PlayerAvatar avatarKey={avatar.key} userId={Number(user.id)} label={avatar.name} size={60} />
                    <span className="max-w-full truncate text-[11px] font-bold text-[#F5F7FA]/85">{avatar.name}</span>
                    {isSelected ? (
                      <span className="rounded-full bg-[#2EC5FF] px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-[#0B0F14]">Equipped</span>
                    ) : (
                      <span className="text-[10px] font-semibold text-[#93A1B3]">Tap to equip</span>
                    )}
                  </button>
                </form>
              );
            })}
          </div>

          <h3 className="mt-6 text-sm font-bold text-[#F5F7FA]">Latest transactions</h3>
          {ledger.length === 0 ? (
            <p className="mt-2 text-sm text-[#93A1B3]">No credit movements yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-white/[0.06]">
              {ledger.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold capitalize text-[#F5F7FA]">{String(e.type).replace(/_/g, " ")}</span>
                    <span className="block text-[11px] tabular-nums text-[#93A1B3]">{new Date(e.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  </span>
                  <span className={`font-data text-base font-bold tabular-nums ${e.direction === "credit" ? "text-[#2EC5FF]" : "text-[#93A1B3]"}`}>
                    {e.direction === "credit" ? "+" : "−"}{Number(e.amount).toLocaleString()} cr
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "history" && (
        <section className="nz-card p-4 sm:p-5" aria-labelledby="history-heading">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="history-heading" className="font-display text-[26px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">Match history</h2>
            <Link href="/games" className="club-matchpoint min-h-9 px-3.5 text-xs uppercase">Find a match</Link>
          </div>
          {history.length === 0 ? (
            <p className="mt-3 text-sm text-[#93A1B3]">No finished verified matches yet. Your results will land here.</p>
          ) : (
            <ul className="mt-3 divide-y divide-white/[0.06]">
              {history.map((m) => (
                <li key={m.roomId} className="flex flex-wrap items-center gap-3 py-3">
                  <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-[8px] font-data text-base font-black ${m.outcome === "W" ? "bg-[#2EC5FF] text-[#0B0F14]" : m.outcome === "L" ? "bg-rose-500/15 text-rose-300" : "bg-white/10 text-[#93A1B3]"}`}>
                    {m.outcome}
                  </span>
                  <span className="min-w-[170px] flex-1">
                    <span className="block truncate text-sm font-bold text-[#F5F7FA]">{m.gameName}</span>
                    <span className="block text-xs text-[#93A1B3]">
                      {m.opponentName ? `vs ${m.opponentName}` : "—"}
                      {m.finishedAt ? ` · ${new Date(m.finishedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}` : ""}
                    </span>
                  </span>
                  <span className="text-xs tabular-nums text-[#93A1B3]">{m.entryFee > 0 ? `${m.entryFee} cr entry` : "Free entry"}</span>
                  <span className="font-data text-base font-bold tabular-nums text-[#2EC5FF]">+{m.pointsEarned} pts</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {tab === "friends" && (
        <div className="grid gap-4 lg:grid-cols-2">
          {[
            ["Following", followingList, `You follow ${followingList.length} player${followingList.length === 1 ? "" : "s"}`],
            ["Followers", followersList, `${followersList.length} player${followersList.length === 1 ? "" : "s"} follow you`],
          ].map(([title, list, hint]) => (
            <section key={title as string} className="nz-card p-4 sm:p-5" aria-label={title as string}>
              <h2 className="font-display text-[22px] font-bold italic uppercase text-[#F5F7FA]">{title as string}</h2>
              <p className="mt-1 text-xs text-[#93A1B3]">{hint as string}</p>
              {(list as typeof followingList).length === 0 ? (
                <p className="mt-4 text-sm text-[#93A1B3]">Nobody here yet — open a player profile from the leaderboard and tap Follow.</p>
              ) : (
                <ul className="mt-3 divide-y divide-white/[0.06]">
                  {(list as typeof followingList).map((p) => (
                    <li key={p.userId}>
                      <Link href={`/players/${encodeURIComponent(p.username)}`} className="flex items-center gap-3 py-2.5 transition-colors hover:bg-white/[0.04]">
                        <PlayerAvatar avatarKey={p.avatarKey} userId={p.userId} label={`${p.name} avatar`} size={38} className="shrink-0 border border-white/15" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold text-[#F5F7FA]">{p.name}</span>
                          <span className="block text-xs text-[#93A1B3]">@{p.username}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Edit profile */}
      <section aria-labelledby="danger-heading" className="rounded-[8px] border border-rose-400/40 bg-rose-500/[0.04] p-4 sm:p-5">
        <p className="text-[11px] font-bold uppercase tracking-wider text-rose-300">Danger zone</p>
        <h2 id="danger-heading" className="mt-1.5 font-display text-[26px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">
          Delete account
        </h2>
        <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#F5F7FA]/65">
          Permanently wipes your NUZEK account — profile, wallets, match history, rankings and
          tournament entries — from the platform database. Opponents in rooms you host are refunded
          first. This cannot be undone.
        </p>
        {Number(fresh?.is_admin) === 1 || Number(user.is_admin) === 1 ? (
          <p className="mt-3 text-sm font-semibold text-rose-200">Platform owner accounts cannot be deleted from here.</p>
        ) : (
          <form action={deleteAccountAction} className="mt-4 grid max-w-xl gap-2.5">
            {!isGuestAccount && (
              <input required name="password" type="password" placeholder="Confirm your password" autoComplete="current-password" className="club-field" />
            )}
            <label className="flex items-start gap-2.5 text-sm text-[#F5F7FA]/75">
              <input required type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[#FF5C5C]" />
              <span>I understand my account and data will be permanently deleted.</span>
            </label>
            <button type="submit" className="min-h-11 w-fit rounded-[8px] border border-rose-400/60 bg-rose-500/15 px-5 text-sm font-bold text-rose-200 transition-all hover:bg-rose-500/25 active:translate-y-px">
              Delete my account permanently
            </button>
          </form>
        )}
      </section>
    </div>
  );
}
