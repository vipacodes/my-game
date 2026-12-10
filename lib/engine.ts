import { all, get, run, tx } from "./db";
import { assessCreditRisk, ageHoursSince } from "./creditReview";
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

/**
 * Award a system prize credit. Clean credits land in entry_credits
 * (the player's total balance) immediately; flagged ones are held in
 * pending_credits with a credit_reviews row that only a platform admin
 * can release or reject. Duplicate references never credit twice.
 */
export async function awardPrizeCredit(input: {
  userId: number;
  amount: number;
  reference: string;
  noteImmediate: string;
  noteReview: string;
  sourceType: string;
  sourceId?: number | null;
  expectedAmount?: number | null;
}): Promise<{ status: "credited" | "review" | "duplicate"; reasons: string[] }> {
  const amount = Math.floor(Number(input.amount));
  if (!Number.isInteger(amount) || amount <= 0) return { status: "duplicate", reasons: [] };

  const dup = await get<any>("SELECT id FROM ledger_entries WHERE user_id=$1 AND reference=$2 AND direction='credit' LIMIT 1", [
    input.userId,
    input.reference,
  ]);
  if (dup) return { status: "duplicate", reasons: [] };

  const u = (await get<any>("SELECT created_at, is_restricted FROM users WHERE id=$1", [input.userId])) as Row;
  let openReports = 0;
  try {
    openReports = Number((await get<any>("SELECT COUNT(*)::int c FROM user_reports WHERE reported_id=$1 AND status='open'", [input.userId]))?.c ?? 0);
  } catch {
    openReports = 0;
  }
  const lastHour = Number((await get<any>("SELECT COALESCE(SUM(amount),0) s FROM ledger_entries WHERE user_id=$1 AND direction='credit' AND created_at > now() - interval '1 hour'", [input.userId]))?.s ?? 0);
  const last24 = Number((await get<any>("SELECT COALESCE(SUM(amount),0) s FROM ledger_entries WHERE user_id=$1 AND direction='credit' AND created_at > now() - interval '24 hours'", [input.userId]))?.s ?? 0);

  const risk = assessCreditRisk({
    amount,
    expectedAmount: input.expectedAmount ?? amount,
    accountAgeHours: ageHoursSince(u?.created_at),
    isRestricted: Number(u?.is_restricted ?? 0) === 1,
    openReports,
    creditsLastHour: lastHour,
    creditsLast24h: last24,
  });

  if (risk.needsReview) {
    await ledgerTx(input.userId, "pending_credits", "prize_under_review", amount, "credit", input.reference, input.noteReview);
    await run("INSERT INTO credit_reviews (user_id, source_type, source_id, reference, amount, reasons) VALUES ($1,$2,$3,$4,$5,$6)", [
      input.userId,
      input.sourceType,
      input.sourceId ?? null,
      input.reference,
      amount,
      JSON.stringify(risk.reasons),
    ]).catch(() => {});
    await notify(input.userId, "prize_under_review", `${amount} credits are being held for a quick safety review before they reach your balance. A platform admin will release them if everything checks out.`);
    return { status: "review", reasons: risk.reasons };
  }

  await ledgerTx(input.userId, "entry_credits", "prize", amount, "credit", input.reference, input.noteImmediate);
  return { status: "credited", reasons: [] };
}

/** Admin-only: release a held credit to the balance, or reject it. Idempotent per review row. */
export async function reviewCreditDecision(reviewId: number, adminId: number, decision: "released" | "rejected"): Promise<void> {
  const outcome = await tx(async (r) => {
    const row = await r.get<any>("SELECT * FROM credit_reviews WHERE id=$1 FOR UPDATE", [reviewId]);
    if (!row) throw new Error("Review credit not found.");
    if (row.status !== "in_review") throw new Error("This credit has already been reviewed.");
    const userId = Number(row.user_id);
    const amount = Number(row.amount);
    const afterPending = await r.get<any>(
      "UPDATE wallets SET pending_credits = pending_credits - $1 WHERE user_id=$2 AND pending_credits >= $1 RETURNING pending_credits AS v",
      [amount, userId]
    );
    if (!afterPending) throw new Error("The pending balance no longer covers this credit.");
    const ref = decision === "released" ? `review-release-${reviewId}` : `review-rejected-${reviewId}`;
    await r.run(
      "INSERT INTO ledger_entries (user_id, account, type, amount, direction, reference, note, balance_before, balance_after) VALUES ($1,'pending_credits',$2,$3,'debit',$4,$5,$6,$7)",
      [userId, decision === "released" ? "review_released" : "review_rejected", amount, ref, decision === "released" ? "Admin released held credit to your balance" : "Admin rejected held credit after review", Number(afterPending.v) + amount, Number(afterPending.v)]
    );
    if (decision === "released") {
      const afterEntry = await r.get<any>("UPDATE wallets SET entry_credits = entry_credits + $1 WHERE user_id=$2 RETURNING entry_credits AS v", [amount, userId]);
      if (!afterEntry) throw new Error("Recipient wallet not found.");
      await r.run(
        "INSERT INTO ledger_entries (user_id, account, type, amount, direction, reference, note, balance_before, balance_after) VALUES ($1,'entry_credits','review_released',$2,'credit',$3,$4,$5,$6)",
        [userId, amount, ref, "Held credit released by a platform admin", Number(afterEntry.v) - amount, Number(afterEntry.v)]
      );
    }
    await r.run("UPDATE credit_reviews SET status=$1, reviewed_by=$2, reviewed_at=now() WHERE id=$3", [decision, adminId, reviewId]);
    return { userId, amount };
  });
  await notify(
    outcome.userId,
    decision === "released" ? "credit_released" : "credit_rejected",
    decision === "released"
      ? `${outcome.amount} credits that were held for review have been released to your balance.`
      : `${outcome.amount} credits held for review were rejected by a platform admin and removed. If you think this is a mistake, contact support.`
  );
}

/**
 * Atomic peer transfer: one transaction debits the sender's Entry Credits
 * and credits the exact recipient (resolved by unique username by the
 * caller) — either both sides land or neither does.
 */
export async function transferCreditsAtomic(fromId: number, target: { id: number; username: string }, amount: number, senderUsername?: string): Promise<string> {
  const ref = `transfer-${Date.now()}-${fromId}-${target.id}`;
  await tx(async (r) => {
    const senderName =
      senderUsername ??
      (await r.get<any>("SELECT username FROM users WHERE id=$1", [fromId]))?.username;
    const afterFrom = await r.get<any>(
      "UPDATE wallets SET entry_credits = entry_credits - $1 WHERE user_id=$2 AND entry_credits >= $1 RETURNING entry_credits AS v",
      [amount, fromId]
    );
    if (!afterFrom) throw new Error("Not enough Entry Credits for this transfer.");
    const afterTo = await r.get<any>("UPDATE wallets SET entry_credits = entry_credits + $1 WHERE user_id=$2 RETURNING entry_credits AS v", [
      amount,
      target.id,
    ]);
    if (!afterTo) throw new Error("Recipient wallet not found.");
    await r.run(
      "INSERT INTO ledger_entries (user_id, account, type, amount, direction, reference, note, balance_before, balance_after) VALUES ($1,'entry_credits','transfer_out',$2,'debit',$3,$4,$5,$6)",
      [fromId, amount, ref, `Sent to @${target.username} (NUZEK ID #${target.id})`, Number(afterFrom.v) + amount, Number(afterFrom.v)]
    );
    await r.run(
      "INSERT INTO ledger_entries (user_id, account, type, amount, direction, reference, note, balance_before, balance_after) VALUES ($1,'entry_credits','transfer_in',$2,'credit',$3,$4,$5,$6)",
      [target.id, amount, ref, senderName ? `Received from @${senderName} (NUZEK ID #${fromId})` : `Received from NUZEK ID #${fromId}`, Number(afterTo.v) - amount, Number(afterTo.v)]
    );
  });
  return ref;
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
    // Pending (in-review) credits are frozen: entries are paid from the
    // spendable balance only. Only a platform admin can clear pending.
    if (Number(w.entry_credits) < fee)
      throw new Error("Not enough Entry Credits for the entry fee.");
    await ledgerTx(userId, "entry_credits", "entry_fee", fee, "debit", `reg-${tid}-${userId}`, `Entry - ${t.title}`);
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
      if (!uid || a.amount <= 0) continue;
      const res = await awardPrizeCredit({
        userId: uid,
        amount: a.amount,
        expectedAmount: a.amount,
        reference: `prize-${tid}-${a.place}-${uid}`,
        noteImmediate: `#${a.place} prize - ${t.title} - credited to your balance`,
        noteReview: `#${a.place} prize - ${t.title} - held for review`,
        sourceType: "tournament",
        sourceId: tid,
      });
      if (res.status === "credited") {
        await notify(uid, "prize_credited", `You placed #${a.place} in ${t.title}: ${a.amount} credits added to your balance.`);
      }
    }
  }
  await run("UPDATE tournaments SET state='awaiting_results' WHERE id=$1", [tid]);
}

/**
 * Admin action: matures LEGACY pending prizes (awarded before instant
 * crediting) into Prize Coins + payout queue. Prizes already credited
 * immediately, or held under review, are left untouched here — reviewed
 * credits are released/rejected per item in the admin review queue.
 */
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
    // Only legacy pending holds (old reference pattern) mature here.
    const held = await get<any>(
      "SELECT amount FROM ledger_entries WHERE user_id=$1 AND type='prize_pending' AND reference=$2 AND direction='credit' LIMIT 1",
      [uid, `prize-${tid}-${a.place}`]
    );
    if (!held) continue;
    const settled = await get<any>("SELECT id FROM ledger_entries WHERE user_id=$1 AND type='prize_matured' AND reference=$2 LIMIT 1", [
      uid,
      `settle-${tid}-${a.place}`,
    ]);
    if (settled) continue;
    const heldAmount = Number(held.amount);
    await ledgerTx(uid, "pending_credits", "prize_matured", heldAmount, "debit", `settle-${tid}-${a.place}`, "Confirmation window closed - pending matured");
    await ledgerTx(uid, "prize_coins", "prize_matured", heldAmount, "credit", `settle-${tid}-${a.place}`, "Prize Coins credited (withdrawal per rules - proposed 1,000 PC = N1,000, unconfirmed)");
    const existingPayout = await get<any>("SELECT id FROM payouts WHERE user_id=$1 AND tournament_id=$2 LIMIT 1", [uid, tid]);
    if (!existingPayout) await run("INSERT INTO payouts (user_id, tournament_id, amount_credits) VALUES ($1,$2,$3)", [uid, tid, heldAmount]);
    await notify(uid, "prize_settled", `Prize settled: ${heldAmount} Prize Coins credited for ${t.title}. Added to the payout queue.`);
  }
  await run("UPDATE tournaments SET state='completed' WHERE id=$1", [tid]);
}

export async function markPaid(payoutId: number) {
  await run("UPDATE payouts SET status='paid' WHERE id=$1", [payoutId]);
}