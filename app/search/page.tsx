import Link from "next/link";
import { all } from "@/lib/db";
import { GAME_LIST } from "@/lib/games";
import { listOpenRooms } from "@/lib/gameRuntime";
import { avatarKeyForUser } from "@/lib/avatars";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { GameIcon } from "@/components/GameIcon";
import { gameAvailability, getSettings } from "@/lib/settings";

export const dynamic = "force-dynamic";

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const settings = await getSettings();
  const q = (typeof params.q === "string" ? params.q : "").trim();
  const needle = q.toLowerCase();

  const players = q
    ? ((await all(
        `SELECT id, username, display_name, avatar_key FROM users
          WHERE (username ILIKE $1 OR display_name ILIKE $1)
            AND username NOT LIKE 'guest_%' AND username <> 'practice_bot'
          ORDER BY is_admin DESC, id ASC LIMIT 12`,
        [`%${q}%`]
      )) as any[])
    : [];

  const games = q
    ? GAME_LIST.filter(
        (g) =>
          gameAvailability(settings, g).playable &&
          (g.name.toLowerCase().includes(needle) || g.slug.toLowerCase().includes(needle) || g.tagline.toLowerCase().includes(needle))
      )
    : [];

  const rooms = q
    ? (await listOpenRooms({ state: "lobby" })).filter((r: any) => {
        if (Number(r.entry_fee ?? 0) <= 0) return false;
        const gameName = GAME_LIST.find((g) => g.slug === String(r.game))?.name ?? String(r.game);
        return String(r.title).toLowerCase().includes(needle) || gameName.toLowerCase().includes(needle);
      })
    : [];

  return (
    <div className="w-full space-y-6">
      <header>
        <p className="club-kicker club-kicker--light">Search</p>
        <h1 className="mt-2 font-display text-[36px] font-extrabold italic uppercase leading-none text-[#F5F7FA] sm:text-[44px]">
          {q ? `Results for “${q}”` : "Search NUZEK"}
        </h1>
        <form action="/search" method="get" className="relative mt-4 max-w-xl" role="search">
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#93A1B3]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
            <circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" />
          </svg>
          <input name="q" type="search" defaultValue={q} placeholder="Search players, games or rooms…" aria-label="Search" className="club-field min-h-11 pl-9" />
        </form>
      </header>

      {!q && (
        <p className="text-sm text-[#93A1B3]">Type a player name, a game (try “chess” or “word”), or part of a room title.</p>
      )}

      {q && (
        <>
          <section aria-labelledby="search-players">
            <h2 id="search-players" className="club-kicker club-kicker--light">Players ({players.length})</h2>
            {players.length === 0 ? (
              <p className="mt-3 text-sm text-[#93A1B3]">No players match “{q}”.</p>
            ) : (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {players.map((p) => (
                  <li key={p.id}>
                    <Link href={`/players/${encodeURIComponent(String(p.username))}`} className="nz-card flex items-center gap-3 px-3.5 py-3 transition-colors hover:border-[#2EC5FF]/60">
                      <PlayerAvatar avatarKey={avatarKeyForUser(p.avatar_key, Number(p.id))} userId={Number(p.id)} label={`${p.display_name || p.username} avatar`} size={40} className="shrink-0 border border-white/15" />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-[#F5F7FA]">{String(p.display_name || p.username)}</span>
                        <span className="block text-xs text-[#93A1B3]">@{p.username}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="search-games">
            <h2 id="search-games" className="club-kicker club-kicker--light">Games ({games.length})</h2>
            {games.length === 0 ? (
              <p className="mt-3 text-sm text-[#93A1B3]">No games match “{q}”.</p>
            ) : (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {games.map((g) => (
                  <li key={g.slug}>
                    <Link href={`/games?join=${encodeURIComponent(g.slug)}#open`} className="nz-card flex items-center gap-3 px-3.5 py-3 transition-colors hover:border-[#2EC5FF]/60">
                      <span className="h-11 w-16 shrink-0 overflow-hidden rounded-[6px] bg-[#18212C]">
                        <img src={`/games/${g.slug}.jpg`} alt="" className="h-full w-full object-cover" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 text-sm font-bold text-[#F5F7FA]">
                          <GameIcon slug={g.slug} className="h-4 w-4 text-[#2EC5FF]" /> {g.name}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-[#93A1B3]">{g.tagline}</span>
                      </span>
                      <span aria-hidden className="text-[#F5F7FA]/40">›</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="search-rooms">
            <h2 id="search-rooms" className="club-kicker club-kicker--light">Open rooms ({rooms.length})</h2>
            {rooms.length === 0 ? (
              <p className="mt-3 text-sm text-[#93A1B3]">No open rooms match “{q}”. Host one from the Games page.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {rooms.map((r: any) => (
                  <li key={r.id} className="nz-card flex flex-wrap items-center gap-3 px-3.5 py-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] bg-[#2EC5FF]/10 text-[#2EC5FF]">
                      <GameIcon slug={String(r.game)} className="h-5 w-5" />
                    </span>
                    <span className="min-w-[170px] flex-1">
                      <span className="block truncate font-bold text-[#F5F7FA]">{String(r.title)}</span>
                      <span className="block text-xs text-[#93A1B3]">{GAME_LIST.find((g) => g.slug === String(r.game))?.name ?? String(r.game)}</span>
                    </span>
                    <span className="rounded-[6px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2.5 py-1 text-xs font-bold text-[#2EC5FF]">
                      {Number(r.entry_fee) > 0 ? `${Number(r.entry_fee)} cr` : "Free"}
                    </span>
                    <Link href={`/play/${r.id}`} className="club-matchpoint min-h-10 px-4 text-xs uppercase">Join</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
