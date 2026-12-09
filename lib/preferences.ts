import { cookies } from "next/headers";

/**
 * Server-read NUZEK preferences, stored in the `nuzek_prefs` cookie (JSON).
 * Written client-side via lib/preferencesClient; read here so pages can
 * preselect the player's last choices (leaderboard game/period, bot level).
 */

export interface NuzekPrefs {
  lbGame?: string;
  lbPeriod?: string;
  difficulty?: string;
  sound?: boolean;
}

const VALID_GAMES = ["global", "chess", "match3", "quiz", "pool", "penalty"];
const VALID_PERIODS = ["all", "month", "week"];
const VALID_DIFFICULTY = ["easy", "medium", "hard"];

export async function getPrefs(): Promise<NuzekPrefs> {
  try {
    const raw = (await cookies()).get("nuzek_prefs")?.value;
    if (!raw) return {};
    const parsed = JSON.parse(decodeURIComponent(raw));
    const out: NuzekPrefs = {};
    if (typeof parsed?.lbGame === "string" && VALID_GAMES.includes(parsed.lbGame)) out.lbGame = parsed.lbGame;
    if (typeof parsed?.lbPeriod === "string" && VALID_PERIODS.includes(parsed.lbPeriod)) out.lbPeriod = parsed.lbPeriod;
    if (typeof parsed?.difficulty === "string" && VALID_DIFFICULTY.includes(parsed.difficulty)) out.difficulty = parsed.difficulty;
    if (typeof parsed?.sound === "boolean") out.sound = parsed.sound;
    return out;
  } catch {
    return {};
  }
}
