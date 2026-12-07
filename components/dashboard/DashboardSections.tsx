"use client";

import Link from "next/link";
import { useState } from "react";
import { GameIcon } from "@/components/GameIcon";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { Countdown } from "./Countdown";

export interface TourRow {
  id: number;
  title: string;
  game: string;
  game_name: string;
  entry_fee: number;
  capacity: number;
  starts_at: string | null;
  regs: number;
  avatars: { userId: number; name: string; avatarKey: string }[];
  art: string;
}

export interface LobbyRow {
  id: number;
  title: string;
  game: string;
  game_name: string;
  entry_fee: number;
  players: number;
  max_players: number;
}

const GAME_FILTERS: [string, string][] = [
  ["all", "Any game"],
  ["chess", "Chess"],
  ["match3", "Match-3"],
  ["quiz", "Quiz"],
  ["pool", "Pool"],
  ["penalty", "Penalty"],
];

function fmtDateTime(x: string | null): string {
  if (!x) return "Schedule to be confirmed";
  const d = new Date(x);
  if (Number.isNaN(d.getTime())) return "Schedule to be confirmed";
  return `${d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" })} · ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

function EntryLabel({ fee }: { fee: number }) {
  return fee > 0 ? (
    <span className="inline-flex items-center rounded-md border border-[#e2cf9f] bg-[#f4e8c9] px-2.5 py-1 text-xs font-bold tabular-nums text-[#6b4c18]">
      {fee} cr entry
    </span>
  ) : (
    <span className="inline-flex items-center rounded-md border border-[#c3d6a5] bg-[#e7f0d9] px-2.5 py-1 text-xs font-bold text-[#2c5a1f]">
      Free entry
    </span>
  );
}

export function DashboardSections({
  tours,
  rooms,
  heroSlot,
  gamesSlot,
}: {
  tours: TourRow[];
  rooms: LobbyRow[];
  heroSlot?: React.ReactNode;
  gamesSlot?: React.ReactNode;
}) {
  const [q, setQ] = useState("");
  const [game, setGame] = useState("all");
  const [tab, setTab] = useState<"lobbies" | "schedule">(rooms.length > 0 ? "lobbies" : "schedule");

  const needle = q.trim().toLowerCase();
  const hit = (name: string, slug: string, gameName: string) =>
    (game === "all" || slug === game) &&
    (needle === "" || name.toLowerCase().includes(needle) || gameName.toLowerCase().includes(needle));
  const filteredTours = tours.filter((t) => hit(t.title, t.game, t.game_name));
  const filteredRooms = rooms.filter((r) => hit(r.title, r.game, r.game_name));

  return (
    <div className="space-y-10">
      {heroSlot}
      {gamesSlot}

      <section aria-labelledby="events-heading">
        <div className="club-rule flex flex-col gap-4 pb-4 pt-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="club-kicker">Browse the circuit</p>
            <h2 id="events-heading" className="mt-2 font-display text-[34px] leading-none text-[#14171c] sm:text-[42px]">
              Open brackets
            </h2>
            <p className="mt-2 text-sm text-[#6b6a60]">Find an event or challenge already waiting for an opponent.</p>
          </div>
          <label className="relative w-full lg:max-w-[300px]">
            <span className="sr-only">Search tournaments and lobbies</span>
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b887b]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search events and matches"
              className="club-field pl-9"
            />
          </label>
        </div>

        <div className="mt-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by game">
          {GAME_FILTERS.map(([slug, label]) => (
            <button
              key={slug}
              type="button"
              onClick={() => setGame(slug)}
              aria-pressed={game === slug}
              className={`min-h-11 shrink-0 cursor-pointer rounded-lg border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6] ${
                game === slug
                  ? "border-[#14171c] bg-[#14171c] text-[#c9f04b]"
                  : "border-[#d6cfbe] bg-[#fffdf8] text-[#4c4b43] hover:border-[#b8b09c] hover:text-[#14171c]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-4">
          {filteredTours.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-[#b8b09c] bg-[#fffdf8]/60 px-5 py-6">
              <p className="text-sm text-[#6b6a60]">
                {tours.length === 0 ? "No brackets are open right now. Try free practice or create an event." : "No open brackets match those filters."}
              </p>
              <Link href="/tournaments" className="text-sm font-bold text-[#10382b] underline decoration-[#b8b09c] underline-offset-4 hover:text-[#1a5240]">
                See all tournaments
              </Link>
            </div>
          ) : (
            <div className="grid gap-3 xl:grid-cols-2">
              {filteredTours.slice(0, 4).map((t) => {
                const fill = Math.min(100, Math.round((t.regs / Math.max(1, t.capacity)) * 100));
                return (
                  <article key={t.id} className="club-card group grid min-h-[194px] grid-cols-[104px_minmax(0,1fr)] overflow-hidden transition-colors hover:border-[#b8b09c] sm:grid-cols-[128px_minmax(0,1fr)]">
                    <div className="relative min-h-full overflow-hidden bg-[#10382b]">
                      <img src={t.art} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0a241c]/90 via-[#0a241c]/10 to-transparent" />
                      <div className="absolute left-2 top-2"><Countdown target={t.starts_at} /></div>
                      <div className="absolute bottom-2.5 left-3 right-2 text-[11px] font-bold text-[#f7f4e9]">{t.game_name}</div>
                    </div>
                    <div className="flex min-w-0 flex-col p-3.5 sm:p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[11px] font-semibold text-[#8b887b]">{fmtDateTime(t.starts_at)}</span>
                      </div>
                      <h3 className="mt-1 truncate font-display text-[23px] leading-tight text-[#14171c] sm:text-[26px]">{t.title}</h3>
                      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold tabular-nums text-[#4c4b43]">{t.regs} of {t.capacity} places</span>
                        <EntryLabel fee={t.entry_fee} />
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#e2dccd]" role="progressbar" aria-label={`${t.regs} of ${t.capacity} places filled`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={fill}>
                        <div className="h-full rounded-full bg-[#10382b]" style={{ width: `${fill}%` }} />
                      </div>
                      {t.avatars.length > 0 && (
                        <div className="mt-2 flex items-center gap-2" aria-label="Registered players">
                          <span className="flex -space-x-2">
                            {t.avatars.slice(0, 4).map((player) => (
                              <PlayerAvatar key={player.userId} avatarKey={player.avatarKey} userId={player.userId} label={`${player.name} avatar`} size={25} className="border-2 border-[#fffdf8]" />
                            ))}
                          </span>
                          <span className="text-[10px] font-semibold text-[#8b887b]">{t.regs} player{t.regs === 1 ? "" : "s"} registered</span>
                        </div>
                      )}
                      <div className="mt-auto flex justify-end pt-3">
                        <Link href={`/tournaments/${t.id}`} className="club-solid min-h-9 px-3.5 text-xs">
                          View event
                        </Link>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="challenge-heading">
        <div className="club-rule mb-4 flex flex-wrap items-end justify-between gap-3 pt-5">
          <div>
            <p className="club-kicker">Live play</p>
            <h2 id="challenge-heading" className="mt-2 font-display text-[34px] leading-none text-[#14171c] sm:text-[42px]">
              Challenge board
            </h2>
            <p className="mt-2 text-sm text-[#6b6a60]">Join a waiting player or check when the next bracket starts.</p>
          </div>
          <div className="inline-flex rounded-lg border border-[#d6cfbe] bg-[#e9e4d6] p-1" role="group" aria-label="Challenge board view">
            <button
              type="button"
              aria-pressed={tab === "lobbies"}
              onClick={() => setTab("lobbies")}
              className={`min-h-11 cursor-pointer rounded-md px-3 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] ${tab === "lobbies" ? "bg-[#14171c] text-[#c9f04b]" : "text-[#5d5b51] hover:text-[#14171c]"}`}
            >
              Open matches <span className="ml-1 tabular-nums">{filteredRooms.length}</span>
            </button>
            <button
              type="button"
              aria-pressed={tab === "schedule"}
              onClick={() => setTab("schedule")}
              className={`min-h-11 cursor-pointer rounded-md px-3 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] ${tab === "schedule" ? "bg-[#14171c] text-[#c9f04b]" : "text-[#5d5b51] hover:text-[#14171c]"}`}
            >
              Schedule <span className="ml-1 tabular-nums">{filteredTours.length}</span>
            </button>
          </div>
        </div>

        {tab === "lobbies" ? (
          filteredRooms.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#b8b09c] bg-[#fffdf8]/60 p-5">
              <p className="text-sm text-[#6b6a60]">
                {rooms.length === 0 ? "No open matches right now. Host one or warm up in free practice." : "No open matches match those filters."}
              </p>
              <Link href="/games" className="club-ghost">
                Browse games
              </Link>
            </div>
          ) : (
            <>
              <div className="grid gap-3 md:hidden">
                {filteredRooms.map((r) => (
                  <article key={r.id} className="club-card p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#e3ece6] text-[#10382b]">
                        <GameIcon slug={r.game} className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-bold text-[#14171c]">{r.title}</h3>
                        <p className="mt-1 text-sm text-[#6b6a60]">{r.game_name} · {r.players}/{r.max_players} players</p>
                      </div>
                      <EntryLabel fee={r.entry_fee} />
                    </div>
                    <Link href={`/play/${r.id}`} className="club-matchpoint mt-3 min-h-11 w-full px-4 text-sm">
                      Join match
                    </Link>
                  </article>
                ))}
              </div>
              <div className="club-card hidden overflow-x-auto md:block">
                <table className="w-full min-w-[560px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#d6cfbe] bg-[#e9e4d6]/70 text-xs font-bold text-[#6b6a60]">
                      <th className="px-4 py-3">Match</th>
                      <th className="px-4 py-3">Game</th>
                      <th className="px-4 py-3">Entry</th>
                      <th className="px-4 py-3">Seats</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e7e1d3]">
                    {filteredRooms.map((r) => (
                      <tr key={r.id} className="transition-colors hover:bg-[#f7f4ea]">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#e3ece6] text-[#10382b]">
                              <GameIcon slug={r.game} className="h-4.5 w-4.5" />
                            </span>
                            <span className="max-w-[240px] truncate font-bold text-[#14171c]">{r.title}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#6b6a60]">{r.game_name}</td>
                        <td className="px-4 py-3 tabular-nums"><EntryLabel fee={r.entry_fee} /></td>
                        <td className="px-4 py-3 font-data text-xs font-semibold tabular-nums text-[#4c4b43]">{r.players}/{r.max_players}</td>
                        <td className="px-4 py-3 text-right">
                          <Link href={`/play/${r.id}`} className="club-matchpoint min-h-11 px-3.5 text-xs">
                            Join match
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )
        ) : filteredTours.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#b8b09c] bg-[#fffdf8]/60 p-5 text-sm text-[#6b6a60]">
            {tours.length === 0 ? "No events are scheduled yet." : "No tournaments match those filters."}
          </div>
        ) : (
          <>
            <div className="grid gap-3 md:hidden">
              {filteredTours.map((t) => (
                <article key={t.id} className="club-card p-4">
                  <p className="text-xs font-semibold text-[#8b887b]">{fmtDateTime(t.starts_at)}</p>
                  <h3 className="mt-1 font-display text-[21px] leading-tight text-[#14171c]">{t.title}</h3>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#6b6a60]">
                    <span className="inline-flex items-center gap-1.5"><GameIcon slug={t.game} className="h-4 w-4" />{t.game_name}</span>
                    <span aria-hidden>·</span>
                    <span>{t.regs}/{t.capacity} places</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <EntryLabel fee={t.entry_fee} />
                    <Link href={`/tournaments/${t.id}`} className="club-solid min-h-11 px-3.5 text-sm">
                      View event
                    </Link>
                  </div>
                </article>
              ))}
            </div>
            <div className="club-card hidden overflow-x-auto md:block">
              <table className="w-full min-w-[580px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#d6cfbe] bg-[#e9e4d6]/70 text-xs font-bold text-[#6b6a60]">
                    <th className="px-4 py-3">Starts</th>
                    <th className="px-4 py-3">Tournament</th>
                    <th className="px-4 py-3">Game</th>
                    <th className="px-4 py-3">Entry</th>
                    <th className="px-4 py-3">Places</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e7e1d3]">
                  {filteredTours.map((t) => (
                    <tr key={t.id} className="transition-colors hover:bg-[#f7f4ea]">
                      <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-[#6b6a60]">{fmtDateTime(t.starts_at)}</td>
                      <td className="max-w-[220px] truncate px-4 py-3 font-bold text-[#14171c]">{t.title}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4c4b43]">
                          <GameIcon slug={t.game} className="h-4 w-4 text-[#10382b]" />{t.game_name}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums"><EntryLabel fee={t.entry_fee} /></td>
                      <td className="whitespace-nowrap px-4 py-3 font-data text-xs font-semibold tabular-nums text-[#4c4b43]">{t.regs}/{t.capacity}</td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/tournaments/${t.id}`} className="club-solid min-h-11 px-3.5 text-xs">
                          View event
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
