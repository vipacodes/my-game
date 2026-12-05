/**
 * One-off migration for the round-8 features:
 *  1. game_rooms.rematch_votes column (rematch voting).
 *  2. Four-option question bank expansion (a 20-round match consumes 40).
 * Idempotent. Run: set -a; source .env.local; set +a; npx tsx scripts/migrate-round8.ts
 */
import { Client } from "pg";

type Q = [string, string, string, string, string[], number];
const NEW_QUESTIONS: Q[] = [
  ["Geography", "mcq", "Which is the longest river in Africa?", "Nile", ["Nile", "Congo", "Niger", "Zambezi"], 1],
  ["Geography", "mcq", "Which continent has the most countries?", "Africa", ["Africa", "Asia", "Europe", "South America"], 2],
  ["Geography", "mcq", "What is the capital of Kenya?", "Nairobi", ["Nairobi", "Mombasa", "Kampala", "Dar es Salaam"], 1],
  ["Geography", "mcq", "Which is the largest country in Africa by area?", "Algeria", ["Egypt", "Algeria", "Libya", "Sudan"], 2],
  ["Geography", "mcq", "Which country has the most time zones?", "France", ["Russia", "United States", "France", "China"], 3],
  ["Nigeria", "mcq", "Makurdi is the capital of which state?", "Benue", ["Benue", "Kogi", "Nasarawa", "Enugu"], 1],
  ["Nigeria", "mcq", "Which Nigerian city sits at the confluence of the Benue and Niger rivers?", "Lokoja", ["Lokoja", "Makurdi", "Idah", "Onitsha"], 2],
  ["Nigeria", "mcq", "What currency is used in Nigeria?", "Naira", ["Cedi", "Naira", "Shilling", "Dalasi"], 1],
  ["Nigeria", "mcq", "Which Nigerian state is known as the Food Basket of the Nation?", "Benue", ["Benue", "Kaduna", "Plateau", "Ogun"], 2],
  ["Science", "mcq", "What gas do plants absorb from the atmosphere?", "Carbon dioxide", ["Oxygen", "Carbon dioxide", "Nitrogen", "Hydrogen"], 1],
  ["Science", "mcq", "How many bones are in the adult human body?", "206", ["186", "206", "226", "246"], 2],
  ["Science", "mcq", "What is the chemical symbol for gold?", "Au", ["Gd", "Ag", "Au", "Go"], 2],
  ["Science", "mcq", "Which force keeps you on the ground?", "Gravity", ["Magnetism", "Gravity", "Friction", "Inertia"], 1],
  ["Science", "mcq", "What is H2O more commonly known as?", "Water", ["Salt", "Water", "Hydrogen", "Oxygen"], 1],
  ["Sport", "mcq", "How many players are on a football (soccer) team on the field?", "11", ["9", "10", "11", "13"], 1],
  ["Sport", "mcq", "In which sport would you perform a slam dunk?", "Basketball", ["Volleyball", "Basketball", "Tennis", "Boxing"], 1],
  ["Sport", "mcq", "How often are the Olympic Games held?", "Every 4 years", ["Every 2 years", "Every 3 years", "Every 4 years", "Every 5 years"], 2],
  ["Sport", "mcq", "In tennis, what is a score of zero called?", "Love", ["15", "30", "Love", "40"], 2],
  ["Tech", "mcq", "How many bits are in a byte?", "8", ["4", "8", "16", "32"], 1],
  ["Tech", "mcq", "Which company makes the PlayStation console?", "Sony", ["Microsoft", "Sony", "Nintendo", "Sega"], 1],
  ["Tech", "mcq", "What does 'WWW' stand for?", "World Wide Web", ["World Wide Web", "Web World Wide", "Wide World Web", "World Web Wide"], 1],
  ["Food", "mcq", "What is the main ingredient in hummus?", "Chickpeas", ["Lentils", "Chickpeas", "Black beans", "Rice"], 2],
  ["Food", "mcq", "Which instrument has 88 keys?", "Piano", ["Organ", "Piano", "Harpsichord", "Accordion"], 2],
  ["Maths", "mcq", "What is 15% of 200?", "30", ["20", "25", "30", "35"], 2],
  ["Maths", "mcq", "The three interior angles of a triangle add up to how many degrees?", "180", ["90", "180", "270", "360"], 1],
  ["Nature", "mcq", "What do you call a baby frog?", "Tadpole", ["Froglet", "Tadpole", "Spawn", "Metamorph"], 1],
];

async function main() {
  const c = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await c.connect();
  try {
    await c.query("BEGIN");
    await c.query("ALTER TABLE game_rooms ADD COLUMN IF NOT EXISTS rematch_votes TEXT");
    console.log("rematch_votes column ready");
    let inserted = 0;
    for (const [category, kind, prompt, answer, options, difficulty] of NEW_QUESTIONS) {
      const r = await c.query(
        `INSERT INTO quiz_questions (category, kind, prompt, answer, options_json, difficulty, active)
         SELECT $1,$2,$3,$4,$5,$6,1
         WHERE NOT EXISTS (SELECT 1 FROM quiz_questions WHERE prompt=$3)`,
        [category, kind, prompt, answer, JSON.stringify(options), difficulty]
      );
      inserted += r.rowCount ?? 0;
    }
    await c.query("COMMIT");
    const n = await c.query("SELECT COUNT(*)::int AS n FROM quiz_questions WHERE active=1");
    const four = await c.query(
      "SELECT COUNT(*)::int AS n FROM quiz_questions WHERE active=1 AND kind IN ('mcq','emoji')"
    );
    console.log(`questions inserted: ${inserted}; active total: ${n.rows[0].n}; optioned: ${four.rows[0].n}`);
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