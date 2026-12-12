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
const MIN_WORD = 3;
const MAX_WORD = 7;
const MIN_SUBMIT_GAP_MS = 250;
const LETTER_SET_SIZE = 7;

const DICTIONARY = new Set<string>(WORDS7 as string[]);
// Closed-class function words WordNet lemmas omit (articles, auxiliaries,
// pronouns, common adverbs) — all full original English words, 3–7 letters.
const FUNCTION_WORDS = [
  "the", "and", "for", "are", "but", "not", "you", "all", "can", "had", "her", "was", "one", "our", "out",
  "has", "have", "been", "were", "they", "them", "then", "than", "into", "over", "under", "after", "before",
  "between", "about", "would", "there", "these", "those", "being", "where", "which", "while", "since", "shall",
  "will", "might", "must", "should", "could", "from", "with", "this", "that", "what", "when", "your", "yours",
  "ours", "theirs", "himself", "herself", "itself", "myself", "yourself", "themselves", "some", "any", "each",
  "every", "other", "another", "same", "only", "also", "just", "even", "still", "already", "always", "never",
  "often", "sometimes", "usually", "really", "very", "too", "quite", "rather", "almost", "enough", "away",
  "back", "down", "here", "now", "once", "twice", "today", "she", "him", "his", "hers", "who", "whom", "whose",
  "why", "how", "yes", "yeah", "wow", "hey", "okay", "well", "way", "far", "off", "per", "via", "upon", "onto",
  "among", "within", "without", "across", "behind", "below", "above", "during", "inside", "outside", "against",
  "through", "toward", "towards", "around", "along", "beside", "besides", "unless", "until", "whether", "because",
  "although", "though", "however", "therefore", "otherwise", "instead", "meanwhile", "moreover", "furthermore",
  "am", "is", "be", "do", "does", "did", "done", "doing", "goes", "went", "gone", "say", "says", "said", "get",
  "gets", "got", "make", "makes", "made", "know", "knows", "knew", "think", "thinks", "thought", "take", "takes",
  "took", "come", "comes", "came", "see", "sees", "saw", "look", "looks", "want", "wants", "give", "gives", "gave",
  "use", "uses", "used", "find", "finds", "found", "tell", "tells", "told", "work", "works", "worked", "call",
  "calls", "called", "try", "tries", "tried", "ask", "asks", "asked", "need", "needs", "needed", "feel", "feels",
  "felt", "become", "becomes", "became", "leave", "leaves", "left", "put", "puts", "mean", "means", "meant",
  "keep", "keeps", "kept", "let", "lets", "begin", "begins", "began", "seem", "seems", "seemed", "help", "helps",
  "helped", "talk", "talks", "talked", "turn", "turns", "turned", "start", "starts", "started", "show", "shows",
  "showed", "shown", "hear", "hears", "heard", "play", "plays", "played", "run", "runs", "ran", "move", "moves",
  "moved", "live", "lives", "lived", "believe", "believes", "believed", "hold", "holds", "held", "bring", "brings",
  "brought", "happen", "happens", "happened", "write", "writes", "wrote", "written", "provide", "provides",
  "provided", "sit", "sits", "sat", "stand", "stands", "stood", "lose", "loses", "lost", "pay", "pays", "paid",
  "meet", "meets", "met", "include", "includes", "included", "continue", "continues", "continued", "set", "sets",
  "learn", "learns", "learned", "change", "changes", "changed", "lead", "leads", "led", "understand", "understands",
  "understood", "watch", "watches", "watched", "follow", "follows", "followed", "stop", "stops", "stopped",
  "create", "creates", "created", "speak", "speaks", "spoke", "spoken", "read", "reads", "allow", "allows",
  "allowed", "add", "adds", "added", "spend", "spends", "spent", "grow", "grows", "grew", "grown", "open", "opens",
  "opened", "walk", "walks", "walked", "win", "wins", "won", "offer", "offers", "offered", "remember", "remembers",
  "remembered", "love", "loves", "loved", "consider", "considers", "considered", "appear", "appears", "appeared",
  "buy", "buys", "bought", "wait", "waits", "waited", "serve", "serves", "served", "die", "dies", "died", "send",
  "sends", "sent", "expect", "expects", "expected", "build", "builds", "built", "stay", "stays", "stayed", "fall",
  "falls", "fell", "fallen", "cut", "cuts", "reach", "reaches", "reached", "kill", "kills", "killed", "remain",
  "remains", "remained",
];
for (const w of FUNCTION_WORDS) if (w.length >= 3 && w.length <= 7) DICTIONARY.add(w);
const LONG_WORDS = (WORDS7 as string[]).filter((w) => w.length >= 5);
const VOWELS = "aeiou";
const CONSONANT_BAG = "bcdfghjklmnpqrstvwxzbcdfgklmnprst";

/**
 * Dictionary = clean English lemmas (WordNet, 3–7 letters, abbreviations
 * removed at build time — see words7.json). Regular inflections of lemmas
 * (plurals, past tense, -ing, comparatives, adverbs) are accepted by
 * suffix-stripping back to the lemma, plus a small irregular map.
 */
const IRREGULAR: Record<string, string> = {
  men: "man", women: "woman", children: "child", teeth: "tooth", feet: "foot",
  geese: "goose", mice: "mouse", people: "person", leaves: "leaf", knives: "knife",
  wives: "wife", lives: "life", halves: "half", elves: "elf", shelves: "shelf",
  wolves: "wolf", babies: "baby", stories: "story", cities: "city", bodies: "body",
  went: "go", gone: "go", took: "take", taken: "take", saw: "see", seen: "see",
  ate: "eat", eaten: "eat", ran: "run", sang: "sing", swam: "swim", wrote: "write",
  written: "write", broke: "break", broken: "break", spoke: "speak", spoken: "speak",
  bought: "buy", brought: "bring", thought: "think", taught: "teach", caught: "catch",
  sold: "sell", told: "tell", found: "find", gave: "give", given: "give",
  better: "good", best: "good", worse: "bad", worst: "bad",
};

/** Is this (lowercase) word a real English word or a regular inflection of one? */
export function isDictionaryWord(word: string): boolean {
  if (DICTIONARY.has(word)) return true;
  const irr = IRREGULAR[word];
  if (irr && DICTIONARY.has(irr)) return true;
  const tries = new Set<string>();
  const add = (s: string) => {
    if (s.length >= 3) tries.add(s);
  };
  const undouble = (b: string) => {
    if (b.length >= 3 && b[b.length - 1] === b[b.length - 2]) add(b.slice(0, -1));
  };
  if (word.endsWith("ies") && word.length > 4) add(word.slice(0, -3) + "y");
  if (word.endsWith("ing") && word.length > 4) {
    const b = word.slice(0, -3);
    add(b);
    add(b + "e");
    undouble(b);
  }
  if (word.endsWith("ed") && word.length > 3) {
    if (word.endsWith("ied")) add(word.slice(0, -3) + "y");
    const b = word.slice(0, -2);
    add(b);
    add(b + "e");
    undouble(b);
  }
  if (word.endsWith("iest") && word.length > 5) add(word.slice(0, -4) + "y");
  else if (word.endsWith("est") && word.length > 4) {
    const b = word.slice(0, -3);
    add(b);
    add(b + "e");
    undouble(b);
  }
  if (word.endsWith("ier") && word.length > 4) add(word.slice(0, -3) + "y");
  else if (word.endsWith("er") && word.length > 3) {
    const b = word.slice(0, -2);
    add(b);
    add(b + "e");
    undouble(b);
  }
  if (word.endsWith("ily") && word.length > 4) add(word.slice(0, -3) + "y");
  else if (word.endsWith("ly") && word.length > 4) add(word.slice(0, -2));
  if (word.endsWith("es") && word.length > 3) {
    add(word.slice(0, -2));
    add(word.slice(0, -1));
  }
  if (word.endsWith("s") && !word.endsWith("ss") && word.length > 3) add(word.slice(0, -1));
  for (const t of tries) if (DICTIONARY.has(t)) return true;
  return false;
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
    // Full session record: every accepted word stays in the feed (bounded
    // only as a safety net for marathon sessions).
    (state.recent ??= []).push({ seat: s, word, points, at: nowMs });
    if (state.recent.length > 1000) state.recent = state.recent.slice(-1000);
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
    recent: state.recent ?? [],
    yourSeat: seat,
    result: state.result,
  };
}
