"use client";

import { useEffect, useRef, useState } from "react";
import { useCountdown } from "./useCountdown";
import { sfx } from "./sound";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { GameIcon } from "@/components/GameIcon";

const SCORE_GUIDE: [string, string][] = [
  ["2 letters", "1 pt"],
  ["3 letters", "2 pts"],
  ["4 letters", "4 pts"],
  ["5 letters", "6 pts"],
  ["6 letters", "9 pts"],
  ["7 letters", "12 pts"],
];

function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function WordFrenzyBoard({
  view,
  me,
  onAct,
  busy,
}: {
  view: any;
  me: any;
  onAct: (payload: any) => void;
  busy: boolean;
}) {
  const gs = view.gameState;
  const players: any[] = view.players ?? [];
  const mySeat: number = gs?.yourSeat ?? view.yourSeat ?? 0;
  const remaining = useCountdown(gs?.msLeft, gs?.startedAt);
  const [word, setWord] = useState("");
  const [pending, setPending] = useState<{ word: string; at: number } | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "bad"; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const letters: string[] = (gs?.letters ?? []).map((l: string) => String(l).toUpperCase());
  const scores: number[] = gs?.scores ?? [];
  const wordCounts: number[] = gs?.wordCounts ?? [];
  const myWords: string[] = gs?.wordsBySeat?.[mySeat] ?? [];
  const recent: any[] = gs?.recent ?? [];
  const finished = view.state === "finished";
  const leaderSeat = (gs?.ranked?.[0]?.points ?? 0) > 0 ? gs.ranked[0].seat : -1;

  // Resolve the pending submission once the server view lands.
  useEffect(() => {
    if (!pending) return;
    if (myWords.includes(pending.word)) {
      setFeedback({ kind: "ok", text: `"${pending.word.toUpperCase()}" accepted` });
      sfx.pop(0);
      setPending(null);
      return;
    }
    if (Date.now() - pending.at > 1800) {
      setFeedback({ kind: "bad", text: `"${pending.word.toUpperCase()}" was rejected — check the letters or dictionary` });
      setPending(null);
    }
  }, [myWords, pending]);

  useEffect(() => {
    if (!feedback) return;
    const t = setTimeout(() => setFeedback(null), 2600);
    return () => clearTimeout(t);
  }, [feedback]);

  function submit() {
    const w = word.trim().toLowerCase();
    if (!w || busy || finished) return;
    if (myWords.includes(w)) {
      setFeedback({ kind: "bad", text: "You already submitted that word" });
      return;
    }
    sfx.swap();
    setPending({ word: w, at: Date.now() });
    setWord("");
    onAct({ word: w });
    inputRef.current?.focus();
  }

  if (!gs) return <p className="py-10 text-center text-sm text-zinc-500">Loading letters…</p>;

  const playerName = (seat: number) =>
    players.find((p) => Number(p.seat) === seat)?.display_name || players.find((p) => Number(p.seat) === seat)?.username || `Player ${seat + 1}`;

  return (
    <div className="space-y-3">
      {/* Timer */}
      <div className="mx-auto w-fit rounded-[8px] border border-[#2EC5FF]/40 bg-[#0D1526] px-6 py-2 text-center shadow-[0_0_24px_rgba(46,197,255,0.18)]">
        <div className={`font-data text-[34px] font-black leading-none tabular-nums ${remaining < 15000 && !finished ? "text-[#FF5C5C]" : "text-[#F5F7FA]"}`}>
          {fmtClock(finished ? 0 : remaining)}
        </div>
        <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-[#F5C542]">Time left</div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[250px_minmax(0,1fr)_250px]">
        {/* Players */}
        <section aria-label="Players" className="rounded-[8px] border border-white/10 bg-[#121821] p-3">
          <h3 className="flex items-center gap-2 text-sm font-bold text-[#F5F7FA]">
            <GameIcon slug="wordfrenzy" className="h-4 w-4 text-[#2EC5FF]" /> Players ({players.length})
          </h3>
          <ul className="mt-2 space-y-1.5">
            {players.map((p) => {
              const seat = Number(p.seat);
              const isLeader = seat === leaderSeat;
              return (
                <li
                  key={p.user_id}
                  className={`flex items-center gap-2.5 rounded-[8px] border px-2.5 py-2 ${
                    isLeader ? "border-[#F5C542]/60 bg-[#F5C542]/10" : "border-white/[0.06] bg-white/[0.03]"
                  }`}
                >
                  <PlayerAvatar avatarKey={p.avatar_key} userId={Number(p.user_id)} label={`${playerName(seat)} avatar`} size={36} className="shrink-0 border border-white/15" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-[#F5F7FA]">
                      {playerName(seat)} {isLeader && <span aria-label="leading" className="text-[#F5C542]">♛</span>}
                      {seat === mySeat && <span className="ml-1 text-[10px] font-bold text-[#2EC5FF]">YOU</span>}
                    </span>
                    <span className="block text-xs tabular-nums text-[#93A1B3]">{wordCounts[seat] ?? 0} words</span>
                  </span>
                  <span className="font-data text-lg font-black tabular-nums text-[#F5F7FA]">{scores[seat] ?? 0}</span>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Letters + input */}
        <section aria-label="Your letters" className="rounded-[8px] border border-[#2EC5FF]/30 bg-gradient-to-b from-[#0D1B33] to-[#121821] p-4 shadow-[0_0_28px_rgba(46,197,255,0.12)]">
          <p className="text-center text-sm font-bold text-[#F5F7FA]">Your letter set</p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5 sm:gap-2">
            {letters.map((l, i) => (
              <span
                key={i}
                className="grid h-12 w-11 place-items-center rounded-[8px] bg-[#F5F7FA] font-display text-[26px] font-black text-[#14235E] shadow-[0_3px_0_rgba(0,0,0,0.35)] sm:h-16 sm:w-14 sm:text-[34px]"
              >
                {l}
              </span>
            ))}
          </div>
          <p className="mt-3 text-center text-sm text-[#F5F7FA]/70">Form as many words as you can — longer words score more.</p>

          {!finished && (
            <form
              className="mt-4 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <input
                ref={inputRef}
                value={word}
                disabled={busy}
                onChange={(e) => setWord(e.target.value.replace(/[^a-zA-Z]/g, "").slice(0, 7))}
                placeholder="Type a word…"
                aria-label="Your word"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="nz-field min-h-12 flex-1 text-base font-semibold uppercase tracking-wider"
              />
              <button type="submit" disabled={busy || !word.trim()} className="club-matchpoint min-h-12 shrink-0 px-5 text-sm uppercase disabled:opacity-50">
                Submit
              </button>
            </form>
          )}
          {feedback && (
            <p
              role="status"
              className={`mt-2.5 rounded-[8px] border px-3 py-2 text-center text-sm font-bold ${
                feedback.kind === "ok"
                  ? "border-[#2EC5FF]/50 bg-[#2EC5FF]/10 text-[#7FE3FF]"
                  : "border-rose-400/50 bg-rose-500/10 text-rose-200"
              }`}
            >
              {feedback.text}
            </p>
          )}
          {myWords.length > 0 && (
            <p className="mt-2.5 flex flex-wrap justify-center gap-1.5" aria-label="Your accepted words">
              {myWords.slice(-10).map((w) => (
                <span key={w} className="rounded-[6px] border border-white/12 bg-white/[0.05] px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-[#F5F7FA]/80">
                  {w}
                </span>
              ))}
            </p>
          )}
        </section>

        {/* Leaderboard */}
        <section aria-label="Leaderboard" className="rounded-[8px] border border-white/10 bg-[#121821] p-3">
          <h3 className="text-sm font-bold text-[#F5F7FA]">Leaderboard</h3>
          <ol className="mt-2 space-y-1.5">
            {(gs.ranked ?? []).map((r: any, i: number) => (
              <li
                key={r.seat}
                className={`flex items-center gap-2.5 rounded-[8px] border px-2.5 py-2 ${
                  i === 0 && r.points > 0 ? "border-[#F5C542]/60 bg-[#F5C542]/10" : "border-white/[0.06] bg-white/[0.03]"
                }`}
              >
                <span className={`font-data text-base font-black tabular-nums ${i === 0 ? "text-[#F5C542]" : "text-[#93A1B3]"}`}>{i + 1}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-bold text-[#F5F7FA]">
                  {playerName(r.seat)}
                  {r.seat === mySeat && <span className="ml-1 text-[10px] font-bold text-[#2EC5FF]">YOU</span>}
                </span>
                <span className="text-[11px] tabular-nums text-[#93A1B3]">{r.words} words</span>
                <span className="font-data text-lg font-black tabular-nums text-[#F5F7FA]">{r.points}</span>
              </li>
            ))}
          </ol>
          <div className="mt-3 border-t border-white/10 pt-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#F5F7FA]/50">Scoring</p>
            <ul className="mt-1.5 space-y-1 text-xs text-[#F5F7FA]/70">
              {SCORE_GUIDE.map(([len, pts]) => (
                <li key={len} className="flex justify-between tabular-nums">
                  <span>{len}</span>
                  <span className="font-bold text-[#F5F7FA]">{pts}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>

      {/* Recent words */}
      <section aria-label="Recent words" className="rounded-[8px] border border-white/10 bg-[#121821] p-3">
        <h3 className="text-sm font-bold text-[#F5F7FA]">Recent words</h3>
        {recent.length === 0 ? (
          <p className="mt-2 text-sm text-[#93A1B3]">No words yet — be the first on the board.</p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {[...recent].reverse().map((r: any, i: number) => (
              <li key={`${r.at}-${i}`} className="rounded-[6px] border border-white/12 bg-white/[0.05] px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-[#F5F7FA]">
                {r.word}
                <span className="ml-1.5 font-semibold normal-case text-[#93A1B3]">
                  {playerName(r.seat)} · +{r.points}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
