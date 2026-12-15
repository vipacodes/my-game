import Link from "next/link";
import { all, get } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { GAME_LIST } from "@/lib/games";
import { listOpenRooms, roomPlayers } from "@/lib/gameRuntime";
import { getActiveSlides } from "@/lib/slides";
import { getPlatformAd } from "@/lib/ads";
import { getGlobalLeaderboard } from "@/lib/leaderboard";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { avatarKeyForUser } from "@/lib/avatars";
import { DashboardSections, type TourRow } from "@/components/dashboard/DashboardSections";
import { Countdown } from "@/components/dashboard/Countdown";
import { DashboardGameCard } from "@/components/dashboard/DashboardGameCard";
import { BannerCarousel, type Slide } from "@/components/BannerCarousel";
import { Movement, Podium } from "@/components/leaderboard/LeaderboardBoard";
import { createPracticeAction } from "./actions";
import { GAMES_PAUSED_MESSAGE, gameAvailability, getSettings, gamesPaused } from "@/lib/settings";

export const dynamic = "force-dynamic";

const GAME_ART: Record<string, string> = {
  chess: "/games/chess.jpg",
  match3: "/games/match3.jpg",
  quiz: "/games/quiz.jpg",
  pool: "/games/pool.jpg",
  penalty: "/games/penalty.jpg",
  wordfrenzy: "/games/wordfrenzy.jpg",
};

const GAME_META: Record<string, { accent: string; scale: string; tag: string }> = {
  chess: { accent: "bg-[#9B6C3D]", scale: "scale-[1.10]", tag: "Strategy" },
  match3: { accent: "bg-[#7054C9]", scale: "scale-[1.04]", tag: "Puzzle" },
  quiz: { accent: "bg-[#247AA5]", scale: "scale-[1.12]", tag: "Trivia" },
  pool: { accent: "bg-[#27836C]", scale: "scale-[1.10]", tag: "Billiards" },
  penalty: { accent: "bg-[#BE543E]", scale: "scale-[1.18]", tag: "Sports" },
  wordfrenzy: { accent: "bg-[#5B4BC4]", scale: "scale-[1.02]", tag: "Word" },
};

const GAME_TAGLINE: Record<string, string> = {
  chess: "Outthink. Outplay. Win.",
  match3: "Match. Score. Climb.",
  quiz: "Know more. Score more.",
  pool: "Pot. Position. Win.",
  penalty: "Take the shot. Beat the keeper.",
  wordfrenzy: "Form words. Score high. Win!",
};

const GAME_NAME: Record<string, string> = Object.fromEntries(GAME_LIST.map((g) => [g.slug, g.name]));

function fmtDateTime(x: any): string {
  if (x === null || x === undefined || x === "") return "Schedule to be confirmed";
  const d = new Date(x);
  if (Number.isNaN(d.getTime())) return "Schedule to be confirmed";
  return `${d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" })} · ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const openGameSlug = typeof params.play === "string" ? params.play : "";
  const user = await currentUser();
  const settings = await getSettings();
  const paused = gamesPaused(settings);

  const finishedRooms = Number((await get<any>("SELECT COUNT(*) c FROM game_rooms WHERE state='finished' AND is_practice=0"))?.c ?? 0);
  const toursHeld = Number(
    (await get<any>("SELECT COUNT(*) c FROM tournaments WHERE state IN ('finished','completed')"))?.c ?? 0
  );

  // Tournament discovery categories (real rows only).
  const tourSelect = `SELECT t.id, t.title, t.state, t.entry_fee, t.capacity, t.min_players, t.starts_at, t.reg_deadline,
        g.slug, g.name AS game_name,
        (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id=t.id) AS regs
     FROM tournaments t JOIN games g ON g.id=t.game_id`;
  const fetchTours = async (where: string, limit = 6): Promise<any[]> =>
    (await all(
      `${tourSelect} WHERE ${where} ORDER BY t.starts_at ASC NULLS LAST, t.id DESC LIMIT ${limit}`
    )) as any[];

  const [openT, liveT, upcomingT, completedT] = await Promise.all([
    fetchTours(`t.state IN ('registration_open','gathering_players','ready')`),
    fetchTours(`t.state IN ('in_progress','awaiting_results')`),
    fetchTours(`t.state IN ('registration_open','gathering_players','ready') AND t.starts_at > now()`),
    fetchTours(`t.state IN ('finished','completed')`),
  ]);

  const allTourRows = [...openT, ...liveT, ...upcomingT, ...completedT];
  const avatarsByTour = new Map<number, { userId: number; name: string; avatarKey: string }[]>();
  if (allTourRows.length) {
    const ids = [...new Set(allTourRows.map((t) => Number(t.id)))];
    const regs = (await all(
      `SELECT r.tournament_id, u.id AS user_id, u.display_name, u.username, u.avatar_key
       FROM registrations r JOIN users u ON u.id=r.user_id
       WHERE r.tournament_id = ANY($1::bigint[]) AND r.status='registered'
       ORDER BY r.joined_at ASC`,
      [ids]
    )) as any[];
    for (const r of regs) {
      const k = Number(r.tournament_id);
      if (!avatarsByTour.has(k)) avatarsByTour.set(k, []);
      avatarsByTour.get(k)!.push({
        userId: Number(r.user_id),
        name: String(r.display_name ?? r.username ?? "Player"),
        avatarKey: avatarKeyForUser(r.avatar_key, r.user_id),
      });
    }
  }

  const toTourRow = (t: any): TourRow => ({
    id: Number(t.id),
    title: String(t.title),
    game: String(t.slug),
    game_name: String(t.game_name),
    entry_fee: Number(t.entry_fee),
    capacity: Number(t.capacity),
    starts_at: t.starts_at ?? t.reg_deadline ?? null,
    regs: Number(avatarsByTour.get(Number(t.id))?.length ?? t.regs ?? 0),
    avatars: avatarsByTour.get(Number(t.id)) ?? [],
    art: GAME_ART[String(t.slug)] ?? "/games/chess.jpg",
  });

  const openRows = openT.map(toTourRow);
  const tourCats = {
    live: liveT.map(toTourRow),
    upcoming: upcomingT.map(toTourRow),
    open: openRows,
    completed: completedT.map(toTourRow),
  };

  // Featured tournament: soonest open/upcoming event with a seat to claim.
  const featured =
    [...tourCats.upcoming, ...tourCats.open]
      .sort((a, b) => {
        const ta = a.starts_at ? new Date(a.starts_at).getTime() : Number.POSITIVE_INFINITY;
        const tb = b.starts_at ? new Date(b.starts_at).getTime() : Number.POSITIVE_INFINITY;
        return ta - tb;
      })
      .find((t) => t.regs < t.capacity) ?? null;

  const openRooms = (await listOpenRooms({ state: "lobby" })).filter((r) => Number(r.entry_fee ?? 0) > 0);
  const openRoomCountByGame = new Map<string, number>();
  const entryRangeByGame = new Map<string, string>();
  for (const room of openRooms) {
    const slug = String(room.game);
    openRoomCountByGame.set(slug, (openRoomCountByGame.get(slug) ?? 0) + 1);
  }
  for (const g of GAME_LIST) {
    const fees = (openRooms as any[]).filter((r) => String(r.game) === g.slug).map((r) => Number(r.entry_fee ?? 0));
    if (fees.length === 0) continue;
    const min = Math.min(...fees);
    const max = Math.max(...fees);
    entryRangeByGame.set(g.slug, max === 0 ? "Free entry" : min === max ? `${min} cr` : `${min}–${max} cr`);
  }
  const lobbyRows = await Promise.all(
    (openRooms as any[]).slice(0, 6).map(async (r) => ({
      id: Number(r.id),
      title: String(r.title),
      game: String(r.game),
      game_name: GAME_NAME[String(r.game)] ?? String(r.game),
      entry_fee: Number(r.entry_fee),
      players: (await roomPlayers(Number(r.id))).length,
      max_players: Number(r.max_players ?? 2),
    }))
  );

  const platformAd = await getPlatformAd();

  const { rows: globalTop } = await getGlobalLeaderboard("all");

  const playerName = String(user?.display_name ?? user?.username ?? "Player");

  // Admin-managed slides first, then live tournament spotlights (real rows),
  // then the always-free practice promo if an admin slide doesn't cover it.
  const dbSlides = await getActiveSlides();
  const tourSlides: Slide[] = openRows.map((t) => ({
    key: `tournament-${t.id}`,
    eyebrow: `Tournament spotlight · ${fmtDateTime(t.starts_at)}`,
    title: t.title,
    sub: `${t.game_name} · ${t.regs} of ${t.capacity} places filled · ${t.entry_fee === 0 ? "free entry" : `${t.entry_fee} credits to enter`}`,
    ctaHref: `/tournaments/${t.id}`,
    ctaLabel: "View tournament",
    img: t.art,
    tone: "amber",
    countdownTo: t.starts_at,
    countdownLabel: "Starts in",
  }));
  const practicePromo: Slide = {
    key: "free-practice-promo",
    eyebrow: "Members highlight · no entry fee",
    title: "Warm up before you put credits in play",
    sub: "Signed-in players practise every open game against the house bot — no credits at stake.",
    ctaHref: "/practice",
    ctaLabel: "Start practice",
    img: GAME_ART.match3,
    tone: "emerald",
  };
  const carouselSlides: Slide[] = [
    ...dbSlides.map((s): Slide => ({
      key: `slide-${s.id}`,
      eyebrow: s.eyebrow,
      title: s.title,
      sub: s.sub,
      ctaHref: s.ctaHref || undefined,
      ctaLabel: s.ctaLabel || undefined,
      img: s.imageUrl || undefined,
      tone: s.tone,
      countdownTo: s.endsAt,
      countdownLabel: s.endsAt ? "Ends in" : undefined,
    })),
    ...tourSlides,
    ...(dbSlides.some((s) => s.ctaHref === "/practice") || settings["practice.enabled"] === "0" || paused ? [] : [practicePromo]),
  ];

  const heroBanner = (
    <>
      <section className="nz-panel relative isolate overflow-hidden">
        <BannerCarousel slides={carouselSlides} />
        <div className="grid grid-cols-2 gap-2 border-t border-white/15 px-4 py-4 sm:gap-6 sm:px-6">
          <div>
            <span className="block font-data text-[30px] font-bold leading-none tabular-nums text-[#f7f4e9] sm:text-[38px]">{finishedRooms.toLocaleString()}</span>
            <span className="mt-1.5 block text-[10px] text-[#f7f4e9]/55 sm:text-xs">Matches played</span>
          </div>
          <div>
            <span className="block font-data text-[30px] font-bold leading-none tabular-nums text-[#f7f4e9] sm:text-[38px]">{toursHeld.toLocaleString()}</span>
            <span className="mt-1.5 block text-[10px] text-[#f7f4e9]/55 sm:text-xs">Events completed</span>
          </div>
        </div>
      </section>
      {paused && (
        <div role="status" className="rounded-[8px] border border-amber-300/35 bg-amber-300/10 px-4 py-3 text-sm font-semibold text-amber-100">
          {GAMES_PAUSED_MESSAGE}
        </div>
      )}
    </>
  );

  const featuredBanner = featured ? (
    <section aria-labelledby="featured-heading" className="nz-card group grid overflow-hidden md:grid-cols-[300px_minmax(0,1fr)]">
      <div className="relative min-h-[170px] overflow-hidden bg-[#18212C] md:min-h-full">
        <img src={featured.art} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F14]/90 via-[#0B0F14]/10 to-transparent" />
        <div className="absolute left-3 top-3"><Countdown target={featured.starts_at} /></div>
        <div className="absolute bottom-3 left-4 text-xs font-black uppercase tracking-wider text-[#2EC5FF]">{featured.game_name}</div>
      </div>
      <div className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="club-kicker club-kicker--light">Featured tournament</p>
          <span className="text-[11px] font-semibold text-[#f7f4e9]/50">{fmtDateTime(featured.starts_at)}</span>
        </div>
        <h2 id="featured-heading" className="mt-2 font-display text-[30px] leading-[1.05] text-[#f7f4e9] sm:text-[36px]">
          {featured.title}
        </h2>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-2.5">
            <div className="font-data text-[17px] font-bold tabular-nums text-[#f7f4e9]">
              {featured.entry_fee === 0 ? "Free" : `${featured.entry_fee} cr`}
            </div>
            <div className="mt-0.5 text-[11px] text-[#f7f4e9]/50">Entry fee</div>
          </div>
          <div className="rounded-lg border border-[#2EC5FF]/30 bg-[#2EC5FF]/10 px-2 py-2.5">
            <div className="font-data text-[17px] font-bold tabular-nums text-[#2EC5FF]">
              {featured.entry_fee === 0 ? "—" : Math.floor(featured.entry_fee * featured.regs * 0.8).toLocaleString()}
            </div>
            <div className="mt-0.5 text-[11px] text-[#2EC5FF]/70">Pool so far</div>
          </div>
          <div className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-2.5">
            <div className="font-data text-[17px] font-bold tabular-nums text-[#f7f4e9]">
              {featured.regs}/{featured.capacity}
            </div>
            <div className="mt-0.5 text-[11px] text-[#f7f4e9]/50">Players</div>
          </div>
        </div>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={`${featured.regs} of ${featured.capacity} places filled`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round((featured.regs / Math.max(1, featured.capacity)) * 100))}>
          <div className="h-full rounded-full bg-[#2EC5FF]" style={{ width: `${Math.min(100, Math.round((featured.regs / Math.max(1, featured.capacity)) * 100))}%` }} />
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {featured.avatars.length > 0 ? (
            <span className="flex items-center gap-2 text-xs text-[#f7f4e9]/60">
              <span className="flex -space-x-2">
                {featured.avatars.slice(0, 4).map((p) => (
                  <PlayerAvatar key={p.userId} avatarKey={p.avatarKey} userId={p.userId} label={`${p.name} avatar`} size={26} className="border-2 border-[#151a17]" />
                ))}
              </span>
              {featured.regs} registered
            </span>
          ) : (
            <span className="text-xs text-[#f7f4e9]/50">Be the first to claim a seat</span>
          )}
          <Link href={`/tournaments/${featured.id}`} className="club-matchpoint min-h-11 px-5 text-sm">
            Join tournament
          </Link>
        </div>
      </div>
    </section>
  ) : undefined;

  const allGamesGrid = (
    <section id="games" aria-labelledby="games-heading">
      <div className="nz-rule mb-5 flex flex-wrap items-end justify-between gap-3 pt-5">
        <div>
          <p className="club-kicker club-kicker--light">Games</p>
          <h2 id="games-heading" className="mt-2 font-display text-[34px] font-extrabold italic uppercase leading-none text-[#F5F7FA] sm:text-[42px]">Play now</h2>
          <p className="mt-2 text-sm text-[#F5F7FA]/60">Host a paid room, join a lobby, or warm up against the house bot.</p>
        </div>
        <Link href="/games" className="nz-ghost">
          All game rooms
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {GAME_LIST.map((g) => {
          const tile = GAME_META[g.slug] ?? { accent: "bg-[#18212C]", scale: "scale-105", tag: "Head-to-head" };
          const availability = gameAvailability(settings, g);
          const selected = openGameSlug === g.slug && availability.playable;
          return (
            <DashboardGameCard
              key={`${g.slug}-${selected ? "selected" : "idle"}`}
              game={g.slug}
              name={g.name}
              image={GAME_ART[g.slug] ?? GAME_ART.chess}
              accent={tile.accent}
              scale={tile.scale}
              tag={tile.tag}
              openRooms={openRoomCountByGame.get(g.slug) ?? 0}
              tagline={GAME_TAGLINE[g.slug]}
              entryRange={entryRangeByGame.get(g.slug) ?? null}
              practiceAction={createPracticeAction}
              initialOpen={selected && !!user}
              signedIn={!!user}
              unavailable={availability.message}
              unavailableLabel={availability.paused ? "Paused" : "Coming soon"}
            />
          );
        })}
      </div>
    </section>
  );

  const displayName = playerName;
  const topGlobal = globalTop.slice(0, 5);

  return (
    <div className="-mx-4 -mt-6 bg-[#0b0e0c] px-4 py-8 sm:-mx-6 sm:px-6 lg:-mt-10">
      <div className="mx-auto max-w-[1440px] space-y-8 sm:space-y-10">
        <section className="club-enter flex flex-col gap-4 border-b border-white/10 pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            {user && (
              <PlayerAvatar
                avatarKey={user.avatar_key}
                userId={Number(user.id)}
                label={`${displayName} avatar`}
                size={52}
                className="border border-white/25"
              />
            )}
            <div className="min-w-0">
              <p className="club-kicker club-kicker--light">The circuit</p>
              <h1 className="mt-2 truncate font-display text-[32px] leading-[0.98] text-[#f7f4e9] sm:text-[42px]">
                {user ? `Good to see you, ${displayName}` : settings["landing.guest_title"]}
              </h1>
            </div>
          </div>
          {!user && (
            <Link href="/login" className="club-matchpoint self-start px-4 py-2.5 text-sm sm:self-auto">
              Create free account
            </Link>
          )}
        </section>

        {!user && (
          <section aria-labelledby="join-heading" className="nz-card overflow-hidden">
            <div className="border-b border-white/10 px-4 py-4 sm:px-6">
              <p className="club-kicker club-kicker--light">{settings["landing.how_kicker"]}</p>
              <h2 id="join-heading" className="mt-2 font-display text-[28px] font-extrabold italic uppercase leading-none text-[#F5F7FA] sm:text-[32px]">
                {settings["landing.how_title"]}
              </h2>
              <p className="mt-1.5 text-sm text-[#F5F7FA]/60">
                {settings["landing.how_sub"]}
              </p>
            </div>
            <ol className="grid gap-4 p-4 sm:grid-cols-3 sm:p-6">
              {[
                [settings["landing.step1_title"], settings["landing.step1_body"]],
                [settings["landing.step2_title"], settings["landing.step2_body"]],
                [settings["landing.step3_title"], settings["landing.step3_body"]],
              ].map(([title, body], i) => (
                <li key={title} className="flex gap-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#2EC5FF] font-data text-sm font-black text-[#04222e]" aria-hidden>
                    {i + 1}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-sm font-bold text-[#F5F7FA]">{title}</span>
                    <span className="mt-1 block text-xs leading-relaxed text-[#F5F7FA]/60">{body}</span>
                  </span>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap gap-2 border-t border-white/10 px-4 py-4 sm:px-6">
              <Link href="/login" className="club-matchpoint min-h-11 px-5 text-sm">
                Create free account
              </Link>
              <Link href="/login" className="nz-ghost min-h-11 px-4 text-sm">
                I already have an account
              </Link>
            </div>
          </section>
        )}

        {params.deleted && (
          <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-semibold text-[#2EC5FF]">
            Your account has been permanently deleted. You are browsing signed-out — create a new account any time.
          </div>
        )}

        {/* Paid advertisement slot (admin-managed; house placeholder until sold) */}
        <section
          aria-label="Advertisement"
          className="nz-card relative flex flex-wrap items-center gap-3 overflow-hidden px-4 py-3.5 sm:px-5"
        >
          <span className="rounded-[4px] border border-white/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-[0.18em] text-[#F5F7FA]/50">
            Ad
          </span>
          {platformAd ? (
            <>
              {platformAd.imageUrl && (
                <img src={platformAd.imageUrl} alt="" className="h-10 w-16 shrink-0 rounded-[6px] object-cover" />
              )}
              <span className="min-w-[200px] flex-1">
                <span className="block font-display text-[20px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">{platformAd.title}</span>
                {platformAd.body && <span className="mt-1 block text-sm text-[#F5F7FA]/65">{platformAd.body}</span>}
              </span>
              {platformAd.ctaLabel && platformAd.ctaHref && (
                <a
                  href={platformAd.ctaHref}
                  {...(platformAd.ctaHref.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                  className="club-matchpoint min-h-10 shrink-0 px-4 text-xs uppercase"
                >
                  {platformAd.ctaLabel}
                </a>
              )}
            </>
          ) : (
            <>
              <span className="min-w-[200px] flex-1">
                <span className="block font-display text-[20px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">
                  Your brand here
                </span>
                <span className="mt-1 block text-sm text-[#F5F7FA]/65">Paid advertising space on NUZEK — reach competitive players every day.</span>
              </span>
              <a href="mailto:ads@nuzek.games?subject=NUZEK%20advertising%20space" className="nz-ghost min-h-10 shrink-0 text-xs uppercase">
                Book this space
              </a>
            </>
          )}
        </section>

        <DashboardSections
          tours={openRows}
          rooms={lobbyRows}
          heroSlot={heroBanner}
          featuredSlot={featuredBanner}
          gamesSlot={allGamesGrid}
          tourCats={tourCats}
        />

        <section aria-labelledby="leaderboard-heading">
          <div className="nz-rule mb-4 flex flex-wrap items-end justify-between gap-3 pt-5">
            <div>
              <p className="club-kicker club-kicker--light">Global rankings</p>
              <h2 id="leaderboard-heading" className="mt-2 font-display text-[34px] leading-none text-[#f7f4e9] sm:text-[42px]">
                Leaderboard
              </h2>
              <p className="mt-2 text-sm text-[#f7f4e9]/60">Earned from verified matches only — wins, level and hours you can audit.</p>
            </div>
            <Link href="/leaderboard" className="nz-ghost">
              Full rankings
            </Link>
          </div>

          {topGlobal.length > 0 ? (
            <div className="space-y-3">
              <Podium
                top3={topGlobal.slice(0, 3).map((r) => ({
                  username: r.username,
                  name: r.name,
                  avatarKey: r.avatarKey,
                  userId: r.userId,
                  points: r.points,
                  sub: `Level ${r.level} · ${r.hours.toFixed(1)}h`,
                }))}
              />
              <div className="nz-card overflow-hidden">
                <ul className="divide-y divide-white/[0.06]">
                  {topGlobal.map((r, i) => (
                    <li key={r.userId}>
                      <Link
                        href={`/players/${encodeURIComponent(r.username)}`}
                        className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2EC5FF]"
                      >
                        <span className="w-8 shrink-0 font-data text-lg font-black tabular-nums text-[#f7f4e9]/60">{i + 1}</span>
                        <PlayerAvatar avatarKey={r.avatarKey} userId={r.userId} label={`${r.name} avatar`} size={34} className="shrink-0 border border-white/15" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-bold text-[#f7f4e9]">{r.name}</span>
                          <span className="block text-[11px] tabular-nums text-[#f7f4e9]/50">@{r.username}</span>
                        </span>
                        <span className="hidden rounded-md border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2 py-0.5 font-data text-sm font-bold tabular-nums text-[#2EC5FF] sm:inline-block">Lv {r.level}</span>
                        <span className="font-data text-base font-bold tabular-nums text-[#f7f4e9]">{r.points.toLocaleString()} pts</span>
                        <span className="w-12 shrink-0 text-right">
                          <Movement movement={r.movement} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="nz-card px-5 py-8 text-center">
              <p className="font-display text-[22px] text-[#f7f4e9]">Rankings open with your first verified match</p>
              <p className="mx-auto mt-2 max-w-md text-sm text-[#f7f4e9]/60">
                Every finished credit match earns points toward the global board. Practice never counts — real rivals do.
              </p>
              <Link href="/games" className="club-matchpoint mt-4 min-h-11 px-4 text-sm">
                Find a match
              </Link>
            </div>
          )}
        </section>

        {user && (
        <section>
          <div className="nz-panel p-4 sm:p-5">
            <div className="border-b border-white/15 pb-3">
              <p className="club-kicker club-kicker--light">Quick match</p>
              <h2 className="mt-2 font-display text-[28px] font-extrabold italic uppercase leading-none text-[#F5F7FA] sm:text-[32px]">{settings["landing.host_heading"]}</h2>
              <p className="mt-1.5 text-xs text-[#f7f4e9]/55">{settings["landing.host_blurb"]}</p>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
              {GAME_LIST.filter((g) => gameAvailability(settings, g).playable).map((g) => (
                <Link key={g.slug} href={`/games?host=${encodeURIComponent(g.slug)}#host`} className="group flex items-center gap-3 rounded-lg border border-white/12 bg-white/5 p-3 transition-colors hover:border-[#2EC5FF]/60 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]">
                  <span className="h-12 w-12 shrink-0 overflow-hidden rounded-md bg-[#0B0F14]">
                    <img src={GAME_ART[g.slug]} alt="" className={`h-full w-full object-cover ${GAME_META[g.slug]?.scale ?? ""}`} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-display text-[19px] leading-none text-[#f7f4e9]">{g.name}</span>
                    <span className="mt-1 block truncate text-[11px] text-[#f7f4e9]/55">Host a room · pick your fee</span>
                  </span>
                  <span className="text-[#2EC5FF] transition-transform group-hover:translate-x-0.5" aria-hidden>›</span>
                </Link>
              ))}
            </div>
          </div>
        </section>
        )}
      </div>
    </div>
  );
}
