import { GameModule } from "./types";

/**
 * Penalty Duel - catalogue placeholder.
 *
 * The game is being rebuilt. This module only keeps the slug and the name in
 * the catalogue so the tile can show the cover art with a "coming soon" label.
 * It has no rules, no board and no bot: creating, starting or rematching a
 * room for it is refused by the platform through `unavailable`.
 */
export const penalty: GameModule = {
  slug: "penalty",
  name: "Penalty Duel",
  tagline: "Coming soon",
  maxPlayers: 2,
  defaults: {},
  unavailable: "Penalty Duel is being rebuilt and can't be played yet.",

  init() {
    throw new Error("Penalty Duel is not available.");
  },
  action() {
    throw new Error("Penalty Duel is not available.");
  },
  isFinished() {
    return false;
  },
  result() {
    return { winner: null, reason: "Penalty Duel is not available." };
  },
  summary() {
    return "Penalty Duel is not available.";
  },
};
