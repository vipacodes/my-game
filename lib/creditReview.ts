/**
 * Credit-risk policy for system-awarded credits (match/tournament prizes).
 *
 * Normal credits land in the player's total (entry_credits) immediately.
 * Anything the rules below flag is held in pending_credits as "in review"
 * until a platform admin releases or rejects it — players can never spend,
 * move or clear pending credits themselves.
 */

export const CREDIT_REVIEW_LIMITS = {
  /** Single credits at/above this are always reviewed. */
  largeCredit: 5000,
  /** Credits in the last hour including this one. */
  hourlyVelocity: 5000,
  /** Credits in the last 24h including this one. */
  dailyVelocity: 10000,
  /** Brand-new accounts winning at/above this are reviewed. */
  newAccount: { ageHours: 24, amount: 500 },
} as const;

export interface CreditRiskInput {
  amount: number;
  /** Expected prize amount, when the caller computed one (allocations). */
  expectedAmount?: number | null;
  accountAgeHours?: number | null;
  isRestricted?: boolean | null;
  openReports?: number | null;
  /** Credits already received in the trailing windows (excluding this one). */
  creditsLastHour?: number | null;
  creditsLast24h?: number | null;
}

export interface CreditRisk {
  needsReview: boolean;
  reasons: string[];
}

/** Human-readable labels for the admin review queue. */
export const CREDIT_REVIEW_REASON_LABELS: Record<string, string> = {
  large_credit: "Large credit",
  amount_mismatch: "Amount does not match the prize allocation",
  account_restricted: "Account is restricted",
  open_reports: "Account has open reports",
  velocity_1h: "Unusually high credits in the last hour",
  velocity_24h: "Unusually high credits in the last 24 hours",
  new_account_large_credit: "New account won a large prize",
};

export function assessCreditRisk(input: CreditRiskInput): CreditRisk {
  const reasons: string[] = [];
  const amount = Number(input.amount) || 0;
  if (amount <= 0) return { needsReview: false, reasons };

  if (input.expectedAmount != null && Number(input.expectedAmount) !== amount) {
    reasons.push("amount_mismatch");
  }
  if (amount >= CREDIT_REVIEW_LIMITS.largeCredit) reasons.push("large_credit");
  if (input.isRestricted) reasons.push("account_restricted");
  if (Number(input.openReports ?? 0) >= 2) reasons.push("open_reports");
  if (Number(input.creditsLastHour ?? 0) + amount > CREDIT_REVIEW_LIMITS.hourlyVelocity && amount > 0) {
    // Only flag velocity when the trailing total alone is already material;
    // a single ordinary prize must never trip this on its own.
    if (Number(input.creditsLastHour ?? 0) >= 1000) reasons.push("velocity_1h");
  }
  if (Number(input.creditsLast24h ?? 0) + amount > CREDIT_REVIEW_LIMITS.dailyVelocity) {
    if (Number(input.creditsLast24h ?? 0) >= 1000) reasons.push("velocity_24h");
  }
  const age = input.accountAgeHours;
  if (age != null && age < CREDIT_REVIEW_LIMITS.newAccount.ageHours && age >= 0 && amount >= CREDIT_REVIEW_LIMITS.newAccount.amount) {
    reasons.push("new_account_large_credit");
  }
  return { needsReview: reasons.length > 0, reasons };
}

export function ageHoursSince(createdAt: unknown, now = new Date()): number | null {
  const t = new Date(String(createdAt ?? "")).getTime();
  if (Number.isNaN(t)) return null;
  return Math.max(0, (now.getTime() - t) / 3_600_000);
}
