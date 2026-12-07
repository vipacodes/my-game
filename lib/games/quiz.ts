import { GameModule, PlayerInfo, Seat, rng } from "./types";

/**
 * Quiz Duel — server-authoritative 3-minute shared-question blitz.
 *
 * Rules:
 * - Both players see a brief 3-second "Get Ready" sync countdown before the
 *   3:00 match clock begins (so neither player gets a head start on Q1).
 * - Both players receive the exact same shared question with identical,
 *   deterministically shuffled A/B/C/D options.
 * - There is NO timer per question — one continuous 3:00 session clock drives
 *   the match so players answer as many unique questions as possible.
 * - Each player gets ONE attempt per question.
 * - The first correct answer scores +1 point and highlights the correct option
 *   GREEN on BOTH players' screens before advancing.
 * - If BOTH players answer wrong, neither scores, "Both players failed this
 *   question" is displayed WITHOUT revealing the green answer, and the game
 *   automatically moves on to the next unique question.
 * - Questions are NEVER repeated within a session, and `loadQuestionBank` in
 *   `lib/gameRuntime.ts` prioritizes questions unseen across prior sessions.
 * - If scores are tied when 3:00 reaches 0:00, the match enters Sudden Death
 *   overtime: next player to answer a question correctly wins immediately.
 */

export type QuestionKind = "text" | "emoji" | "mcq";
export type QuizPhase = "countdown" | "playing" | "overtime" | "finished";
export type QuizOutcome = "correct" | "both-failed";

export interface Question {
  id: number;
  category: string;
  kind: QuestionKind;
  /** Emoji puzzles: the emoji sequence. Trivia: the question prompt. */
  prompt: string;
  /** Canonical answer text (matches one of `options`). */
  answer: string;
  options?: string[];
  difficulty?: number;
  /** Optional transient loader metadata stripped before saving into state. */
  freshTier?: 0 | 1 | 2;
  lastSeenAt?: number;
}

export interface QuizConfig {
  /** Total match clock in ms (default 180_000 = 3:00). */
  sessionMs: number;
  /** Pre-match sync countdown in ms (default 3_000 = 3s). */
  syncMs: number;
  /** Category filter; empty array = all categories mixed. */
  categories: string[];
  /** Number of completely unseen questions loaded into this session's deck. */
  freshCount?: number;
  /** @deprecated Legacy fields retained only for reading old saved room configs. */
  maxRounds?: number;
  /** @deprecated */
  questionMs?: number;
  /** @deprecated */
  openAfterMs?: number;
}

export const QUIZ_SESSION_MS = 180_000; // 3:00
export const QUIZ_SYNC_MS = 3_000; // 3-2-1 pre-match sync
export const QUIZ_FEEDBACK_MS = 1_200; // snappy reveal between questions
export const QUIZ_MAX_DECK = 120; // cap stored JSON state per room

const DEFAULT_CONFIG: QuizConfig = {
  sessionMs: QUIZ_SESSION_MS,
  syncMs: QUIZ_SYNC_MS,
  categories: [],
};

export interface SharedQuestion {
  q: Question | null;
  answers: [string | null, string | null];
  wrongBy: Seat[];
  wrongAt: [number | null, number | null];
  resolvedBy: Seat | null;
  outcome: QuizOutcome | null;
  resolvedAt: number | null;
  answerMs: number | null;
  wasOvertime: boolean;
}

export interface RoundLogEntry {
  round: number;
  questionId: number;
  category: string;
  kind: QuestionKind;
  pts: [number, number];
  outcome: QuizOutcome;
  winner: Seat | null;
  answerMs: number | null;
  overtime?: boolean;
  questions: string[];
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
  /** Strictly unique indices into `bank` for this session (never repeated). */
  queue: number[];
  /** Compact match-only question deck with options already shuffled. */
  bank: Question[];
  /** 1-based active question counter. */
  round: number;
  phase: QuizPhase;
  countdownStartedAt: number;
  sessionStartAt: number;
  sessionEndsAt: number;
  roundStartAt: number;
  scores: [number, number];
  roundPts: [number, number];
  streaks: [number, number];
  bestStreaks: [number, number];
  attempts: [number, number];
  correctCount: [number, number];
  totalAnswerMs: [number, number];
  /** Exact IDs of questions actually displayed to players in this match. */
  servedIds: number[];
  /** Count of `servedIds` already persisted to `quiz_seen_questions`. */
  persistedSeenCount: number;
  question: SharedQuestion;
  roundLog: RoundLogEntry[];
  /** Delayed finalization so players see the green reveal on winning shots. */
  pendingFinish: { winner: Seat | null; reason: string } | null;
  result: { winner: Seat | null; reason: string } | null;
  /** @deprecated Read only when migrating old persisted room snapshots. */
  maxRounds?: number;
  /** @deprecated Read only when migrating old two-slot room snapshots. */
  slots?: [LegacyQuizSlot, LegacyQuizSlot];
}

/** Case/punctuation/space insensitive comparison for robust matching. */
export function normalizeAnswer(s: string): string {
  return String(s)
    .toLowerCase()
    .trim()
    .replace(/[.,!?;:"'`]/g, "")
    .replace(/\s+/g, " ");
}

function normalizePrompt(s: string): string {
  return String(s)
    .toLowerCase()
    .trim()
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
  // For 4-option MCQ/emoji, only exact normalized option/numeric match counts
  // so similar options like "Nigeria" vs "Niger" or "180" vs "180°" work cleanly.
  if (Array.isArray(q.options) && q.options.length === 4) {
    const na = asNumber(q.answer);
    const ns = asNumber(submitted);
    if (na !== null && ns !== null) return Math.abs(na - ns) < 1e-9;
    return false;
  }
  const na = asNumber(q.answer);
  const ns = asNumber(submitted);
  if (na !== null && ns !== null) return Math.abs(na - ns) < 1e-9;
  if (a.length >= 6 && s.length >= 4 && editDistance(a, s) <= 1) return true;
  return false;
}

/** Deterministic Fisher-Yates shuffle of a question's 4 options per match seed. */
export function shuffleOptions(options: string[], seed: number, questionId: number): string[] {
  const out = options.slice();
  const mix = ((seed >>> 0) ^ Math.imul((questionId + 1) >>> 0, 2654435761)) >>> 0;
  const rand = rng(mix || 1);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function shuffleInPlace<T>(items: T[], rand: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

/**
 * Build a strictly unique, freshness-prioritized match deck:
 *  - Only 4-option questions whose answer matches one of the options
 *  - Deduplicated by id and normalized prompt (zero repeats in a session)
 *  - Tier 0 (unseen by both players) always comes before Tier 1 (seen by one),
 *    which comes before Tier 2 (seen by both, oldest first)
 *  - Every question's 4 options are shuffled deterministically for the seed
 *  - Capped at `QUIZ_MAX_DECK` compact questions so room JSON stays small
 */
function buildMatchDeck(raw: Question[], seed: number, categories: string[]): { deck: Question[]; freshCount: number } {
  const seenIds = new Set<number>();
  const seenPrompts = new Set<string>();
  const valid: Question[] = [];

  for (const q of raw) {
    if (!q || !Array.isArray(q.options) || q.options.length !== 4) continue;
    const opts = q.options.map((o) => String(o ?? "").trim());
    if (opts.some((o) => !o)) continue;
    if (new Set(opts.map(normalizeAnswer)).size !== 4) continue;
    const id = Number(q.id);
    const promptKey = normalizePrompt(q.prompt);
    if (!promptKey || seenIds.has(id) || seenPrompts.has(promptKey)) continue;
    seenIds.add(id);
    seenPrompts.add(promptKey);
    valid.push({
      id,
      category: String(q.category || "General"),
      kind: q.kind === "emoji" ? "emoji" : "mcq",
      prompt: String(q.prompt),
      answer: String(q.answer),
      options: opts,
      difficulty: Number(q.difficulty ?? 1) || 1,
      freshTier: q.freshTier,
      lastSeenAt: q.lastSeenAt,
    });
  }

  if (valid.length < 8) {
    throw new Error("Quiz needs at least 8 unique four-option questions.");
  }

  const catSet = new Set(categories.map((c) => c.trim().toLowerCase()).filter(Boolean));
  const filtered = catSet.size > 0 ? valid.filter((q) => catSet.has(q.category.toLowerCase())) : valid;
  const pool = filtered.length >= 8 ? filtered : valid;

  const rand = rng(seed || 1);
  const tier0 = shuffleInPlace(pool.filter((q) => (q.freshTier ?? 0) === 0), rand);
  const tier1 = shuffleInPlace(pool.filter((q) => q.freshTier === 1), rand);
  const tier2 = pool
    .filter((q) => q.freshTier === 2)
    .sort((a, b) => (a.lastSeenAt ?? 0) - (b.lastSeenAt ?? 0));
  // Lightly shuffle within buckets of 12 inside tier 2 so repeats still feel fresh.
  for (let start = 0; start < tier2.length; start += 12) {
    const chunk = tier2.slice(start, start + 12);
    shuffleInPlace(chunk, rand);
    tier2.splice(start, chunk.length, ...chunk);
  }

  const ordered = [...tier0, ...tier1, ...tier2].slice(0, QUIZ_MAX_DECK);
  const freshCount = Math.min(tier0.length, ordered.length);
  const deck: Question[] = ordered.map((q) => ({
    id: q.id,
    category: q.category,
    kind: q.kind,
    prompt: q.prompt,
    answer: q.answer,
    options: shuffleOptions(q.options!, seed, q.id),
    difficulty: q.difficulty,
  }));

  return { deck, freshCount };
}

function emptyQuestion(): SharedQuestion {
  return {
    q: null,
    answers: [null, null],
    wrongBy: [],
    wrongAt: [null, null],
    resolvedBy: null,
    outcome: null,
    resolvedAt: null,
    answerMs: null,
    wasOvertime: false,
  };
}

function questionFor(q: Question | null | undefined, wasOvertime = false): SharedQuestion {
  return { ...emptyQuestion(), q: q ?? null, wasOvertime };
}

function snippet(q: Question | null | undefined): string {
  if (!q) return "";
  return q.kind === "emoji" ? q.prompt : q.prompt.slice(0, 64);
}

function markServed(state: QuizState, q: Question | null | undefined): void {
  if (!q) return;
  if (!Array.isArray(state.servedIds)) state.servedIds = [];
  if (!state.servedIds.includes(q.id)) state.servedIds.push(q.id);
}

function dealQuestion(state: QuizState, now: number, wasOvertime: boolean): boolean {
  const idx = state.queue[state.round - 1];
  const q = idx !== undefined ? state.bank[idx] : undefined;
  if (!q) return false;
  state.question = questionFor(q, wasOvertime);
  state.roundPts = [0, 0];
  state.roundStartAt = now;
  markServed(state, q);
  return true;
}

function recordCurrentRoundLog(state: QuizState): void {
  const cur = state.question;
  const q = cur?.q;
  if (!q || !cur.outcome) return;
  // Avoid double-logging the same round.
  if (state.roundLog.length && state.roundLog[state.roundLog.length - 1]?.round === state.round) return;
  state.roundLog.push({
    round: state.round,
    questionId: q.id,
    category: q.category,
    kind: q.kind,
    pts: [state.roundPts[0], state.roundPts[1]],
    outcome: cur.outcome,
    winner: cur.resolvedBy,
    answerMs: cur.answerMs,
    overtime: cur.wasOvertime || undefined,
    questions: [snippet(q)].filter(Boolean),
  });
}

function finishByScore(state: QuizState, reasonPrefix?: string): void {
  const s0 = state.scores[0];
  const s1 = state.scores[1];
  state.phase = "finished";
  state.pendingFinish = null;
  if (s0 === s1) {
    state.result = {
      winner: null,
      reason: reasonPrefix ? `${reasonPrefix} — tied ${s0}-${s1}` : `Tied ${s0}-${s1} — draw`,
    };
  } else {
    const winner: Seat = s0 > s1 ? 0 : 1;
    const hi = Math.max(s0, s1);
    const lo = Math.min(s0, s1);
    state.result = {
      winner,
      reason: reasonPrefix ? `${reasonPrefix} — won ${hi}-${lo}` : `Won ${hi}-${lo}`,
    };
  }
}

/**
 * Normalize missing fields & migrate older persisted room snapshots cleanly
 * (both legacy 2-slot snapshots and legacy 20-round/20s snapshots).
 */
function ensureInitialized(state: QuizState, now: number): boolean {
  if (!Array.isArray(state.bank) || !state.bank.length) return false;

  // Strip any accidentally persisted legacy `config.bank`.
  const rawCfg = (state.config ?? {}) as QuizConfig & { bank?: unknown };
  if ("bank" in rawCfg) delete rawCfg.bank;

  const sessionMsRaw = Number(rawCfg.sessionMs ?? DEFAULT_CONFIG.sessionMs);
  const syncMsRaw = rawCfg.syncMs !== undefined ? Number(rawCfg.syncMs) : DEFAULT_CONFIG.syncMs;
  state.config = {
    sessionMs: Number.isFinite(sessionMsRaw) ? Math.max(5_000, Math.floor(sessionMsRaw)) : DEFAULT_CONFIG.sessionMs,
    syncMs: Number.isFinite(syncMsRaw) ? Math.max(0, Math.floor(syncMsRaw)) : DEFAULT_CONFIG.syncMs,
    categories: Array.isArray(rawCfg.categories) ? rawCfg.categories : [],
    freshCount: rawCfg.freshCount,
  };

  if (!Array.isArray(state.scores)) state.scores = [0, 0];
  if (!Array.isArray(state.roundPts)) state.roundPts = [0, 0];
  if (!Array.isArray(state.streaks)) state.streaks = [0, 0];
  if (!Array.isArray(state.bestStreaks)) state.bestStreaks = [0, 0];
  if (!Array.isArray(state.attempts)) state.attempts = [0, 0];
  if (!Array.isArray(state.correctCount)) state.correctCount = [0, 0];
  if (!Array.isArray(state.totalAnswerMs)) state.totalAnswerMs = [0, 0];
  if (!Array.isArray(state.roundLog)) state.roundLog = [];
  if (!Array.isArray(state.servedIds)) state.servedIds = [];
  if (typeof state.persistedSeenCount !== "number") state.persistedSeenCount = 0;
  if (state.pendingFinish === undefined) state.pendingFinish = null;

  // Deduplicate legacy queues so even migrated rooms never repeat within the run.
  if (!Array.isArray(state.queue) || state.queue.length === 0) {
    state.queue = state.bank.map((_, i) => i);
  }

  // Already initialized in current format.
  if (state.phase && (state.countdownStartedAt > 0 || state.sessionStartAt > 0 || state.result)) {
    if (state.question && !Array.isArray(state.question.wrongAt)) {
      state.question.wrongAt = [null, null];
    }
    return true;
  }

  // Legacy room migration (old 2-slot or old per-question 20-round schema).
  const raw = state as QuizState & { slots?: LegacyQuizSlot[] };
  const isLegacySlots = Array.isArray(raw.slots);
  const isLegacyShared = !state.phase && !!state.question?.q;

  if (isLegacySlots || isLegacyShared) {
    const uniqueQueue: number[] = [];
    const usedIdx = new Set<number>();
    for (const idx of state.queue) {
      if (idx >= 0 && idx < state.bank.length && !usedIdx.has(idx)) {
        usedIdx.add(idx);
        uniqueQueue.push(idx);
      }
    }
    for (let i = 0; i < state.bank.length; i++) {
      if (!usedIdx.has(i)) uniqueQueue.push(i);
    }
    state.queue = uniqueQueue;
    state.round = Math.max(1, Math.min(state.queue.length, Math.floor(Number(state.round || 1))));
    state.phase = state.result ? "finished" : "playing";
    state.countdownStartedAt = now;
    state.sessionStartAt = now;
    state.sessionEndsAt = now + state.config.sessionMs;
    state.roundStartAt = now;

    if (isLegacySlots && raw.slots) {
      const candidates = raw.slots.filter((slot) => slot?.q);
      const chosen = candidates.find((slot) => slot.resolvedBy === null && !slot.skipped) ?? candidates[0];
      if (chosen?.q) {
        const restored = questionFor(chosen.q);
        restored.wrongBy = Array.isArray(chosen.wrongBy)
          ? [...new Set(chosen.wrongBy.filter((seat): seat is Seat => seat === 0 || seat === 1))]
          : [];
        for (const seat of restored.wrongBy) {
          restored.answers[seat] = "";
          restored.wrongAt[seat] = now;
        }
        if (chosen.resolvedBy === 0 || chosen.resolvedBy === 1) {
          restored.answers[chosen.resolvedBy] = chosen.q.answer;
          restored.resolvedBy = chosen.resolvedBy;
          restored.outcome = "correct";
          restored.resolvedAt = now;
        } else if (chosen.skipped) {
          restored.outcome = "both-failed";
          restored.resolvedAt = now;
        }
        state.question = restored;
        markServed(state, chosen.q);
      } else {
        dealQuestion(state, now, false);
      }
      delete raw.slots;
    } else if (state.question) {
      if (!Array.isArray(state.question.wrongAt)) state.question.wrongAt = [null, null];
      if ((state.question as any).outcome === "timeout") {
        state.question.outcome = "both-failed";
      }
      markServed(state, state.question.q);
    }
    return true;
  }

  // Fresh room initialization on its very first tick.
  if (state.result) {
    state.phase = "finished";
    return true;
  }

  state.round = 1;
  state.countdownStartedAt = now;
  if (state.config.syncMs > 0) {
    state.phase = "countdown";
    state.sessionStartAt = now + state.config.syncMs;
    state.sessionEndsAt = state.sessionStartAt + state.config.sessionMs;
    state.roundStartAt = state.sessionStartAt;
    state.question = emptyQuestion();
  } else {
    state.phase = "playing";
    state.sessionStartAt = now;
    state.sessionEndsAt = now + state.config.sessionMs;
    dealQuestion(state, now, false);
  }
  return true;
}

export const quiz: GameModule<QuizConfig, QuizState> = {
  slug: "quiz",
  name: "Quiz Duel",
  tagline: "3:00 blitz — identical unique questions, first correct scores",
  maxPlayers: 2,
  defaults: DEFAULT_CONFIG,

  init(seed: number, config: QuizConfig): QuizState {
    const incoming = (config ?? {}) as QuizConfig & { bank?: Question[] };
    const raw = incoming.bank;
    if (!raw || !Array.isArray(raw) || raw.length === 0) {
      throw new Error("Quiz requires a question bank.");
    }

    const sessionMsRaw = Number(incoming.sessionMs ?? DEFAULT_CONFIG.sessionMs);
    const syncMsRaw = incoming.syncMs !== undefined ? Number(incoming.syncMs) : DEFAULT_CONFIG.syncMs;
    const categories = Array.isArray(incoming.categories)
      ? incoming.categories.map((c) => String(c).trim()).filter(Boolean)
      : [];

    const { deck, freshCount } = buildMatchDeck(raw, seed, categories);

    // Strip `bank` from `config` so room state JSON never stores two copies.
    const cleanConfig: QuizConfig = {
      sessionMs: Number.isFinite(sessionMsRaw) ? Math.max(5_000, Math.floor(sessionMsRaw)) : DEFAULT_CONFIG.sessionMs,
      syncMs: Number.isFinite(syncMsRaw) ? Math.max(0, Math.floor(syncMsRaw)) : DEFAULT_CONFIG.syncMs,
      categories,
      freshCount: typeof incoming.freshCount === "number" ? incoming.freshCount : freshCount,
    };

    return {
      config: cleanConfig,
      seed,
      queue: deck.map((_, i) => i),
      bank: deck,
      round: 1,
      phase: cleanConfig.syncMs > 0 ? "countdown" : "playing",
      countdownStartedAt: 0,
      sessionStartAt: 0,
      sessionEndsAt: 0,
      roundStartAt: 0,
      scores: [0, 0],
      roundPts: [0, 0],
      streaks: [0, 0],
      bestStreaks: [0, 0],
      attempts: [0, 0],
      correctCount: [0, 0],
      totalAnswerMs: [0, 0],
      servedIds: [],
      persistedSeenCount: 0,
      question: emptyQuestion(),
      roundLog: [],
      pendingFinish: null,
      result: null,
    };
  },

  action(state: QuizState, seat: Seat, actor: PlayerInfo, payload: any, nowMs = Date.now()): void {
    void actor;
    if (state.result || state.phase === "finished") {
      throw new Error("This match is already finished.");
    }

    // Resign works at any live phase (countdown, playing, or Sudden Death).
    if (payload?.type === "resign") {
      if (state.pendingFinish) {
        recordCurrentRoundLog(state);
        state.phase = "finished";
        state.result = state.pendingFinish;
        state.pendingFinish = null;
        return;
      }
      const winner: Seat = seat === 0 ? 1 : 0;
      state.phase = "finished";
      state.pendingFinish = null;
      state.result = { winner, reason: "Won by resignation" };
      return;
    }

    if (!ensureInitialized(state, nowMs)) {
      throw new Error("No question is live right now.");
    }

    if (state.phase === "countdown") {
      throw new Error("Match starts in a moment — get ready.");
    }

    // If the 3:00 clock just elapsed and scores differ, close without accepting.
    if (state.phase === "playing" && nowMs >= state.sessionEndsAt) {
      if (state.scores[0] !== state.scores[1]) {
        if (state.question?.outcome) recordCurrentRoundLog(state);
        finishByScore(state);
        throw new Error("Time is up — the match has ended.");
      }
      // Tied at 0:00: seamlessly enter Sudden Death overtime.
      state.phase = "overtime";
      if (state.question) state.question.wasOvertime = true;
    }

    const current = state.question;
    const q = current?.q;
    if (!q) throw new Error("No question is live right now.");
    if (payload?.round != null && Number(payload.round) !== state.round) {
      throw new Error("That question has ended.");
    }
    if (payload?.questionId != null && Number(payload.questionId) !== q.id) {
      throw new Error("That question has ended.");
    }
    if (current.outcome !== null) {
      throw new Error("That question is already resolved.");
    }
    if (current.answers[seat] !== null || current.wrongBy.includes(seat)) {
      throw new Error("You already answered this question.");
    }

    const rawText = String(payload?.text ?? payload?.answer ?? "").trim().slice(0, 200);
    if (!rawText) {
      throw new Error("Choose one of the four answer options.");
    }

    // Validate option membership for 4-option questions.
    let submitted = rawText;
    if (Array.isArray(q.options) && q.options.length === 4) {
      const norm = normalizeAnswer(rawText);
      const match = q.options.find((opt) => normalizeAnswer(opt) === norm);
      if (!match) {
        throw new Error("Choose one of the four answer options.");
      }
      submitted = match;
    }

    const other: Seat = seat === 0 ? 1 : 0;
    current.answers[seat] = submitted;
    state.attempts[seat] += 1;

    if (isCorrect(q, submitted)) {
      const answerMs = Math.max(0, nowMs - (state.roundStartAt || nowMs));
      current.resolvedBy = seat;
      current.outcome = "correct";
      current.resolvedAt = nowMs;
      current.answerMs = answerMs;
      state.scores[seat] += 1;
      state.roundPts[seat] = 1;
      state.correctCount[seat] += 1;
      state.totalAnswerMs[seat] += answerMs;
      state.streaks[seat] += 1;
      state.streaks[other] = 0;
      if (state.streaks[seat] > state.bestStreaks[seat]) {
        state.bestStreaks[seat] = state.streaks[seat];
      }

      if (state.phase === "overtime") {
        // Hold result during QUIZ_FEEDBACK_MS so both players see the green reveal.
        state.pendingFinish = {
          winner: seat,
          reason: `Won ${state.scores[seat]}-${state.scores[other]} in Sudden Death`,
        };
      }
    } else {
      current.wrongBy.push(seat);
      current.wrongAt[seat] = nowMs;
      state.streaks[seat] = 0;
      if (current.wrongBy.length === 2) {
        current.outcome = "both-failed";
        current.resolvedAt = nowMs;
        current.answerMs = null;
      }
    }
  },

  tick(state: QuizState, nowMs: number): void {
    if (state.result || state.phase === "finished") return;
    if (!ensureInitialized(state, nowMs)) return;

    // 1. Pre-match 3-2-1 sync countdown -> deal Question #1.
    if (state.phase === "countdown") {
      if (nowMs >= state.sessionStartAt) {
        // If nobody polled for a while after the countdown, grant the full clock.
        if (nowMs - state.sessionStartAt > 2_000) {
          state.sessionStartAt = nowMs;
          state.sessionEndsAt = nowMs + state.config.sessionMs;
        }
        state.phase = "playing";
        if (!dealQuestion(state, nowMs, false)) {
          finishByScore(state, "No questions available");
        }
      }
      return;
    }

    const current = state.question;

    // 2. Active reveal pause (green highlight on correct, or both-failed notice).
    if (current?.outcome !== null && current?.resolvedAt !== null) {
      if (nowMs - current.resolvedAt < QUIZ_FEEDBACK_MS) {
        return; // keep feedback visible on both screens
      }
      recordCurrentRoundLog(state);

      if (state.pendingFinish) {
        state.phase = "finished";
        state.result = state.pendingFinish;
        state.pendingFinish = null;
        return;
      }

      // Did the 3:00 clock expire while showing reveal feedback?
      if (state.phase === "playing" && nowMs >= state.sessionEndsAt) {
        if (state.scores[0] !== state.scores[1]) {
          finishByScore(state);
          return;
        }
        state.phase = "overtime";
      }

      state.round += 1;
      const dealt = dealQuestion(state, nowMs, state.phase === "overtime");
      if (!dealt) {
        finishByScore(state, `All ${state.bank.length} unique questions completed`);
      }
      return;
    }

    // 3. Open question during 3:00 session: check ONLY the session clock (no per-question timer!).
    if (state.phase === "playing" && nowMs >= state.sessionEndsAt) {
      if (state.scores[0] !== state.scores[1]) {
        finishByScore(state);
        return;
      }
      // Tied at 0:00 -> enter Sudden Death overtime; keep open question live.
      state.phase = "overtime";
      if (current?.q) {
        current.wasOvertime = true;
      } else if (!dealQuestion(state, nowMs, true)) {
        finishByScore(state, `All ${state.bank.length} unique questions completed`);
      }
    }
  },

  isFinished(state: QuizState): boolean {
    return !!state.result || state.phase === "finished";
  },

  result(state: QuizState) {
    return state.result ?? { winner: null, reason: "In progress" };
  },

  summary(state: QuizState): string {
    return state.result?.reason ?? "Match in progress";
  },

  // Never send raw state to a client: the answer key stays hidden unless a player answers correctly.
  view: quizView,
};

/**
 * Public sanitized projection for a seated player or spectator (`seat = null`).
 *
 * IMPORTANT:
 * - Never exposes the key `"answer"` anywhere in the payload.
 * - `correct` is ONLY populated when `outcome === "correct"` (at least one
 *   player actually answered correctly). On `"both-failed"` or open/expired
 *   questions, `correct` remains `null` so no green reveal is shown.
 */
export function quizView(state: QuizState, seat: Seat | null, nowMs: number) {
  const ready = ensureInitialized(state, nowMs);
  const shared = state.question;
  const inCountdown = state.phase === "countdown";
  const q = ready && !inCountdown ? shared?.q : null;
  const resolved = shared?.outcome != null;
  const revealedCorrect = shared?.outcome === "correct";

  const countdownMsLeft = inCountdown ? Math.max(0, state.sessionStartAt - nowMs) : 0;
  const sessionMsLeft = inCountdown
    ? state.config.sessionMs
    : state.phase === "playing"
      ? Math.max(0, state.sessionEndsAt - nowMs)
      : 0;
  const feedbackMsLeft =
    resolved && shared.resolvedAt !== null && !state.result
      ? Math.max(0, shared.resolvedAt + QUIZ_FEEDBACK_MS - nowMs)
      : 0;

  const avgAnswerMs: [number | null, number | null] = [
    state.correctCount[0] > 0 ? Math.round(state.totalAnswerMs[0] / state.correctCount[0]) : null,
    state.correctCount[1] > 0 ? Math.round(state.totalAnswerMs[1] / state.correctCount[1]) : null,
  ];

  const deckRemaining = Math.max(0, state.queue.length - state.servedIds.length);

  return {
    phase: state.result ? "finished" : state.phase,
    overtime: state.phase === "overtime",
    countdownMsLeft,
    syncMs: state.config.syncMs,
    sessionMs: state.config.sessionMs,
    sessionMsLeft,
    feedbackMs: QUIZ_FEEDBACK_MS,
    feedbackMsLeft,
    round: state.round,
    deckSize: state.queue.length,
    deckRemaining,
    freshCount: state.config.freshCount ?? state.queue.length,
    categories: state.config.categories,
    scores: [state.scores[0], state.scores[1]],
    streaks: [state.streaks[0], state.streaks[1]],
    bestStreaks: [state.bestStreaks[0], state.bestStreaks[1]],
    attempts: [state.attempts[0], state.attempts[1]],
    correctCount: [state.correctCount[0], state.correctCount[1]],
    avgAnswerMs,
    totalQuestionsPlayed: state.roundLog.length,
    question: q
      ? {
          id: q.id,
          category: q.category,
          kind: q.kind,
          difficulty: q.difficulty ?? 1,
          prompt: q.prompt,
          options: q.options ?? null,
          resolvedBy: shared.resolvedBy,
          outcome: shared.outcome,
          answerMs: shared.answerMs,
          wasOvertime: !!shared.wasOvertime,
          myAnswer: seat === null ? null : shared.answers[seat],
          myWrong: seat === null ? false : shared.wrongBy.includes(seat),
          // Opponent picks remain hidden until the question is resolved.
          answers: resolved ? [...shared.answers] : null,
          wrongBy: resolved ? [...shared.wrongBy] : null,
          // Green answer reveal is ONLY sent when a player gets the answer right.
          correct: revealedCorrect ? q.answer : null,
        }
      : null,
    roundLog: (state.roundLog ?? []).slice(-30),
    yourSeat: seat,
  };
}
