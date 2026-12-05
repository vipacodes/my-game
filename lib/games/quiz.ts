import { GameModule, PlayerInfo, Seat, rng } from "./types";

/**
 * Quiz Duel — server-authoritative shared-question trivia.
 *
 * Both players see the same question and may each submit one answer. The first
 * correct answer scores one point and closes the question. If both answers are
 * wrong, neither scores. A short reveal pause shows the outcome before the next
 * question; unanswered questions time out without awarding a point.
 */

export type QuestionKind = "text" | "emoji" | "mcq";

export interface Question {
  id: number;
  category: string;
  kind: QuestionKind;
  /** Emoji puzzles: the emoji string. Trivia: the question. MCQ: the prompt. */
  prompt: string;
  /** Canonical answer text (must match one of the options for mcq/emoji). */
  answer: string;
  options?: string[];
  difficulty?: number;
}

export interface QuizConfig {
  maxRounds: number; // shared questions in the match
  questionMs: number; // answer window for each question
  categories: string[]; // empty = all
  /** @deprecated Retained only when reading old saved room configs. */
  openAfterMs?: number;
}

const DEFAULT_CONFIG: QuizConfig = {
  maxRounds: 20,
  questionMs: 20_000,
  categories: [],
};

export const QUIZ_FEEDBACK_MS = 1_800;
export type QuizOutcome = "correct" | "both-failed" | "timeout";

export interface SharedQuestion {
  q: Question | null;
  answers: [string | null, string | null];
  wrongBy: Seat[];
  resolvedBy: Seat | null;
  skipped: boolean;
  outcome: QuizOutcome | null;
  resolvedAt: number | null;
}

interface LegacyQuizSlot {
  q: Question | null;
  owner: Seat;
  resolvedBy: Seat | null;
  wrongBy: Seat[];
  skipped: boolean;
}

export interface QuizState {
  config: QuizConfig;
  seed: number;
  queue: number[]; // one index into bank per shared question
  bank: Question[];
  round: number; // 1-based question number
  maxRounds: number;
  scores: [number, number];
  roundStartAt: number;
  roundPts: [number, number]; // points scored on this question (0 or 1)
  question: SharedQuestion;
  roundLog: { round: number; pts: [number, number]; questions: string[] }[];
  result: { winner: Seat | null; reason: string } | null;
  /** Old two-slot schema, read only so already-running rooms can migrate. */
  slots?: [LegacyQuizSlot, LegacyQuizSlot];
}

/** Case/punctuation/space insensitive comparison, plus numeric and typo tolerance. */
export function normalizeAnswer(s: string): string {
  return String(s)
    .toLowerCase()
    .trim()
    .replace(/[.,!?;:"'`]/g, "")
    .replace(/\s+/g, " ");
}

function asNumber(s: string): number | null {
  const cleaned = String(s).replace(/[,₦$€£\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const m: number[][] = [];
  for (let i = 0; i <= a.length; i++) m[i] = [i, ...new Array(b.length).fill(0)];
  for (let j = 0; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      m[i][j] = Math.min(
        m[i - 1][j] + 1,
        m[i][j - 1] + 1,
        m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return m[a.length][b.length];
}

export function isCorrect(q: Question, submitted: string): boolean {
  const a = normalizeAnswer(q.answer);
  const s = normalizeAnswer(submitted);
  if (!s) return false;
  if (a === s) return true;
  const na = asNumber(q.answer);
  const ns = asNumber(submitted);
  if (na !== null && ns !== null) return Math.abs(na - ns) < 1e-9;
  // Typo tolerance for longer answers only - stops "no" matching "nope".
  if (a.length >= 6 && s.length >= 4 && editDistance(a, s) <= 1) return true;
  return false;
}

function emptyQuestion(): SharedQuestion {
  return {
    q: null,
    answers: [null, null],
    wrongBy: [],
    resolvedBy: null,
    skipped: false,
    outcome: null,
    resolvedAt: null,
  };
}

function questionFor(q: Question | null | undefined): SharedQuestion {
  return { ...emptyQuestion(), q: q ?? null };
}

function snippet(q: Question | null | undefined): string {
  if (!q) return "";
  return q.kind === "emoji" ? q.prompt : q.prompt.slice(0, 48);
}

/**
 * Initialise the question on the first tick and migrate older persisted room
 * snapshots. For an old two-question round, keep the first still-open question
 * and compress the remaining queue to one question per round.
 */
function ensureQuestion(state: QuizState, now: number): boolean {
  if (state.question?.q) return true;
  if (!Array.isArray(state.queue) || !Array.isArray(state.bank) || !state.bank.length) return false;

  const raw = state as QuizState & { slots?: LegacyQuizSlot[] };
  state.config = { ...DEFAULT_CONFIG, ...(state.config ?? {}) };
  if (!Array.isArray(state.config.categories)) state.config.categories = [];
  const configuredMs = Number(state.config.questionMs ?? DEFAULT_CONFIG.questionMs);
  state.config.questionMs = Number.isFinite(configuredMs) ? Math.max(1_000, Math.floor(configuredMs)) : DEFAULT_CONFIG.questionMs;
  const configuredRounds = Number(state.maxRounds ?? state.config.maxRounds ?? DEFAULT_CONFIG.maxRounds);
  state.maxRounds = Number.isFinite(configuredRounds) ? Math.max(1, Math.floor(configuredRounds)) : DEFAULT_CONFIG.maxRounds;
  const configuredRound = Number(state.round ?? 1);
  state.round = Number.isFinite(configuredRound)
    ? Math.max(1, Math.min(state.maxRounds, Math.floor(configuredRound)))
    : 1;
  if (!Array.isArray(state.roundPts)) state.roundPts = [0, 0];
  if (!Array.isArray(state.roundLog)) state.roundLog = [];

  const oldQueue = state.queue.slice();
  const legacySlots = Array.isArray(raw.slots) ? raw.slots : null;
  const oldTwoQuestionQueue = oldQueue.length >= state.maxRounds * 2;
  let queue = oldTwoQuestionQueue
    ? Array.from({ length: state.maxRounds }, (_, i) => oldQueue[i * 2] ?? oldQueue[i] ?? 0)
    : oldQueue.slice(0, state.maxRounds);
  if (queue.length === 0) queue = pickQueue(state.bank, state.seed, state.config.categories, state.maxRounds);
  const queuePattern = queue.slice();
  while (queue.length < state.maxRounds) queue.push(queuePattern[queue.length % queuePattern.length] ?? 0);
  state.queue = queue;

  let restored: SharedQuestion | null = null;
  if (legacySlots) {
    const candidates = legacySlots.filter((slot) => slot?.q);
    const chosen = candidates.find((slot) => slot.resolvedBy === null && !slot.skipped) ?? candidates[0];
    if (chosen?.q) {
      restored = questionFor(chosen.q);
      restored.wrongBy = Array.isArray(chosen.wrongBy)
        ? [...new Set(chosen.wrongBy.filter((seat): seat is Seat => seat === 0 || seat === 1))]
        : [];
      for (const seat of restored.wrongBy) restored.answers[seat] = ""; // legacy picks are unavailable, but remain locked
      if (chosen.resolvedBy === 0 || chosen.resolvedBy === 1) {
        restored.answers[chosen.resolvedBy] = chosen.q.answer;
        restored.resolvedBy = chosen.resolvedBy;
        restored.outcome = "correct";
        restored.resolvedAt = now;
      } else if (chosen.skipped) {
        restored.skipped = true;
        restored.outcome = restored.wrongBy.length === 2 ? "both-failed" : "timeout";
        restored.resolvedAt = now;
      }
      const bankIndex = state.bank.findIndex((q) => q.id === chosen.q?.id);
      if (bankIndex >= 0) state.queue[state.round - 1] = bankIndex;
    }
  }

  if (!restored) {
    const q = state.bank[state.queue[state.round - 1]] ?? state.bank[0] ?? null;
    restored = questionFor(q);
    state.roundPts = [0, 0];
  }
  state.question = restored;
  // A migration starts a fresh answer window; a new room's first tick does too.
  state.roundStartAt = now;
  delete raw.slots;
  return !!state.question.q;
}

function pickQueue(bank: Question[], seed: number, categories: string[], need: number): number[] {
  const pool = bank
    .map((q, i) => ({ q, i }))
    .filter(({ q }) => categories.length === 0 || categories.includes(q.category));
  const idx = (pool.length ? pool : bank.map((q, i) => ({ q, i }))).map((x) => x.i);
  const rand = rng(seed);
  const out: number[] = [];
  // Repeat shuffled passes when the pool is smaller than the match needs.
  while (out.length < need) {
    const pass = idx.slice();
    for (let i = pass.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [pass[i], pass[j]] = [pass[j], pass[i]];
    }
    out.push(...pass);
  }
  return out.slice(0, need);
}

function startRound(state: QuizState, now: number): void {
  const q = state.bank[state.queue[state.round - 1]] ?? state.bank[0] ?? null;
  state.question = questionFor(q);
  state.roundPts = [0, 0];
  state.roundStartAt = now;
}

function advanceRound(state: QuizState, now: number): void {
  const prompt = snippet(state.question?.q);
  state.roundLog.push({
    round: state.round,
    pts: [state.roundPts[0], state.roundPts[1]],
    questions: prompt ? [prompt] : [],
  });
  if (state.round >= state.maxRounds) {
    const hi = Math.max(state.scores[0], state.scores[1]);
    state.result =
      state.scores[0] === state.scores[1]
        ? { winner: null, reason: `Tied ${state.scores[0]}-${state.scores[1]} - draw` }
        : {
            winner: state.scores[0] > state.scores[1] ? 0 : 1,
            reason: `Won ${hi}-${Math.min(state.scores[0], state.scores[1])}`,
          };
    return;
  }
  state.round += 1;
  startRound(state, now);
}

export const quiz: GameModule<QuizConfig, QuizState> = {
  slug: "quiz",
  name: "Quiz Duel",
  tagline: "Shared questions — first correct answer scores",
  maxPlayers: 2,
  defaults: DEFAULT_CONFIG,

  init(seed: number, config: QuizConfig): QuizState {
    const cfg = { ...DEFAULT_CONFIG, ...(config ?? {}) };
    cfg.maxRounds = Number.isFinite(Number(cfg.maxRounds)) ? Math.max(1, Math.floor(Number(cfg.maxRounds))) : DEFAULT_CONFIG.maxRounds;
    cfg.questionMs = Number.isFinite(Number(cfg.questionMs)) ? Math.max(1_000, Math.floor(Number(cfg.questionMs))) : DEFAULT_CONFIG.questionMs;
    if (!Array.isArray(cfg.categories)) cfg.categories = [];
    const raw = (config as any)?.bank as Question[] | undefined;
    if (!raw || raw.length === 0) throw new Error("Quiz requires a question bank.");
    // Four options only - the whole UI is tap-to-answer.
    const bank = raw.filter((q) => Array.isArray(q.options) && q.options.length === 4);
    if (bank.length < 8) throw new Error("Quiz needs at least 8 four-option questions.");
    return {
      config: cfg,
      seed,
      queue: pickQueue(bank, seed, cfg.categories, cfg.maxRounds),
      bank,
      round: 1,
      maxRounds: cfg.maxRounds,
      scores: [0, 0],
      roundStartAt: 0,
      roundPts: [0, 0],
      question: emptyQuestion(),
      roundLog: [],
      result: null,
    };
  },

  action(state: QuizState, seat: Seat, actor: PlayerInfo, payload: any, nowMs = Date.now()): void {
    void actor;
    if (state.result) throw new Error("This match is already finished.");
    if (!ensureQuestion(state, nowMs) || !state.question.q) throw new Error("No question is live right now.");

    const current = state.question;
    const q = current.q;
    if (!q) throw new Error("No question is live right now.");
    if (payload?.round != null && Number(payload.round) !== state.round) throw new Error("That question has ended.");
    if (payload?.questionId != null && Number(payload.questionId) !== q.id) throw new Error("That question has ended.");
    if (current.outcome !== null) throw new Error("That question is already resolved.");
    if (nowMs - state.roundStartAt >= state.config.questionMs) throw new Error("Time is up for this question.");
    if (current.answers[seat] !== null || current.wrongBy.includes(seat)) throw new Error("You already answered this question.");

    const text = String(payload?.text ?? payload?.answer ?? "").slice(0, 200);
    current.answers[seat] = text;
    if (isCorrect(q, text)) {
      current.resolvedBy = seat;
      current.outcome = "correct";
      current.resolvedAt = nowMs;
      state.scores[seat] += 1;
      state.roundPts[seat] += 1;
    } else {
      current.wrongBy.push(seat);
      if (current.wrongBy.length === 2) {
        current.skipped = true;
        current.outcome = "both-failed";
        current.resolvedAt = nowMs;
      }
    }
  },

  tick(state: QuizState, nowMs: number): void {
    if (state.result || !ensureQuestion(state, nowMs) || !state.question.q) return;
    const current = state.question;
    if (current.outcome !== null) {
      if (current.resolvedAt !== null && nowMs - current.resolvedAt >= QUIZ_FEEDBACK_MS) advanceRound(state, nowMs);
      return;
    }
    if (nowMs - state.roundStartAt >= state.config.questionMs) {
      current.skipped = true;
      current.outcome = "timeout";
      current.resolvedAt = nowMs;
    }
  },

  isFinished(state: QuizState): boolean {
    return !!state.result;
  },

  result(state: QuizState) {
    return state.result ?? { winner: null, reason: "In progress" };
  },

  summary(state: QuizState): string {
    return state.result?.reason ?? "Match in progress";
  },

  // Never send raw state to a client: the answer key remains hidden until the reveal.
  view: quizView,
};

/** Public shared question with the answer key kept private until resolution. */
export function quizView(state: QuizState, seat: Seat | null, nowMs: number) {
  const hasQuestion = ensureQuestion(state, nowMs);
  const shared = state.question;
  const q = hasQuestion ? shared?.q : null;
  return {
    round: state.round,
    maxRounds: state.maxRounds,
    scores: state.scores,
    roundMsLeft:
      shared?.outcome === null
        ? Math.max(0, (state.roundStartAt ?? 0) + state.config.questionMs - nowMs)
        : 0,
    question: q
      ? {
          id: q.id,
          category: q.category,
          kind: q.kind,
          prompt: q.prompt,
          options: q.options ?? null,
          resolvedBy: shared.resolvedBy,
          outcome: shared.outcome,
          skipped: shared.skipped,
          myAnswer: seat === null ? null : shared.answers[seat],
          myWrong: seat === null ? false : shared.wrongBy.includes(seat),
          // Opponent selections are hidden until the question is over.
          answers: shared.outcome !== null ? [...shared.answers] : null,
          wrongBy: shared.outcome !== null ? [...shared.wrongBy] : null,
          correct: shared.outcome !== null ? q.answer : null,
        }
      : null,
    roundLog: (state.roundLog ?? []).slice(-8),
    yourSeat: seat,
  };
}
