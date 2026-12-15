import { all, get, tx } from "./db";

/**
 * Owner-only platform credit vault.
 *
 * Credits are stored in the vault (deposit) and released to a verified vendor
 * once that vendor's WhatsApp transfer to the platform owner clears (release).
 * There is no edit or delete path: the balance and the "in flow" total are
 * always derived from the immutable transaction rows below.
 *
 * - balance  = stored - released  (credits still safe in the vault)
 * - in flow  = released           (credits that have left the vault for vendors)
 */

const MAX_AMOUNT = 1_000_000;
/** Transaction-scoped advisory lock key so concurrent releases cannot overspend. */
const VAULT_LOCK = 745001;

export type VaultKind = "deposit" | "release";

export interface VaultVendorTotal {
  vendor_id: string;
  vendor_name: string;
  total: number;
  count: number;
  last_at: string;
}

export interface VaultSummary {
  stored: number;
  released: number;
  balance: number;
  vendors: VaultVendorTotal[];
}

export interface VaultTransaction {
  id: number;
  kind: VaultKind;
  vendor_id: string | null;
  vendor_name: string | null;
  amount: number;
  reference: string;
  note: string;
  created_by: number | null;
  created_at: string;
  balance_after: number;
}

function cleanText(raw: unknown, max = 140): string {
  return String(raw ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

function validAmount(raw: unknown): number {
  const amount = Math.round(Number(raw));
  if (!Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT) {
    throw new Error("Enter a credit amount between 1 and 1,000,000.");
  }
  return amount;
}

export async function getVaultSummary(): Promise<VaultSummary> {
  const totals = (await get<any>(
    `SELECT
       COALESCE(SUM(CASE WHEN kind='deposit' THEN amount ELSE 0 END), 0) AS stored,
       COALESCE(SUM(CASE WHEN kind='release' THEN amount ELSE 0 END), 0) AS released
     FROM vault_transactions`
  )) ?? {};
  const vendors = (
    (await all<any>(
      `SELECT vendor_id,
              (ARRAY_AGG(vendor_name ORDER BY id DESC))[1] AS vendor_name,
              SUM(amount) AS total,
              COUNT(*)::int AS count,
              MAX(created_at) AS last_at
       FROM vault_transactions
       WHERE kind='release'
       GROUP BY vendor_id
       ORDER BY total DESC, vendor_id ASC`
    )) as any[]
  ).map((v) => ({
    vendor_id: String(v.vendor_id ?? ""),
    vendor_name: String(v.vendor_name ?? "Vendor"),
    total: Number(v.total ?? 0),
    count: Number(v.count ?? 0),
    last_at: String(v.last_at ?? ""),
  }));
  const stored = Number(totals.stored ?? 0);
  const released = Number(totals.released ?? 0);
  return { stored, released, balance: stored - released, vendors };
}

/** Newest first, each row carrying the vault balance after it landed. */
export async function listVaultTransactions(limit = 50): Promise<VaultTransaction[]> {
  const n = Math.min(Math.max(Math.trunc(limit), 1), 200);
  const rows = (await all<any>(
    `SELECT *,
            SUM(CASE WHEN kind='release' THEN -amount ELSE amount END) OVER (ORDER BY id) AS balance_after
     FROM vault_transactions
     ORDER BY id DESC
     LIMIT $1`,
    [n]
  )) as any[];
  return rows.map((r) => ({
    id: Number(r.id),
    kind: r.kind === "release" ? "release" : "deposit",
    vendor_id: r.vendor_id == null ? null : String(r.vendor_id),
    vendor_name: r.vendor_name == null ? null : String(r.vendor_name),
    amount: Number(r.amount ?? 0),
    reference: String(r.reference ?? ""),
    note: String(r.note ?? ""),
    created_by: r.created_by == null ? null : Number(r.created_by),
    created_at: String(r.created_at ?? ""),
    balance_after: Number(r.balance_after ?? 0),
  }));
}

/** Store credits in the vault. Returns the new vault balance. */
export async function depositToVault(input: {
  amount: unknown;
  reference?: unknown;
  note?: unknown;
  adminId: number | null;
}): Promise<number> {
  const amount = validAmount(input.amount);
  const reference = cleanText(input.reference);
  const note = cleanText(input.note);
  return await tx(async (r) => {
    await r.get("SELECT pg_advisory_xact_lock($1)", [VAULT_LOCK]);
    await r.run(
      "INSERT INTO vault_transactions (kind, amount, reference, note, created_by) VALUES ('deposit',$1,$2,$3,$4)",
      [amount, reference, note, input.adminId]
    );
    const bal = await r.get<any>(
      "SELECT COALESCE(SUM(CASE WHEN kind='release' THEN -amount ELSE amount END),0) AS balance FROM vault_transactions"
    );
    return Number(bal?.balance ?? 0);
  });
}

/**
 * Release credits from the vault to a verified vendor after their WhatsApp
 * transfer clears. A payment reference is mandatory so every release is
 * traceable, and the vault can never go negative. Returns the new vault balance.
 */
export async function releaseFromVault(input: {
  vendorId: unknown;
  amount: unknown;
  reference?: unknown;
  note?: unknown;
  adminId: number | null;
}): Promise<number> {
  const amount = validAmount(input.amount);
  const vendorId = cleanText(input.vendorId, 80);
  if (!vendorId) throw new Error("Choose the vendor receiving these credits.");
  const reference = cleanText(input.reference);
  if (reference.length < 2) {
    throw new Error("Add the WhatsApp transfer reference so this release is traceable.");
  }
  const note = cleanText(input.note);
  return await tx(async (r) => {
    await r.get("SELECT pg_advisory_xact_lock($1)", [VAULT_LOCK]);
    const vendor = await r.get<any>("SELECT id, name FROM vendors WHERE id=$1", [vendorId]);
    if (!vendor) throw new Error("That vendor no longer exists. Refresh the page and try again.");
    const bal = await r.get<any>(
      "SELECT COALESCE(SUM(CASE WHEN kind='release' THEN -amount ELSE amount END),0) AS balance FROM vault_transactions"
    );
    const balance = Number(bal?.balance ?? 0);
    if (amount > balance) {
      throw new Error(
        `Not enough credits in the vault. Available to release: ${balance.toLocaleString("en-US")} credits.`
      );
    }
    await r.run(
      `INSERT INTO vault_transactions (kind, vendor_id, vendor_name, amount, reference, note, created_by)
       VALUES ('release',$1,$2,$3,$4,$5,$6)`,
      [vendorId, String(vendor.name), amount, reference, note, input.adminId]
    );
    return balance - amount;
  });
}
