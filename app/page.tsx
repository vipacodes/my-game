import Link from "next/link";
import { all, get } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { GAME_LIST } from "@/lib/games";
import { listOpenRooms, roomPlayers } from "@/lib/gameRuntime";
import { GameIcon } from "@/components/GameIcon";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { avatarKeyForUser } from "@/lib/avatars";
import { DashboardSections } from "@/components/dashboard/DashboardSections";
import { DashboardGameCard } from "@/components/dashboard/DashboardGameCard";
import { BannerCarousel, type Slide } from "@/components/BannerCarousel";
import { createPracticeAction } from "./actions";

export const dynamic = "force-dynamic";

const GAME_ART: Record<string, string> = {
  chess: "/games/chess.jpg",
  match3: "/games/match3.jpg",
  quiz: "/games/quiz.jpg",
  pool: "/games/pool.jpg",
  penalty: "/games/penalty.jpg",
};

const GAME_META: Record<string, { accent: string; scale: string; tag: string }> = {
  chess: { accent: "bg-[#9B6C3D]", scale: "scale-[1.10]", tag: "Strategy" },
  match3: { accent: "bg-[#7054C9]", scale: "scale-[1.04]", tag: "Puzzle" },
  quiz: { accent: "bg-[#247AA5]", scale: "scale-[1.12]", tag: "Trivia" },
  pool: { accent: "bg-[#27836C]", scale: "scale-[1.10]", tag: "Billiards" },
  penalty: { accent: "bg-[#BE543E]", scale: "scale-[1.18]", tag: "Sports" },
};

const GAME_NAME: Record<string, string> = Object.fromEntries(GAME_LIST.map((g) => [g.slug, g.name]));

function fmtDateTime(x: any): string {
  if (x === null || x === undefined || x === "") return "Schedule to be confirmed";
  const d = new Date(x);
  if (Number.isNaN(d.getTime())) return "Schedule to be confirmed";
  return `${d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" })} · ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

function timeAgo(x: any): string {
  const d = new Date(x);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  return d.toDateString() === now.toDateString()
    ? `today at ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`
    : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const openGameSlug = typeof params.play === "string" ? params.play : "";
  const user = await currentUser();

  const finishedRooms = Number((await get<any>("SELECT COUNT(*) c FROM game_rooms WHERE state='finished' AND is_practice=0"))?.c ?? 0);
  const toursHeld = Number(
    (await get<any>("SELECT COUNT(*) c FROM tournaments WHERE state IN ('finished','completed')"))?.c ?? 0
  );
  const players = Number((await get<any>("SELECT COUNT(*) c FROM users"))?.c ?? 0);

  const openT = (await all(
    `SELECT t.id, t.title, t.state, t.entry_fee, t.capacity, t.min_players, t.starts_at, t.reg_deadline,
        g.slug, g.name AS game_name,
        (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id=t.id) AS regs
     FROM tournaments t JOIN games g ON g.id=t.game_id
     WHERE t.state IN ('registration_open','gathering_players','ready')
     ORDER BY t.starts_at ASC NULLS LAST, t.id DESC LIMIT 6`
  )) as any[];

  const avatarsByTour = new Map<number, { userId: number; name: string; avatarKey: string }[]>();
  if (openT.length) {
    const ids = openT.map((t) => Number(t.id));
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

  const activity = (await all(
    `SELECT r.game, u.id AS user_id, u.avatar_key, u.display_name AS winner, u.username, r.finished_at
     FROM game_rooms r JOIN users u ON u.id=r.winner_user_id
     WHERE r.state='finished' AND r.is_practice=0 AND r.winner_user_id IS NOT NULL
     ORDER BY r.finished_at DESC LIMIT 6`
  )) as any[];

  const roster = activity.length === 0
    ? ((await all(
        `SELECT id AS user_id, avatar_key, display_name, username FROM users
         WHERE username NOT LIKE 'guest_%' AND username != 'practice_bot'
         ORDER BY is_admin DESC, id ASC LIMIT 5`
      )) as any[])
    : [];

  const openRooms = await listOpenRooms({ state: "lobby" });
  const openRoomCountByGame = new Map<string, number>();
  for (const room of openRooms) {
    const slug = String(room.game);
    openRoomCountByGame.set(slug, (openRoomCountByGame.get(slug) ?? 0) + 1);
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

  const wallet = user
    ? await get<any>("SELECT entry_credits, pending_credits FROM wallets WHERE user_id=$1", [user.id])
    : null;

  const tourRows = openT.map((t) => ({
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
  }));

  const playerName = String(user?.display_name ?? user?.username ?? "Player");

  const carouselSlides: Slide[] = [
    ...GAME_LIST.map((g): Slide => {
      const tile = GAME_META[g.slug] ?? { tag: "Head-to-head", accent: "", scale: "" };
      const tone: Slide["tone"] = g.slug === "chess"
        ? "amber"
        : g.slug === "match3"
          ? "fuchsia"
          : g.slug === "quiz"
            ? "sky"
            : g.slug === "pool"
              ? "emerald"
              : g.slug === "penalty"
                ? "emerald"
                : "zinc";
      if (g.unavailable) {
        return {
          key: `game-${g.slug}`,
          eyebrow: `${tile.tag} arena · coming soon`,
          title: `${g.name} is being rebuilt`,
          sub: g.unavailable,
          ctaHref: "/games",
          ctaLabel: "See all games",
          img: GAME_ART[g.slug] ?? GAME_ART.chess,
          tone,
        };
      }
      return {
        key: `game-${g.slug}`,
        eyebrow: `${tile.tag} arena · game spotlight`,
        title: `Play ${g.name} your way`,
        sub: `Join a rival, host a credit-staked room, or practice for free against the house bot.`,
        ctaHref: `/?play=${encodeURIComponent(g.slug)}#game-card-${g.slug}`,
        ctaLabel: `See ${g.name} options`,
        img: GAME_ART[g.slug] ?? GAME_ART.chess,
        tone,
      };
    }),
    ...(tourRows.length > 0
      ? tourRows.map((t): Slide => ({
          key: `tournament-${t.id}`,
          eyebrow: `Tournament spotlight · ${fmtDateTime(t.starts_at)}`,
          title: t.title,
          sub: `${t.game_name} · ${t.regs} of ${t.capacity} places filled · ${t.entry_fee === 0 ? "free entry" : `${t.entry_fee} virtual credits to enter`}`,
          ctaHref: `/tournaments/${t.id}`,
          ctaLabel: "View tournament",
          img: t.art,
          tone: "amber",
        }))
      : [{
          key: "tournaments-soon",
          eyebrow: "Tournament circuit",
          title: "Your next bracket is taking shape",
          sub: "Check the tournament page for registration and upcoming events across the games.",
          ctaHref: "/tournaments",
          ctaLabel: "Browse tournaments",
          img: GAME_ART.penalty,
          tone: "sky" as const,
        }]),
    {
      key: "free-practice-promo",
      eyebrow: "ArenaHub highlight · always free",
      title: "Warm up before you put credits in play",
      sub: "Practice every open game without choosing or spending an entry amount.",
      ctaHref: "/practice",
      ctaLabel: "Start free practice",
      img: GAME_ART.match3,
      tone: "emerald",
    },
  ];

  const heroBanner = (
    <section className="club-panel club-enter-late relative isolate overflow-hidden p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[#c9f04b]" />
          <p className="text-[11px] font-bold text-[#f7f4e9]">ArenaHub match programme</p>
        </div>
        <span className="font-data text-[10px] font-semibold uppercase tracking-[0.2em] text-[#f7f4e9]/45">Season 01</span>
      </div>
      <BannerCarousel slides={carouselSlides} />
      <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/15 px-1 pt-4 sm:gap-6">
        <div>
          <span className="block font-data text-[30px] font-bold leading-none tabular-nums text-[#f7f4e9] sm:text-[38px]">{finishedRooms.toLocaleString()}</span>
          <span className="mt-1.5 block text-[10px] text-[#f7f4e9]/55 sm:text-xs">Matches played</span>
        </div>
        <div>
          <span className="block font-data text-[30px] font-bold leading-none tabular-nums text-[#f7f4e9] sm:text-[38px]">{toursHeld.toLocaleString()}</span>
          <span className="mt-1.5 block text-[10px] text-[#f7f4e9]/55 sm:text-xs">Events completed</span>
        </div>
        <div>
          <span className="block font-data text-[30px] font-bold leading-none tabular-nums text-[#f7f4e9] sm:text-[38px]">{players.toLocaleString()}</span>
          <span className="mt-1.5 block text-[10px] text-[#f7f4e9]/55 sm:text-xs">Players registered</span>
        </div>
      </div>
    </section>
  );

  const allGamesGrid = (
    <section id="games" aria-labelledby="games-heading">
      <div className="club-rule mb-5 flex flex-wrap items-end justify-between gap-3 pt-5">
        <div>
          <p className="club-kicker">Pick your discipline</p>
          <h2 id="games-heading" className="mt-2 font-display text-[34px] leading-none text-[#14171c] sm:text-[42px]">Choose a game</h2>
          <p className="mt-2 text-sm text-[#6b6a60]">Tap a cover or Play to reveal join, host and free practice.</p>
        </div>
        <Link href="/games" className="club-ghost">
          All game rooms
        </Link>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {GAME_LIST.map((g) => {
          const tile = GAME_META[g.slug] ?? { accent: "bg-[#10382b]", scale: "scale-105", tag: "Head-to-head" };
          const selected = openGameSlug === g.slug;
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
              practiceAction={createPracticeAction}
              initialOpen={selected}
              unavailable={g.unavailable ?? null}
            />
          );
        })}
      </div>
    </section>
  );

  const activityOrRoster = activity.length > 0 ? activity : roster;
  const displayName = user ? playerName : "Guest player";

  return (
    <div className="space-y-8 sm:space-y-10">
      <section className="club-enter flex flex-col gap-4 border-b border-[#d6cfbe] pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-center gap-3.5">
          {user && (
            <PlayerAvatar
              avatarKey={user.avatar_key}
              userId={Number(user.id)}
              label={`${displayName} avatar`}
              size={52}
              className="border border-[#14171c]"
            />
          )}
          <div className="min-w-0">
            <p className="club-kicker">The circuit</p>
            <h1 className="mt-2 truncate font-display text-[32px] leading-[0.98] text-[#14171c] sm:text-[42px]">
              {user ? `Good to see you, ${displayName}` : "The next move is yours."}
            </h1>
          </div>
        </div>
        {wallet ? (
          <Link
            href="/wallet"
            className="flex shrink-0 items-center gap-3 rounded-xl border border-[#14171c] bg-[#fffdf8] px-4 py-3 transition-colors hover:bg-[#14171c]/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2"
          >
            <span className="grid h-10 w-10 place-items-center rounded-lg bg-[#10382b] font-data text-base font-bold text-[#c9f04b]">cr</span>
            <span>
              <span className="block text-[11px] font-semibold text-[#6b6a60]">Entry credits</span>
              <span className="block font-data text-[24px] font-bold leading-none tabular-nums text-[#14171c]">{Number(wallet.entry_credits).toLocaleString()}</span>
            </span>
            <span className="ml-1 border-l border-[#d6cfbe] pl-3 text-xs font-bold text-[#10382b]">Ledger</span>
          </Link>
        ) : (
          <Link
            href="/login"
            className="club-ghost self-start sm:self-auto"
          >
            Save your player profile
          </Link>
        )}
      </section>

      <DashboardSections tours={tourRows} rooms={lobbyRows} heroSlot={heroBanner} gamesSlot={allGamesGrid} />

      <section className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <div className="club-card p-4 sm:p-5">
          <div className="club-rule mb-4 flex items-end justify-between gap-3 pt-4">
            <div>
              <p className="club-kicker">Around the arena</p>
              <h2 className="mt-2 font-display text-[28px] leading-none text-[#14171c] sm:text-[32px]">{activity.length > 0 ? "Recent winners" : "Player roster"}</h2>
            </div>
            <span className="text-xs text-[#8b887b]">{activity.length > 0 ? "Latest results" : "Community"}</span>
          </div>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {activityOrRoster.slice(0, 4).map((item: any, i: number) => {
              const label = String(item.winner ?? item.display_name ?? item.username ?? "Player");
              const userId = Number(item.user_id ?? 0);
              const avatarKey = avatarKeyForUser(item.avatar_key, userId);
              return (
                <li key={item.username ?? `${item.game ?? "player"}-${i}`} className="flex min-w-0 items-center gap-3 rounded-lg border border-[#e2dccd] bg-[#f7f4ea] px-3 py-2.5">
                  <span className="relative shrink-0">
                    <PlayerAvatar avatarKey={avatarKey} userId={userId} label={`${label} avatar`} size={38} />
                    {activity.length > 0 && (
                      <span className="absolute -bottom-1 -right-1 grid h-4 w-4 place-items-center rounded-full border border-[#fffdf8] bg-[#10382b] text-[#c9f04b] shadow-sm">
                        <GameIcon slug={String(item.game)} className="h-2.5 w-2.5" />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-[#14171c]">{label}</span>
                    <span className="block truncate text-xs text-[#6b6a60]">
                      {activity.length > 0 ? `Won ${GAME_NAME[String(item.game)] ?? String(item.game)} · ${timeAgo(item.finished_at)}` : `@${String(item.username ?? "player")}`}
                    </span>
                  </span>
                  {activity.length > 0 && <span className="h-2 w-2 shrink-0 rounded-full bg-[#b2da31]" title="Result recorded" />}
                </li>
              );
            })}
          </ul>
        </div>

        <div className="club-panel p-4 sm:p-5">
          <div className="border-b border-white/15 pb-3">
            <p className="club-kicker club-kicker--light">Set up a private room</p>
            <h2 className="mt-2 font-display text-[28px] leading-none text-[#f7f4e9] sm:text-[32px]">Challenge someone you know</h2>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {(["chess", "pool"] as const).map((slug) => (
              <Link key={slug} href={`/?play=${slug}#game-card-${slug}`} className="group flex items-center gap-3 rounded-lg border border-white/12 bg-white/5 p-3 transition-colors hover:border-[#c9f04b]/60 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c9f04b]">
                <span className="h-12 w-12 shrink-0 overflow-hidden rounded-md bg-[#0a241c]">
                  <img src={GAME_ART[slug]} alt="" className={`h-full w-full object-cover ${GAME_META[slug].scale}`} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-display text-[21px] leading-none text-[#f7f4e9]">{GAME_NAME[slug]}</span>
                  <span className="mt-1 block truncate text-[11px] text-[#f7f4e9]/55">See join, host &amp; practice options</span>
                </span>
                <span className="text-[#c9f04b] transition-transform group-hover:translate-x-0.5" aria-hidden>›</span>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
