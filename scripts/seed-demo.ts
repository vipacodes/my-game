import * as rt from "../lib/gameRuntime";
import { all } from "../lib/db";

/**
 * Seeds the three demo lobbies used for local testing.
 * Requires DATABASE_URL to point at the dev cluster (scripts/dev-db.cjs)
 * and the server to have booted once (demo users seed automatically).
 *
 *   DATABASE_URL=postgresql://postgres:devpass@127.0.0.1:54331/platform_dev npx tsx scripts/seed-demo.ts
 */

async function main() {
  const users = (await all("SELECT id, username FROM users ORDER BY id")) as any[];
  if (users.length < 3) {
    console.log("Demo users not seeded yet - start the server once first.");
    process.exit(1);
  }
  const host = Number(users[1].id); // tunde_pro
  const other = Number(users[2].id); // chi_golden

  const existing = await all("SELECT id FROM game_rooms LIMIT 1");
  if (existing.length > 0) {
    console.log("Rooms already exist, skipping demo seed.");
    return;
  }

  const a = await rt.createRoom({ game: "quiz", hostId: host, title: "Emoji Rush — open table", entryFee: 0 });
  await rt.joinRoom(a, other);
  const b = await rt.createRoom({
    game: "chess",
    hostId: other,
    title: "Lightning Chess 5+0",
    entryFee: 0,
    config: { minutesPerSide: 5, incrementSeconds: 0 },
  });
  const c = await rt.createRoom({ game: "match3", hostId: host, title: "Gem Rush — winner takes 20", entryFee: 20 });

  console.log(`Seeded rooms: quiz#${a}, chess#${b}, match3#${c}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});