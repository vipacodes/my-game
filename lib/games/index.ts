import { GameModule } from "./types";
import { chess } from "./chess";
import { match3 } from "./match3";
import { quiz } from "./quiz";
import { pool } from "./pool";
import { penalty } from "./penalty";
import { wordfrenzy } from "./wordfrenzy";

/**
 * Registry of first-party games. Adding a game = drop a module in this folder
 * and register it here. Nothing else in the platform needs to change.
 */
export const GAMES: Record<string, GameModule> = {
  chess,
  match3,
  quiz,
  pool,
  penalty,
  wordfrenzy,
};

export const GAME_LIST: GameModule[] = Object.values(GAMES);

export function getGame(slug: string): GameModule {
  const g = GAMES[slug];
  if (!g) throw new Error(`Unknown game: ${slug}`);
  return g;
}

export function hasGame(slug: string): boolean {
  return !!GAMES[slug];
}

export * from "./types";
export { chessView } from "./chess";
export { match3View } from "./match3";
export { quizView } from "./quiz";
export { poolView } from "./pool";
export { penaltyView } from "./penalty";
export type { PenaltyState, PenaltyConfig, PenaltyKick, PenaltyTarget } from "./penalty";
export type { ChessState, ChessConfig } from "./chess";
export type { Match3State, Match3Config, Cell } from "./match3";
export type { QuizState, QuizConfig, Question } from "./quiz";
export { wordfrenzyView } from "./wordfrenzy";
export type { WordFrenzyState, WordFrenzyConfig } from "./wordfrenzy";
export type { PoolState, PoolConfig, Ball } from "./pool";
