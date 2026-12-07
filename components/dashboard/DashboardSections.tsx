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
    <span className="inline-flex items-center rounded-md bg-[#E9EAEE] px-2.5 py-1 text-xs font-bold tabular-nums text-[#323440]">
      {fee} cr entry
    </span>
  ) : (
    <span className="inline-flex items-center rounded-md bg-[#E9EAEE] px-2.5 py-1 text-xs font-bold text-[#323440]">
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
        <div className="flex flex-col gap-4 border-b border-[#D8DAE2] pb-4 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="text-xs font-bold text-[#5C6070]">Browse the circuit</p>
            <h2 id="events-heading" className="mt-1 font-display text-3xl font-bold leading-none text-[#171821] sm:text-[34px]">
              Open brackets
            </h2>
            <p className="mt-1.5 text-sm text-[#5C6070]">Find an event or challenge already waiting for an opponent.</p>
          </div>
          <label className="relative w-full lg:max-w-[300px]">
            <span className="sr-only">Search tournaments and lobbies</span>
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#686C79]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search events and matches"
              className="min-h-11 w-full rounded-lg border border-[#D8DAE2] bg-white py-2.5 pl-9 pr-4 text-sm text-[#171821] placeholder:text-[#686C79] outline-none transition-colors focus:border-[#171821] focus:ring-2 focus:ring-[#171821]/10"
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
              className={`min-h-11 shrink-0 cursor-pointer rounded-md border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821] ${
                game === slug
                  ? "border-[#D5F26E] bg-[#D5F26E] text-[#171821]"
                  : "border-[#D8DAE2] bg-white text-[#454856] hover:border-[#AAAEBB] hover:text-[#171821]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-4">
          {filteredTours.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-dashed border-[#C8CAD3] bg-white px-5 py-6">
              <p className="text-sm text-[#5C6070]">
                {tours.length === 0 ? "No brackets are open right now. Try free practice or create an event." : "No open brackets match those filters."}
              </p>
              <Link href="/tournaments" className="text-sm font-bold text-[#5C6070] underline decoration-[#AEB2C0] underline-offset-4 hover:text-[#171821]">
                See all tournaments
              </Link>
            </div>
          ) : (
            <div className="grid gap-3 xl:grid-cols-2">
              {filteredTours.slice(0, 4).map((t) => {
                const fill = Math.min(100, Math.round((t.regs / Math.max(1, t.capacity)) * 100));
                return (
                  <article key={t.id} className="group grid min-h-[194px] grid-cols-[104px_minmax(0,1fr)] overflow-hidden rounded-[17px] border border-[#D8DAE2] bg-white transition-colors hover:border-[#AEB2C0] sm:grid-cols-[128px_minmax(0,1fr)]">
                    <div className="relative min-h-full overflow-hidden bg-[#191923]">
                      <img src={t.art} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]" />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#101017]/85 via-[#101017]/10 to-transparent" />
                      <div className="absolute left-2 top-2"><Countdown target={t.starts_at} /></div>
                      <div className="absolute bottom-2.5 left-3 right-2 text-xs font-bold text-white">{t.game_name}</div>
                    </div>
                    <div className="flex min-w-0 flex-col p-3.5 sm:p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-[#686C79]">{fmtDateTime(t.starts_at)}</span>
                      </div>
                      <h3 className="mt-1 truncate font-display text-[23px] font-bold leading-tight text-[#171821] sm:text-[25px]">{t.title}</h3>
                      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold tabular-nums text-[#4A4D5A]">{t.regs} of {t.capacity} places</span>
                        <EntryLabel fee={t.entry_fee} />
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#E9EAEE]" role="progressbar" aria-label={`${t.regs} of ${t.capacity} places filled`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={fill}>
                        <div className="h-full rounded-full bg-[#D5F26E] transition-[width]" style={{ width: `${fill}%` }} />
                      </div>
                      {t.avatars.length > 0 && (
                        <div className="mt-2 flex items-center gap-2" aria-label="Registered players">
                          <span className="flex -space-x-2">
                            {t.avatars.slice(0, 4).map((player) => (
                              <PlayerAvatar key={player.userId} avatarKey={player.avatarKey} userId={player.userId} label={`${player.name} avatar`} size={25} className="border-2 border-white" />
                            ))}
                          </span>
                          <span className="text-xs font-semibold text-[#686C79]">{t.regs} player{t.regs === 1 ? "" : "s"} registered</span>
                        </div>
                      )}
                      <div className="mt-auto flex justify-end pt-3">
                        <Link href={`/tournaments/${t.id}`} className="inline-flex min-h-11 items-center rounded-md bg-[#D5F26E] px-3.5 text-xs font-bold text-[#171821] transition-colors hover:bg-[#C2E65A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821] focus-visible:ring-offset-2">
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
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#5C6070]">Live play</p>
            <h2 id="challenge-heading" className="mt-1 font-display text-3xl font-bold leading-none text-[#171821] sm:text-[34px]">
              Challenge board
            </h2>
            <p className="mt-1.5 text-sm text-[#5C6070]">Join a waiting player or check when the next bracket starts.</p>
          </div>
          <div className="inline-flex rounded-lg border border-[#D8DAE2] bg-[#E9EAEE] p-1" role="group" aria-label="Challenge board view">
            <button
              type="button"
              aria-pressed={tab === "lobbies"}
              onClick={() => setTab("lobbies")}
              className={`min-h-11 cursor-pointer rounded-md px-3 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821] ${tab === "lobbies" ? "bg-[#D5F26E] text-[#171821]" : "text-[#545866] hover:text-[#171821]"}`}
            >
              Open matches <span className="ml-1 tabular-nums">{filteredRooms.length}</span>
            </button>
            <button
              type="button"
              aria-pressed={tab === "schedule"}
              onClick={() => setTab("schedule")}
              className={`min-h-11 cursor-pointer rounded-md px-3 py-2 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821] ${tab === "schedule" ? "bg-[#D5F26E] text-[#171821]" : "text-[#545866] hover:text-[#171821]"}`}
            >
              Schedule <span className="ml-1 tabular-nums">{filteredTours.length}</span>
            </button>
          </div>
        </div>

        {tab === "lobbies" ? (
          filteredRooms.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#C8CAD3] bg-white p-5">
              <p className="text-sm text-[#5C6070]">
                {rooms.length === 0 ? "No open matches right now. Host one or warm up in free practice." : "No open matches match those filters."}
              </p>
              <Link href="/games" className="min-h-11 rounded-md bg-[#D5F26E] px-3.5 py-2 text-xs font-bold text-[#171821] transition-colors hover:bg-[#C2E65A]">
                Browse games
              </Link>
            </div>
          ) : (
            <>
              <div className="grid gap-3 md:hidden">
                {filteredRooms.map((r) => (
                  <article key={r.id} className="rounded-xl border border-[#D8DAE2] bg-white p-4">
                    <div className="flex items-start gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#E9EAEE] text-[#454856]">
                        <GameIcon slug={r.game} className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate font-bold text-[#171821]">{r.title}</h3>
                        <p className="mt-1 text-sm text-[#5C6070]">{r.game_name} · {r.players}/{r.max_players} players</p>
                      </div>
                      <EntryLabel fee={r.entry_fee} />
                    </div>
                    <Link href={`/play/${r.id}`} className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-md bg-[#D5F26E] px-4 text-sm font-bold text-[#171821] transition-colors hover:bg-[#C2E65A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821] focus-visible:ring-offset-2">
                      Join match
                    </Link>
                  </article>
                ))}
              </div>
              <div className="hidden overflow-x-auto rounded-xl border border-[#D8DAE2] bg-white md:block">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-[#D8DAE2] bg-[#F7F7F8] text-xs font-bold text-[#5C6070]">
                    <th className="px-4 py-3">Match</th>
                    <th className="px-4 py-3">Game</th>
                    <th className="px-4 py-3">Entry</th>
                    <th className="px-4 py-3">Seats</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECECF0]">
                  {filteredRooms.map((r) => (
                    <tr key={r.id} className="transition-colors hover:bg-[#F8F8FA]">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#E9EAEE] text-[#454856]">
                            <GameIcon slug={r.game} className="h-4.5 w-4.5" />
                          </span>
                          <span className="max-w-[240px] truncate font-bold text-[#171821]">{r.title}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-[#5C6070]">{r.game_name}</td>
                      <td className="px-4 py-3 tabular-nums"><EntryLabel fee={r.entry_fee} /></td>
                      <td className="px-4 py-3 font-mono text-xs font-semibold tabular-nums text-[#454856]">{r.players}/{r.max_players}</td>
                      <td className="px-4 py-3 text-right">
                        <Link href={`/play/${r.id}`} className="inline-flex min-h-11 items-center rounded-md bg-[#D5F26E] px-3.5 text-xs font-extrabold text-[#171821] transition-colors hover:bg-[#C2E65A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821] focus-visible:ring-offset-2">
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
          <div className="rounded-xl border border-dashed border-[#C8CAD3] bg-white p-5 text-sm text-[#5C6070]">
            {tours.length === 0 ? "No events are scheduled yet." : "No tournaments match those filters."}
          </div>
        ) : (
          <>
            <div className="grid gap-3 md:hidden">
              {filteredTours.map((t) => (
                <article key={t.id} className="rounded-xl border border-[#D8DAE2] bg-white p-4">
                  <p className="text-xs font-semibold text-[#5C6070]">{fmtDateTime(t.starts_at)}</p>
                  <h3 className="mt-1 font-display text-xl font-bold leading-tight text-[#171821]">{t.title}</h3>
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-[#5C6070]">
                    <span className="inline-flex items-center gap-1.5"><GameIcon slug={t.game} className="h-4 w-4" />{t.game_name}</span>
                    <span aria-hidden>·</span>
                    <span>{t.regs}/{t.capacity} places</span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <EntryLabel fee={t.entry_fee} />
                    <Link href={`/tournaments/${t.id}`} className="inline-flex min-h-11 items-center rounded-md bg-[#D5F26E] px-3.5 text-sm font-bold text-[#171821] transition-colors hover:bg-[#C2E65A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821] focus-visible:ring-offset-2">
                      View event
                    </Link>
                  </div>
                </article>
              ))}
            </div>
            <div className="hidden overflow-x-auto rounded-xl border border-[#D8DAE2] bg-white md:block">
            <table className="w-full min-w-[580px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#D8DAE2] bg-[#F7F7F8] text-xs font-bold text-[#5C6070]">
                  <th className="px-4 py-3">Starts</th>
                  <th className="px-4 py-3">Tournament</th>
                  <th className="px-4 py-3">Game</th>
                  <th className="px-4 py-3">Entry</th>
                  <th className="px-4 py-3">Places</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECECF0]">
                {filteredTours.map((t) => (
                  <tr key={t.id} className="transition-colors hover:bg-[#F8F8FA]">
                    <td className="whitespace-nowrap px-4 py-3 text-xs font-medium text-[#5C6070]">{fmtDateTime(t.starts_at)}</td>
                    <td className="max-w-[220px] truncate px-4 py-3 font-bold text-[#171821]">{t.title}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#454856]">
                        <GameIcon slug={t.game} className="h-4 w-4 text-[#5C6070]" />{t.game_name}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums"><EntryLabel fee={t.entry_fee} /></td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold tabular-nums text-[#454856]">{t.regs}/{t.capacity}</td>
                    <td className="px-4 py-3 text-right">
                      <Link href={`/tournaments/${t.id}`} className="inline-flex min-h-11 items-center rounded-md bg-[#D5F26E] px-3.5 text-xs font-bold text-[#171821] transition-colors hover:bg-[#C2E65A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#171821] focus-visible:ring-offset-2">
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
