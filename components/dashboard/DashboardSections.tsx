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

export type TourCategory = "live" | "upcoming" | "open" | "completed";

export interface TourCats {
  live: TourRow[];
  upcoming: TourRow[];
  open: TourRow[];
  completed: TourRow[];
}

const GAME_FILTERS: [string, string][] = [
  ["all", "Any game"],
  ["chess", "Chess"],
  ["match3", "Gem Rush"],
  ["quiz", "Quiz Duel"],
  ["pool", "8 Ball Pool"],
  ["penalty", "Penalty Shootout"],
];

const CATS: [TourCategory, string][] = [
  ["live", "Live"],
  ["upcoming", "Upcoming"],
  ["open", "Open now"],
  ["completed", "Completed"],
];

function fmtDateTime(x: string | null): string {
  if (!x) return "Schedule to be confirmed";
  const d = new Date(x);
  if (Number.isNaN(d.getTime())) return "Schedule to be confirmed";
  return `${d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" })} · ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}

function EntryLabel({ fee }: { fee: number }) {
  return fee > 0 ? (
    <span className="inline-flex shrink-0 items-center rounded-[6px] border border-amber-200/40 bg-amber-300/10 px-2.5 py-1 text-xs font-bold tabular-nums text-amber-200">
      {fee} cr
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center rounded-[6px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2.5 py-1 text-xs font-bold text-[#2EC5FF]">
      Free
    </span>
  );
}

export function DashboardSections({
  tours,
  rooms,
  heroSlot,
  featuredSlot,
  gamesSlot,
  tourCats,
}: {
  tours: TourRow[];
  rooms: LobbyRow[];
  heroSlot?: React.ReactNode;
  featuredSlot?: React.ReactNode;
  gamesSlot?: React.ReactNode;
  tourCats?: TourCats;
}) {
  const [q, setQ] = useState("");
  const [game, setGame] = useState("all");
  const [tab, setTab] = useState<"lobbies" | "schedule">(rooms.length > 0 ? "lobbies" : "schedule");
  const [cat, setCat] = useState<TourCategory>("open");

  const needle = q.trim().toLowerCase();
  const hit = (name: string, slug: string, gameName: string) =>
    (game === "all" || slug === game) &&
    (needle === "" || name.toLowerCase().includes(needle) || gameName.toLowerCase().includes(needle));
  const filteredTours = tours.filter((t) => hit(t.title, t.game, t.game_name));
  const filteredRooms = rooms.filter((r) => hit(r.title, r.game, r.game_name));

  const cats: TourCats = tourCats ?? { live: [], upcoming: [], open: tours, completed: [] };
  const catList = (cats[cat] ?? []).filter((t) => hit(t.title, t.game, t.game_name));

  const tabCls = (active: boolean) =>
    `min-h-11 cursor-pointer rounded-[8px] px-3.5 py-2 text-xs font-bold transition-all active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
      active ? "bg-[#2EC5FF] text-[#0B0F14]" : "border border-white/15 bg-white/[0.04] text-[#F5F7FA]/70 hover:border-[#2EC5FF]/60 hover:text-white"
    }`;

  return (
    <div className="space-y-10">
      {heroSlot}
      {featuredSlot}
      {gamesSlot}

      <section aria-labelledby="events-heading">
        <div className="nz-rule flex flex-col gap-4 pb-4 pt-5 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <p className="club-kicker club-kicker--light">Tournaments</p>
            <h2 id="events-heading" className="mt-2 font-display text-[34px] font-extrabold italic uppercase leading-none text-[#F5F7FA] sm:text-[42px]">
              Brackets
            </h2>
            <p className="mt-2 text-sm text-[#F5F7FA]/60">Live, upcoming, open and completed — real seats, real entry fees.</p>
          </div>
          <label className="relative w-full lg:max-w-[300px]">
            <span className="sr-only">Search tournaments and lobbies</span>
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#F5F7FA]/40" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search events and matches"
              className="nz-field pl-9"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Tournament category">
          {CATS.map(([key, label]) => (
            <button key={key} type="button" onClick={() => setCat(key)} aria-pressed={cat === key} className={tabCls(cat === key)}>
              {label} <span className="ml-1 tabular-nums opacity-80">{cats[key].length}</span>
            </button>
          ))}
        </div>

        <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filter by game">
          {GAME_FILTERS.map(([slug, label]) => (
            <button
              key={slug}
              type="button"
              onClick={() => setGame(slug)}
              aria-pressed={game === slug}
              className={`min-h-10 shrink-0 cursor-pointer rounded-[8px] border px-3 py-2 text-xs font-semibold transition-all active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
                game === slug
                  ? "border-[#2EC5FF] bg-[#2EC5FF] text-[#0B0F14]"
                  : "border-white/15 bg-white/[0.04] text-[#F5F7FA]/70 hover:border-[#2EC5FF]/60 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="mt-4">
          {catList.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-[8px] border border-dashed border-white/15 bg-white/[0.03] px-5 py-6">
              <p className="text-sm text-[#F5F7FA]/60">
                {cats[cat].length === 0
                  ? cat === "completed"
                    ? "No completed tournaments yet."
                    : "No tournaments here right now. Host the first event or warm up free."
                  : "No tournaments match those filters."}
              </p>
              <Link href="/tournaments" className="text-sm font-bold text-[#2EC5FF] underline decoration-[#2EC5FF]/50 underline-offset-4 hover:text-white">
                See all tournaments
              </Link>
            </div>
          ) : (
            <div className="grid gap-3 xl:grid-cols-2">
              {catList.slice(0, 4).map((t) => {
                const fill = Math.min(100, Math.round((t.regs / Math.max(1, t.capacity)) * 100));
                return (
                  <article key={t.id} className="nz-card group grid min-h-[194px] grid-cols-[104px_minmax(0,1fr)] overflow-hidden transition-colors hover:border-[#2EC5FF]/50 sm:grid-cols-[128px_minmax(0,1fr)]">
                    <div className="relative min-h-full overflow-hidden bg-[#10382b]">
                      <img src={t.art} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]" />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#0a241c]/90 via-[#0a241c]/10 to-transparent" />
                      <div className="absolute left-2 top-2"><Countdown target={t.starts_at} /></div>
                      <div className="absolute bottom-2.5 left-3 right-2 text-[11px] font-bold text-[#f7f4e9]">{t.game_name}</div>
                    </div>
                    <div className="flex min-w-0 flex-col p-3.5 sm:p-4">
                      <span className="truncate text-[11px] font-semibold text-[#F5F7FA]/50">{fmtDateTime(t.starts_at)}</span>
                      <h3 className="mt-1 truncate font-display text-[26px] font-bold italic uppercase leading-tight text-[#F5F7FA]">{t.title}</h3>
                      <div className="mt-3 flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold tabular-nums text-[#F5F7FA]/70">{t.regs} of {t.capacity} places</span>
                        <EntryLabel fee={t.entry_fee} />
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label={`${t.regs} of ${t.capacity} places filled`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={fill}>
                        <div className="h-full rounded-full bg-[#2EC5FF]" style={{ width: `${fill}%` }} />
                      </div>
                      {t.avatars.length > 0 && (
                        <div className="mt-2 flex items-center gap-2" aria-label="Registered players">
                          <span className="flex -space-x-2">
                            {t.avatars.slice(0, 4).map((player) => (
                              <PlayerAvatar key={player.userId} avatarKey={player.avatarKey} userId={player.userId} label={`${player.name} avatar`} size={25} className="border-2 border-[#151a17]" />
                            ))}
                          </span>
                          <span className="text-[10px] font-semibold text-[#F5F7FA]/50">{t.regs} registered</span>
                        </div>
                      )}
                      <div className="mt-auto flex justify-end pt-3">
                        <Link href={`/tournaments/${t.id}`} className="club-matchpoint min-h-10 px-4 text-xs">
                          View bracket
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
        <div className="nz-rule mb-4 flex flex-wrap items-end justify-between gap-3 pt-5">
          <div>
            <p className="club-kicker club-kicker--light">Live lobbies</p>
            <h2 id="challenge-heading" className="mt-2 font-display text-[34px] font-extrabold italic uppercase leading-none text-[#F5F7FA] sm:text-[42px]">
              Open matches
            </h2>
            <p className="mt-2 text-sm text-[#F5F7FA]/60">Grab a waiting seat — or check the bracket schedule.</p>
          </div>
          <div className="inline-flex rounded-[8px] border border-white/15 bg-white/[0.04] p-1" role="group" aria-label="Challenge board view">
            <button type="button" aria-pressed={tab === "lobbies"} onClick={() => setTab("lobbies")} className={tabCls(tab === "lobbies")}>
              Open matches <span className="ml-1 tabular-nums">{filteredRooms.length}</span>
            </button>
            <button type="button" aria-pressed={tab === "schedule"} onClick={() => setTab("schedule")} className={tabCls(tab === "schedule")}>
              Schedule <span className="ml-1 tabular-nums">{filteredTours.length}</span>
            </button>
          </div>
        </div>

        {tab === "lobbies" ? (
          filteredRooms.length === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-dashed border-white/15 bg-white/[0.03] p-5">
              <p className="text-sm text-[#F5F7FA]/60">
                {rooms.length === 0 ? "No open matches right now. Host one or warm up in free practice." : "No open matches match those filters."}
              </p>
              <Link href="/games" className="nz-ghost">
                Browse games
              </Link>
            </div>
          ) : (
            <ul className="space-y-2">
              {filteredRooms.map((r) => (
                <li key={r.id} className="nz-card flex flex-wrap items-center gap-3 px-3 py-2.5 transition-colors hover:border-[#2EC5FF]/50 sm:px-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] bg-[#2EC5FF]/10 text-[#2EC5FF]">
                    <GameIcon slug={r.game} className="h-5 w-5" />
                  </span>
                  <span className="min-w-[160px] flex-1">
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#FF5C5C]" aria-hidden />
                      <span className="truncate font-bold text-[#F5F7FA]">{r.title}</span>
                    </span>
                    <span className="mt-0.5 block text-xs text-[#F5F7FA]/55">{r.game_name}</span>
                  </span>
                  <span className="font-data text-sm font-semibold tabular-nums text-[#F5F7FA]/70">
                    {r.players}/{r.max_players} players
                  </span>
                  <EntryLabel fee={r.entry_fee} />
                  <Link href={`/play/${r.id}`} className="club-matchpoint min-h-10 px-4 text-xs">
                    Join match
                  </Link>
                </li>
              ))}
            </ul>
          )
        ) : filteredTours.length === 0 ? (
          <div className="rounded-[8px] border border-dashed border-white/15 bg-white/[0.03] p-5 text-sm text-[#F5F7FA]/60">
            {tours.length === 0 ? "No events are scheduled yet." : "No tournaments match those filters."}
          </div>
        ) : (
          <ul className="space-y-2">
            {filteredTours.map((t) => (
              <li key={t.id} className="nz-card flex flex-wrap items-center gap-3 px-3 py-2.5 transition-colors hover:border-[#2EC5FF]/50 sm:px-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] bg-[#2EC5FF]/10 text-[#2EC5FF]">
                  <GameIcon slug={t.game} className="h-5 w-5" />
                </span>
                <span className="min-w-[160px] flex-1">
                  <span className="block truncate font-display text-[19px] font-bold italic uppercase leading-tight text-[#F5F7FA]">{t.title}</span>
                  <span className="mt-0.5 block text-xs tabular-nums text-[#F5F7FA]/55">
                    {fmtDateTime(t.starts_at)} · {t.game_name}
                  </span>
                </span>
                <span className="font-data text-sm font-semibold tabular-nums text-[#F5F7FA]/70">
                  {t.regs}/{t.capacity} places
                </span>
                <EntryLabel fee={t.entry_fee} />
                <Link href={`/tournaments/${t.id}`} className="club-matchpoint min-h-10 px-4 text-xs">
                  View bracket
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
