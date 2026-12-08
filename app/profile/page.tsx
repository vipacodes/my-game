import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { AVATARS, avatarKeyForUser } from "@/lib/avatars";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { GameIcon } from "@/components/GameIcon";
import { getPlayerStats } from "@/lib/leaderboard";
import { badgesFor } from "@/lib/leaderboardMath";
import { setAvatarAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+choose+an+avatar");
  const params = await searchParams;
  const selected = avatarKeyForUser(user.avatar_key, user.id);
  const selectedAvatar = AVATARS.find((avatar) => avatar.key === selected)!;
  const displayName = String(user.display_name ?? user.username ?? "Player");
  const rankStats = await getPlayerStats(Number(user.id));
  const myGlobal = rankStats.global;
  const myBadges = badgesFor({
    wins: myGlobal?.wins ?? 0,
    matches: myGlobal?.matches ?? 0,
    gamesPlayed: myGlobal?.gamesPlayed ?? 0,
    level: myGlobal?.level ?? 1,
  });

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="club-panel club-enter overflow-hidden p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-4 sm:gap-5">
          <PlayerAvatar
            avatarKey={selected}
            userId={Number(user.id)}
            label={`${selectedAvatar.name} avatar`}
            size={88}
            className="border-2 border-[#D7FF3F] shadow-[0_0_0_4px_rgba(201,240,75,0.14),0_10px_28px_rgba(0,0,0,.4)]"
          />
          <div className="min-w-0 flex-1">
            <p className="club-kicker club-kicker--light">Player profile</p>
            <h1 className="mt-2 truncate font-display text-[36px] leading-none text-[#f7f4e9] sm:text-[44px]">{displayName}</h1>
            <p className="mt-1.5 text-sm text-[#f7f4e9]/60">
              @{user.username} Â· Your mascot: <span className="font-bold text-[#D7FF3F]">{selectedAvatar.name}</span>
            </p>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#f7f4e9]/70">
              Choose a mascot for your player card. It appears beside your name in lobbies, rosters, chat and tournament line-ups.
            </p>
          </div>
          <Link href="/" className="rounded-lg border border-white/20 px-3.5 py-2 text-xs font-bold text-[#f7f4e9]/80 transition hover:border-white/35 hover:bg-white/5">
            Back to arena
          </Link>
        </div>
      </section>

      <section aria-labelledby="my-rankings-heading" className="nz-card p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="club-kicker club-kicker--light">Your rankings</p>
            <h2 id="my-rankings-heading" className="mt-2 font-display text-[28px] leading-none text-[#f7f4e9] sm:text-[32px]">
              Competitive record
            </h2>
          </div>
          <Link href="/leaderboard" className="nz-ghost text-xs">
            Full rankings
          </Link>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            ["Global rank", myGlobal ? `#${myGlobal.rank}` : "â€”"],
            ["Overall level", myGlobal ? `Lv ${myGlobal.level}` : "Lv 1"],
            ["Verified hours", myGlobal ? `${myGlobal.hours.toFixed(1)}h` : "0.0h"],
            ["Games played", myGlobal ? String(myGlobal.gamesPlayed) : "0"],
            ["Verified points", myGlobal ? myGlobal.points.toLocaleString() : "0"],
          ].map(([label, value]) => (
            <div key={label} className="rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2.5 text-center">
              <div className="font-data text-xl font-black tabular-nums text-[#D7FF3F]">{value}</div>
              <div className="mt-0.5 text-[10px] font-semibold text-[#f7f4e9]/50">{label}</div>
            </div>
          ))}
        </div>

        {myBadges.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Your achievements">
            {myBadges.map((b) => (
              <span key={b} className="rounded-full border border-[#D7FF3F]/50 bg-[#D7FF3F]/10 px-2.5 py-1 text-[11px] font-bold text-[#D7FF3F]">
                {b}
              </span>
            ))}
          </div>
        )}

        <ul className="mt-4 divide-y divide-white/[0.06] rounded-lg border border-white/10">
          {rankStats.perGame.map(({ slug, name, row }) => (
            <li key={slug}>
              <Link
                href={`/leaderboard?game=${encodeURIComponent(slug)}`}
                className="flex items-center gap-3 px-3.5 py-2.5 transition-colors hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#D7FF3F]"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-[#D7FF3F]">
                  <GameIcon slug={slug} className="h-4.5 w-4.5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-[#f7f4e9]">{name}</span>
                  <span className="block text-xs tabular-nums text-[#f7f4e9]/50">
                    {row ? `${row.points.toLocaleString()} pts Â· ${row.wins}W / ${row.matches}M` : "No verified matches yet"}
                  </span>
                </span>
                {row ? (
                  <span className="shrink-0 text-right">
                    <span className="rounded-md border border-[#D7FF3F]/40 bg-[#D7FF3F]/10 px-2 py-0.5 font-data text-sm font-bold tabular-nums text-[#D7FF3F]">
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
        <p className="mt-3 text-xs text-[#f7f4e9]/45">
          Earned from finished credit matches only. Practice rooms never affect rankings.
        </p>
      </section>

      {params.saved && (
        <div role="status" className="rounded-xl border border-[#D7FF3F]/40 bg-[#D7FF3F]/10 px-4 py-3 text-sm font-semibold text-[#D7FF3F]">
          Avatar saved â€” you&apos;ll see it across the arena.
        </div>
      )}
      {params.error && (
        <div role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{String(params.error)}</div>
      )}

      <section aria-labelledby="avatar-picker-heading">
        <div className="club-rule mb-4 flex flex-wrap items-end justify-between gap-3 pt-5">
          <div>
            <p className="club-kicker">Pick your look</p>
            <h2 id="avatar-picker-heading" className="mt-2 font-display text-[30px] leading-none text-[#F5F7FA] sm:text-[36px]">Choose a mascot</h2>
          </div>
          <span className="rounded-full border border-white/10 bg-[#121821] px-3 py-1.5 text-xs font-bold text-[#D7FF3F]">{AVATARS.length} avatars Â· change anytime</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {AVATARS.map((avatar) => {
            const isSelected = avatar.key === selected;
            return (
              <form key={avatar.key} action={setAvatarAction}>
                <input type="hidden" name="avatar_key" value={avatar.key} />
                <button
                  type="submit"
                  aria-label={isSelected ? `${avatar.name} â€” selected` : `Choose ${avatar.name}`}
                  aria-pressed={isSelected}
                  className={`group relative flex min-h-[180px] w-full flex-col items-center justify-center overflow-hidden rounded-xl border p-4 text-center transition duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D7FF3F] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B0F14] ${
                    isSelected
                      ? "border-[#10382b] bg-white/[0.06] shadow-[0_0_0_2px_rgba(16,56,43,0.12)]"
                      : "border-white/10 bg-[#121821] hover:border-white/20"
                  }`}
                >
                  <span className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-white/70 to-transparent" />
                  <PlayerAvatar avatarKey={avatar.key} userId={Number(user.id)} label={avatar.name} size={84} className={`relative z-10 border-2 ${isSelected ? "border-[#10382b]" : "border-white group-hover:ring-2 group-hover:ring-[#d6cfbe]"}`} />
                  <span className="relative z-10 mt-3 font-display text-[19px] leading-none text-[#F5F7FA]">{avatar.name}</span>
                  <span className="relative z-10 mt-1 text-[11px] text-[#93A1B3]">{avatar.title}</span>
                  <span className={`relative z-10 mt-3 rounded-full px-3 py-1 text-[10px] font-bold ${isSelected ? "bg-[#10382b] text-[#D7FF3F]" : "bg-[#121821] text-[#93A1B3] group-hover:bg-white/[0.06]"}`}>
                    {isSelected ? "Current avatar" : "Choose mascot"}
                  </span>
                </button>
              </form>
            );
          })}
        </div>
      </section>
    </div>
  );
}
