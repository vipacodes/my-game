import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { get, all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { CurrencySelect } from "@/components/CurrencySelect";
import { currencyOption, formatCreditValue } from "@/lib/currency";
import { transferCreditsAction } from "@/app/actions";

export const dynamic = "force-dynamic";

const SECONDARY_ACCOUNTS = [
  {
    key: "pending_credits",
    label: "Pending credits",
    desc: "Winnings held until the event confirmation window closes.",
    tone: "text-[#2EC5FF]",
    pill: "bg-[#2EC5FF]/10 border-[#2EC5FF]/40",
  },
  {
    key: "prize_coins",
    label: "Prize coins",
    desc: "Matured rewards from settled matches and tournaments.",
    tone: "text-[#2EC5FF]",
    pill: "bg-[#2EC5FF]/10 border-[#2EC5FF]/40",
  },
  {
    key: "style_points",
    label: "Style points",
    desc: "Cosmetic-only rewards earned from free practice events.",
    tone: "text-[#93A1B3]",
    pill: "bg-[#121821] border-white/10",
  },
] as const;

function formatStamp(value: unknown): string {
  const d = new Date(String(value ?? ""));
  if (Number.isNaN(d.getTime())) return String(value ?? "");
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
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
  const entryCredits = Number(w?.entry_credits ?? 0);

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="club-enter club-rule flex flex-wrap items-end justify-between gap-3 pb-4 pt-5">
        <div>
          <p className="club-kicker">Player account</p>
          <h1 className="mt-2 font-display text-[40px] leading-none text-[#F5F7FA] sm:text-[50px]">Credit ledger</h1>
          <p className="mt-2 max-w-xl text-sm text-[#93A1B3]">Your match balances and every recorded credit movement, in one place.</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)]">
        <section className="club-panel relative isolate flex min-h-[238px] flex-col justify-between overflow-hidden p-5 sm:p-6">
          <div className="pointer-events-none absolute -right-10 -top-12 -z-10 h-52 w-52 rounded-full border-[28px] border-[#2EC5FF]/10" aria-hidden />
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-[#2EC5FF]">Entry account</span>
              <span className="grid h-9 w-9 place-items-center rounded-md bg-[#2EC5FF] font-data text-base font-bold text-[#0B0F14]">cr</span>
            </div>
            <p className="mt-3 font-data text-[52px] font-bold leading-none tabular-nums text-[#f7f4e9] sm:text-[60px]">
              {entryCredits.toLocaleString()} <span className="font-sans text-[16px] font-semibold text-[#f7f4e9]/55">credits</span>
            </p>
            <p className="mt-1.5 font-data text-lg font-bold tabular-nums text-[#2EC5FF]">
              ≈ {formatCreditValue(entryCredits, currency.code)}
              <span className="ml-2 align-middle font-sans text-[10px] font-semibold uppercase tracking-wider text-[#f7f4e9]/40">
                indicative · virtual credits have no cash value
              </span>
            </p>
            <div className="mt-2.5">
              <CurrencySelect value={currency.code} />
            </div>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-[#f7f4e9]/60">Used for 1v1 match and tournament entries. Pending credits can also be sent.</p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link href="/games" className="club-matchpoint min-h-10 px-4 text-xs">Find a match</Link>
            <Link href="/practice" className="inline-flex min-h-10 items-center justify-center rounded-lg border border-white/25 px-4 text-xs font-bold text-[#f7f4e9] transition-colors hover:bg-white/10">Free practice</Link>
          </div>
        </section>

        <div className="grid gap-3 sm:grid-cols-3">
          {SECONDARY_ACCOUNTS.map((a) => (
            <section key={a.key} className="club-card flex flex-col justify-between p-4 sm:p-5">
              <div>
                <span className={`inline-flex rounded-md border px-2.5 py-1 text-[11px] font-bold ${a.pill} ${a.tone}`}>{a.label}</span>
                <p className={`mt-4 font-data text-[36px] font-bold leading-none tabular-nums ${a.tone}`}>
                  {Number(w?.[a.key] ?? 0).toLocaleString()}
                </p>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-[#93A1B3]">{a.desc}</p>
            </section>
          ))}
        </div>
      </div>

      {typeof sp.error === "string" && (
        <div role="alert" className="rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{String(sp.error)}</div>
      )}
      {sp.sent && (
        <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-semibold text-[#2EC5FF]">
          Credits sent. They are in your friend&apos;s wallet now.
        </div>
      )}

      <section className="club-card p-5">
        <h2 className="font-display text-[27px] leading-none text-[#F5F7FA]">Send credits to a friend</h2>
        <p className="mt-1.5 max-w-xl text-sm text-[#93A1B3]">
          Deducted from your Entry Credits first, then Pending Credits. Your friend is notified instantly.
        </p>
        <form action={transferCreditsAction} className="mt-4 grid gap-2 sm:grid-cols-[1fr_160px_auto]">
          <input required name="username" placeholder="Friend's username (e.g. tunde_pro)" autoComplete="off" className="club-field" />
          <input required name="amount" type="number" min="1" step="1" placeholder="Amount (credits)" className="club-field" />
          <button type="submit" className="club-matchpoint min-h-11 px-5 text-sm">Send credits</button>
        </form>
      </section>

      <div className="space-y-5">
        <section className="club-card overflow-hidden">
          <div className="club-rule flex flex-wrap items-end justify-between gap-2 px-4 py-4 sm:px-5">
            <div>
              <h2 className="font-display text-[27px] leading-none text-[#F5F7FA]">Transactions</h2>
              <p className="mt-1 text-xs text-[#93A1B3]">Every credit movement on your account, newest first.</p>
            </div>
            <span className="text-[11px] font-semibold text-[#93A1B3]">Latest 40 entries</span>
          </div>
          {ledger.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[#93A1B3]">No credit activity yet. Join a match to get started.</p>
          ) : (
            <>
              <div className="hidden grid-cols-[minmax(0,1fr)_100px_120px] gap-3 border-b border-white/10 bg-[#121821]/70 px-5 py-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#93A1B3] sm:grid">
                <span>Transaction</span><span>Type</span><span className="text-right">Change</span>
              </div>
              <ul className="max-h-[560px] divide-y divide-white/[0.06] overflow-y-auto">
                {ledger.map((e) => {
                  const isCredit = e.direction === "credit";
                  return (
                    <li key={e.id} className="grid gap-2.5 px-4 py-3.5 transition-colors hover:bg-[#18212C] sm:grid-cols-[minmax(0,1fr)_100px_120px] sm:items-center sm:gap-3 sm:px-5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`h-9 w-1 shrink-0 rounded-full ${isCredit ? "bg-[#2EC5FF]" : "bg-[#FF5C5C]"}`} aria-hidden />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold capitalize text-[#F5F7FA]">{String(e.type).replace(/_/g, " ")}</span>
                          <span className="mt-0.5 block truncate text-xs text-[#93A1B3]">{String(e.account).replace(/_/g, " ")} · {formatStamp(e.created_at)}</span>
                        </span>
                      </div>
                      <span className={`inline-flex w-fit rounded-md px-2 py-1 text-[10px] font-bold ${isCredit ? "border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 text-[#2EC5FF]" : "border border-white/10 bg-[#18212C] text-[#93A1B3]"}`}>
                        {isCredit ? "Credit" : "Debit"}
                      </span>
                      <div className="flex items-baseline justify-between gap-3 sm:justify-end">
                        <span className="text-[11px] text-[#93A1B3] sm:hidden">Balance {Number(e.balance_after).toLocaleString()} cr</span>
                        <span className={`font-data text-[24px] font-bold leading-none tabular-nums ${isCredit ? "text-[#2EC5FF]" : "text-[#93A1B3]"}`}>
                          {isCredit ? "+" : "−"}{Number(e.amount).toLocaleString()} cr
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
