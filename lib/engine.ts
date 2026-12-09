import { all, get, run, tx } from "./db";
import crypto from "crypto";

export type Row = any;

export async function getWallet(userId: number): Promise<Row> {
  return (await get("SELECT * FROM wallets WHERE user_id=$1", [userId])) as Row;
}

const WALLET_COLS: Record<string, string> = {
  entry_credits: "entry_credits",
  pending_credits: "pending_credits",
  prize_coins: "prize_coins",
  style_points: "style_points",
};

/**
 * Append-only ledger write. Never lets a client set a balance directly.
 * The balance change is a single atomic UPDATE ... RETURNING, so two
 * concurrent entries can never read the same "before" and double-spend.
 */
export async function ledgerTx(
  userId: number,
  account: string,
  type: string,
  amount: number,
  direction: "credit" | "debit",
  reference: string,
  note: string
): Promise<number> {
  const col = WALLET_COLS[account];
  if (!col) throw new Error(`Unknown account: ${account}`);
  if (!Number.isInteger(amount) || amount <= 0) throw new Error("Ledger amount must be a positive integer.");

  return tx(async (r) => {
    let after: number;
    if (direction === "credit") {
      const row = await r.get<any>(
        `UPDATE wallets SET ${col} = ${col} + $1 WHERE user_id = $2 RETURNING ${col} AS v`,
        [amount, userId]
      );
      if (!row) throw new Error(`Wallet not found for user ${userId}`);
      after = Number(row.v);
    } else {
      const row = await r.get<any>(
        `UPDATE wallets SET ${col} = ${col} - $1 WHERE user_id = $2 AND ${col} >= $1 RETURNING ${col} AS v`,
        [amount, userId]
      );
      if (!row) throw new Error(`Insufficient ${account.replace("_", " ")}`);
      after = Number(row.v);
    }
    const before = direction === "credit" ? after - amount : after + amount;
    await r.run(
      `INSERT INTO ledger_entries (user_id, account, type, amount, direction, reference, note, balance_before, balance_after)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [userId, account, type, amount, direction, reference, note, before, after]
    );
    return after;
  });
}

export async function notify(userId: number, type: string, body: string) {
  await run("INSERT INTO notifications (user_id, type, body) VALUES ($1,$2,$3)", [userId, type, body]);
}

/** Private financials - server-side only. NEVER exposed to players/hosts (spec 8.4). */
export async function tournamentFinancials(tid: number) {
  const row = await get<any>(
    "SELECT COALESCE(SUM(paid_credits),0) AS g FROM registrations WHERE tournament_id=$1 AND status!='refunded'",
    [tid]
  );
  const gross = Number(row?.g ?? 0);
  const commission = Math.round(gross * 0.2);
  const pool = gross - commission;
  return { gross, commission, pool };
}

/** Deterministic allocation: floor each share, remainder goes to 1st place (documented rounding rule). */
export function allocationsFor(structure: { place: number; pct: number }[], pool: number) {
  const raw = structure.map((s) => ({ place: s.place, pct: s.pct, amount: Math.floor((pool * s.pct) / 100) }));
  const used = raw.reduce((a, r) => a + r.amount, 0);
  const idx = raw.findIndex((r) => r.place === 1);
  if (idx >= 0) raw[idx].amount += pool - used;
  return raw;
}

export async function createTournament(input: {
  host_id: number; game_id: number; title: string; mode: string; format: string;
  team_size: number; capacity: number; min_players: number; entry_fee: number;
  prize_structure: { place: number; pct: number }[]; rules: string; region: string;
  starts_at: string; reg_deadline: string; room_code: string; room_password: string;
  /** Lifecycle state. User-hosted events pass 'pending_approval' (owner verifies in admin); platform-hosted open directly. */
  state?: string;
}): Promise<number> {
  if (input.capacity < input.min_players) throw new Error("Capacity must be at least the minimum.");
  if (input.entry_fee > 0) {
    if (input.min_players < 2)
      throw new Error("Paid competitions require at least 2 genuine players.");
    if (input.format === "solo_practice") throw new Error("Solo practice events must be free (style-points only).");
    if (input.prize_structure.length === 0) throw new Error("Paid tournaments need a prize distribution.");
  }
  const sum = input.prize_structure.reduce((a, p) => a + p.pct, 0);
  if (input.prize_structure.length > 0 && sum !== 100)
    throw new Error(`Prize percentages must total exactly 100% (currently ${sum}%).`);
  if (input.prize_structure.some((p) => p.pct <= 0 || p.pct > 100)) throw new Error("Invalid prize percentage.");

  const share = crypto.randomBytes(5).toString("hex");
  const r = await run(
    `INSERT INTO tournaments
      (host_id, game_id, title, mode, format, team_size, capacity, min_players, entry_fee, prize_structure, rules, region, state, starts_at, reg_deadline, room_code, room_password, share_code)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING id`,
    [
      input.host_id, input.game_id, input.title, input.mode, input.format, input.team_size,
      input.capacity, input.min_players, input.entry_fee, JSON.stringify(input.prize_structure),
      input.rules, input.region, input.state || "registration_open", input.starts_at, input.reg_deadline,
      input.room_code, input.room_password, share,
    ]
  );
  return r.id as number;
}

export async function registerTournament(userId: number, tid: number) {
  const me = (await get<any>("SELECT is_restricted FROM users WHERE id=$1", [userId])) as Row;
  if (me && Number(me.is_restricted) === 1) throw new Error("Your account is restricted by the NUZEK team.");
  const t = (await get("SELECT * FROM tournaments WHERE id=$1", [tid])) as Row;
  if (!t) throw new Error("Tournament not found.");
  if (!["registration_open", "gathering_players"].includes(t.state)) throw new Error("Registration is closed for this event.");
  const count = Number((await get<any>("SELECT COUNT(*) c FROM registrations WHERE tournament_id=$1", [tid]))?.c ?? 0);
  if (count >= t.capacity) throw new Error("This tournament is full.");
  if (await get("SELECT 1 FROM registrations WHERE tournament_id=$1 AND user_id=$2", [tid, userId]))
    throw new Error("You are already registered.");

  const fee = Number(t.entry_fee);
  if (fee > 0) {
    const w = await getWallet(userId);
    const fromEntry = Math.min(Number(w.entry_credits), fee);
    const fromPending = fee - fromEntry;
    if (fromEntry + fromPending < fee)
      throw new Error("Not enough Entry Credits (or Pending Credits) for the entry fee.");
    if (fromEntry > 0) await ledgerTx(userId, "entry_credits", "entry_fee", fromEntry, "debit", `reg-${tid}-${userId}`, `Entry - ${t.title}`);
    if (fromPending > 0) await ledgerTx(userId, "pending_credits", "entry_fee", fromPending, "debit", `reg-${tid}-${userId}-p`, `Entry paid with pending credits - ${t.title}`);
  }
  await run("INSERT INTO registrations (tournament_id, user_id, paid_credits) VALUES ($1,$2,$3)", [tid, userId, fee]);

  const newCount = count + 1;
  if (newCount >= Number(t.min_players) && t.state !== "ready") {
    await run("UPDATE tournaments SET state='ready' WHERE id=$1", [tid]);
    const regs = (await all("SELECT user_id FROM registrations WHERE tournament_id=$1", [tid])) as Row[];
    for (const r of regs) await notify(Number(r.user_id), "field_full", `${t.title} is FULL - field locked. Room details reveal at start time.`);
    await notify(Number(t.host_id), "field_full", `${t.title} reached its minimum - the field is ready.`);
  } else if (t.state === "registration_open") {
    await run("UPDATE tournaments SET state='gathering_players' WHERE id=$1", [tid]);
  }
  return { ok: true, count: newCount };
}

/** Demo/admin action: records placements and credits PENDING credits (entry-only until window closes). */
export async function finalizeTournament(tid: number) {
  const t = (await get("SELECT * FROM tournaments WHERE id=$1", [tid])) as Row;
  if (!t) throw new Error("Tournament not found.");
  if (!["ready", "in_progress", "awaiting_results"].includes(t.state)) throw new Error("Tournament is not in a finishable state.");
  const structure = JSON.parse(t.prize_structure) as { place: number; pct: number }[];
  const regs = (await all("SELECT user_id FROM registrations WHERE tournament_id=$1 ORDER BY joined_at ASC", [tid])) as Row[];
  const ordered = regs.map((r) => Number(r.user_id));

  if (Number(t.entry_fee) === 0) {
    // Practice: cosmetic rewards ONLY (spec rule 6)
    const styleAwards = [50, 30, 15];
    for (let i = 0; i < Math.min(3, ordered.length); i++) {
      const uid = ordered[i];
      await ledgerTx(uid, "style_points", "style_reward", styleAwards[i], "credit", `practice-${tid}-${uid}`, `Practice placement #${i + 1} - cosmetic only`);
      await notify(uid, "practice_result", `Practice recorded: #${i + 1} in ${t.title} - ${styleAwards[i]} Style Points awarded (cosmetic only).`);
    }
  } else {
    const { pool } = await tournamentFinancials(tid);
    const allocs = allocationsFor(structure, pool);
    for (const a of allocs) {
      const uid = ordered[a.place - 1];
      if (!uid) continue;
      await ledgerTx(uid, "pending_credits", "prize_pending", a.amount, "credit", `prize-${tid}-${a.place}`, `#${a.place} prize - PENDING CONFIRMATION (entry-only until window closes)`);
      await notify(uid, "prize_pending", `You placed #${a.place} in ${t.title}: ${a.amount} pending credits. Entry-only until the confirmation window closes.`);
    }
  }
  await run("UPDATE tournaments SET state='awaiting_results' WHERE id=$1", [tid]);
}

/** Admin action: closes the confirmation window - pending matures into Prize Coins + payout queue. */
export async function settleTournament(tid: number) {
  const t = (await get("SELECT * FROM tournaments WHERE id=$1", [tid])) as Row;
  if (!t) throw new Error("Tournament not found.");
  if (t.state !== "awaiting_results") throw new Error("No results awaiting settlement.");
  const structure = JSON.parse(t.prize_structure) as { place: number; pct: number }[];
  const { pool } = await tournamentFinancials(tid);
  const allocs = allocationsFor(structure, pool);
  const regs = (await all("SELECT user_id FROM registrations WHERE tournament_id=$1 ORDER BY joined_at ASC", [tid])) as Row[];
  const ordered = regs.map((r) => Number(r.user_id));

  for (const a of allocs) {
    const uid = ordered[a.place - 1];
    if (!uid) continue;
    await ledgerTx(uid, "pending_credits", "prize_matured", a.amount, "debit", `settle-${tid}-${a.place}`, "Confirmation window closed - pending matured");
    await ledgerTx(uid, "prize_coins", "prize_matured", a.amount, "credit", `settle-${tid}-${a.place}`, "Prize Coins credited (withdrawal per rules - proposed 1,000 PC = N1,000, unconfirmed)");
    await run("INSERT INTO payouts (user_id, tournament_id, amount_credits) VALUES ($1,$2,$3)", [uid, tid, a.amount]);
    await notify(uid, "prize_settled", `Prize settled: ${a.amount} Prize Coins credited for ${t.title}. Added to the payout queue.`);
  }
  await run("UPDATE tournaments SET state='completed' WHERE id=$1", [tid]);
}

export async function markPaid(payoutId: number) {
  await run("UPDATE payouts SET status='paid' WHERE id=$1", [payoutId]);
}