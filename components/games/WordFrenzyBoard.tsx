"use client";

import { useEffect, useRef, useState } from "react";
import { useCountdown } from "./useCountdown";
import { sfx } from "./sound";
import { PlayerAvatar } from "@/components/PlayerAvatar";

const SCORE_BY_LEN = [0, 0, 2, 4, 6, 9, 12]; // index = word length (3..7)

function fmtClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function WordFrenzyBoard({
  view,
  me,
  onAct,
  soundOn,
  onToggleSound,
}: {
  view: any;
  me: any;
  onAct: (payload: any) => void;
  soundOn?: boolean;
  onToggleSound?: () => void;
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
  const myWords: string[] = gs?.wordsBySeat?.[mySeat] ?? [];
  const finished = view.state === "finished";
  const leaderSeat = (gs?.ranked?.[0]?.points ?? 0) > 0 ? gs.ranked[0].seat : -1;

  // Resolve the pending submission once the server view lands.
  useEffect(() => {
    if (!pending) return;
    if (myWords.includes(pending.word)) {
      const pts = SCORE_BY_LEN[pending.word.length] ?? 0;
      setFeedback({
        kind: "ok",
        text: `"${pending.word.toUpperCase()}" accepted · ${pending.word.length} letters · +${pts} pts`,
      });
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
    if (!w || finished) return;
    if (myWords.includes(w)) {
      setFeedback({ kind: "bad", text: "You already submitted that word" });
      return;
    }
    sfx.swap();
    setPending({ word: w, at: Date.now() });
    setWord("");
    onAct({ word: w });
    inputRef.current?.focus({ preventScroll: true });
  }

  if (!gs) return <p className="py-10 text-center text-sm text-zinc-500">Loading letters…</p>;

  const playerName = (seat: number) =>
    players.find((p) => Number(p.seat) === seat)?.name || players.find((p) => Number(p.seat) === seat)?.username || `Player ${seat + 1}`;

  const urgent = remaining < 15000 && !finished;
  const wordUp = word.toUpperCase();
  // Dim letter tiles already used by the word being typed.
  const wordLetterCounts = new Map<string, number>();
  for (const ch of wordUp) wordLetterCounts.set(ch, (wordLetterCounts.get(ch) ?? 0) + 1);
  const seenLetter = new Map<string, number>();
  const tileUsed = letters.map((l) => {
    const ord = seenLetter.get(l) ?? 0;
    seenLetter.set(l, ord + 1);
    return ord < (wordLetterCounts.get(l) ?? 0);
  });
  const myPts = scores[mySeat] ?? 0;
  // Avatars sit right under the timer. They scale down as the lobby grows so
  // 3, 4 or 8 players never push the letters off the screen.
  const avatarSize = players.length <= 2 ? 44 : players.length <= 4 ? 34 : players.length <= 6 ? 28 : 24;
  const chipTight = players.length > 2;

  return (
    <div
      className="mx-auto w-full max-w-[640px] space-y-4 rounded-[24px] border border-white/10 p-4 shadow-[0_24px_60px_-30px_rgba(0,0,0,0.9)] sm:p-6"
      style={{
        background:
          "repeating-linear-gradient(115deg, transparent 0, transparent 46px, rgba(255,255,255,0.025) 46px, rgba(255,255,255,0.025) 47px), linear-gradient(160deg, #101a3d 0%, #0a1030 48%, #05081f 100%)",
      }}
    >
      {/* Title + status */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-[30px] font-extrabold italic leading-none tracking-tight">
            <span className="text-[#F5F7FA]">Word </span>
            <span className="bg-gradient-to-r from-[#a855f7] to-[#2EC5FF] bg-clip-text text-transparent">Frenzy</span>
          </h2>
          {view.isPractice && (
            <p className="mt-1 text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300/90">
              Practice · {view.practiceDifficulty ?? "medium"} bot
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {onToggleSound && (
            <button
              type="button"
              onClick={onToggleSound}
              className={`press grid h-8 w-8 shrink-0 place-items-center rounded-full border transition-colors ${soundOn ? "border-[#2EC5FF]/60 bg-[#2EC5FF]/10 text-[#2EC5FF]" : "border-white/15 bg-white/[0.04] text-[#93A1B3] hover:text-white"}`}
              aria-label={soundOn ? "Sound on — tap to mute" : "Sound off — tap to unmute"}
              title={soundOn ? "Sound on" : "Sound off"}
            >
              {soundOn ? (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M11 5 6 9H3v6h3l5 4Z" />
                  <path d="M15.5 8.5a5 5 0 0 1 0 7" />
                  <path d="M18.5 5.5a9 9 0 0 1 0 13" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M11 5 6 9H3v6h3l5 4Z" />
                  <path d="m16 9 6 6M22 9l-6 6" />
                </svg>
              )}
            </button>
          )}
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-emerald-300">
            <span className={`h-1.5 w-1.5 rounded-full bg-emerald-300 ${finished ? "" : "animate-pulse"}`} aria-hidden />
            {finished ? "Finished" : "Live"}
          </span>
        </div>
      </div>

      {/* Timer bar */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-[16px] border border-white/10 bg-[#0a1230]/80 px-3.5 py-2.5 sm:px-5">
        <span className="flex items-center gap-1.5 text-xs font-bold text-[#AEB9C6] sm:text-sm">
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#93A1B3]" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="9" cy="8" r="3.2" />
            <path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6S13.9 16 14.5 19" />
            <circle cx="17" cy="9" r="2.4" />
            <path d="M15.5 14.6c2.3.2 4.2 1.6 4.9 4.4" />
          </svg>
          <span className="truncate">{players.length} Players</span>
        </span>
        <span
          className={`flex items-center gap-2 rounded-full border-2 px-4 py-1.5 sm:px-6 ${urgent ? "border-rose-400 bg-rose-500/15" : "border-amber-300 bg-[#171106]"}`}
          style={urgent ? undefined : { boxShadow: "0 0 18px rgba(245,176,55,0.35)" }}
          role="timer"
          aria-label={`Time left ${fmtClock(finished ? 0 : remaining)}`}
        >
          <svg viewBox="0 0 24 24" className={`h-6 w-6 ${urgent ? "text-rose-300" : "text-amber-300"}`} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="13.5" r="7.5" />
            <path d="M12 9.5v4l2.8 1.8M9.5 2.8h5M12 2.8V6" />
          </svg>
          <span className={`font-data text-[26px] font-black leading-none tabular-nums sm:text-[30px] ${urgent ? "text-rose-200" : "text-white"}`}>
            {fmtClock(finished ? 0 : remaining)}
          </span>
        </span>
        <span className="text-right text-xs font-bold text-[#AEB9C6] sm:text-sm">Round 1 / 1</span>
      </div>

      {/* Player chips */}
      {players.length > 0 && (
        <div className={`grid ${chipTight ? "gap-1.5" : "gap-2"}`} style={{ gridTemplateColumns: `repeat(${players.length}, minmax(0, 1fr))` }} aria-label="Players">
          {players.map((p) => {
            const seat = Number(p.seat);
            const isLeader = seat === leaderSeat;
            const isMe = seat === mySeat;
            return (
              <div
                key={p.userId ?? p.seat}
                className={`flex min-w-0 flex-col items-center rounded-[14px] border text-center ${
                  chipTight ? "gap-0.5 px-0.5 py-1.5" : "gap-1 px-1.5 py-2.5"
                } ${isLeader ? "border-amber-300/50 bg-amber-300/[0.07]" : "border-white/[0.07] bg-white/[0.03]"}`}
                style={isLeader ? { boxShadow: "inset 0 -3px 0 #F5C542" } : undefined}
              >
                <PlayerAvatar avatarKey={p.avatarKey} userId={Number(p.userId)} label={`${playerName(seat)} avatar`} size={avatarSize} className="shrink-0 ring-2" />
                <span className={`max-w-full truncate font-black ${chipTight ? "text-[10px]" : "text-xs"} ${isMe ? "text-[#2EC5FF]" : "text-[#F5F7FA]"}`}>
                  {isMe ? "YOU" : playerName(seat)}
                </span>
                <span className={`font-data font-black leading-none tabular-nums ${chipTight ? "text-base" : "text-xl"} ${isLeader ? "text-amber-300" : "text-[#F5F7FA]"}`}>{scores[seat] ?? 0}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Letters */}
      <div>
        <div className="flex items-center gap-3" aria-hidden>
          <span className="h-px flex-1 bg-white/15" />
          <p className="text-center text-sm font-bold text-[#AEB9C6]">Build words from these letters</p>
          <span className="h-px flex-1 bg-white/15" />
        </div>
        <div className="mt-3 flex flex-wrap justify-center gap-1.5 sm:gap-2" aria-label="Your letters">
          {letters.map((l, i) => (
            <span
              key={i}
              className={`grid h-14 w-12 place-items-center rounded-[12px] border font-display text-[30px] font-black text-[#14235e] transition-opacity sm:h-16 sm:w-14 sm:text-[34px] ${
                tileUsed[i] ? "opacity-35" : "opacity-100"
              }`}
              style={{
                background: "linear-gradient(180deg, #f9ecc8 0%, #f3dfae 55%, #e8cf92 100%)",
                borderColor: "#cbb26f",
                boxShadow: "0 4px 0 rgba(0,0,0,0.35), inset 0 1px 0 rgba(255,255,255,0.8)",
              }}
            >
              {l}
            </span>
          ))}
        </div>
        <p className="mt-2 text-center text-[11px] font-medium text-[#93A1B3]">Each letter once per word · server-checked</p>
      </div>

      {/* Current word preview */}
      <div>
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#93A1B3]">Your word</p>
        <div className="mt-1.5 flex min-h-[52px] flex-wrap items-center justify-center gap-1.5" aria-label="Your current word">
          {wordUp.length === 0 ? (
            <span className="text-sm font-semibold text-[#93A1B3]/70">Start typing below…</span>
          ) : (
            [...wordUp].map((ch, i) => (
              <span
                key={i}
                className="animate-pop grid h-12 w-11 place-items-center rounded-[10px] font-display text-[26px] font-black text-white shadow-[0_3px_0_rgba(0,0,0,0.4)]"
                style={{ background: "linear-gradient(180deg, #1d7a3f 0%, #14532d 100%)" }}
              >
                {ch}
              </span>
            ))
          )}
        </div>
      </div>

      {/* Input + submit */}
      {!finished && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <div className="relative">
            <svg viewBox="0 0 24 24" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#93A1B3]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="2.5" y="6" width="19" height="12" rx="2" />
              <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h.01M18 14h.01M9.5 14.5h5" />
            </svg>
            <input
              ref={inputRef}
              value={word}
              disabled={finished}
              onChange={(e) => setWord(e.target.value.replace(/[^a-zA-Z]/g, "").slice(0, 7))}
              placeholder="Type a word…"
              aria-label="Your word"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="min-h-[54px] w-full rounded-[14px] border-2 border-[#2EC5FF]/45 bg-[#0a1230] py-3 pl-12 pr-12 text-lg font-bold uppercase tracking-wider text-white shadow-[0_0_20px_rgba(46,197,255,0.15)] outline-none transition-all placeholder:font-semibold placeholder:normal-case placeholder:tracking-normal placeholder:text-[#93A1B3]/70 focus:border-[#2EC5FF] disabled:opacity-50"
            />
            {word.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setWord("");
                  inputRef.current?.focus({ preventScroll: true });
                }}
                aria-label="Clear word"
                className="press absolute right-3 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-base font-black text-white/80 transition-all hover:bg-white/20 active:scale-95"
              >
                ×
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={!word.trim()}
            className="press mt-3 flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-full text-lg font-black text-[#201503] shadow-[0_6px_0_rgba(0,0,0,0.35)] transition-all hover:brightness-105 active:translate-y-0.5 active:shadow-none disabled:opacity-50 disabled:shadow-none"
            style={{ background: "linear-gradient(180deg, #ffd23f 0%, #ffb800 100%)" }}
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor" aria-hidden>
              <path d="M3.4 20.4 21.8 12 3.4 3.6l2.9 6.6 9.3 1.8-9.3 1.8-2.9 6.6Z" />
            </svg>
            Submit
          </button>
        </form>
      )}

      {feedback && (
        <div
          role="status"
          className={`animate-pop flex items-center gap-2.5 rounded-[12px] border px-3.5 py-2.5 ${
            feedback.kind === "ok" ? "border-[#D7FF3F]/40 bg-[#D7FF3F]/10" : "border-rose-400/50 bg-rose-500/10"
          }`}
        >
          <span
            aria-hidden
            className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-sm font-black ${feedback.kind === "ok" ? "bg-[#D7FF3F] text-[#201503]" : "bg-rose-400 text-white"}`}
          >
            {feedback.kind === "ok" ? "✓" : "!"}
          </span>
          <span className={`text-sm font-bold ${feedback.kind === "ok" ? "text-[#eaffb0]" : "text-rose-200"}`}>{feedback.text}</span>
        </div>
      )}

      {/* Score guide */}
      <div>
        <p className="text-center text-[10px] font-black uppercase tracking-[0.22em] text-[#93A1B3]">Longer words score more</p>
        <div className="mt-2 flex justify-center gap-1.5 sm:gap-2">
          {SCORE_BY_LEN.slice(3).map((pts, idx) => {
            const len = idx + 3;
            const active = word.length === len;
            return (
              <span
                key={len}
                className={`flex w-12 flex-col items-center rounded-[10px] border px-1 py-1.5 transition-all sm:w-14 ${
                  active
                    ? "scale-110 border-[#D7FF3F] bg-[#D7FF3F] text-[#201503] shadow-[0_0_16px_rgba(215,255,63,0.45)]"
                    : "border-white/12 bg-white/[0.04] text-[#F5F7FA]"
                }`}
              >
                <span className="font-display text-xl font-black leading-none">{len}</span>
                <span className={`text-[9px] font-bold ${active ? "text-[#201503]/70" : "text-[#93A1B3]"}`}>{pts} pts</span>
              </span>
            );
          })}
        </div>
      </div>

      {/* Your words */}
      {myWords.length > 0 && (
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#93A1B3]">Your words</p>
            <p className="text-[11px] font-black tabular-nums text-[#F5F7FA]/80">
              {myWords.length} WORDS · {myPts} PTS
            </p>
          </div>
          <p className="mt-2 flex flex-wrap gap-1.5" aria-label="Your accepted words">
            {myWords.slice(-12).map((w: string) => (
              <span key={w} className="inline-flex items-center gap-1.5 rounded-[8px] border border-white/12 bg-white/[0.05] px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-[#F5F7FA]">
                {w}
                <span className="font-data font-black tabular-nums text-[#D7FF3F]">+{SCORE_BY_LEN[w.length] ?? 0}</span>
              </span>
            ))}
          </p>
        </div>
      )}
    </div>
  );
}
