import { all, get, run } from "./db";
import { notify } from "./engine";
import { avatarKeyForUser } from "./avatars";
import {
  createAttempt,
  tryMove,
  hammer,
  addMoves,
  levelView,
  type LevelDef,
  type LevelState,
} from "./games/match3levels";

/**
 * Gem Rush Adventure runtime: lives, coins, attempts and the finish flow.
 * Everything here is server-authoritative — the client never mutates state,
 * it only submits swaps/booster requests and receives the recomputed view.
 *
 * Economy rules (v1):
 *   - Lives: max 5, one regenerates every 12 minutes (lazy, computed on read).
 *     Starting a level costs one life; wins and abandons do not refund it.
 *   - Coins: start at 200. A win pays coinBase + 15/star, plus a one-off
 *     50-coin first-clear bonus per level.
 *   - Hammers cost 40 coins per use; extra moves cost 80 coins, once per attempt.
 */

export const MAX_LIVES = 5;
export const LIFE_REGEN_MS = 12 * 60_000;
export const HAMMER_COST = 40;
export const EXTRA_MOVES_COST = 80;
export const EXTRA_MOVES_AMOUNT = 5;
export const FIRST_CLEAR_BONUS = 50;
export const STAR_COINS = 15;
export const START_COINS = 200;

export interface LevelSummary {
  id: number;
  title: string;
  chapter: number;
  size: number;
  colours: number;
  moves: number;
  goals: any[];
  crateCount: number;
  crateHp: number;
  starScores: number[];
  coinBase: number;
  stars: number;
  bestScore: number;
  unlocked: boolean;
}

interface AttemptRow {
  user_id: number;
  level_id: number;
  state_json: any;
  extra_used: boolean;
}

async function defFromRow(row: any): Promise<LevelDef> {
  return {
    id: row.id,
    title: row.title,
    chapter: row.chapter,
    seed: Number(row.seed),
    size: Number(row.size),
    colours: Number(row.colours),
    moves: Number(row.moves),
    goals: typeof row.goals === "string" ? JSON.parse(row.goals) : row.goals,
    crateCells: (typeof row.crate_cells === "string" ? JSON.parse(row.crate_cells) : row.crate_cells) ?? [],
    crateHp: Number(row.crate_hp),
    starScores: (typeof row.star_scores === "string" ? JSON.parse(row.star_scores) : row.star_scores) ?? [0, 0, 0],
    coinBase: Number(row.coin_base),
  };
}

/* ---------------------------------------------------------------- economy */

export interface EconomyView {
  coins: number;
  lives: number;
  maxLives: number;
  /** ms until the next life regenerates (null when full). */
  nextLifeInMs: number | null;
}

async function getEconomy(userId: number): Promise<EconomyView> {
  let row = await get<any>("SELECT coins, lives, lives_updated_at FROM match3_economy WHERE user_id=$1", [userId]);
  if (!row) {
    await run(
      "INSERT INTO match3_economy (user_id, coins, lives, lives_updated_at) VALUES ($1,$2,$3,now()) ON CONFLICT (user_id) DO NOTHING",
      [userId, START_COINS, MAX_LIVES]
    );
    row = await get<any>("SELECT coins, lives, lives_updated_at FROM match3_economy WHERE user_id=$1", [userId]);
  }
  let lives = Number(row.lives);
  let updatedAt = new Date(row.lives_updated_at).getTime();
  const now = Date.now();
  if (lives < MAX_LIVES) {
    const elapsed = now - updatedAt;
    const gained = Math.floor(elapsed / LIFE_REGEN_MS);
    if (gained > 0) {
      const newLives = Math.min(MAX_LIVES, lives + gained);
      // Keep the fractional remainder so the regen clock stays honest.
      const consumedMs = newLives === MAX_LIVES ? elapsed : gained * LIFE_REGEN_MS;
      lives = newLives;
      updatedAt = now - (elapsed - consumedMs);
      await run("UPDATE match3_economy SET lives=$1, lives_updated_at=$2 WHERE user_id=$3", [
        lives,
        new Date(updatedAt),
        userId,
      ]);
    }
  }
  const nextLifeInMs = lives >= MAX_LIVES ? null : LIFE_REGEN_MS - (now - updatedAt);
  return { coins: Number(row.coins), lives, maxLives: MAX_LIVES, nextLifeInMs };
}

async function spendCoins(userId: number, amount: number): Promise<void> {
  const res = await run(
    "UPDATE match3_economy SET coins = coins - $1 WHERE user_id = $2 AND coins >= $1",
    [amount, userId]
  );
  if (res.changes === 0) throw new Error("Not enough coins.");
}

/* ---------------------------------------------------------------- overview */

export async function levelsOverview(userId: number | null) {
  const rows = await all<any>("SELECT * FROM match3_levels ORDER BY id");
  const defs = await Promise.all(rows.map(defFromRow));
  const progress = userId
    ? await all<any>("SELECT * FROM match3_progress WHERE user_id=$1", [userId])
    : [];
  const progByLevel = new Map<number, any>(progress.map((p) => [Number(p.level_id), p]));

  const summaries: LevelSummary[] = defs.map((def, i) => {
    const p = progByLevel.get(def.id);
    const prev = i === 0 ? { stars: 1 } : progByLevel.get(defs[i - 1].id);
    return {
      id: def.id,
      title: def.title,
      chapter: def.chapter,
      size: def.size,
      colours: def.colours,
      moves: def.moves,
      goals: def.goals,
      crateCount: (def.crateCells ?? []).length,
      crateHp: def.crateHp,
      starScores: def.starScores,
      coinBase: def.coinBase,
      stars: Number(p?.stars ?? 0),
      bestScore: Number(p?.best_score ?? 0),
      unlocked: i === 0 || Number(prev?.stars ?? 0) >= 1,
    };
  });

  let economy: EconomyView | null = null;
  let active: { levelId: number; view: any; extraUsed: boolean } | null = null;
  if (userId) {
    economy = await getEconomy(userId);
    const att = await get<AttemptRow>(
      "SELECT user_id, level_id, state_json, extra_used FROM match3_attempts WHERE user_id=$1",
      [userId]
    );
    if (att) {
      const state = (typeof att.state_json === "string" ? JSON.parse(att.state_json) : att.state_json) as LevelState;
      active = { levelId: Number(att.level_id), view: levelView(state), extraUsed: !!att.extra_used };
    }
  }

  return {
    levels: summaries,
    economy,
    active,
    costs: { hammer: HAMMER_COST, extraMoves: EXTRA_MOVES_COST, extraMovesAmount: EXTRA_MOVES_AMOUNT },
  };
}

/* ------------------------------------------------------------------ start */

export async function startLevel(userId: number, levelId: number) {
  const row = await get<any>("SELECT * FROM match3_levels WHERE id=$1", [levelId]);
  if (!row) throw new Error("Level not found.");
  const def = await defFromRow(row);

  // Unlock chain: level 1 is free; level N needs N-1 cleared with >= 1 star.
  if (levelId > 1) {
    const prev = await get<any>(
      "SELECT stars FROM match3_progress WHERE user_id=$1 AND level_id=$2",
      [userId, levelId - 1]
    );
    if (Number(prev?.stars ?? 0) < 1) throw new Error("Clear the previous level to unlock this one.");
  }

  const eco = await getEconomy(userId);
  if (eco.lives < 1) throw new Error("No lives left — they refill over time.");

  // Consume a life (regeneration clock starts when the pool was full).
  if (eco.lives >= MAX_LIVES) {
    await run("UPDATE match3_economy SET lives=$1, lives_updated_at=now() WHERE user_id=$2", [eco.lives - 1, userId]);
  } else {
    await run("UPDATE match3_economy SET lives=$1 WHERE user_id=$2", [eco.lives - 1, userId]);
  }

  const state = createAttempt(def);
  // A new attempt replaces any live one (the old life is already spent).
  await run(
    `INSERT INTO match3_attempts (user_id, level_id, state_json, hammer_left, extra_used, started_at)
     VALUES ($1,$2,$3,0,false,now())
     ON CONFLICT (user_id) DO UPDATE SET level_id=EXCLUDED.level_id, state_json=EXCLUDED.state_json,
       hammer_left=0, extra_used=false, started_at=now()`,
    [userId, levelId, JSON.stringify(state)]
  );
  await run(
    `INSERT INTO match3_progress (user_id, level_id, stars, best_score, attempts, wins)
     VALUES ($1,$2,0,0,1,0)
     ON CONFLICT (user_id, level_id) DO UPDATE SET attempts = match3_progress.attempts + 1`,
    [userId, levelId]
  );
  return { view: levelView(state), extraUsed: false, economy: await getEconomy(userId) };
}

/* ------------------------------------------------------------------- move */

async function loadAttempt(userId: number): Promise<{ att: AttemptRow; state: LevelState; def: LevelDef }> {
  const att = await get<AttemptRow>(
    "SELECT user_id, level_id, state_json, extra_used FROM match3_attempts WHERE user_id=$1",
    [userId]
  );
  if (!att) throw new Error("No active level attempt. Start one first.");
  const state = (typeof att.state_json === "string" ? JSON.parse(att.state_json) : att.state_json) as LevelState;
  const row = await get<any>("SELECT * FROM match3_levels WHERE id=$1", [att.level_id]);
  if (!row) throw new Error("Level not found.");
  const def = await defFromRow(row);
  state.def = def; // always run against the CURRENT authored definition
  return { att, state, def };
}

/** Shared finish flow: coins, progress row, leaderboard, notification, cleanup. */
async function finishWin(userId: number, state: LevelState, def: LevelDef) {
  const stars = state.result!.stars;
  let coins = def.coinBase + stars * STAR_COINS;
  const firstClear = !(
    await get<any>(
      "SELECT wins FROM match3_progress WHERE user_id=$1 AND level_id=$2",
      [userId, def.id]
    )
  )?.wins;
  if (firstClear) coins += FIRST_CLEAR_BONUS;

  await run(
    `INSERT INTO match3_progress (user_id, level_id, stars, best_score, attempts, wins, first_cleared_at)
     VALUES ($1,$2,$3,$4,0,1,now())
     ON CONFLICT (user_id, level_id) DO UPDATE SET
       stars = GREATEST(match3_progress.stars, EXCLUDED.stars),
       best_score = GREATEST(match3_progress.best_score, EXCLUDED.best_score),
       wins = match3_progress.wins + 1,
       first_cleared_at = COALESCE(match3_progress.first_cleared_at, now())`,
    [userId, def.id, stars, state.score]
  );
  await run(
    `INSERT INTO match3_scores (level_id, user_id, score, stars, updated_at)
     VALUES ($1,$2,$3,$4,now())
     ON CONFLICT (level_id, user_id) DO UPDATE SET
       score = GREATEST(match3_scores.score, EXCLUDED.score),
       stars = GREATEST(match3_scores.stars, EXCLUDED.stars),
       updated_at = now()`,
    [def.id, userId, state.score, stars]
  );
  await run("UPDATE match3_economy SET coins = coins + $1 WHERE user_id=$2", [coins, userId]);
  await run("DELETE FROM match3_attempts WHERE user_id=$1", [userId]);
  if (firstClear) {
    await notify(userId, "level_first_clear", `First clear on "${def.title}" — +${coins} coins. A new level is unlocked!`);
  }
  return { coins, firstClear };
}

export async function moveLevel(userId: number, from: [number, number], to: [number, number]) {
  const { att, state, def } = await loadAttempt(userId);
  const outcome = tryMove(state, from, to);
  if (outcome.error) throw new Error(outcome.error);

  let finish: { coins: number; firstClear: boolean } | null = null;
  if (state.result?.won) {
    finish = await finishWin(userId, state, def);
  } else {
    await run("UPDATE match3_attempts SET state_json=$1 WHERE user_id=$2", [
      JSON.stringify(state),
      userId,
    ]);
  }
  return {
    view: levelView(state),
    outcome: { consumed: true, reshuffled: !!outcome.reshuffled },
    result: state.result,
    finish,
    extraUsed: att.extra_used,
    economy: await getEconomy(userId),
    attemptId: att.level_id,
  };
}

/* ---------------------------------------------------------------- boosters */

export async function hammerLevel(userId: number, r: number, c: number) {
  const { att, state, def } = await loadAttempt(userId);
  await spendCoins(userId, HAMMER_COST);
  const outcome = hammer(state, r, c);
  if (outcome.error) {
    // refund the coin — the hammer did nothing
    await run("UPDATE match3_economy SET coins = coins + $1 WHERE user_id=$2", [HAMMER_COST, userId]);
    throw new Error(outcome.error);
  }
  let finish: { coins: number; firstClear: boolean } | null = null;
  if (state.result?.won) {
    finish = await finishWin(userId, state, def);
  } else {
    await run("UPDATE match3_attempts SET state_json=$1 WHERE user_id=$2", [JSON.stringify(state), userId]);
  }
  return { view: levelView(state), result: state.result, finish, extraUsed: att.extra_used, economy: await getEconomy(userId) };
}

export async function extraMovesLevel(userId: number) {
  const { att, state } = await loadAttempt(userId);
  if (att.extra_used) throw new Error("Extra moves already used in this attempt.");
  if (state.result?.won) throw new Error("This attempt is already finished.");
  await spendCoins(userId, EXTRA_MOVES_COST);
  addMoves(state, EXTRA_MOVES_AMOUNT);
  await run("UPDATE match3_attempts SET state_json=$1, extra_used=true WHERE user_id=$2", [
    JSON.stringify(state),
    userId,
  ]);
  return { view: levelView(state), extraUsed: true, economy: await getEconomy(userId) };
}

export async function abandonLevel(userId: number) {
  const res = await run("DELETE FROM match3_attempts WHERE user_id=$1", [userId]);
  if (res.changes === 0) throw new Error("No active level attempt.");
  return { ok: true };
}

/* ------------------------------------------------------------- leaderboard */

export async function levelScores(levelId: number) {
  const rows = await all<any>(
    `SELECT s.score, s.stars, u.id AS user_id, u.avatar_key, u.display_name, u.username
     FROM match3_scores s JOIN users u ON u.id = s.user_id
     WHERE s.level_id=$1
     ORDER BY s.score DESC, s.updated_at ASC
     LIMIT 10`,
    [levelId]
  );
  return rows.map((r) => ({
    score: Number(r.score),
    stars: Number(r.stars),
    userId: Number(r.user_id),
    avatarKey: avatarKeyForUser(r.avatar_key, r.user_id),
    name: r.display_name || r.username,
  }));
}