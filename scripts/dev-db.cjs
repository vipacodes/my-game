#!/usr/bin/env node
/**
 * Starts a local embedded Postgres cluster for development and keeps it
 * running. Prints the DATABASE_URL to use with `next start`, the seed script
 * and any other local tooling.
 *
 *   node scripts/dev-db.cjs
 *   -> DEV_DB_READY postgresql://postgres:devpass@127.0.0.1:54331/platform_dev
 */
const fs = require("fs");
const { Pool } = require("pg");
const EmbeddedPostgres = require("embedded-postgres").default;

const PORT = Number(process.env.DEV_PG_PORT || 54331);
const DIR = process.env.DEV_PG_DIR || "/tmp/esports-pgdev";
const USER = "postgres";
const PASS = process.env.DEV_PG_PASS || "devpass";
const DB = process.env.DEV_PG_DB || "platform_dev";

async function waitReady(url) {
  for (let i = 0; i < 60; i++) {
    let p;
    try {
      p = new Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 2000 });
      const c = await p.connect();
      await c.query("SELECT 1");
      c.release();
      await p.end();
      return true;
    } catch {
      if (p) await p.end().catch(() => {});
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  return false;
}

(async () => {
  fs.mkdirSync(DIR, { recursive: true });
  const pg = new EmbeddedPostgres({
    databaseDir: DIR,
    user: USER,
    password: PASS,
    port: PORT,
    persistent: true,
  });
  try {
    await pg.initialise();
  } catch {
    /* already initialised on a previous run */
  }
  await pg.start();
  const adminUrl = `postgresql://${USER}:${PASS}@127.0.0.1:${PORT}/postgres`;
  if (!(await waitReady(adminUrl))) throw new Error("cluster did not become ready");

  const admin = new Pool({ connectionString: adminUrl, max: 1 });
  const c = await admin.connect();
  try {
    await c.query(`CREATE DATABASE ${DB}`);
  } catch {
    /* database already exists */
  }
  c.release();
  await admin.end();

  console.log(`DEV_DB_READY postgresql://${USER}:${PASS}@127.0.0.1:${PORT}/${DB}`);

  process.on("SIGTERM", async () => {
    try {
      await pg.stop();
    } catch {
      /* ignore */
    }
    process.exit(0);
  });
  setInterval(() => {}, 1 << 30); // keep the cluster alive
})().catch((e) => {
  console.error("dev-db failed:", e.message);
  process.exit(1);
});