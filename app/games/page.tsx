import Link from "next/link";
import { all, get } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { GAME_LIST } from "@/lib/games";
import { listOpenRooms, roomPlayers } from "@/lib/gameRuntime";
import { GameIcon } from "@/components/GameIcon";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { btn, DotBadge } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitOverlay";
import { createRoomAction, createPracticeAction } from "../actions";
import { PracticeButton } from "@/components/games/PracticeButton";

export const dynamic = "force-dynamic";

const GAME_BLURB: Record<string, string> = {
  chess: "Classical 1v1 chess with server-authoritative clocks.",
  match3: "8×12 score attack on identical seeded boards — cascades, specials & combos; highest score wins.",
  quiz: "3:00 blitz — identical unique questions; first correct answer scores +1.",
  pool: "Standard 8-ball with deterministic physics.",
  penalty: "Swipe to shoot, then dive in real time as the ball flies — goals and saves both score points.",
};

const TILE_FRAME: Record<string, { accent: string; scale: string; tag: string }> = {
  chess: { accent: "bg-[#9B6C3D]", scale: "scale-[1.10]", tag: "Strategy" },
  match3: { accent: "bg-[#7054C9]", scale: "scale-[1.04]", tag: "Puzzle" },
  quiz: { accent: "bg-[#247AA5]", scale: "scale-[1.12]", tag: "Trivia" },
  pool: { accent: "bg-[#27836C]", scale: "scale-[1.10]", tag: "Billiards" },
  penalty: { accent: "bg-[#BE543E]", scale: "scale-[1.18]", tag: "Sports" },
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
  const sp = await searchParams;
  const error = sp.error ? String(sp.error) : null;
  // Catalogue placeholders (name + cover only) can't be hosted or joined.
  const hostGame = sp.host ? GAME_LIST.find((g) => g.slug === String(sp.host) && !g.unavailable) : undefined;
  const joinGame = sp.join ? GAME_LIST.find((g) => g.slug === String(sp.join) && !g.unavailable) : undefined;

  let liveDataUnavailable = false;
  let wallet: any = null;
  if (user) {
    try {
      wallet = await get("SELECT * FROM wallets WHERE user_id=$1", [user.id]);
    } catch (error) {
      liveDataUnavailable = true;
      console.error("Games page failed to load the viewer wallet", error);
    }
  }

  let openRooms: Awaited<ReturnType<typeof listOpenRooms>> = [];
  try {
    openRooms = (await listOpenRooms({ state: "lobby" })).filter(
      (room) => !GAME_LIST.find((g) => g.slug === String(room.game))?.unavailable
    );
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
    <div className="mx-auto max-w-6xl space-y-10">
      <div className="club-enter club-rule flex flex-wrap items-end justify-between gap-3 pb-4 pt-5">
        <div>
          <p className="club-kicker">The catalogue</p>
          <h1 className="mt-2 font-display text-[40px] leading-none text-[#14171c] sm:text-[52px]">Games</h1>
          <p className="mt-2 text-sm text-[#6b6a60]">Head-to-head matches. Host a room, join an open seat, or train solo.</p>
        </div>
        {wallet && <DotBadge tone="amber">Balance: {Number(wallet.entry_credits).toLocaleString()} credits</DotBadge>}
      </div>

      {error && (
        <div className="rounded-xl border border-[#e3bfb4] bg-[#f4ddd6] px-4 py-3 text-sm text-[#8c3520]">{error}</div>
      )}

      {/* Game catalogue */}
      <section>
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="club-kicker">Find your discipline</p>
            <h2 className="mt-2 font-display text-[32px] leading-none text-[#14171c]">Choose a game</h2>
          </div>
          <p className="text-xs text-[#8b887b]">Join a room, host a rival, or practice for free.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {GAME_LIST.map((g) => {
            const blurb = GAME_BLURB[g.slug] ?? "";
            const tile = TILE_FRAME[g.slug] ?? { accent: "bg-[#10382b]", scale: "scale-105", tag: "Head-to-head" };
            return (
              <article key={g.slug} className="club-card flex flex-col overflow-hidden transition-colors hover:border-[#b8b09c]">
                <div className="relative h-40 overflow-hidden bg-[#10382b] sm:h-44">
                  <img src={`/games/${g.slug}.jpg`} alt="" className={`h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03] ${tile.scale}`} />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0a241c]/92 via-[#0a241c]/5 to-transparent" />
                  <span className={`absolute left-3 top-3 rounded-md border border-white/30 px-2.5 py-1 text-[10px] font-extrabold text-white ${tile.accent}`}>{tile.tag}</span>
                  <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
                    <h3 className="truncate font-display text-[30px] leading-none text-[#f7f4e9] drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)]">{g.name}</h3>
                    <DotBadge tone="indigo">{g.maxPlayers === 2 ? "1v1" : `${g.maxPlayers} players`}</DotBadge>
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p className="min-h-10 text-xs leading-relaxed text-[#6b6a60]">{blurb}</p>
                  {g.unavailable ? (
                    <div className="mt-auto pt-4">
                      <span className="block w-full cursor-not-allowed rounded-lg border border-dashed border-[#b8b09c] bg-[#f2efe6] px-3 py-2 text-center text-xs font-bold text-[#8b887b]">
                        Coming soon
                      </span>
                    </div>
                  ) : (
                    <div className="mt-auto grid grid-cols-3 gap-2 pt-4">
                      <Link href={`/games?join=${encodeURIComponent(g.slug)}#open`} className={`${btn.skySm} press w-full justify-center`}>
                        Join
                      </Link>
                      <Link href={`/games?host=${g.slug}#host`} className={`${btn.primarySm} press w-full justify-center`}>
                        Host
                      </Link>
                      <PracticeButton game={g.slug} action={createPracticeAction} />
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
            <p className="club-kicker">Waiting now</p>
            <h2 className="mt-2 font-display text-[30px] leading-none text-[#14171c]">{joinGame ? `Open ${joinGame.name} matches` : "Open matches"}</h2>
          </div>
          <span className="font-data text-xs font-semibold tabular-nums text-[#8b887b]">{visibleRooms.length} waiting</span>
        </div>

        {liveDataUnavailable && (
          <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Live match details are temporarily unavailable. You can still browse games and practice while we reconnect.
          </p>
        )}

        {visibleRooms.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#b8b09c] bg-[#fffdf8]/60 px-6 py-10 text-center">
            <p className="text-sm text-[#6b6a60]">{joinGame ? `No open ${joinGame.name} rooms right now. You can host one instead.` : "No open matches right now. Host one from any game card above."}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {joinGame && <Link href={`/games?host=${joinGame.slug}#host`} className={btn.primarySm}>Host {joinGame.name}</Link>}
              <Link href="/games" className={btn.ghostSm}>Browse all matches</Link>
            </div>
          </div>
        ) : (
          <div className="club-card overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead className="border-b border-[#d6cfbe] bg-[#e9e4d6]/70 text-xs font-semibold text-[#6b6a60]">
                <tr>
                  <th className="px-4 py-3">Match</th>
                  <th className="px-4 py-3">Players</th>
                  <th className="px-4 py-3">Entry</th>
                  <th className="px-4 py-3">Prize</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e7e1d3]">
                {visibleRooms.map((r) => {
                  const players = playersByRoom.get(Number(r.id)) ?? [];
                  const structure = parsePrizeStructure(r.prize_structure);
                  const mod = GAME_LIST.find((g) => g.slug === r.game);
                  return (
                    <tr key={r.id} className="transition-colors hover:bg-[#f7f4ea]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#e3ece6] text-[#10382b]">
                            <GameIcon slug={r.game} className="h-4.5 w-4.5" />
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-bold text-[#14171c]">{r.title}</p>
                            <p className="text-xs text-[#8b887b]">{mod?.name ?? r.game}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="flex -space-x-2">
                            {players.slice(0, 4).map((player) => (
                              <PlayerAvatar
                                key={player.user_id}
                                avatarKey={player.avatar_key}
                                userId={Number(player.user_id)}
                                label={`${player.display_name || player.username} avatar`}
                                size={28}
                                className="border-2 border-[#fffdf8]"
                              />
                            ))}
                          </span>
                          <span className="font-data text-xs font-semibold tabular-nums text-[#4c4b43]">{players.length}/{r.max_players}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {r.entry_fee > 0 ? (
                          <span className="rounded-full border border-[#e2cf9f] bg-[#f4e8c9] px-2.5 py-0.5 text-xs font-bold text-[#6b4c18]">
                            {r.entry_fee} cr
                          </span>
                        ) : (
                          <span className="rounded-full border border-[#c3d6a5] bg-[#e7f0d9] px-2.5 py-0.5 text-xs font-semibold text-[#2c5a1f]">
                            Free
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#6b6a60]">
                        {r.entry_fee > 0
                          ? structure.length === 1
                            ? "Winner takes all"
                            : structure.map((s) => `#${s.place} ${s.pct}%`).join(" · ")
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/play/${r.id}`} className={`${btn.skySm} press`}>
                          Join
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Host panel */}
      {hostGame && (
        <section id="host" className="club-card p-6">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="club-kicker">New room</p>
              <h2 className="mt-2 font-display text-[30px] leading-none text-[#14171c]">Host — {hostGame.name}</h2>
              <p className="mt-1 text-xs text-[#8b887b]">2 seats. Create the match, then share the invite link.</p>
            </div>
            <Link href="/games" className={btn.ghostSm}>
              Close
            </Link>
          </div>

          {!user ? (
            <div className="rounded-xl border border-[#d6cfbe] bg-[#f2efe6] px-5 py-6 text-center">
              <p className="text-sm text-[#6b6a60]">Sign in to host a match.</p>
              <Link href="/login" className={`mt-4 ${btn.primary}`}>
                Sign in
              </Link>
            </div>
          ) : (
            <form action={createRoomAction} className="grid gap-4 sm:grid-cols-3">
              <input type="hidden" name="game" value={hostGame.slug} />

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#4c4b43]">Choose entry amount (credits per player)</span>
                <select name="entry_fee" required defaultValue="" className={FIELD}>
                  <option value="" disabled>Choose an amount…</option>
                  <option value="0">0 credits — free room</option>
                  {[10, 25, 50, 100, 250, 500].map((amount) => (
                    <option key={amount} value={amount}>{amount} credits</option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-[#8b887b]">Choose the amount each player spends to join. This selection is required; free play is 0.</span>
              </label>

              {hostGame.slug === "chess" && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#4c4b43]">Minutes per side</span>
                  <input name="minutes_per_side" type="number" min={1} max={60} defaultValue={10} className={FIELD} />
                </label>
              )}
              {hostGame.slug === "match3" && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#4c4b43]">Round length (seconds)</span>
                  <input name="seconds" type="number" min={30} max={300} defaultValue={90} className={FIELD} />
                  <span className="mt-1 block text-xs text-slate-500">
                    Highest score at 0:00 wins. Exact tie → one 15s overtime, then draw &amp; refund.
                  </span>
                </label>
              )}
              {hostGame.slug === "quiz" && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#4c4b43]">Question category</span>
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
                  <span className="mt-1 block text-xs text-[#8b887b]">
                    Fixed 3:00 session blitz · unique unseen questions · Sudden Death on tie.
                  </span>
                </label>
              )}
              {hostGame.slug === "pool" && (
                <p className="self-end pb-2 text-xs leading-relaxed text-[#8b887b]">
                  15-second shot clock · casual 8-ball rules · timeout awards ball-in-hand.
                </p>
              )}
              {hostGame.slug === "penalty" && (
                <label className="block">
                  <span className="mb-1.5 block text-xs font-semibold text-[#4c4b43]">Penalty kicks each</span>
                  <select name="kicks_per_player" defaultValue="5" className={FIELD}>
                    <option value="3">3 kicks each — quick shootout</option>
                    <option value="5">5 kicks each — standard</option>
                    <option value="10">10 kicks each — long match</option>
                  </select>
                  <span className="mt-1 block text-xs leading-relaxed text-[#8b887b]">
                    Goals and saves both score points · roles alternate every kick · sudden-death pairs if level.
                  </span>
                </label>
              )}

              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#4c4b43]">Win pot split</span>
                <select name="prize_preset" defaultValue="winner" className={FIELD}>
                  <option value="winner">Winner takes all — 100%</option>
                  <option value="split60">1st 60% · 2nd 40%</option>
                  <option value="split503020">1st 50% · 2nd 30% · 3rd 20%</option>
                </select>
                <span className="mt-1 block text-xs text-[#8b887b]">
                  With 2 players the 3rd-place share is not paid.
                </span>
              </label>

              <label className="flex items-start gap-2.5 rounded-xl border border-[#e2cf9f] bg-[#f4e8c9]/70 px-3.5 py-3 text-xs leading-relaxed text-[#4c4b43] sm:col-span-3">
                <input type="checkbox" name="confirm_entry" value="yes" required className="mt-0.5 h-4 w-4 shrink-0 accent-[#10382b]" />
                <span>I confirm that the selected entry amount is what I pay to host my own room and that every joining player pays the same fixed amount.</span>
              </label>

              <div className="sm:col-span-3">
                <SubmitButton className={`${btn.primary} press`} label="Creating your match…">
                  Create match &amp; get invite link
                </SubmitButton>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
