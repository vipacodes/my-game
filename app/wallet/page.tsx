import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { get, all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { CurrencySelect } from "@/components/CurrencySelect";
import { currencyOption, formatCreditValue } from "@/lib/currency";
import { AlertBar } from "@/components/AlertBar";
import { WalletSendPanel } from "@/components/WalletSendPanel";

export const dynamic = "force-dynamic";

function formatStamp(value: unknown): string {
  const d = new Date(String(value ?? ""));
  if (Number.isNaN(d.getTime())) return String(value ?? "");
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function humanType(t: unknown): string {
  const map: Record<string, string> = {
    prize_under_review: "Prize · in review",
    review_released: "Review released",
    review_rejected: "Review rejected",
    transfer_in: "Transfer in",
    transfer_out: "Transfer out",
    entry_fee: "Entry fee",
    style_reward: "Style reward",
    cosmetic_purchase: "Cosmetic purchase",
    purchase: "Top-up",
    refund: "Refund",
  };
  const key = String(t ?? "");
  return map[key] ?? key.replace(/_/g, " ");
}

type LedgerKind = "in" | "out" | "trophy" | "clock" | "minus" | "plus" | "star" | "return" | "dot";

function ledgerKind(e: any): { kind: LedgerKind; cls: string } {
  const type = String(e?.type ?? "");
  const credit = e?.direction === "credit";
  if (type === "prize_under_review") return { kind: "clock", cls: "bg-amber-300/10 text-amber-300" };
  if (type === "transfer_in") return { kind: "in", cls: "bg-emerald-400/10 text-emerald-300" };
  if (type === "transfer_out") return { kind: "out", cls: "bg-violet-400/10 text-violet-300" };
  if (type.includes("style")) return { kind: "star", cls: "bg-violet-400/10 text-violet-300" };
  if (type.includes("prize") || type.includes("won") || type.includes("reward")) return { kind: "trophy", cls: "bg-violet-400/10 text-violet-300" };
  if (type.includes("refund")) return { kind: "return", cls: "bg-cyan-300/10 text-cyan-300" };
  if (type === "entry_fee") return { kind: "minus", cls: "bg-amber-300/10 text-amber-300" };
  if (credit) return { kind: "plus", cls: "bg-cyan-300/10 text-cyan-300" };
  return { kind: "dot", cls: "bg-white/[0.06] text-zinc-400" };
}

function LedgerGlyph({ kind }: { kind: LedgerKind }) {
  const p = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    className: "h-[18px] w-[18px]",
    viewBox: "0 0 24 24",
    "aria-hidden": true,
  };
  switch (kind) {
    case "in":
      return (<svg {...p}><path d="M12 4v11m0 0 4.5-4.5M12 15 7.5 10.5" /><path d="M4 20h16" /></svg>);
    case "out":
      return (<svg {...p}><path d="M7 17 17 7M9 7h8v8" /></svg>);
    case "trophy":
      return (<svg {...p}><path d="M7 4h10v4a5 5 0 0 1-10 0Zm2 9h6l-1 4h2v3H8v-3h2Zm-5-9h2a4 4 0 0 1-2-3.5V4m14 0h-2a4 4 0 0 1 2-3.5V4" /></svg>);
    case "clock":
      return (<svg {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>);
    case "minus":
      return (<svg {...p}><path d="M5 12h14" /></svg>);
    case "plus":
      return (<svg {...p}><path d="M12 5v14M5 12h14" /></svg>);
    case "star":
      return (<svg {...p}><path d="m12 3 1.9 3.9 4.3.6-3.1 3 .7 4.3L12 12.8l-3.8 2-.7-4.3-3.1-3 4.3-.6Z" /></svg>);
    case "return":
      return (<svg {...p}><path d="M8 5 4 9l4 4" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>);
    default:
      return (<svg {...p}><circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" /></svg>);
  }
}

/** One quiet balance row — the calm statement look (no competing cards). */
function BalanceRow({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
      <span className="min-w-0">
        <span className="block truncate text-sm font-semibold text-[#F5F7FA]">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-[#93A1B3]">{hint}</span>}
      </span>
      <span className={`shrink-0 font-data text-xl font-bold tabular-nums ${accent ?? "text-[#F5F7FA]"}`}>{value}</span>
    </div>
  );
}

export default async function WalletPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+view+wallet");
  const sp = await searchParams;
  const currencyCode = (await cookies()).get("nuzek_currency")?.value || "NGN";
  const currency = currencyOption(currencyCode);

  const w = (await get("SELECT * FROM wallets WHERE user_id=$1", [user.id])) as any;
  const ledger = (await all("SELECT * FROM ledger_entries WHERE user_id=$1 ORDER BY id DESC LIMIT 40", [user.id])) as any[];
  const followed = (await all(
    `SELECT u.id, u.username, u.avatar_key FROM user_follows f
     JOIN users u ON u.id = f.following_id WHERE f.follower_id=$1
     ORDER BY f.created_at DESC LIMIT 6`,
    [Number(user.id)]
  ).catch(() => [])) as any[];
  const winningsRow = (await get<any>(
    `SELECT COALESCE(SUM(amount),0)::int AS s FROM ledger_entries
     WHERE user_id=$1 AND account='entry_credits' AND direction='credit' AND type IN ('prize','review_released')`,
    [Number(user.id)]
  ).catch(() => null)) as any;

  const entryCredits = Number(w?.entry_credits ?? 0);
  const pendingCredits = Number(w?.pending_credits ?? 0);
  const prizeCoins = Number(w?.prize_coins ?? 0);
  const stylePoints = Number(w?.style_points ?? 0);
  const creditWinnings = Number(winningsRow?.s ?? 0);
  const prefillTo = !sp.sent && typeof sp.to === "string" ? String(sp.to) : "";

  return (
    <div className="relative w-full space-y-4 pb-2 pt-2">
      {/* Header */}
      <div className="relative">
        <h1 className="font-display text-[38px] font-extrabold leading-none text-[#F5F7FA] sm:text-[44px]">Wallet</h1>
        <p className="mt-2 text-sm text-[#93A1B3]">Your credits, winnings and rewards in one place.</p>
      </div>

      {/* Balance statement: one clear number, then the two actions */}
      <section className="club-card p-5 sm:p-6" aria-label="Entry credits balance">
        <p className="text-sm font-semibold text-[#93A1B3]">Entry credits</p>
        <p className="mt-1.5 font-display text-[56px] font-extrabold leading-none tabular-nums text-[#F5F7FA] sm:text-[68px]">
          {entryCredits.toLocaleString()}
        </p>
        <p className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[#93A1B3]">
          <span>≈ {formatCreditValue(entryCredits, currency.code)}</span>
          <span aria-hidden>·</span>
          <CurrencySelect value={currency.code} />
        </p>
        <p className="mt-3 text-xs leading-relaxed text-[#93A1B3]">
          Credits you spend to enter matches and tournaments. Win matches to earn more — or top up from a verified vendor.
        </p>

        <WalletSendPanel prefillTo={prefillTo} available={entryCredits} followed={followed} />
      </section>

      {typeof sp.error === "string" && <AlertBar tone="error" title={String(sp.error)} />}
      {sp.sent && (
        <AlertBar
          tone="success"
          title={`Sent ${String(sp.sent)} credits to @${String(sp.to ?? "")}`}
          sub={`NUZEK ID #${String(sp.tid ?? "")} · Confirmed in their wallet now`}
        />
      )}

      {/* Other balances as quiet statement rows */}
      <section className="club-card divide-y divide-white/[0.06] overflow-hidden" aria-label="Other balances">
        <BalanceRow
          label="Prize Coins"
          hint={`Matured rewards · ≈ ${formatCreditValue(prizeCoins, currency.code)}`}
          value={prizeCoins.toLocaleString()}
        />
        <BalanceRow
          label="Pending credits"
          hint="Prizes waiting for review before they land in your balance"
          value={`${pendingCredits.toLocaleString()} cr`}
          accent={pendingCredits > 0 ? "text-amber-300" : undefined}
        />
        <BalanceRow
          label="Credit winnings"
          hint="Total credits won from matches and tournaments"
          value={`${creditWinnings.toLocaleString()} cr`}
        />
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 sm:px-5">
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-[#F5F7FA]">Style Points</span>
            <span className="mt-0.5 block text-xs text-[#93A1B3]">Cosmetic only — spend on avatar drops</span>
          </span>
          <span className="flex shrink-0 items-center gap-2.5">
            <span className="font-data text-xl font-bold tabular-nums text-violet-300">{stylePoints.toLocaleString()}</span>
            <Link
              href="/profile"
              className="inline-flex min-h-9 items-center rounded-[8px] border border-white/20 px-3 text-xs font-semibold text-[#F5F7FA] transition-colors hover:border-violet-300/60 hover:bg-violet-300/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-300"
            >
              View collection
            </Link>
          </span>
        </div>
      </section>

      {/* Recent activity */}
      <section id="history" className="scroll-mt-24" aria-labelledby="tx-heading">
        <h2 id="tx-heading" className="mb-3 px-1 font-display text-[24px] font-extrabold leading-none text-[#F5F7FA]">
          Recent activity
        </h2>
        <div className="club-card overflow-hidden">
          {ledger.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[#93A1B3]">No activity yet. Join a match or top up to see it here.</p>
          ) : (
            <ul className="max-h-[470px] divide-y divide-white/[0.06] overflow-y-auto">
              {ledger.map((e) => {
                const isCredit = e.direction === "credit";
                const inReview = e.type === "prize_under_review";
                const { kind, cls } = ledgerKind(e);
                const title = String(e.note ?? "").trim() || humanType(e.type);
                return (
                  <li key={e.id} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[#18212C]/70 sm:px-5">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${cls}`} aria-hidden>
                      <LedgerGlyph kind={kind} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-[#F5F7FA]">{title}</span>
                      <span className="mt-0.5 block text-xs text-[#93A1B3]">
                        {formatStamp(e.created_at)}
                        {inReview ? " · In review" : ""}
                      </span>
                    </span>
                    <span className={`shrink-0 font-data text-base font-bold tabular-nums ${inReview ? "text-amber-300" : isCredit ? "text-emerald-300" : "text-rose-300"}`}>
                      {isCredit ? "+" : "−"}{Number(e.amount).toLocaleString()} cr
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <p className="text-xs leading-relaxed text-[#93A1B3]">
        Style Points are cosmetic only and separate from the credits you use to enter matches.
      </p>
    </div>
  );
}
