"use client";

import { useEffect, useRef, useState } from "react";
import { useCountdown } from "./useCountdown";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { sfx } from "./sound";

const LETTERS = ["A", "B", "C", "D"];
const LETTER_CLS = [
  "border-sky-500/40 bg-sky-500/10 text-sky-300",
  "border-amber-500/40 bg-amber-500/10 text-amber-300",
  "border-violet-500/40 bg-violet-500/10 text-violet-300",
  "border-rose-500/40 bg-rose-500/10 text-rose-300",
];

export function QuizBoard({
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
  const question = gs?.question;
  const token = `${gs?.round}:${question?.id ?? 0}`;
  const remaining = useCountdown(gs?.roundMsLeft, token);
  const [localPick, setLocalPick] = useState<string | null>(null);
  const totalRef = useRef(Math.max(1, gs?.roundMsLeft ?? 1));
  const judged = useRef<{ round: number; id: number; wrong: boolean; resolvedBy: number | null } | null>(null);

  useEffect(() => {
    if (gs?.roundMsLeft != null) totalRef.current = Math.max(gs.roundMsLeft, 1);
  }, [token]);

  useEffect(() => {
    setLocalPick(null);
  }, [token]);

  // Keep the tap responsive while the request is in flight, then trust the
  // server's per-seat answer state. A rejected request releases the local pick.
  useEffect(() => {
    if (question?.myAnswer != null || !busy) setLocalPick(null);
  }, [question?.myAnswer, busy, token]);

  const mySeat: number = view.yourSeat ?? 0;
  const theirSeat = mySeat === 0 ? 1 : 0;
  const myPlayer = view.players?.find((player: any) => Number(player.seat) === mySeat) ?? me;
  const opponentPlayer = view.players?.find((player: any) => Number(player.seat) === theirSeat);
  const finished = view.state === "finished";
  const resolved = question?.outcome != null;
  const urgent = remaining < 5000;

  // Feedback is local to each player: an incorrect answer gets a red cue;
  // the player who gets the first correct answer gets the success jingle.
  useEffect(() => {
    if (!question) return;
    const current = {
      round: Number(gs?.round ?? 0),
      id: Number(question.id ?? 0),
      wrong: !!question.myWrong,
      resolvedBy: question.resolvedBy == null ? null : Number(question.resolvedBy),
    };
    const previous = judged.current;
    judged.current = current;
    if (!previous || previous.round !== current.round || previous.id !== current.id) return;
    if (current.resolvedBy === mySeat && previous.resolvedBy !== mySeat) sfx.correct();
    else if (current.wrong && !previous.wrong) sfx.wrong();
  }, [gs?.round, question?.id, question?.myWrong, question?.resolvedBy, mySeat]);

  if (!gs) return <p className="py-10 text-center text-sm text-zinc-500">Loading…</p>;

  function send(value: string) {
    if (!question || finished || busy || resolved || question.myAnswer != null || localPick !== null) return;
    sfx.tap();
    setLocalPick(value);
    onAct({ round: gs.round, questionId: question.id, text: value });
  }

  return (
    <div className="space-y-4">
      {/* Shared scoreboard and question clock */}
      <div className="flex items-center justify-center gap-3">
        <Score label={myPlayer?.name ?? "You"} avatarKey={myPlayer?.avatarKey} userId={myPlayer?.userId} value={gs.scores[mySeat]} highlight />
        <div className="relative grid h-16 w-16 shrink-0 place-items-center">
          {!finished && !resolved ? (
            <TimerRing ms={remaining} total={totalRef.current} urgent={urgent} />
          ) : (
            <div className="absolute inset-0 rounded-full border-[5px] border-emerald-400/70 bg-emerald-400/10" />
          )}
          <span className={`pointer-events-none absolute top-[19px] font-mono text-[13px] font-bold tabular-nums ${urgent ? "text-rose-200" : "text-white"}`}>
            {!finished && !resolved ? Math.max(0, remaining / 1000).toFixed(1) : resolved ? "✓" : "—"}
          </span>
          <span className="pointer-events-none absolute bottom-1 font-mono text-[9px] font-bold text-zinc-300">
            {gs.round}<span className="text-zinc-500">/{gs.maxRounds}</span>
          </span>
        </div>
        <Score label={opponentPlayer?.name ?? "Opponent"} avatarKey={opponentPlayer?.avatarKey} userId={opponentPlayer?.userId} value={gs.scores[theirSeat]} />
      </div>

      {finished ? (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 px-6 py-12 text-center">
          <p className="text-sm text-zinc-400">{view.summary}</p>
        </div>
      ) : question ? (
        <QuestionCard
          question={question}
          round={gs.round}
          mySeat={mySeat}
          theirSeat={theirSeat}
          picked={localPick}
          busy={busy}
          finished={finished}
          remaining={remaining}
          onPick={send}
        />
      ) : (
        <div className="rounded-2xl border border-zinc-800 bg-zinc-950/60 px-6 py-12 text-center text-sm text-zinc-400">
          Loading the shared question…
        </div>
      )}

      {/* Round log */}
      {gs.roundLog?.length > 0 && (
        <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
          <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-zinc-500">Recent questions</p>
          <ul className="space-y-1 text-xs text-zinc-400">
            {gs.roundLog.slice(-5).reverse().map((r: any, i: number) => (
              <li key={`${r.round}-${i}`} className="flex items-center gap-2">
                <span className="font-mono text-zinc-600">#{r.round}</span>
                <span className="min-w-0 flex-1 truncate">{(r.questions ?? []).filter(Boolean).join(" · ")}</span>
                <span className={r.pts?.[mySeat] > 0 ? "text-emerald-400" : "text-zinc-600"}>
                  you +{r.pts?.[mySeat] ?? 0}
                </span>
                <span className={r.pts?.[theirSeat] > 0 ? "text-rose-400" : "text-zinc-600"}>
                  opp +{r.pts?.[theirSeat] ?? 0}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** One shared question, rendered identically for both players. */
function QuestionCard({
  question,
  round,
  mySeat,
  theirSeat,
  picked,
  busy,
  finished,
  remaining,
  onPick,
}: {
  question: any;
  round: number;
  mySeat: number;
  theirSeat: number;
  picked: string | null;
  busy: boolean;
  finished: boolean;
  remaining: number;
  onPick: (value: string) => void;
}) {
  const resolved = question.outcome != null;
  const myAnswer: string | null = question.myAnswer ?? picked;
  const myWrong = !!question.myWrong;
  const answered = question.myAnswer != null || picked !== null;
  const disabled = finished || busy || resolved || answered;
  const answers: (string | null)[] | null = Array.isArray(question.answers) ? question.answers : null;
  const wrongBy: number[] = Array.isArray(question.wrongBy) ? question.wrongBy : [];
  const opponentAnswer: string | null = answers?.[theirSeat] ?? null;

  let status: { text: string; cls: string };
  if (question.outcome === "correct") {
    if (question.resolvedBy === mySeat) status = { text: "Correct — first answer, +1 point", cls: "text-emerald-300" };
    else if (myWrong) status = { text: "Your answer was wrong — opponent scored", cls: "text-rose-300" };
    else status = { text: "Opponent answered correctly first — no point", cls: "text-zinc-300" };
  } else if (question.outcome === "both-failed") {
    status = { text: "Both players failed this question — no points", cls: "text-rose-300" };
  } else if (question.outcome === "timeout") {
    if (myWrong && wrongBy.includes(theirSeat)) status = { text: "Both players failed — time expired, no points", cls: "text-rose-300" };
    else if (myWrong) status = { text: "Your answer was wrong; time expired — no points", cls: "text-rose-300" };
    else if (wrongBy.includes(theirSeat)) status = { text: "Opponent missed it; time expired — no points", cls: "text-amber-300" };
    else status = { text: "Time expired — no points awarded", cls: "text-zinc-400" };
  } else if (myWrong) {
    status = { text: "Wrong — your attempt is used. Waiting on your opponent…", cls: "text-rose-300" };
  } else if (answered) {
    status = { text: "Answer submitted — checking…", cls: "text-amber-200" };
  } else {
    status = { text: "One answer each · first correct answer earns +1", cls: "text-zinc-400" };
  }

  return (
    <div
      className="rounded-2xl border border-sky-400/30 p-5"
      style={{
        background: "linear-gradient(165deg,#102334,#12182a 54%,#0b0d18)",
        boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08), 0 18px 36px -14px rgba(0,0,0,0.72)",
      }}
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-sky-400/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">
            Shared question
          </span>
          <span className="rounded-full bg-zinc-800/80 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            {question.category}
          </span>
          {question.kind === "emoji" && (
            <span className="rounded-full bg-violet-400/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-violet-300">
              Emoji puzzle
            </span>
          )}
        </div>
        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">Question {round}</span>
      </div>

      {question.kind === "emoji" ? (
        <p className="mb-5 text-center text-4xl leading-relaxed tracking-wider sm:text-5xl">{question.prompt}</p>
      ) : (
        <p className="mb-5 text-center text-base font-semibold leading-relaxed text-white sm:text-lg">{question.prompt}</p>
      )}

      <div className="grid gap-2 sm:grid-cols-2">
        {(question.options ?? []).map((option: string, i: number) => {
          const correctOption = question.correct != null && normalize(option) === normalize(question.correct);
          const pickedByMe = myAnswer != null && normalize(option) === normalize(myAnswer);
          const pickedByOpponent = opponentAnswer != null && normalize(option) === normalize(opponentAnswer);
          const wrongOption = (myWrong && pickedByMe) || (resolved && wrongBy.includes(theirSeat) && pickedByOpponent);
          const cls = resolved
            ? correctOption
              ? "border-emerald-400 bg-emerald-500/20 text-emerald-100 shadow-[0_0_18px_rgba(52,211,153,0.12)]"
              : wrongOption
              ? "border-rose-400 bg-rose-500/15 text-rose-100"
              : "border-zinc-800 bg-zinc-900/50 text-zinc-500"
            : myWrong && pickedByMe
            ? "border-rose-400 bg-rose-500/15 text-rose-100"
            : picked === option
            ? "border-amber-400 bg-amber-500/20 text-amber-100"
            : "border-zinc-700 bg-zinc-900/80 text-zinc-200 hover:border-sky-400/70 hover:bg-sky-500/10";
          const letterCls = resolved
            ? correctOption
              ? "border-emerald-300/70 bg-emerald-400/20 text-emerald-200"
              : wrongOption
              ? "border-rose-300/70 bg-rose-400/15 text-rose-200"
              : "border-zinc-700 text-zinc-500"
            : myWrong && pickedByMe
            ? "border-rose-300/70 bg-rose-400/15 text-rose-200"
            : LETTER_CLS[i % 4];
          return (
            <button
              key={`${question.id}-${option}`}
              type="button"
              onClick={() => onPick(option)}
              disabled={disabled}
              className={`press flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left text-sm font-semibold transition-colors disabled:cursor-default ${cls}`}
            >
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg border text-xs font-black ${letterCls}`}>
                {LETTERS[i % 4]}
              </span>
              <span className="min-w-0 flex-1">{option}</span>
              {resolved && correctOption && (
                <span aria-label="Correct answer" className="text-emerald-300">✓</span>
              )}
              {wrongOption && (
                <span aria-label="Incorrect answer" className="text-rose-300">×</span>
              )}
            </button>
          );
        })}
      </div>

      <p key={`${question.id}-${status.text}`} className={`animate-pop mt-4 text-center text-xs font-semibold ${status.cls}`}>
        {status.text}
      </p>
      {!resolved && !answered && !busy && remaining > 0 && (
        <p className="mt-1 text-center text-[10px] text-zinc-600">Choose carefully — you get one attempt.</p>
      )}
    </div>
  );
}

function normalize(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .trim()
    .replace(/[.,!?;:"'`]/g, "")
    .replace(/\s+/g, " ");
}

/** Circular timer track, with its live time shown in the parent. */
function TimerRing({ ms, total, urgent }: { ms: number; total: number; urgent: boolean }) {
  const r = 24;
  const circumference = 2 * Math.PI * r;
  const fraction = Math.max(0, Math.min(1, ms / total));
  const color = urgent ? "#fb7185" : fraction > 0.5 ? "#34d399" : fraction > 0.25 ? "#fbbf24" : "#fb7185";
  return (
    <svg viewBox="0 0 64 64" className="absolute inset-0 h-16 w-16 -rotate-90">
      <circle cx={32} cy={32} r={r} fill="none" stroke="#27272a" strokeWidth={6} />
      <circle
        cx={32}
        cy={32}
        r={r}
        fill="none"
        stroke={color}
        strokeWidth={6}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - fraction)}
        style={{ transition: "stroke-dashoffset 90ms linear, stroke 300ms" }}
      />
    </svg>
  );
}

function Score({ label, avatarKey, userId, value, highlight }: { label: string; avatarKey?: string | null; userId?: number | string | null; value: number; highlight?: boolean }) {
  return (
    <div
      className={`min-w-[92px] rounded-xl border px-4 py-2 text-center ${
        highlight ? "border-amber-400/50 bg-amber-400/10" : "border-zinc-800 bg-zinc-900/50"
      }`}
    >
      <div className="flex items-center justify-center gap-1.5">
        <PlayerAvatar avatarKey={avatarKey} userId={userId} label={`${label} avatar`} size={23} />
        <p className="max-w-24 truncate text-[10px] uppercase tracking-wider text-zinc-500">{label}</p>
      </div>
      <p className={`font-mono text-2xl font-extrabold tabular-nums ${highlight ? "text-amber-300" : "text-zinc-200"}`}>
        {value}
      </p>
    </div>
  );
}
