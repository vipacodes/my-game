import Link from "next/link";
import { redirect } from "next/navigation";
import { all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { GAME_LIST } from "@/lib/games";
import { listOpenRooms, roomPlayers } from "@/lib/gameRuntime";
import { GameIcon } from "@/components/GameIcon";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { btn, DotBadge } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitOverlay";
import { createRoomAction, createPracticeAction } from "../actions";
import { PracticeButton } from "@/components/games/PracticeButton";
import { GameModeLauncher } from "@/components/games/ModeModal";
import { GAMES_PAUSED_MESSAGE, entryPresets, gameAvailability, getSettings, gamesPaused } from "@/lib/settings";

export const dynamic = "force-dynamic";

const GAME_BLURB: Record<string, string> = {
  chess: "Classical 1v1 chess with server-authoritative clocks.",
  match3: "8×12 score attack on identical seeded boards — cascades, specials & combos; highest score wins.",
  quiz: "3:00 blitz — identical unique questions; first correct answer scores +1.",
  pool: "Standard 8-ball with deterministic physics.",
  penalty: "Swipe to shoot, then dive in real time as the ball flies — goals and saves both score points.",
  wordfrenzy: "Same 7 letters for everyone. Most valid words in 60–180 seconds wins.",
};

const TILE_FRAME: Record<string, { accent: string; scale: string; tag: string }> = {
  chess: { accent: "bg-[#9B6C3D]", scale: "scale-[1.10]", tag: "Strategy" },
  match3: { accent: "bg-[#7054C9]", scale: "scale-[1.04]", tag: "Puzzle" },
  quiz: { accent: "bg-[#247AA5]", scale: "scale-[1.12]", tag: "Trivia" },
  pool: { accent: "bg-[#27836C]", scale: "scale-[1.10]", tag: "Billiards" },
  penalty: { accent: "bg-[#BE543E]", scale: "scale-[1.18]", tag: "Sports" },
  wordfrenzy: { accent: "bg-[#5B4BC4]", scale: "scale-[1.02]", tag: "Word" },
};

const FIELD = "club-field";

function parsePrizeStructure(value: string | null | undefined): { place: number; pct: number }[] {
  try {
    const parsed: unknown = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? (parsed as { place: number; pct: number }[]) : [];
  } catch {
    return [];
  }
}

export default async function GamesPage({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+play");
  const settings = await getSettings();
  const paused = gamesPaused(settings);
  const minEntry = Math.max(1, Number(settings["economy.min_entry"] ?? 10) || 10);
  const maxEntry = Math.max(minEntry, Number(settings["economy.max_entry"] ?? 500) || 500);
  const presets = entryPresets(settings);
  const sp = await searchParams;
  const error = sp.error ? String(sp.error) : null;
  // Coming-soon or globally paused games can't be hosted or joined.
  const hostGame = sp.host ? GAME_LIST.find((g) => g.slug === String(sp.host) && gameAvailability(settings, g).playable) : undefined;
  const joinGame = sp.join ? GAME_LIST.find((g) => g.slug === String(sp.join) && gameAvailability(settings, g).playable) : undefined;

  let liveDataUnavailable = false;

  let openRooms: Awaited<ReturnType<typeof listOpenRooms>> = [];
  try {
    openRooms = (await listOpenRooms({ state: "lobby" }))
      // Free rooms are retired: every advertised match has credits at stake.
      .filter((room) => Number(room.entry_fee ?? 0) >= minEntry)
      .filter((room) => {
        const mod = GAME_LIST.find((g) => g.slug === String(room.game));
        return mod ? gameAvailability(settings, mod).playable : true;
      });
  } catch (error) {
    liveDataUnavailable = true;
    console.error("Games page failed to load open rooms", error);
  }

  const visibleRooms = joinGame
    ? openRooms.filter((room) => String(room.game) === joinGame.slug)
    : openRooms;
  const playersByRoom = new Map<number, Awaited<ReturnType<typeof roomPlayers>>>();
  for (const r of visibleRooms) {
    try {
      playersByRoom.set(Number(r.id), await roomPlayers(Number(r.id)));
    } catch (error) {
      liveDataUnavailable = true;
      playersByRoom.set(Number(r.id), []);
      console.error(`Games page failed to load players for room ${r.id}`, error);
    }
  }

  const quizCategories =
    hostGame?.slug === "quiz"
      ? ((await all<{ category: string; cnt: number }>(
          `SELECT category, COUNT(*)::int AS cnt
             FROM quiz_questions
            WHERE active=1 AND options_json IS NOT NULL
            GROUP BY category
            ORDER BY category ASC`
        )) ?? [])
      : [];
  const totalQuizActive = quizCategories.reduce((sum, c) => sum + Number(c.cnt ?? 0), 0);

  return (
    <div className="w-full space-y-10">
      <div className="club-enter club-rule flex flex-wrap items-end justify-between gap-3 pb-4 pt-3">
        <div>
          <p className="club-kicker">Games</p>
          <h1 className="mt-2 font-display text-[40px] font-extrabold italic uppercase leading-none text-[#F5F7FA] sm:text-[52px]">Play now</h1>
          <p className="mt-2 text-sm text-[#93A1B3]">Host a paid room, join a lobby, or warm up against the house bot.</p>
        </div>
      </div>

      {error && (
        <div className="rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>
      )}
      {paused && (
        <div role="status" className="rounded-[8px] border border-amber-300/35 bg-amber-300/10 px-4 py-3 text-sm font-semibold text-amber-100">
          {GAMES_PAUSED_MESSAGE}
        </div>
      )}

      {/* Game catalogue */}
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="club-kicker">Play</p>
            <h2 className="mt-2 font-display text-[32px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">Pick your game</h2>
          </div>
          <p className="text-xs text-[#93A1B3]">Join a room, host a rival, or practice against the house bot.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {GAME_LIST.map((g) => {
            const blurb = GAME_BLURB[g.slug] ?? "";
            const tile = TILE_FRAME[g.slug] ?? { accent: "bg-[#18212C]", scale: "scale-105", tag: "Head-to-head" };
            const availability = gameAvailability(settings, g);
            const gameRooms = openRooms.filter((r) => String(r.game) === g.slug);
            const fees = gameRooms.map((r) => Number(r.entry_fee ?? 0));
            const entryRange =
              fees.length === 0
                ? null
                : Math.max(...fees) === 0
                  ? "Free entry"
                  : Math.min(...fees) === Math.max(...fees)
                    ? `${Math.min(...fees)} cr`
                    : `${Math.min(...fees)}–${Math.max(...fees)} cr`;
            return (
              <article key={g.slug} className="club-card flex flex-col overflow-hidden transition-colors hover:border-white/20">
                <div className="relative aspect-[3/2] w-full overflow-hidden bg-[#18212C]">
                  <img src={`/games/${g.slug}.jpg`} alt="" className={`h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03] ${tile.scale}`} />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F14]/92 via-[#0B0F14]/5 to-transparent" />
                  <span className={`absolute left-3 top-3 rounded-md border border-white/30 px-2.5 py-1 text-[10px] font-extrabold text-white ${tile.accent}`}>{tile.tag}</span>
                  <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
                    <h3 className="truncate font-display text-[30px] font-extrabold italic uppercase leading-none text-[#F5F7FA] drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{g.name}</h3>
                    <DotBadge tone="indigo">{g.maxPlayers === 2 ? "1v1" : `${g.maxPlayers} players`}</DotBadge>
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p className="min-h-10 text-xs leading-relaxed text-[#93A1B3]">{blurb}</p>
                  {!availability.playable ? (
                    <div className="mt-auto pt-4">
                      <span
                        title={availability.message ?? undefined}
                        className="block w-full cursor-not-allowed rounded-lg border border-dashed border-white/20 bg-[#0B0F14] px-3 py-2 text-center text-xs font-bold text-[#93A1B3]"
                      >
                        {availability.paused ? "Paused" : "Coming soon"}
                      </span>
                    </div>
                  ) : (
                    <div className="mt-auto pt-4">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-[#93A1B3]">
                        <span className="tabular-nums">
                          {gameRooms.length} open lobby{gameRooms.length === 1 ? "" : "ies"}
                        </span>
                        {entryRange && <span className="tabular-nums text-[#2EC5FF]">{entryRange}</span>}
                      </div>
                      <div className="mt-2.5 flex gap-2">
                        <GameModeLauncher
                          game={g.slug}
                          name={g.name}
                          image={`/games/${g.slug}.jpg`}
                          openRooms={gameRooms.length}
                          practiceAction={createPracticeAction}
                          triggerClassName={`${btn.matchpoint} press flex-1 justify-center uppercase`}
                        >
                          Play
                        </GameModeLauncher>
                        <PracticeButton
                          game={g.slug}
                          action={createPracticeAction}
                          className="nz-ghost min-h-11 px-3 text-xs"
                        />
                        <Link href={`/games?host=${g.slug}#host`} className="nz-ghost min-h-11 px-3 text-xs">
                          Host
                        </Link>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Open matches */}
      <section id="open">
        <div className="club-rule mb-4 flex items-end justify-between pt-5">
          <div>
            <p className="club-kicker">Live lobbies</p>
            <h2 className="mt-2 font-display text-[30px] font-extrabold italic uppercase leading-none text-[#F5F7FA]">{joinGame ? `${joinGame.name} lobbies` : "Open matches"}</h2>
          </div>
          <span className="font-data text-xs font-semibold tabular-nums text-[#93A1B3]">{paused ? "Paused" : `${visibleRooms.length} waiting`}</span>
        </div>

        {liveDataUnavailable && !paused && (
          <p role="status" className="mb-4 rounded-[8px] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Live match details are temporarily unavailable. You can still browse games and practice while we reconnect.
          </p>
        )}

        {paused ? (
          <div role="status" className="rounded-[8px] border border-dashed border-white/20 bg-[#121821]/60 px-6 py-10 text-center">
            <p className="text-sm text-[#93A1B3]">
              Open matches are hidden while games are paused. They will return when the platform admin resumes play.
            </p>
          </div>
        ) : visibleRooms.length === 0 ? (
          <div className="rounded-[8px] border border-dashed border-white/20 bg-[#121821]/60 px-6 py-10 text-center">
            <p className="text-sm text-[#93A1B3]">{joinGame ? `No open ${joinGame.name} rooms right now. You can host one instead.` : "No open matches right now. Host one from any game card above."}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {joinGame && <Link href={`/games?host=${joinGame.slug}#host`} className={btn.primarySm}>Host {joinGame.name}</Link>}
              <Link href="/games" className={btn.ghostSm}>Browse all matches</Link>
            </div>
          </div>
        ) : (
          <ul className="space-y-2">
            {visibleRooms.map((r) => {
              const players = playersByRoom.get(Number(r.id)) ?? [];
              const structure = parsePrizeStructure(r.prize_structure);
              const mod = GAME_LIST.find((g) => g.slug === r.game);
              const prizeText =
                r.entry_fee > 0
                  ? structure.length === 1
                    ? "Winner takes all"
                    : structure.map((s) => `#${s.place} ${s.pct}%`).join(" · ")
                  : "—";
              return (
                <li key={r.id} className="nz-card flex flex-wrap items-center gap-3 px-3 py-2.5 transition-colors hover:border-[#2EC5FF]/50 sm:px-4">
                  <span className="h-11 w-16 shrink-0 overflow-hidden rounded-[6px] bg-[#18212C]">
                    <img src={`/games/${r.game}.jpg`} alt="" className="h-full w-full object-cover" />
                  </span>
                  <span className="min-w-[170px] flex-1">
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#FF5C5C]" aria-hidden />
                      <span className="truncate font-bold text-[#F5F7FA]">{r.title}</span>
                    </span>
                    <span className="mt-0.5 block text-xs text-[#93A1B3]">{mod?.name ?? r.game}{prizeText ? ` · ${prizeText}` : ""}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="flex -space-x-2">
                      {players.slice(0, 4).map((player) => (
                        <PlayerAvatar
                          key={player.user_id}
                          avatarKey={player.avatar_key}
                          userId={Number(player.user_id)}
                          label={`${player.display_name || player.username} avatar`}
                          size={28}
                          className="border-2 border-[#121821]"
                        />
                      ))}
                    </span>
                    <span className="font-data text-xs font-semibold tabular-nums text-[#93A1B3]">{players.length}/{r.max_players}</span>
                  </span>
                  {r.entry_fee > 0 ? (
                    <span className="rounded-[6px] border border-amber-200/30 bg-amber-300/10 px-2.5 py-1 text-xs font-bold tabular-nums text-amber-200">
                      {r.entry_fee} cr
                    </span>
                  ) : (
                    <span className="rounded-[6px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2.5 py-1 text-xs font-semibold text-[#2EC5FF]">
                      Free
                    </span>
                  )}
                  <Link href={`/play/${r.id}`} className={`${btn.primarySm} press`}>
                    Join
                  </Link>
                </li>
              );
            })}
          </ul>
        )}      </section>

      {/* Host panel */}
      {hostGame && (
        <section id="host" className="club-card p-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="club-kicker">Host match</p>
              <h2 className="mt-2 font-display text-[30px] leading-none text-[#F5F7FA]">Host — {hostGame.name}</h2>
              <p className="mt-1 text-xs text-[#93A1B3]">Create the match, then share the invite link.</p>
            </div>
            <Link href="/games" className={btn.ghostSm}>
              Close
            </Link>
          </div>

          <form action={createRoomAction} className="grid gap-4 sm:grid-cols-3">
            <input type="hidden" name="game" value={hostGame.slug} />

            <label className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Choose entry amount (credits per player)</span>
              <select name="entry_fee" required defaultValue="" className={FIELD}>
                <option value="" disabled>Choose an amount…</option>
                {presets.map((amount) => (
                  <option key={amount} value={amount}>{amount} credits</option>
                ))}
              </select>
              <span className="mt-1 block text-xs text-[#93A1B3]">Every room is paid: {minEntry} credits minimum per player (max {maxEntry}). The winner takes the pot.</span>
            </label>

              {hostGame.slug === "chess" && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Minutes per side</span>
                  <input name="minutes_per_side" type="number" min={1} max={60} defaultValue={10} className={FIELD} />
                </label>
              )}
              {hostGame.slug === "match3" && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Round length (seconds)</span>
                  <input name="seconds" type="number" min={30} max={300} defaultValue={90} className={FIELD} />
                  <span className="mt-1 block text-xs text-slate-500">
                    Highest score at 0:00 wins. Exact tie → one 15s overtime, then draw &amp; refund.
                  </span>
                </label>
              )}
              {hostGame.slug === "quiz" && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Question category</span>
                  <select name="quiz_category" defaultValue="" className={FIELD}>
                    <option value="">All categories mixed ({totalQuizActive} unique)</option>
                    {quizCategories
                      .filter((c) => Number(c.cnt) >= 8)
                      .map((c) => (
                        <option key={c.category} value={c.category}>
                          {c.category} ({c.cnt} questions)
                        </option>
                      ))}
                  </select>
                  <span className="mt-1 block text-xs text-[#93A1B3]">
                    Fixed 3:00 session blitz · unique unseen questions · Sudden Death on tie.
                  </span>
                </label>
              )}
              {hostGame.slug === "pool" && (
                <p className="self-end pb-2 text-xs leading-relaxed text-[#93A1B3]">
                  15-second shot clock · casual 8-ball rules · timeout awards ball-in-hand.
                </p>
              )}
              {hostGame.slug === "penalty" && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Penalty kicks each</span>
                  <select name="kicks_per_player" defaultValue="5" className={FIELD}>
                    <option value="3">3 kicks each — quick shootout</option>
                    <option value="5">5 kicks each — standard</option>
                    <option value="10">10 kicks each — long match</option>
                  </select>
                  <span className="mt-1 block text-xs leading-relaxed text-[#93A1B3]">
                    Goals and saves both score points · roles alternate every kick · sudden-death pairs if level.
                  </span>
                </label>
              )}
              {hostGame.slug === "wordfrenzy" && (
                <>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Round length</span>
                    <select name="seconds" defaultValue="120" className={FIELD}>
                      <option value="60">60 seconds — blitz</option>
                      <option value="120">120 seconds — standard</option>
                      <option value="180">180 seconds — marathon</option>
                    </select>
                    <span className="mt-1 block text-xs leading-relaxed text-[#93A1B3]">
                      Server-timed for everyone. Most points wins; longest word breaks ties.
                    </span>
                  </label>
                  <label className="block">
                    <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Seats</span>
                    <select name="max_players" defaultValue="4" className={FIELD}>
                      <option value="2">2 players</option>
                      <option value="3">3 players</option>
                      <option value="4">4 players</option>
                    </select>
                    <span className="mt-1 block text-xs leading-relaxed text-[#93A1B3]">
                      The match starts automatically when the last seat fills — or you can start it once at least 2 are in.
                    </span>
                  </label>
                </>
              )}

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Win pot split</span>
                <select name="prize_preset" defaultValue="winner" className={FIELD}>
                  <option value="winner">Winner takes all — 100%</option>
                  <option value="split60">1st 60% · 2nd 40%</option>
                  <option value="split503020">1st 50% · 2nd 30% · 3rd 20%</option>
                </select>
                <span className="mt-1 block text-xs text-[#93A1B3]">
                  With 2 players the 3rd-place share is not paid.
                </span>
              </label>

              <label className="flex items-start gap-2.5 rounded-[8px] border border-amber-200/30 bg-amber-300/10/70 px-3.5 py-3 text-xs leading-relaxed text-[#93A1B3] sm:col-span-3">
                <input type="checkbox" name="confirm_entry" value="yes" required className="mt-0.5 h-4 w-4 shrink-0 accent-[#2EC5FF]" />
                <span>I confirm that the selected entry amount is what I pay to host my own room and that every joining player pays the same fixed amount.</span>
              </label>

            <div className="sm:col-span-3">
              <SubmitButton className={`${btn.primary} press`} label="Creating your match…">
                Create match &amp; get invite link
              </SubmitButton>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
