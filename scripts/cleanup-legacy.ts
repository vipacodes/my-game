/**
 * One-off cleanup: remove the legacy third-party demo catalogue (titles,
 * tournaments, registrations, seed entry-fee debits) and replace the games
 * table with the five first-party games. Refunds seed debits to wallets.
 * Run: set -a; source .env.local; set +a; npx tsx scripts/cleanup-legacy.ts
 */
import { Client } from "pg";

const GAMES: [string, string, string][] = [
  ["Chess", "chess", "Classical 1v1 chess"],
  ["Gem Rush", "match3", "8×12 match-3 score attack — highest score wins"],
  ["Quiz Duel", "quiz", "Trivia and emoji puzzles on a buzzer"],
  ["Eight-Ball", "pool", "Classic 8-ball pool"],
  ["Penalty Duel", "penalty", "Shootout mind games"],
];

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  try {
    await c.query("BEGIN");

    // 1. Refund seed entry-fee debits, then drop those ledger rows.
    const refund = await c.query(`
      WITH refunds AS (
        SELECT user_id, SUM(amount)::int AS amt
        FROM ledger_entries
        WHERE reference LIKE 'seed-reg%' AND type = 'entry_fee' AND direction = 'debit'
        GROUP BY user_id
      )
      UPDATE wallets w SET entry_credits = w.entry_credits + r.amt
      FROM refunds r WHERE w.user_id = r.user_id
      RETURNING w.user_id`);
    console.log("refunded wallets:", refund.rowCount);
    await c.query("DELETE FROM ledger_entries WHERE reference LIKE 'seed-reg%'");

    // 2. Detach and delete demo tournaments + registrations + related notices.
    await c.query("UPDATE game_rooms SET tournament_id = NULL WHERE tournament_id IS NOT NULL");
    const p = await c.query("DELETE FROM payouts WHERE tournament_id IS NOT NULL RETURNING id");
    console.log("deleted tournament payouts:", p.rowCount);
    await c.query("DELETE FROM registrations");
    await c.query(
      "DELETE FROM notifications WHERE body LIKE '%Duo Clash%' OR body LIKE '%Friday Night Squads%' OR body LIKE '%Vanguard%'"
    );
    const t = await c.query("DELETE FROM tournaments RETURNING id");
    console.log("deleted tournaments:", t.rowCount);

    // 3. Swap the game catalogue.
    await c.query("DELETE FROM games");
    for (const [name, slug, note] of GAMES) {
      await c.query(
        "INSERT INTO games (name, slug, status, note) VALUES ($1,$2,'active',$3) ON CONFLICT (slug) DO UPDATE SET name=EXCLUDED.name, status='active', note=EXCLUDED.note",
        [name, slug, note]
      );
    }

    await c.query("COMMIT");
    const g = await c.query("SELECT id, name, slug FROM games ORDER BY id");
    console.log("games now:", JSON.stringify(g.rows));
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    await c.end();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});