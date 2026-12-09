import { GameModule, PlayerInfo, Seat, rng } from "./types";
import WORDS7 from "./words7.json";

/**
 * Word Frenzy — real-time multiplayer word-forming competition.
 *
 * Server-authoritative like every NUZEK game: the letters are generated
 * from the room seed inside `init` (identical for every seat, different
 * per session), stored in state, and every submission is validated
 * server-side against letter availability + the embedded dictionary.
 * Clients only ever send { word } intents — scores exist only here.
 */

export const SCORE_BY_LENGTH = [0, 0, 1, 2, 4, 6, 9, 12]; // index = word length
const MIN_WORD = 2;
const MAX_WORD = 7;
const MIN_SUBMIT_GAP_MS = 250;
const LETTER_SET_SIZE = 7;

const DICTIONARY = new Set<string>(WORDS7 as string[]);
const LONG_WORDS = (WORDS7 as string[]).filter((w) => w.length >= 5);
const VOWELS = "aeiou";
const CONSONANT_BAG = "bcdfghjklmnpqrstvwxzbcdfgklmnprst";

/** Is this (lowercase) word in the dictionary? */
export function isDictionaryWord(word: string): boolean {
  return DICTIONARY.has(word);
}

function letterCounts(letters: string[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const ch of letters) m.set(ch, (m.get(ch) ?? 0) + 1);
  return m;
}

/** Can `word` be spelled from the letter multiset (each letter used at most its count)? */
export function canFormWord(word: string, letters: string[]): boolean {
  const pool = letterCounts(letters);
  for (const ch of word) {
    const left = pool.get(ch) ?? 0;
    if (left <= 0) return false;
    pool.set(ch, left - 1);
  }
  return true;
}

/** Every dictionary word formable from these letters (bot + generation checks). */
export function formableWords(letters: string[]): string[] {
  const pool = letterCounts(letters);
  return (WORDS7 as string[]).filter((w) => {
    const need = new Map<string, number>();
    for (const ch of w) need.set(ch, (need.get(ch) ?? 0) + 1);
    for (const [ch, n] of need) if ((pool.get(ch) ?? 0) < n) return false;
    return true;
  });
}

function shuffled<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Generate a fair letter set: anchor on a real 5–7 letter word, top up with
 * weighted letters, then verify the set actually yields enough words —
 * impossible/unlucky draws are discarded deterministically.
 */
export function generateLetters(rand: () => number): string[] {
  for (let attempt = 0; attempt < 200; attempt++) {
    const anchor = LONG_WORDS[Math.floor(rand() * LONG_WORDS.length)];
    const letters = anchor.split("");
    while (letters.length < LETTER_SET_SIZE) {
      const vowel = rand() < 0.42;
      const bag = vowel ? VOWELS : CONSONANT_BAG;
      letters.push(bag[Math.floor(rand() * bag.length)]);
    }
    const set = shuffled(letters, rand);
    const words = formableWords(set);
    const usable = words.filter((w) => w.length >= 3);
    const hasLong = words.some((w) => w.length >= 5);
    if (usable.length >= 12 && hasLong) return set;
  }
  // Practically unreachable; fall back to a known-good set.
  return ["s", "t", "r", "e", "a", "m", "p"].sort(() => 0.5 - rand());
}

export interface WordFrenzyConfig {
  seconds: 60 | 120 | 180;
  seats?: number;
}

export interface WordFrenzyState {
  letters: string[];
  seconds: number;
  startedAt: number;
  deadline: number;
  scores: number[];
  words: string[][];
  bestWordPoints: number[];
  lastSubmitAt: number[];
  recent: { seat: number; word: string; points: number; at: number }[];
  result: { winner: Seat | null; reason: string } | null;
}

function ensureSeat(state: WordFrenzyState, seat: number): void {
  while (state.words.length <= seat) {
    state.words.push([]);
    state.scores.push(0);
    state.bestWordPoints.push(0);
    state.lastSubmitAt.push(0);
  }
}

function finish(state: WordFrenzyState): void {
  if (state.result) return;
  const seats = state.words.map((_, i) => i).filter((i) => state.words[i].length > 0 || state.scores[i] > 0);
  if (seats.length === 0) {
    state.result = { winner: null, reason: "No words were submitted — draw" };
    return;
  }
  const maxScore = Math.max(...seats.map((s) => state.scores[s]));
  let tied = seats.filter((s) => state.scores[s] === maxScore);
  const levelOnPoints = tied.length;
  if (tied.length > 1) {
    const best = Math.max(...tied.map((s) => state.bestWordPoints[s]));
    tied = tied.filter((s) => state.bestWordPoints[s] === best);
  }
  if (tied.length === 1) {
    state.result = {
      winner: tied[0] as Seat,
      reason:
        levelOnPoints > 1
          ? `Won ${maxScore} pts — longest word broke the tie`
          : `Won with ${maxScore} points`,
    };
  } else {
    state.result = { winner: null, reason: `Draw — level on ${maxScore} points` };
  }
}

export const wordfrenzy: GameModule<WordFrenzyConfig, WordFrenzyState> = {
  slug: "wordfrenzy",
  name: "Word Frenzy",
  tagline: "Form words. Score high. Win!",
  maxPlayers: 4,
  defaults: { seconds: 120, seats: 4 },

  init(seed: number, config: WordFrenzyConfig): WordFrenzyState {
    const seconds = config.seconds === 60 || config.seconds === 180 ? config.seconds : 120;
    const seats = Math.min(4, Math.max(1, Math.floor(config.seats ?? 4)));
    const now = Date.now();
    const state: WordFrenzyState = {
      letters: generateLetters(rng(seed)),
      seconds,
      startedAt: now,
      deadline: now + seconds * 1000,
      scores: [],
      words: [],
      bestWordPoints: [],
      lastSubmitAt: [],
      recent: [],
      result: null,
    };
    for (let i = 0; i < seats; i++) ensureSeat(state, i);
    return state;
  },

  action(state: WordFrenzyState, seat: Seat, _actor: PlayerInfo, payload: any, nowMs = Date.now()): void {
    wordfrenzy.tick?.(state, nowMs);
    if (state.result) throw new Error("Time is up — submissions are closed.");
    const s = seat as unknown as number;
    ensureSeat(state, s);

    const word = String(payload?.word ?? "").trim().toLowerCase();
    if (word.length < MIN_WORD) throw new Error(`Words need at least ${MIN_WORD} letters.`);
    if (word.length > MAX_WORD) throw new Error(`Words can be at most ${MAX_WORD} letters.`);
    if (!/^[a-z]+$/.test(word)) throw new Error("Letters only, please.");
    if (nowMs - (state.lastSubmitAt[s] ?? 0) < MIN_SUBMIT_GAP_MS) throw new Error("Slow down — one word at a time.");
    if (!canFormWord(word, state.letters)) throw new Error("That word uses letters you don't have.");
    if (!isDictionaryWord(word)) throw new Error("Not a valid English word.");
    if (state.words[s].includes(word)) throw new Error("You already submitted that word.");

    const points = SCORE_BY_LENGTH[word.length];
    state.words[s].push(word);
    state.scores[s] += points;
    if (points > state.bestWordPoints[s]) state.bestWordPoints[s] = points;
    state.lastSubmitAt[s] = nowMs;
    state.recent.push({ seat: s, word, points, at: nowMs });
    if (state.recent.length > 40) state.recent = state.recent.slice(-40);
  },

  tick(state: WordFrenzyState, nowMs: number): void {
    if (!state.result && nowMs >= state.deadline) finish(state);
  },

  isFinished(state: WordFrenzyState): boolean {
    return !!state.result;
  },

  result(state: WordFrenzyState) {
    return state.result ?? { winner: null, reason: "In progress" };
  },

  summary(state: WordFrenzyState): string {
    return state.result?.reason ?? "Word Frenzy in progress";
  },

  view: wordfrenzyView,
};

export function wordfrenzyView(state: WordFrenzyState, seat: Seat, nowMs: number) {
  const ranked = state.scores
    .map((points, i) => ({ seat: i, points, words: state.words[i]?.length ?? 0, best: state.bestWordPoints[i] ?? 0 }))
    .sort((a, b) => b.points - a.points || b.words - a.words || a.seat - b.seat);
  return {
    letters: state.letters,
    seconds: state.seconds,
    startedAt: state.startedAt,
    deadline: state.deadline,
    msLeft: Math.max(0, state.deadline - nowMs),
    scores: state.scores,
    wordCounts: state.words.map((w) => w.length),
    wordsBySeat: state.words,
    bestWordPoints: state.bestWordPoints,
    ranked,
    recent: state.recent.slice(-12),
    yourSeat: seat,
    result: state.result,
  };
}
