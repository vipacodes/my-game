import Link from "next/link";
import { GAME_LIST } from "@/lib/games";
import { getGameLeaderboard, getGlobalLeaderboard } from "@/lib/leaderboard";
import type { RankPeriod } from "@/lib/leaderboardMath";
import { getPrefs } from "@/lib/preferences";
import {
  AutoRefresh,
  GameBoard,
  GlobalBoard,
  Podium,
  PrefLink,
} from "@/components/leaderboard/LeaderboardBoard";

export const dynamic = "force-dynamic";

const PERIODS: [RankPeriod, string][] = [
  ["all", "All time"],
  ["month", "Monthly"],
  ["week", "Weekly"],
];

function hrefFor(game: string, period: string): string {
  const q = new URLSearchParams();
  if (game !== "global") q.set("game", game);
  if (period !== "all") q.set("period", period);
  const s = q.toString();
  return s ? `/leaderboard?${s}` : "/leaderboard";
}

export default async function LeaderboardPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const prefs = await getPrefs();
  const gameParam = typeof params.game === "string" ? params.game : prefs.lbGame || "global";
  const periodParam = typeof params.period === "string" ? params.period : prefs.lbPeriod || "all";
  const period: RankPeriod = periodParam === "week" || periodParam === "month" ? periodParam : "all";
  const known = GAME_LIST.some((g) => g.slug === gameParam);
  const game = gameParam !== "global" && known ? gameParam : "global";
  const gameName = game === "global" ? "Global" : GAME_LIST.find((g) => g.slug === game)?.name ?? game;

  const now = Date.now();
  const generatedAt = new Date(now).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

  let podium: { username: string; name: string; avatarKey: string; userId: number; points: number; sub: string }[] = [];
  let board: React.ReactNode;

  if (game === "global") {
    const { rows } = await getGlobalLeaderboard(period, now);
    podium = rows.slice(0, 3).map((r) => ({
      username: r.username,
      name: r.name,
      avatarKey: r.avatarKey,
      userId: r.userId,
      points: r.points,
      sub: `Level ${r.level} · ${r.hours.toFixed(1)}h verified`,
    }));
    board = <GlobalBoard rows={rows} />;
  } else {
    const { rows } = await getGameLeaderboard(game, period, now);
    podium = rows.slice(0, 3).map((r) => ({
      username: r.username,
      name: r.name,
      avatarKey: r.avatarKey,
      userId: r.userId,
      points: r.points,
      sub: `${r.wins} wins · ${r.winRate}% win rate`,
    }));
    board = (
      <>
        <GameBoard rows={rows} />
        {game === "match3" && rows.length > 0 && (
          <p className="mt-2 text-xs text-[#93A1B3]">
            Adventure totals from the level campaign are shown on player profiles.
          </p>
        )}
      </>
    );
  }

  const tabCls = (active: boolean) =>
    `min-h-10 shrink-0 rounded-lg border px-3 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
      active
        ? "border-[#2EC5FF] bg-[#2EC5FF] text-[#0B0F14]"
        : "border-white/15 bg-white/[0.04] text-[#f7f4e9]/70 hover:border-[#2EC5FF]/60 hover:text-white"
    }`;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <AutoRefresh />
      <section className="nz-panel p-5 sm:p-7">
        <p className="club-kicker club-kicker--light">NUZEK rankings · verified play only</p>
        <h1 className="mt-2 font-display text-[36px] leading-none text-[#f7f4e9] sm:text-[44px]">
          {game === "global" ? "Global leaderboard" : `${gameName} leaderboard`}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#f7f4e9]/65">
          Ranked by verified points from finished matches — wins are worth 100, every match 10.
          Practice rooms, guest test accounts and the house bot never count.
        </p>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#f7f4e9]/50">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#FF5C5C]" aria-hidden />
            Live · auto-refreshes every 20s
          </span>
          <span aria-hidden>·</span>
          <span>Updated {generatedAt}</span>
        </p>
      </section>

      <div className="space-y-3">
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Choose leaderboard">
          <PrefLink href={hrefFor("global", period)} patch={{ lbGame: "global" }} className={tabCls(game === "global")} pressed={game === "global"}>
            Global
          </PrefLink>
          {GAME_LIST.map((g) => (
            <PrefLink key={g.slug} href={hrefFor(g.slug, period)} patch={{ lbGame: g.slug }} className={tabCls(game === g.slug)} pressed={game === g.slug}>
              {g.name}
            </PrefLink>
          ))}
        </div>
        <div className="flex gap-2" role="group" aria-label="Choose period">
          {PERIODS.map(([p, label]) => (
            <PrefLink key={p} href={hrefFor(game, p)} patch={{ lbPeriod: p }} className={tabCls(period === p)} pressed={period === p}>
              {label}
            </PrefLink>
          ))}
        </div>
      </div>

      {podium.length > 0 && <Podium top3={podium} />}

      {board}

      <section className="rounded-[8px] border border-white/10 bg-[#121821] p-4 text-xs leading-relaxed text-[#93A1B3]">
        <p className="font-bold text-[#F5F7FA]">How ranking works</p>
        <p className="mt-1">
          Points: 100 per verified win + 10 per verified match, from finished credit matches only
          (practice never counts). Level = 1 + floor(sqrt(points / 100)). Hours are verified match time —
          each finished match counts between 0 and 120 minutes, so idle rooms can&apos;t inflate
          them. Movement compares against the previous week/month (all-time compares to 7 days
          ago). Admin corrections require a recorded reason and are applied openly — see a player
          profile for their full record.
        </p>
      </section>
    </div>
  );
}
