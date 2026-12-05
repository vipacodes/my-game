/**
 * Round-14 migration: Gem Rush ADVENTURE (single-player levels).
 *   1. match3_levels    — authored level definitions (seed, goals, crates, stars).
 *   2. match3_progress  — per-user stars / best score / win count per level.
 *   3. match3_economy   — coins + lives (lazy regeneration, server-authoritative).
 *   4. match3_attempts  — the one live attempt per user (resumable, JSON state).
 *   5. match3_scores    — best score per user per level (fair leaderboard: every
 *                         player faces the identical seeded board).
 * Idempotent. Run: set -a; source .env.local; set +a; npx tsx scripts/migrate-round14.ts
 */
import { Client } from "pg";

/* ------------------------------------------------------------------ levels */

interface LevelSeed {
  id: number;
  title: string;
  chapter: number;
  size: number;
  colours: number;
  moves: number;
  goals: { type: "score" | "collect" | "crates"; target: number; colour?: number }[];
  crateCount: number;
  crateHp: number;
}

const L = (
  id: number,
  title: string,
  chapter: number,
  size: number,
  colours: number,
  moves: number,
  goals: LevelSeed["goals"],
  crateCount = 0,
  crateHp = 0
): LevelSeed => ({ id, title, chapter, size, colours, moves, goals, crateCount, crateHp });

const LEVELS: LevelSeed[] = [
  // Chapter 1 — Gem Fields (tutorial ramp)
  L(1, "First Spark", 1, 7, 4, 20, [{ type: "score", target: 450 }]),
  L(2, "Pebble Path", 1, 7, 4, 20, [{ type: "collect", target: 15, colour: 0 }]),
  L(3, "River Gems", 1, 7, 4, 22, [{ type: "score", target: 650 }]),
  L(4, "Crystal Clear", 1, 7, 4, 22, [{ type: "collect", target: 20, colour: 1 }]),
  L(5, "Wooden Boxes", 1, 7, 5, 24, [{ type: "collect", target: 18, colour: 2 }, { type: "crates", target: 4 }], 4, 1),
  L(6, "Open Field", 1, 7, 5, 24, [{ type: "score", target: 800 }]),
  L(7, "Boxed In", 1, 7, 5, 26, [{ type: "collect", target: 24, colour: 3 }, { type: "crates", target: 6 }], 6, 1),
  L(8, "Field Master", 1, 7, 5, 26, [{ type: "score", target: 950 }]),
  // Chapter 2 — Crystal Caverns
  L(9, "Cavern Entrance", 2, 8, 5, 24, [{ type: "collect", target: 26, colour: 0 }]),
  L(10, "Glowing Depths", 2, 8, 5, 26, [{ type: "score", target: 1100 }, { type: "crates", target: 6 }], 6, 1),
  L(11, "Mineral Vein", 2, 8, 5, 26, [{ type: "collect", target: 30, colour: 2 }]),
  L(12, "Crystal Gate", 2, 8, 5, 28, [{ type: "score", target: 1300 }]),
  L(13, "Deep Shale", 2, 8, 6, 26, [{ type: "collect", target: 28, colour: 4 }, { type: "crates", target: 8 }], 8, 1),
  L(14, "Gem Foundry", 2, 8, 6, 28, [{ type: "score", target: 1500 }]),
  L(15, "Hardened Rock", 2, 8, 6, 26, [{ type: "crates", target: 6 }], 6, 2),
  L(16, "Cavern Crown", 2, 8, 6, 28, [{ type: "collect", target: 34, colour: 1 }, { type: "score", target: 1400 }]),
  // Chapter 3 — Sky Kingdom
  L(17, "Sky Steps", 3, 8, 6, 26, [{ type: "collect", target: 36, colour: 3 }]),
  L(18, "Cloud Terrace", 3, 8, 6, 28, [{ type: "score", target: 1900 }, { type: "crates", target: 8 }], 8, 2),
  L(19, "Windmills", 3, 8, 6, 26, [{ type: "collect", target: 38, colour: 5 }]),
  L(20, "Storm Window", 3, 8, 6, 28, [{ type: "score", target: 2100 }]),
  L(21, "Eagle Ridge", 3, 8, 6, 28, [{ type: "crates", target: 10 }, { type: "collect", target: 30, colour: 2 }], 10, 2),
  L(22, "Sky Fortress", 3, 8, 6, 30, [{ type: "score", target: 2400 }, { type: "crates", target: 8 }], 8, 2),
  L(23, "Cloud Nine", 3, 8, 6, 28, [{ type: "collect", target: 42, colour: 4 }]),
  L(24, "Crown Jewel", 3, 8, 6, 30, [
    { type: "score", target: 2800 },
    { type: "crates", target: 10 },
    { type: "collect", target: 36, colour: 0 },
  ], 10, 2),
];

/** Deterministic crate scatter: LCG picks cells from the bottom three rows. */
function crateCells(seed: number, size: number, count: number): [number, number][] {
  const rows: [number, number][] = [];
  for (let r = Math.max(0, size - 3); r < size; r++)
    for (let c = 0; c < size; c++) rows.push([r, c]);
  let s = (seed * 7919 + 13) >>> 0;
  const picked = new Set<string>();
  const out: [number, number][] = [];
  let guard = 0;
  while (out.length < count && guard++ < 500) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const [r, c] = rows[s % rows.length];
    const key = `${r},${c}`;
    if (picked.has(key)) continue;
    picked.add(key);
    out.push([r, c]);
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function starScores(id: number): [number, number, number] {
  const base = 450 + 55 * (id - 1);
  const round50 = (n: number) => Math.round(n / 50) * 50;
  return [round50(base), round50(base * 1.8), round50(base * 2.9)];
}

/* ------------------------------------------------------------------- main */

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  try {
    await c.query(`CREATE TABLE IF NOT EXISTS match3_levels (
      id serial PRIMARY KEY,
      title text NOT NULL,
      chapter int NOT NULL,
      seed int NOT NULL,
      size int NOT NULL,
      colours int NOT NULL,
      moves int NOT NULL,
      goals jsonb NOT NULL,
      crate_cells jsonb NOT NULL DEFAULT '[]'::jsonb,
      crate_hp int NOT NULL DEFAULT 0,
      star_scores jsonb NOT NULL,
      coin_base int NOT NULL DEFAULT 60
    )`);
    await c.query(`CREATE TABLE IF NOT EXISTS match3_progress (
      user_id int NOT NULL,
      level_id int NOT NULL,
      stars int NOT NULL DEFAULT 0,
      best_score int NOT NULL DEFAULT 0,
      attempts int NOT NULL DEFAULT 0,
      wins int NOT NULL DEFAULT 0,
      first_cleared_at timestamptz,
      PRIMARY KEY (user_id, level_id)
    )`);
    await c.query(`CREATE TABLE IF NOT EXISTS match3_economy (
      user_id int PRIMARY KEY,
      coins int NOT NULL DEFAULT 200,
      lives int NOT NULL DEFAULT 5,
      lives_updated_at timestamptz NOT NULL DEFAULT now()
    )`);
    await c.query(`CREATE TABLE IF NOT EXISTS match3_attempts (
      user_id int PRIMARY KEY,
      level_id int NOT NULL,
      state_json jsonb NOT NULL,
      hammer_left int NOT NULL DEFAULT 0,
      extra_used boolean NOT NULL DEFAULT false,
      started_at timestamptz NOT NULL DEFAULT now()
    )`);
    await c.query(`CREATE TABLE IF NOT EXISTS match3_scores (
      level_id int NOT NULL,
      user_id int NOT NULL,
      score int NOT NULL,
      stars int NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (level_id, user_id)
    )`);

    for (const lv of LEVELS) {
      await c.query(
        `INSERT INTO match3_levels (id, title, chapter, seed, size, colours, moves, goals, crate_cells, crate_hp, star_scores, coin_base)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,60)
         ON CONFLICT (id) DO UPDATE SET
           title=EXCLUDED.title, chapter=EXCLUDED.chapter, seed=EXCLUDED.seed, size=EXCLUDED.size,
           colours=EXCLUDED.colours, moves=EXCLUDED.moves, goals=EXCLUDED.goals,
           crate_cells=EXCLUDED.crate_cells, crate_hp=EXCLUDED.crate_hp, star_scores=EXCLUDED.star_scores`,
        [
          lv.id,
          lv.title,
          lv.chapter,
          1000 + lv.id * 37,
          lv.size,
          lv.colours,
          lv.moves,
          JSON.stringify(lv.goals),
          JSON.stringify(lv.crateHp > 0 ? crateCells(lv.id, lv.size, lv.crateCount) : []),
          lv.crateHp,
          JSON.stringify(starScores(lv.id)),
        ]
      );
    }
    // Keep the serial sequence ahead of the explicit ids.
    await c.query(`SELECT setval(pg_get_serial_sequence('match3_levels','id'), (SELECT MAX(id) FROM match3_levels))`);

    const n = await c.query("SELECT count(*)::int AS n FROM match3_levels");
    console.log(`match3_levels: ${n.rows[0].n} levels`);
    for (const lv of LEVELS.filter((x) => x.crateCount > 0)) {
      const cells = crateCells(lv.id, lv.size, lv.crateCount);
      console.log(`  L${lv.id} "${lv.title}": ${cells.length} crates hp${lv.crateHp} at ${JSON.stringify(cells)}`);
    }
    console.log("migration complete");
  } finally {
    await c.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});