"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import type { GameRankRow, GlobalRankRow } from "@/lib/leaderboard";

/** Link that also remembers the choice (leaderboard game/period) in the prefs cookie. */
export function PrefLink({
  href,
  patch,
  className,
  pressed,
  children,
}: {
  href: string;
  patch: Record<string, string>;
  className?: string;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      className={className}
      aria-pressed={pressed}
      onClick={() => {
        import("@/lib/preferencesClient")
          .then((m) => m.setPreference(patch))
          .catch(() => {});
      }}
    >
      {children}
    </Link>
  );
}

/** Soft-refreshes server data every 20s while the tab is visible. */
export function AutoRefresh({ intervalMs = 20000 }: { intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, intervalMs);
    return () => clearInterval(t);
  }, [intervalMs, router]);
  return null;
}

export function Movement({ movement }: { movement: number | null }) {
  if (movement === null)
    return (
      <span className="rounded border border-[#2EC5FF]/50 px-1.5 py-0.5 text-[10px] font-black text-[#2EC5FF]">NEW</span>
    );
  if (movement > 0)
    return (
      <span className="font-data text-sm font-bold tabular-nums text-[#2EC5FF]" title={`Up ${movement} place(s)`}>
        ▲ {movement}
      </span>
    );
  if (movement < 0)
    return (
      <span className="font-data text-sm font-bold tabular-nums text-rose-400" title={`Down ${Math.abs(movement)} place(s)`}>
        ▼ {Math.abs(movement)}
      </span>
    );
  return <span className="font-data text-sm font-bold text-[#f7f4e9]/40">—</span>;
}

function PlayerCell({ username, name, avatarKey, userId }: { username: string; name: string; avatarKey: string; userId: number }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <PlayerAvatar avatarKey={avatarKey} userId={userId} label={`${name} avatar`} size={32} className="shrink-0 border border-white/15" />
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold text-[#f7f4e9]">{name}</span>
        <span className="block truncate text-[11px] text-[#f7f4e9]/50">@{username}</span>
      </span>
    </span>
  );
}

const MEDAL = ["bg-[#F5C542] text-[#0B0F14]", "bg-[#e8e8e8] text-[#F5F7FA]", "bg-[#d99a5b] text-[#F5F7FA]"];

export function Podium({ top3 }: { top3: { username: string; name: string; avatarKey: string; userId: number; points: number; sub: string }[] }) {
  if (top3.length === 0) return null;
  const order = [top3[1], top3[0], top3[2]].filter(Boolean) as typeof top3;
  return (
    <div className="grid grid-cols-3 items-end gap-2 sm:gap-3" aria-label="Top three players">
      {order.map((p) => {
        const rank = top3.indexOf(p) + 1;
        const first = rank === 1;
        return (
          <Link
            key={p.username}
            href={`/players/${encodeURIComponent(p.username)}`}
            className={`nz-card flex flex-col items-center gap-1.5 px-2 text-center transition-colors hover:border-[#2EC5FF]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
              first ? "pb-5 pt-4 sm:pb-7" : "pb-4 pt-3"
            }`}
          >
            <span className={`grid font-data font-black tabular-nums ${first ? "h-9 w-9 place-items-center rounded-full text-base" : "h-7 w-7 place-items-center rounded-full text-sm"} ${MEDAL[rank - 1]}`}>
              {rank}
            </span>
            <PlayerAvatar avatarKey={p.avatarKey} userId={p.userId} label={`${p.name} avatar`} size={first ? 52 : 42} className="border border-white/20" />
            <span className="block max-w-full truncate text-sm font-bold text-[#f7f4e9]">{p.name}</span>
            <span className="font-data text-base font-bold tabular-nums text-[#2EC5FF]">{p.points.toLocaleString()}</span>
            <span className="text-[10px] font-semibold text-[#f7f4e9]/50">{p.sub}</span>
          </Link>
        );
      })}
    </div>
  );
}

export function GameBoard({ rows }: { rows: GameRankRow[] }) {
  if (rows.length === 0) return <LeaderboardEmpty />;
  return (
    <div className="nz-card overflow-hidden">
      <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-2 border-b border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-[#f7f4e9]/50 sm:grid-cols-[3rem_minmax(0,1fr)_6rem_6rem_5rem_4.5rem_4rem] sm:px-4">
        <span>#</span>
        <span>Player</span>
        <span className="hidden text-right sm:block">Points</span>
        <span className="hidden text-right sm:block">Level</span>
        <span className="hidden text-right sm:block">W / M</span>
        <span className="hidden text-right sm:block">Move</span>
        <span className="text-right sm:hidden">Pts</span>
      </div>
      <ul className="divide-y divide-white/[0.06]">
        {rows.map((r, i) => (
          <li key={r.userId}>
            <Link
              href={`/players/${encodeURIComponent(r.username)}`}
              className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 transition-colors hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2EC5FF] sm:grid-cols-[3rem_minmax(0,1fr)_6rem_6rem_5rem_4.5rem_4rem] sm:px-4"
            >
              <span className={`font-data text-lg font-black tabular-nums ${i < 3 ? "text-[#2EC5FF]" : "text-[#f7f4e9]/60"}`}>{i + 1}</span>
              <PlayerCell username={r.username} name={r.name} avatarKey={r.avatarKey} userId={r.userId} />
              <span className="hidden text-right font-data text-lg font-bold tabular-nums text-[#f7f4e9] sm:block">{r.points.toLocaleString()}</span>
              <span className="hidden text-right sm:block">
                <span className="rounded-md border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2 py-0.5 font-data text-sm font-bold tabular-nums text-[#2EC5FF]">Lv {r.level}</span>
              </span>
              <span className="hidden text-right font-data text-sm font-semibold tabular-nums text-[#f7f4e9]/70 sm:block">
                {r.wins} / {r.matches}
                <span className="block text-[10px] font-medium text-[#f7f4e9]/40">{r.winRate}% win rate</span>
              </span>
              <span className="hidden justify-self-end sm:block">
                <Movement movement={r.movement} />
              </span>
              <span className="text-right font-data text-lg font-bold tabular-nums text-[#f7f4e9] sm:hidden">{r.points.toLocaleString()}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function GlobalBoard({ rows }: { rows: GlobalRankRow[] }) {
  if (rows.length === 0) return <LeaderboardEmpty />;
  return (
    <div className="nz-card overflow-hidden">
      <div className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-2 border-b border-white/10 bg-white/[0.04] px-3 py-2 text-[10px] font-bold uppercase tracking-wider text-[#f7f4e9]/50 sm:grid-cols-[3rem_minmax(0,1fr)_6rem_6rem_6rem_6rem_4.5rem_4rem] sm:px-4">
        <span>#</span>
        <span>Player</span>
        <span className="hidden text-right sm:block">Points</span>
        <span className="hidden text-right sm:block">Level</span>
        <span className="hidden text-right sm:block">Hours</span>
        <span className="hidden text-right sm:block">Games</span>
        <span className="hidden text-right sm:block">Move</span>
        <span className="text-right sm:hidden">Pts</span>
      </div>
      <ul className="divide-y divide-white/[0.06]">
        {rows.map((r, i) => (
          <li key={r.userId}>
            <Link
              href={`/players/${encodeURIComponent(r.username)}`}
              className="grid grid-cols-[2.5rem_minmax(0,1fr)_auto] items-center gap-2 px-3 py-2.5 transition-colors hover:bg-white/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2EC5FF] sm:grid-cols-[3rem_minmax(0,1fr)_6rem_6rem_6rem_6rem_4.5rem_4rem] sm:px-4"
            >
              <span className={`font-data text-lg font-black tabular-nums ${i < 3 ? "text-[#2EC5FF]" : "text-[#f7f4e9]/60"}`}>{i + 1}</span>
              <PlayerCell username={r.username} name={r.name} avatarKey={r.avatarKey} userId={r.userId} />
              <span className="hidden text-right font-data text-lg font-bold tabular-nums text-[#f7f4e9] sm:block">{r.points.toLocaleString()}</span>
              <span className="hidden text-right sm:block">
                <span className="rounded-md border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2 py-0.5 font-data text-sm font-bold tabular-nums text-[#2EC5FF]">Lv {r.level}</span>
              </span>
              <span className="hidden text-right font-data text-sm font-semibold tabular-nums text-[#f7f4e9]/70 sm:block">{r.hours.toFixed(1)}h</span>
              <span className="hidden text-right font-data text-sm font-semibold tabular-nums text-[#f7f4e9]/70 sm:block">{r.gamesPlayed}</span>
              <span className="hidden justify-self-end sm:block">
                <Movement movement={r.movement} />
              </span>
              <span className="text-right font-data text-lg font-bold tabular-nums text-[#f7f4e9] sm:hidden">{r.points.toLocaleString()}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LeaderboardEmpty() {
  return (
    <div className="nz-card px-5 py-10 text-center">
      <p className="font-display text-[22px] text-[#f7f4e9]">No verified rankings yet</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-[#f7f4e9]/60">
        Rankings are earned from finished, credit-staked matches only — practice rooms and test
        accounts never count. Play a verified match and this board comes alive.
      </p>
      <Link href="/games" className="club-matchpoint mt-4 min-h-11 px-4 text-sm">
        Find a match
      </Link>
    </div>
  );
}
