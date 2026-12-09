"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { sfx, unlockSound } from "./sound";

const LETTERS = ["A", "B", "C", "D"] as const;
const LETTER_IDLE = [
  "border-sky-400/45 bg-sky-500/15 text-sky-200",
  "border-amber-400/45 bg-amber-500/15 text-amber-200",
  "border-violet-400/45 bg-violet-500/15 text-violet-200",
  "border-rose-400/45 bg-rose-500/15 text-rose-200",
] as const;

const CATEGORY_STYLE: Record<string, string> = {
  Nigeria: "border-emerald-400/35 bg-emerald-500/15 text-emerald-200",
  Africa: "border-amber-400/35 bg-amber-500/15 text-amber-200",
  Geography: "border-sky-400/35 bg-sky-500/15 text-sky-200",
  Science: "border-cyan-400/35 bg-cyan-500/15 text-cyan-200",
  Sport: "border-lime-400/35 bg-lime-500/15 text-lime-200",
  History: "border-orange-400/35 bg-orange-500/15 text-orange-200",
  "Tech & Gaming": "border-indigo-400/35 bg-indigo-500/15 text-indigo-200",
  Tech: "border-indigo-400/35 bg-indigo-500/15 text-indigo-200",
  "Music & Culture": "border-fuchsia-400/35 bg-fuchsia-500/15 text-fuchsia-200",
  Food: "border-rose-400/35 bg-rose-500/15 text-rose-200",
  "Maths & Logic": "border-violet-400/35 bg-violet-500/15 text-violet-200",
  Maths: "border-violet-400/35 bg-violet-500/15 text-violet-200",
  Nature: "border-teal-400/35 bg-teal-500/15 text-teal-200",
  Emoji: "border-purple-400/35 bg-purple-500/15 text-purple-200",
};

function normalize(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .trim()
    .replace(/[.,!?;:"'`]/g, "")
    .replace(/\s+/g, " ");
}

function formatClock(ms: number): string {
  const clamped = Math.max(0, ms);
  if (clamped > 0 && clamped < 10_000) {
    return `${(clamped / 1000).toFixed(1)}s`;
  }
  const totalSec = Math.ceil(clamped / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function formatSpeed(ms: number | null | undefined): string {
  if (ms == null || !Number.isFinite(ms)) return "—";
  return `${(ms / 1000).toFixed(1)}s`;
}

/**
 * Smooth wall-clock countdown anchored to the server's remaining ms.
 * Re-anchors when `key` changes OR if incoming server time drifts > 1.4s
 * (e.g. after a mobile device sleeps or reconnects), without jumping back on
 * ordinary sub-second polls.
 */
function useSyncedClock(serverMs: number | null | undefined, phaseKey: string, ticking: boolean): number {
  const safeMs = Math.max(0, Number(serverMs ?? 0));
  const [display, setDisplay] = useState<number>(safeMs);
  const anchor = useRef({ base: safeMs, at: Date.now(), key: phaseKey, ticking });

  useEffect(() => {
    const now = Date.now();
    const keyChanged = anchor.current.key !== phaseKey || anchor.current.ticking !== ticking;
    const projected = anchor.current.ticking
      ? Math.max(0, anchor.current.base - (now - anchor.current.at))
      : anchor.current.base;
    const drifted = Math.abs(projected - safeMs) > 1_400;
    if (keyChanged || !ticking || drifted) {
      anchor.current = { base: safeMs, at: now, key: phaseKey, ticking };
      setDisplay(safeMs);
    }
  }, [safeMs, phaseKey, ticking]);

  useEffect(() => {
    if (!ticking) return;
    const id = window.setInterval(() => {
      const left = Math.max(0, anchor.current.base - (Date.now() - anchor.current.at));
      setDisplay(left);
    }, 60);
    return () => window.clearInterval(id);
  }, [ticking]);

  return display;
}

export interface QuizBoardProps {
  view: any;
  me: any;
  onAct: (payload: any) => void;
  busy: boolean;
  immersive?: boolean;
  soundOn?: boolean;
  onToggleSound?: () => void;
  onOpenChat?: () => void;
  onRequestExit?: () => void;
  onSetDifficulty?: (difficulty: "easy" | "medium" | "hard") => void;
  unreadChat?: number;
}

export function QuizBoard({
  view,
  me,
  onAct,
  busy,
  immersive = false,
  soundOn = true,
  onToggleSound,
  onOpenChat,
  onRequestExit,
  onSetDifficulty,
  unreadChat = 0,
}: QuizBoardProps) {
  const gs = view.gameState;
  const phase: "countdown" | "playing" | "overtime" | "finished" =
    view.state === "finished" ? "finished" : (gs?.phase ?? "playing");
  const isOvertime = phase === "overtime" || !!gs?.overtime;
  const inCountdown = phase === "countdown";
  const finished = view.state === "finished" || phase === "finished";
  const question = gs?.question ?? null;
  const resolved = question?.outcome != null;
  const questionToken = `${gs?.round ?? 0}:${question?.id ?? 0}`;

  const sessionMs = Math.max(1, Number(gs?.sessionMs ?? 180_000));
  const sessionLeft = useSyncedClock(
    gs?.sessionMsLeft ?? sessionMs,
    `session:${view.seed ?? view.id}:${phase}`,
    phase === "playing" && !finished
  );
  const countdownLeft = useSyncedClock(
    gs?.countdownMsLeft ?? 0,
    `cd:${view.seed ?? view.id}:${phase}`,
    inCountdown
  );
  const feedbackMs = Math.max(300, Number(gs?.feedbackMs ?? 1_200));
  const feedbackLeft = useSyncedClock(
    gs?.feedbackMsLeft ?? 0,
    `fb:${questionToken}:${question?.outcome ?? "open"}`,
    resolved && !finished
  );

  const [localPick, setLocalPick] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [scoreFlash, setScoreFlash] = useState<[number, number]>([0, 0]);

  const isSpectator = view.yourSeat === null || view.yourSeat === undefined;
  const leftSeat: 0 | 1 = isSpectator ? 0 : (Number(view.yourSeat) === 1 ? 1 : 0);
  const rightSeat: 0 | 1 = leftSeat === 0 ? 1 : 0;

  const leftPlayer = view.players?.find((p: any) => Number(p.seat) === leftSeat) ?? (isSpectator ? null : me);
  const rightPlayer = view.players?.find((p: any) => Number(p.seat) === rightSeat) ?? null;

  const scores: [number, number] = [Number(gs?.scores?.[0] ?? 0), Number(gs?.scores?.[1] ?? 0)];
  const streaks: [number, number] = [Number(gs?.streaks?.[0] ?? 0), Number(gs?.streaks?.[1] ?? 0)];
  const bestStreaks: [number, number] = [Number(gs?.bestStreaks?.[0] ?? 0), Number(gs?.bestStreaks?.[1] ?? 0)];
  const attempts: [number, number] = [Number(gs?.attempts?.[0] ?? 0), Number(gs?.attempts?.[1] ?? 0)];
  const correctCount: [number, number] = [Number(gs?.correctCount?.[0] ?? 0), Number(gs?.correctCount?.[1] ?? 0)];
  const avgAnswerMs: [number | null, number | null] = [
    gs?.avgAnswerMs?.[0] ?? null,
    gs?.avgAnswerMs?.[1] ?? null,
  ];

  // Reset optimistic local selection on every new question or request completion.
  useEffect(() => {
    setLocalPick(null);
  }, [questionToken]);

  useEffect(() => {
    if (question?.myAnswer != null || !busy) setLocalPick(null);
  }, [question?.myAnswer, busy, questionToken]);

  // Score pop & "+1" floating badge whenever either player's score rises.
  const prevScoresRef = useRef<[number, number]>(scores);
  useEffect(() => {
    const prev = prevScoresRef.current;
    if (scores[0] > prev[0] || scores[1] > prev[1]) {
      setScoreFlash((f) => [
        scores[0] > prev[0] ? f[0] + 1 : f[0],
        scores[1] > prev[1] ? f[1] + 1 : f[1],
      ]);
    }
    prevScoresRef.current = scores;
  }, [scores[0], scores[1]]);

  // Question feedback SFX (your correct, opponent snipe, your wrong, both failed).
  const judgedRef = useRef<{
    token: string;
    wrong: boolean;
    outcome: string | null;
    resolvedBy: number | null;
  } | null>(null);
  useEffect(() => {
    if (!question) return;
    const cur = {
      token: questionToken,
      wrong: !!question.myWrong,
      outcome: question.outcome ?? null,
      resolvedBy: question.resolvedBy == null ? null : Number(question.resolvedBy),
    };
    const prev = judgedRef.current;
    judgedRef.current = cur;
    if (!prev || prev.token !== cur.token) return;

    if (cur.outcome === "correct" && prev.outcome !== "correct") {
      if (!isSpectator && cur.resolvedBy === leftSeat) sfx.correct();
      else sfx.opponentScore();
    } else if (cur.outcome === "both-failed" && prev.outcome !== "both-failed") {
      sfx.bothFailed();
    } else if (!isSpectator && cur.wrong && !prev.wrong) {
      sfx.wrong();
    }
  }, [questionToken, question?.myWrong, question?.outcome, question?.resolvedBy, isSpectator, leftSeat]);

  // Pre-match 3-2-1 countdown & Sudden Death SFX.
  const prevPhaseRef = useRef(phase);
  const lastCdNumRef = useRef<number>(0);
  useEffect(() => {
    if (inCountdown) {
      const n = Math.ceil(countdownLeft / 1000);
      if (n >= 1 && n <= 3 && n !== lastCdNumRef.current) {
        lastCdNumRef.current = n;
        sfx.countdownTick();
      }
    } else {
      lastCdNumRef.current = 0;
    }
  }, [inCountdown, countdownLeft]);

  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = phase;
    if (prev === "countdown" && phase === "playing") sfx.matchGo();
    else if (prev === "playing" && phase === "overtime") sfx.suddenDeath();
  }, [phase]);

  // Subtle tick in the final 5 seconds of the 3:00 clock.
  const lastClockSecRef = useRef<number>(-1);
  useEffect(() => {
    if (phase !== "playing" || finished) {
      lastClockSecRef.current = -1;
      return;
    }
    const sec = Math.ceil(sessionLeft / 1000);
    if (sec >= 1 && sec <= 5 && sec !== lastClockSecRef.current) {
      lastClockSecRef.current = sec;
      sfx.clockTick();
    }
  }, [phase, finished, sessionLeft]);

  const canAnswer =
    !isSpectator &&
    !finished &&
    !inCountdown &&
    !busy &&
    !!question &&
    !resolved &&
    question.myAnswer == null &&
    !question.myWrong &&
    localPick === null;

  function pickOption(option: string) {
    if (!canAnswer || !question) return;
    unlockSound();
    sfx.tap();
    setLocalPick(option);
    onAct({ round: gs.round, questionId: question.id, text: option });
  }

  // Desktop keyboard shortcuts: A/B/C/D or 1/2/3/4.
  const pickRef = useRef(pickOption);
  pickRef.current = pickOption;
  useEffect(() => {
    if (!canAnswer || !Array.isArray(question?.options)) return;
    const opts: string[] = question.options;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) return;
      const k = e.key.toLowerCase();
      const idx =
        k === "a" || k === "1"
          ? 0
          : k === "b" || k === "2"
            ? 1
            : k === "c" || k === "3"
              ? 2
              : k === "d" || k === "4"
                ? 3
                : -1;
      if (idx >= 0 && opts[idx]) {
        e.preventDefault();
        pickRef.current(opts[idx]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canAnswer, question?.id, question?.options]);

  const categoriesLabel = useMemo(() => {
    const cats: string[] = Array.isArray(gs?.categories) ? gs.categories : [];
    if (!cats.length) return "All categories";
    return cats.join(", ");
  }, [gs?.categories]);

  if (!gs) {
    return (
      <div className="grid min-h-[280px] place-items-center text-sm text-slate-400">
        Loading Quiz Duel arena…
      </div>
    );
  }

  const timeFrac = finished || isOvertime ? 0 : inCountdown ? 1 : Math.max(0, Math.min(1, sessionLeft / sessionMs));
  const timerState: "ready" | "normal" | "warn" | "crit" | "overtime" | "final" = finished
    ? "final"
    : isOvertime
      ? "overtime"
      : inCountdown
        ? "ready"
        : sessionLeft <= 10_000
          ? "crit"
          : sessionLeft <= 30_000
            ? "warn"
            : "normal";

  const timerBarColor =
    timerState === "overtime"
      ? "bg-gradient-to-r from-amber-400 via-rose-500 to-amber-400"
      : timerState === "crit"
        ? "bg-rose-500"
        : timerState === "warn"
          ? "bg-amber-400"
          : "bg-gradient-to-r from-emerald-400 via-[#2EC5FF] to-sky-400";

  const roundLog: any[] = Array.isArray(gs.roundLog) ? gs.roundLog : [];
  const totalPlayed = Number(gs.totalQuestionsPlayed ?? roundLog.length);
  const scoreSum = scores[0] + scores[1];
  const leftShare = scoreSum === 0 ? 50 : Math.max(10, Math.min(90, (scores[leftSeat] / scoreSum) * 100));

  const timerPill = (
    <div
      data-testid="quiz-session-timer"
      aria-live="polite"
      className={`flex shrink-0 items-center gap-2 rounded-[8px] border px-3 py-1.5 transition-all sm:gap-2.5 sm:px-4 sm:py-2 ${
        timerState === "overtime"
          ? "border-amber-300 bg-gradient-to-r from-amber-500/25 via-rose-500/25 to-amber-500/25 text-amber-100 shadow-[0_0_28px_rgba(251,191,36,0.38)] animate-pulse"
          : timerState === "crit"
            ? "border-rose-400 bg-rose-500/25 text-white shadow-[0_0_28px_rgba(244,63,94,0.48)] animate-pulse"
            : timerState === "warn"
              ? "border-amber-400/85 bg-amber-400/18 text-amber-100 shadow-[0_0_22px_rgba(251,191,36,0.3)]"
              : timerState === "final"
                ? "border-slate-600 bg-slate-900/90 text-slate-300"
                : "border-[#2EC5FF]/80 bg-[#2EC5FF]/15 text-[#f3fec0] shadow-[0_0_24px_rgba(213,242,110,0.28)]"
      }`}
    >
      {timerState === "overtime" ? (
        <span className="flex items-center gap-1.5">
          <span className="text-sm leading-none" aria-hidden>⚡</span>
          <span className="flex flex-col leading-none">
            <span className="font-display text-sm font-black uppercase tracking-wider sm:text-base">Sudden Death</span>
            <span className="text-[9px] font-bold uppercase tracking-widest text-amber-200/90">Next pt wins</span>
          </span>
        </span>
      ) : (
        <>
          <span
            aria-hidden
            className={`h-2.5 w-2.5 shrink-0 rounded-full ${
              timerState === "crit"
                ? "bg-rose-400 shadow-[0_0_10px_#fb7185]"
                : timerState === "warn"
                  ? "bg-amber-300 shadow-[0_0_10px_#fcd34d]"
                  : timerState === "final"
                    ? "bg-slate-500"
                    : "bg-[#2EC5FF] shadow-[0_0_10px_#2EC5FF] animate-pulse"
            }`}
          />
          <div className="flex flex-col items-end leading-none">
            <span className="text-[8px] font-black uppercase tracking-[0.2em] opacity-80 sm:text-[9px]">
              {timerState === "ready" ? "Session" : timerState === "final" ? "Final" : "Time left"}
            </span>
            <span className="font-mono text-xl font-black tabular-nums tracking-tight sm:text-2xl">
              {timerState === "final" ? "0:00" : formatClock(inCountdown ? sessionMs : sessionLeft)}
            </span>
          </div>
        </>
      )}
    </div>
  );

  // ---- Finished Match Summary (shown behind / after closing ResultBanner) ----
  if (finished) {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-300">
              Session complete · {categoriesLabel}
            </p>
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-white">
              {view.summary || "Match finished"}
            </h2>
          </div>
          {timerPill}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {([leftSeat, rightSeat] as const).map((seat) => {
            const p = seat === leftSeat ? leftPlayer : rightPlayer;
            const isWinner = view.winnerUserId != null && p?.userId === view.winnerUserId;
            const acc = attempts[seat] > 0 ? Math.round((correctCount[seat] / attempts[seat]) * 100) : 0;
            const isYou = !isSpectator && seat === leftSeat;
            return (
              <div
                key={seat}
                className={`rounded-[8px] border p-4 ${
                  isWinner
                    ? "border-emerald-400/55 bg-emerald-500/10"
                    : "border-slate-800 bg-slate-950/70"
                }`}
              >
                <div className="flex items-center gap-3">
                  <PlayerAvatar
                    avatarKey={p?.avatarKey}
                    userId={p?.userId}
                    label={`${p?.name ?? `Seat ${seat + 1}`} avatar`}
                    size={42}
                    className={isWinner ? "ring-2 ring-emerald-400" : "ring-1 ring-slate-700"}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-bold text-white">
                        {p?.name ?? (isYou ? "You" : `Player ${seat + 1}`)}
                      </p>
                      {isYou && (
                        <span className="rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-black uppercase text-sky-200">
                          You
                        </span>
                      )}
                      {isWinner && (
                        <span className="rounded bg-emerald-400/20 px-1.5 py-0.5 text-[9px] font-black uppercase text-emerald-200">
                          Winner
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400">
                      {correctCount[seat]} correct / {attempts[seat]} answered
                    </p>
                  </div>
                  <p className="font-display text-4xl font-black tabular-nums text-white">{scores[seat]}</p>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/10 pt-3 text-center">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Accuracy</p>
                    <p className="font-mono text-sm font-bold text-slate-100">{acc}%</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Best streak</p>
                    <p className="font-mono text-sm font-bold text-amber-300">{bestStreaks[seat]}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Avg speed</p>
                    <p className="font-mono text-sm font-bold text-sky-300">{formatSpeed(avgAnswerMs[seat])}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="rounded-[8px] border border-slate-800 bg-slate-950/60 p-4">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-slate-400">
              Questions played ({totalPlayed})
            </p>
            <span className="text-[11px] text-slate-500">100% unique this session</span>
          </div>
          {roundLog.length === 0 ? (
            <p className="py-4 text-center text-xs text-slate-500">No completed questions recorded.</p>
          ) : (
            <ul className="max-h-64 space-y-1.5 overflow-y-auto pr-1 text-xs">
              {[...roundLog].reverse().map((r: any, i: number) => (
                <HistoryRow
                  key={`${r.round}-${i}`}
                  entry={r}
                  leftSeat={leftSeat}
                  rightSeat={rightSeat}
                  leftLabel={isSpectator ? (leftPlayer?.name ?? "P1") : "You"}
                  rightLabel={isSpectator ? (rightPlayer?.name ?? "P2") : (rightPlayer?.name ?? "Opp")}
                />
              ))}
            </ul>
          )}
        </div>
      </div>
    );
  }

  // ---- Live Broadcast Arena Stage ----
  return (
    <div
      className={
        immersive
          ? "relative flex h-full min-h-0 w-full flex-col overflow-hidden bg-[#060b14] text-slate-100"
          : "relative flex flex-col gap-4 rounded-[8px] bg-[#060b14] p-3 text-slate-100 sm:p-4"
      }
    >
      {/* Subtle atmospheric stadium glow */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-sky-500/15 blur-3xl"
          style={{ animation: "tp-ambient 12s ease-in-out infinite alternate" }}
        />
        <div
          className={`absolute -right-20 top-0 h-64 w-64 rounded-full blur-3xl transition-colors duration-700 ${
            timerState === "overtime" || timerState === "crit"
              ? "bg-rose-500/20"
              : timerState === "warn"
                ? "bg-amber-500/15"
                : "bg-emerald-500/12"
          }`}
        />
        <div className="arena-grid absolute inset-0 opacity-45" />
      </div>

      {/* Broadcast top header with highlighted 3:00 timer anchored TOP RIGHT */}
      <header className="relative z-10 shrink-0 border-b border-white/10 bg-[#080f1d]/90 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-3 py-2 sm:px-5 sm:py-2.5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            {isSpectator ? (
              <Link
                href="/games"
                className="press grid h-9 shrink-0 place-items-center rounded-[8px] border border-slate-700 bg-slate-900/90 px-2.5 text-xs font-bold text-slate-200 hover:border-slate-500 hover:text-white"
              >
                ← Back
              </Link>
            ) : onRequestExit ? (
              <button
                type="button"
                onClick={onRequestExit}
                title="Resign match"
                aria-label="Resign match"
                className="press grid h-9 w-9 shrink-0 place-items-center rounded-[8px] border border-rose-500/35 bg-rose-500/10 text-rose-200 transition hover:border-rose-400/70 hover:bg-rose-500/20"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M5 21V4" />
                  <path d="M5 4h12l-2.5 4L17 12H5" />
                </svg>
              </button>
            ) : null}

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="truncate font-display text-sm font-black uppercase tracking-[0.12em] text-white sm:text-base">
                  {view.isPractice ? "Quiz Duel · Practice" : view.title || "Quiz Duel"}
                </h1>
                {isSpectator && (
                  <span className="shrink-0 rounded-full border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-sky-200">
                    Spectating
                  </span>
                )}
              </div>
              <p className="truncate text-[10px] font-medium text-slate-400 sm:text-[11px]">
                {categoriesLabel}
                {view.entryFee > 0 ? ` · ${view.entryFee} cr entry` : " · Free blitz"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {view.isPractice && onSetDifficulty && (
              <div
                className="hidden items-center gap-0.5 rounded-[8px] border border-slate-700/80 bg-slate-900/90 p-0.5 md:flex"
                aria-label="Practice bot difficulty"
              >
                {(["easy", "medium", "hard"] as const).map((diff) => {
                  const active = (view.practiceDifficulty ?? "medium") === diff;
                  return (
                    <button
                      key={diff}
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        if (!active) onSetDifficulty(diff);
                      }}
                      className={`rounded-lg px-2 py-1 text-[10px] font-black uppercase tracking-wider transition ${
                        active
                          ? "bg-amber-400/20 text-amber-200 ring-1 ring-amber-400/40"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {diff === "medium" ? "Med" : diff}
                    </button>
                  );
                })}
              </div>
            )}

            {onOpenChat && (
              <button
                type="button"
                onClick={onOpenChat}
                aria-label="Open match chat"
                title="Match chat"
                className="press relative grid h-9 w-9 place-items-center rounded-[8px] border border-slate-700 bg-slate-900/90 text-slate-200 transition hover:border-sky-400/60 hover:text-white"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5Z" />
                </svg>
                {unreadChat > 0 && (
                  <span className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-emerald-400 px-1 text-[9px] font-black text-slate-950">
                    {unreadChat > 9 ? "9+" : unreadChat}
                  </span>
                )}
              </button>
            )}

            {onToggleSound && (
              <button
                type="button"
                onClick={() => {
                  unlockSound();
                  onToggleSound();
                }}
                aria-label={soundOn ? "Mute sound" : "Unmute sound"}
                title={soundOn ? "Sound on" : "Sound off"}
                className="press grid h-9 w-9 place-items-center rounded-[8px] border border-slate-700 bg-slate-900/90 text-slate-200 transition hover:border-slate-500 hover:text-white"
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

            {/* Highlighted 3:00 Session Timer pinned at TOP RIGHT */}
            {timerPill}
          </div>
        </div>

        {/* Full-bleed session progress hairline */}
        <div className="h-[3px] w-full bg-slate-800/90">
          <div
            className={`h-full transition-[width] duration-100 ease-linear ${timerBarColor}`}
            style={{ width: `${isOvertime ? 100 : timeFrac * 100}%` }}
          />
        </div>
      </header>

      {/* Main arena body */}
      <main className="relative z-10 mx-auto flex min-h-0 w-full max-w-4xl flex-1 flex-col justify-between gap-3 overflow-y-auto px-3 py-3 sm:gap-4 sm:px-6 sm:py-5">
        {/* Practice difficulty pills on mobile */}
        {view.isPractice && onSetDifficulty && (
          <div className="flex items-center justify-center gap-1 md:hidden">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">Bot:</span>
            {(["easy", "medium", "hard"] as const).map((diff) => {
              const active = (view.practiceDifficulty ?? "medium") === diff;
              return (
                <button
                  key={diff}
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (!active) onSetDifficulty(diff);
                  }}
                  className={`rounded-lg border px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                    active
                      ? "border-amber-400/50 bg-amber-400/20 text-amber-200"
                      : "border-slate-800 bg-slate-900/70 text-slate-400"
                  }`}
                >
                  {diff === "medium" ? "Med" : diff}
                </button>
              );
            })}
          </div>
        )}

        {/* VS Scoreboard Strip */}
        <section aria-label="Scoreboard" className="shrink-0">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4">
            <ScorePlate
              align="left"
              name={leftPlayer?.name ?? (isSpectator ? "Player 1" : "You")}
              sublabel={isSpectator ? "Seat 1" : "You"}
              avatarKey={leftPlayer?.avatarKey}
              userId={leftPlayer?.userId}
              score={scores[leftSeat]}
              streak={streaks[leftSeat]}
              flashKey={scoreFlash[leftSeat]}
              accent="you"
              leading={scores[leftSeat] > scores[rightSeat]}
            />

            <div className="flex flex-col items-center px-1 text-center sm:px-3">
              <span
                className={`rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-black uppercase tracking-widest sm:text-[11px] ${
                  isOvertime
                    ? "border-amber-400/70 bg-amber-400/20 text-amber-200"
                    : "border-slate-700 bg-slate-900/90 text-slate-300"
                }`}
              >
                {inCountdown ? "READY" : isOvertime ? `SD #${gs.round}` : `Q #${gs.round}`}
              </span>
              <span className="mt-1 text-[9px] font-bold uppercase tracking-wider text-slate-500">
                {scores[leftSeat] === scores[rightSeat]
                  ? "Level"
                  : scores[leftSeat] > scores[rightSeat]
                    ? `${isSpectator ? "P1" : "You"} +${scores[leftSeat] - scores[rightSeat]}`
                    : `${isSpectator ? "P2" : "Opp"} +${scores[rightSeat] - scores[leftSeat]}`}
              </span>
            </div>

            <ScorePlate
              align="right"
              name={rightPlayer?.name ?? (isSpectator ? "Player 2" : "Opponent")}
              sublabel={view.isPractice ? "House bot" : isSpectator ? "Seat 2" : "Rival"}
              avatarKey={rightPlayer?.avatarKey}
              userId={rightPlayer?.userId}
              score={scores[rightSeat]}
              streak={streaks[rightSeat]}
              flashKey={scoreFlash[rightSeat]}
              accent="opp"
              leading={scores[rightSeat] > scores[leftSeat]}
            />
          </div>

          {/* Score balance tug-of-war bar */}
          <div className="mt-2 flex h-1.5 overflow-hidden rounded-full bg-slate-800/90">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 to-[#2EC5FF] transition-[width] duration-300 ease-out"
              style={{ width: `${leftShare}%` }}
            />
            <div className="h-full flex-1 bg-gradient-to-r from-rose-500/80 to-fuchsia-500/80" />
          </div>
        </section>

        {/* Center Stage: either 3-2-1 Sync Countdown OR Live Shared Question */}
        <section className="flex min-h-0 flex-1 flex-col justify-center">
          {inCountdown ? (
            <CountdownStage
              msLeft={countdownLeft}
              leftPlayer={leftPlayer}
              rightPlayer={rightPlayer}
              isSpectator={isSpectator}
              categoriesLabel={categoriesLabel}
              freshCount={Number(gs.freshCount ?? 0)}
              sessionMs={sessionMs}
            />
          ) : question ? (
            <QuestionStageCard
              question={question}
              round={Number(gs.round ?? 1)}
              leftSeat={leftSeat}
              rightSeat={rightSeat}
              leftName={isSpectator ? (leftPlayer?.name ?? "Player 1") : "You"}
              rightName={rightPlayer?.name ?? (isSpectator ? "Player 2" : "Opponent")}
              isSpectator={isSpectator}
              isOvertime={isOvertime}
              picked={localPick}
              canAnswer={canAnswer}
              feedbackMs={feedbackMs}
              feedbackLeft={feedbackLeft}
              onPick={pickOption}
            />
          ) : (
            <div className="rounded-[8px] border border-slate-800 bg-slate-950/70 px-6 py-16 text-center text-sm text-slate-400">
              Preparing next unique question…
            </div>
          )}
        </section>

        {/* Compact Bottom Session Momentum Strip */}
        <footer className="shrink-0 rounded-[8px] border border-white/10 bg-[#0a1222]/85 px-3 py-2 backdrop-blur-sm sm:px-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto no-scrollbar">
              <span className="shrink-0 text-[10px] font-black uppercase tracking-wider text-slate-500">
                Run
              </span>
              {roundLog.length === 0 ? (
                <span className="truncate text-[11px] text-slate-500">
                  No completed questions yet · 100% unique deck
                </span>
              ) : (
                roundLog.slice(-18).map((r: any, idx: number) => {
                  const leftWon = r.outcome === "correct" && Number(r.winner) === leftSeat;
                  const rightWon = r.outcome === "correct" && Number(r.winner) === rightSeat;
                  return (
                    <span
                      key={`${r.round}-${idx}`}
                      title={`Q#${r.round}: ${r.questions?.[0] ?? ""} (${
                        leftWon ? "Point left" : rightWon ? "Point right" : "Both failed"
                      })`}
                      className={`grid h-5 w-5 shrink-0 place-items-center rounded-md border text-[10px] font-black ${
                        leftWon
                          ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-300"
                          : rightWon
                            ? "border-rose-400/60 bg-rose-500/20 text-rose-300"
                            : "border-slate-700 bg-slate-800/80 text-slate-400"
                      }`}
                    >
                      {leftWon ? "✓" : rightWon ? "•" : "×"}
                    </span>
                  );
                })
              )}
            </div>

            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="press shrink-0 rounded-lg border border-slate-700/80 bg-slate-900 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-300 hover:border-sky-400/50 hover:text-white"
            >
              Log ({totalPlayed})
            </button>
          </div>
        </footer>
      </main>

      {/* Expandable Recent Question Log Sheet */}
      {historyOpen && (
        <div
          className="fixed inset-0 z-[75] grid place-items-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Recent questions"
          onClick={() => setHistoryOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-[8px] border border-slate-700 bg-[#0b1220] p-4 shadow-2xl sm:p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2.5">
              <div>
                <h2 className="text-xs font-black uppercase tracking-[0.18em] text-white">
                  Session Log ({totalPlayed})
                </h2>
                <p className="text-[11px] text-slate-400">
                  {gs.deckRemaining} unique questions left in deck
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="press rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-bold text-slate-200 hover:text-white"
              >
                Close
              </button>
            </div>
            {roundLog.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">Answer the first question to start the log.</p>
            ) : (
              <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-xs">
                {[...roundLog].reverse().map((r: any, i: number) => (
                  <HistoryRow
                    key={`${r.round}-${i}`}
                    entry={r}
                    leftSeat={leftSeat}
                    rightSeat={rightSeat}
                    leftLabel={isSpectator ? (leftPlayer?.name ?? "P1") : "You"}
                    rightLabel={isSpectator ? (rightPlayer?.name ?? "P2") : (rightPlayer?.name ?? "Opp")}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ScorePlate({
  align,
  name,
  sublabel,
  avatarKey,
  userId,
  score,
  streak,
  flashKey,
  accent,
  leading,
}: {
  align: "left" | "right";
  name: string;
  sublabel: string;
  avatarKey?: string | null;
  userId?: number | string | null;
  score: number;
  streak: number;
  flashKey: number;
  accent: "you" | "opp";
  leading: boolean;
}) {
  const isRight = align === "right";
  const ringCls =
    accent === "you"
      ? leading
        ? "border-emerald-400/60 bg-emerald-500/12 shadow-[0_0_24px_-8px_rgba(52,211,153,0.45)]"
        : "border-sky-400/35 bg-[#0d182b]/90"
      : leading
        ? "border-rose-400/60 bg-rose-500/12 shadow-[0_0_24px_-8px_rgba(251,113,133,0.45)]"
        : "border-slate-700/80 bg-[#0d1526]/85";

  return (
    <div
      className={`relative flex items-center gap-2 rounded-[8px] border px-2.5 py-2 transition-all sm:gap-3 sm:px-4 sm:py-2.5 ${ringCls} ${
        isRight ? "flex-row-reverse text-right" : "text-left"
      }`}
    >
      <PlayerAvatar
        avatarKey={avatarKey}
        userId={userId}
        label={`${name} avatar`}
        size={36}
        className={
          accent === "you"
            ? "shrink-0 ring-2 ring-emerald-300/70"
            : "shrink-0 ring-1 ring-rose-300/50"
        }
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-bold text-white sm:text-sm">{name}</p>
        <div className={`flex items-center gap-1.5 ${isRight ? "justify-end" : "justify-start"}`}>
          <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400 sm:text-[10px]">
            {sublabel}
          </span>
          {streak >= 2 && (
            <span className="animate-pop inline-flex items-center gap-0.5 rounded-full bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black text-amber-200 ring-1 ring-amber-400/40">
              🔥 {streak}
            </span>
          )}
        </div>
      </div>
      <div className="relative shrink-0">
        <p
          key={`${score}-${flashKey}`}
          className={`font-display text-3xl font-black leading-none tabular-nums sm:text-4xl ${
            flashKey > 0 ? "animate-pop" : ""
          } ${accent === "you" ? "text-[#e9fd9c]" : "text-slate-100"}`}
        >
          {score}
        </p>
        {flashKey > 0 && (
          <span
            key={`plus-${flashKey}`}
            aria-hidden
            className="animate-float pointer-events-none absolute -top-4 left-1/2 -translate-x-1/2 font-mono text-xs font-black text-emerald-300"
          >
            +1
          </span>
        )}
      </div>
    </div>
  );
}

function CountdownStage({
  msLeft,
  leftPlayer,
  rightPlayer,
  isSpectator,
  categoriesLabel,
  freshCount,
  sessionMs,
}: {
  msLeft: number;
  leftPlayer: any;
  rightPlayer: any;
  isSpectator: boolean;
  categoriesLabel: string;
  freshCount: number;
  sessionMs: number;
}) {
  const num = Math.max(0, Math.ceil(msLeft / 1000));
  const label = num > 0 ? String(num) : "GO!";
  return (
    <div
      className="mx-auto w-full max-w-2xl rounded-[8px] border border-[#2EC5FF]/35 p-6 text-center shadow-2xl sm:p-10"
      style={{
        background: "radial-gradient(circle at 50% 0%, rgba(56,189,248,0.16), rgba(11,18,34,0.96) 62%)",
      }}
    >
      <p className="text-[11px] font-black uppercase tracking-[0.26em] text-[#2EC5FF]">
        Syncing both players · Get ready
      </p>

      <div className="mt-5 flex items-center justify-center gap-4 sm:gap-8">
        <div className="flex flex-col items-center gap-1.5">
          <PlayerAvatar
            avatarKey={leftPlayer?.avatarKey}
            userId={leftPlayer?.userId}
            label={leftPlayer?.name ?? "Player 1"}
            size={54}
            className="ring-2 ring-emerald-300/70"
          />
          <span className="max-w-28 truncate text-xs font-bold text-white">
            {leftPlayer?.name ?? (isSpectator ? "Player 1" : "You")}
          </span>
        </div>

        <div
          key={label}
          className="animate-pop grid h-24 w-24 shrink-0 place-items-center rounded-full border-4 border-[#2EC5FF] bg-[#2EC5FF]/15 shadow-[0_0_45px_rgba(213,242,110,0.35)] sm:h-28 sm:w-28"
        >
          <span className="font-display text-5xl font-black tracking-tight text-white sm:text-6xl">
            {label}
          </span>
        </div>

        <div className="flex flex-col items-center gap-1.5">
          <PlayerAvatar
            avatarKey={rightPlayer?.avatarKey}
            userId={rightPlayer?.userId}
            label={rightPlayer?.name ?? "Opponent"}
            size={54}
            className="ring-2 ring-rose-400/60"
          />
          <span className="max-w-28 truncate text-xs font-bold text-white">
            {rightPlayer?.name ?? "Opponent"}
          </span>
        </div>
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-[11px] font-semibold text-slate-300">
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
          ⏱ {formatClock(sessionMs)} session
        </span>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
          ⚡ First correct = +1
        </span>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
          🎯 1 attempt each
        </span>
        <span className="rounded-full border border-white/10 bg-white/5 px-3 py-1">
          ✨ {freshCount > 0 ? `${freshCount} fresh unique` : "Unique questions"}
        </span>
      </div>
      <p className="mt-3 text-xs text-slate-500">Topic: {categoriesLabel}</p>
    </div>
  );
}

function QuestionStageCard({
  question,
  round,
  leftSeat,
  rightSeat,
  leftName,
  rightName,
  isSpectator,
  isOvertime,
  picked,
  canAnswer,
  feedbackMs,
  feedbackLeft,
  onPick,
}: {
  question: any;
  round: number;
  leftSeat: 0 | 1;
  rightSeat: 0 | 1;
  leftName: string;
  rightName: string;
  isSpectator: boolean;
  isOvertime: boolean;
  picked: string | null;
  canAnswer: boolean;
  feedbackMs: number;
  feedbackLeft: number;
  onPick: (value: string) => void;
}) {
  const outcome: "correct" | "both-failed" | null = question.outcome ?? null;
  const resolved = outcome !== null;
  const isCorrectOutcome = outcome === "correct";
  const isBothFailed = outcome === "both-failed";

  const myAnswer: string | null = isSpectator ? null : (question.myAnswer ?? picked);
  const myWrong = !isSpectator && !!question.myWrong;
  const answered = !isSpectator && (question.myAnswer != null || picked !== null);

  const answers: (string | null)[] | null = Array.isArray(question.answers) ? question.answers : null;
  const wrongBy: number[] = Array.isArray(question.wrongBy) ? question.wrongBy : [];
  const leftResolvedAns = answers?.[leftSeat] ?? null;
  const rightResolvedAns = answers?.[rightSeat] ?? null;

  const diff = Math.max(1, Math.min(3, Number(question.difficulty ?? 1)));
  const diffLabel = diff === 3 ? "Hard" : diff === 2 ? "Med" : "Easy";
  const catStyle =
    CATEGORY_STYLE[String(question.category)] ?? "border-slate-600/60 bg-slate-800/80 text-slate-200";

  let banner: { text: string; tone: string };
  if (isCorrectOutcome) {
    const speed = question.answerMs != null ? ` · ${formatSpeed(question.answerMs)}` : "";
    if (isSpectator) {
      const winnerLabel = Number(question.resolvedBy) === leftSeat ? leftName : rightName;
      banner = {
        text: `${winnerLabel} answered correctly first! +1${speed}`,
        tone: "border-emerald-400/50 bg-emerald-500/15 text-emerald-200",
      };
    } else if (Number(question.resolvedBy) === leftSeat) {
      banner = {
        text: `${isOvertime ? "Sudden Death winner! " : "Correct — first to answer! "}+1 point${speed}`,
        tone: "border-emerald-400/60 bg-emerald-500/20 text-emerald-100",
      };
    } else {
      banner = {
        text: myWrong
          ? `Wrong — ${rightName} answered correctly first (+1)${speed}`
          : `${rightName} answered correctly first (+1)${speed}`,
        tone: "border-emerald-400/35 bg-emerald-500/10 text-emerald-200",
      };
    }
  } else if (isBothFailed) {
    banner = {
      text: "Both players failed this question — no points · next question…",
      tone: "border-rose-400/55 bg-rose-500/18 text-rose-100",
    };
  } else if (myWrong) {
    banner = {
      text: `Wrong answer — attempt used. Waiting for ${rightName}…`,
      tone: "border-rose-400/45 bg-rose-500/12 text-rose-200",
    };
  } else if (answered) {
    banner = {
      text: "Locking in your answer…",
      tone: "border-amber-400/45 bg-amber-500/12 text-amber-100",
    };
  } else if (isSpectator) {
    banner = {
      text: "Live shared question · waiting for players to answer",
      tone: "border-white/10 bg-white/5 text-slate-300",
    };
  } else {
    banner = {
      text: isOvertime
        ? "Sudden Death — first correct answer wins the match!"
        : "First correct answer wins +1 · One attempt each",
      tone: isOvertime
        ? "border-amber-400/45 bg-amber-500/12 text-amber-200"
        : "border-white/10 bg-white/5 text-slate-300",
    };
  }

  const fbPct = resolved ? Math.max(0, Math.min(100, (feedbackLeft / feedbackMs) * 100)) : 0;

  return (
    <div
      key={`card-${round}-${question.id}`}
      className={`relative overflow-hidden rounded-[8px] border p-4 transition-colors sm:p-7 ${
        isBothFailed
          ? "animate-shake border-rose-400/55"
          : isCorrectOutcome
            ? "border-emerald-400/60"
            : isOvertime
              ? "border-amber-400/50"
              : "border-sky-400/30"
      }`}
      style={{
        background:
          "linear-gradient(165deg, rgba(16,33,56,0.96) 0%, rgba(13,20,38,0.97) 58%, rgba(8,12,24,0.99) 100%)",
        boxShadow: isCorrectOutcome
          ? "inset 0 1px 0 rgba(255,255,255,0.12), 0 24px 60px -18px rgba(16,185,129,0.28)"
          : isBothFailed
            ? "inset 0 1px 0 rgba(255,255,255,0.08), 0 24px 60px -18px rgba(244,63,94,0.25)"
            : "inset 0 1px 0 rgba(255,255,255,0.09), 0 24px 60px -18px rgba(0,0,0,0.8)",
      }}
    >
      {/* Reveal progress bar leading into the next unique question */}
      {resolved && (
        <div className="absolute inset-x-0 top-0 h-1 bg-white/10">
          <div
            className={`h-full transition-[width] duration-75 linear ${
              isCorrectOutcome ? "bg-emerald-400" : "bg-rose-400"
            }`}
            style={{ width: `${fbPct}%` }}
          />
        </div>
      )}

      {/* Top meta strip */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 sm:mb-6">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${catStyle}`}>
            {question.category}
          </span>
          {question.kind === "emoji" && (
            <span className="rounded-full border border-purple-400/40 bg-purple-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-purple-200">
              Emoji Puzzle
            </span>
          )}
          {isOvertime && (
            <span className="rounded-full border border-amber-300/60 bg-amber-400/20 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
              ⚡ Sudden Death
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          <span className="inline-flex items-center gap-1" title={`Difficulty: ${diffLabel}`}>
            {[1, 2, 3].map((dot) => (
              <span
                key={dot}
                className={`h-1.5 w-1.5 rounded-full ${
                  dot <= diff
                    ? diff === 3
                      ? "bg-rose-400"
                      : diff === 2
                        ? "bg-amber-300"
                        : "bg-emerald-400"
                    : "bg-slate-700"
                }`}
              />
            ))}
            <span className="ml-0.5">{diffLabel}</span>
          </span>
          <span className="text-slate-600">·</span>
          <span className="font-mono text-slate-400">Q{round}</span>
        </div>
      </div>

      {/* Question Prompt */}
      <div className="mb-5 flex min-h-[76px] flex-col items-center justify-center sm:mb-7 sm:min-h-[104px]">
        {question.kind === "emoji" ? (
          <>
            <p className="select-none text-center text-4xl leading-snug tracking-[0.16em] sm:text-6xl">
              {question.prompt}
            </p>
            <p className="mt-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-purple-300/80">
              Decode the clues
            </p>
          </>
        ) : (
          <p className="max-w-2xl text-center text-lg font-bold leading-snug tracking-tight text-white sm:text-2xl">
            {question.prompt}
          </p>
        )}
      </div>

      {/* 2x2 A/B/C/D Answer Pad */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
        {(question.options ?? []).map((option: string, i: number) => {
          const optNorm = normalize(option);

          // Green reveal is STRICTLY shown ONLY when one player actually answered correctly!
          const showGreen =
            isCorrectOutcome &&
            question.correct != null &&
            optNorm === normalize(question.correct);

          const pickedByLeft = resolved
            ? leftResolvedAns != null && optNorm === normalize(leftResolvedAns)
            : myAnswer != null && optNorm === normalize(myAnswer);
          const pickedByRight =
            resolved && rightResolvedAns != null && optNorm === normalize(rightResolvedAns);

          const leftWasWrong = resolved ? wrongBy.includes(leftSeat) && pickedByLeft : myWrong && pickedByLeft;
          const rightWasWrong = resolved && wrongBy.includes(rightSeat) && pickedByRight;
          const showRed = !showGreen && (leftWasWrong || rightWasWrong);
          const isPendingPick = !resolved && !myWrong && picked === option;

          const tileCls = showGreen
            ? "border-emerald-400 bg-emerald-500/28 text-white ring-2 ring-emerald-400/55 shadow-[0_0_32px_rgba(16,185,129,0.38)]"
            : showRed
              ? "border-rose-400 bg-rose-500/20 text-rose-50 ring-1 ring-rose-400/45"
              : resolved
                ? "border-slate-800/80 bg-slate-950/45 text-slate-500 opacity-50"
                : isPendingPick
                  ? "border-amber-400 bg-amber-400/20 text-amber-50 ring-1 ring-amber-400/40"
                  : myWrong
                    ? "border-slate-800 bg-slate-900/50 text-slate-500 opacity-65"
                    : isSpectator
                      ? "border-slate-700/80 bg-slate-900/75 text-slate-200"
                      : "border-slate-700/90 bg-slate-900/85 text-slate-100 hover:border-sky-400/80 hover:bg-sky-500/12 active:border-sky-300";

          const keyCls = showGreen
            ? "border-emerald-200/80 bg-emerald-400 text-slate-950"
            : showRed
              ? "border-rose-300/70 bg-rose-500/30 text-rose-100"
              : resolved || myWrong
                ? "border-slate-700/70 bg-slate-900 text-slate-500"
                : isPendingPick
                  ? "border-amber-300 bg-amber-400/30 text-amber-100"
                  : LETTER_IDLE[i % 4];

          let tag: string | null = null;
          if (showGreen) {
            tag = Number(question.resolvedBy) === leftSeat ? `${leftName} +1` : `${rightName} +1`;
          } else if (leftWasWrong && rightWasWrong) {
            tag = "Both";
          } else if (leftWasWrong) {
            tag = isSpectator ? leftName : "You";
          } else if (rightWasWrong) {
            tag = rightName;
          }

          return (
            <button
              key={`${question.id}-${i}-${option}`}
              type="button"
              onClick={() => onPick(option)}
              disabled={!canAnswer}
              className={`press group flex min-h-[58px] items-center gap-3 rounded-[8px] border px-3.5 py-3 text-left text-sm font-bold transition-all disabled:cursor-default sm:min-h-[68px] sm:px-4 sm:text-[15px] ${tileCls}`}
            >
              <span
                className={`grid h-8 w-8 shrink-0 place-items-center rounded-[8px] border text-xs font-black transition-colors sm:h-9 sm:w-9 ${keyCls}`}
              >
                {showGreen ? "✓" : showRed ? "×" : LETTERS[i % 4]}
              </span>
              <span className="min-w-0 flex-1 leading-snug">{option}</span>
              {tag && (
                <span
                  className={`max-w-[100px] shrink-0 truncate rounded-full px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${
                    showGreen
                      ? "bg-emerald-300/25 text-emerald-100 ring-1 ring-emerald-300/50"
                      : "bg-rose-400/20 text-rose-100 ring-1 ring-rose-300/35"
                  }`}
                >
                  {tag}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Status banner */}
      <div
        key={`${question.id}-${banner.text}`}
        className={`animate-pop mt-4 rounded-[8px] border px-3.5 py-2 text-center text-xs font-bold sm:mt-5 sm:text-[13px] ${banner.tone}`}
      >
        {banner.text}
      </div>

      {canAnswer && (
        <p className="mt-2 hidden text-center text-[10px] font-medium text-slate-500 sm:block">
          Tip: press <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-300">A–D</kbd> or{" "}
          <kbd className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-slate-300">1–4</kbd> for faster buzz-ins
        </p>
      )}
    </div>
  );
}

function HistoryRow({
  entry,
  leftSeat,
  rightSeat,
  leftLabel,
  rightLabel,
}: {
  entry: any;
  leftSeat: 0 | 1;
  rightSeat: 0 | 1;
  leftLabel: string;
  rightLabel: string;
}) {
  const leftWon = entry.outcome === "correct" && Number(entry.winner) === leftSeat;
  const rightWon = entry.outcome === "correct" && Number(entry.winner) === rightSeat;
  const prompt = (entry.questions ?? []).filter(Boolean).join(" · ");
  return (
    <li className="flex items-center gap-2 rounded-[8px] border border-white/5 bg-slate-900/60 px-3 py-2">
      <span className="shrink-0 font-mono text-[11px] font-bold text-slate-500">
        {entry.overtime ? `SD${entry.round}` : `#${entry.round}`}
      </span>
      {entry.category && (
        <span className="hidden shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-400 sm:inline">
          {entry.category}
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-slate-200">{prompt}</span>
      {leftWon ? (
        <span className="shrink-0 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black text-emerald-300">
          {leftLabel} +1
        </span>
      ) : rightWon ? (
        <span className="shrink-0 rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-black text-rose-300">
          {rightLabel} +1
        </span>
      ) : (
        <span className="shrink-0 rounded-full bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-400">
          Both failed
        </span>
      )}
    </li>
  );
}
