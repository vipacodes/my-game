import Link from "next/link";
import { redirect } from "next/navigation";
import { get, all } from "@/lib/db";
import { currentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const SECONDARY_ACCOUNTS = [
  {
    key: "pending_credits",
    label: "Pending credits",
    desc: "Winnings held until the event confirmation window closes.",
    tone: "text-[#1a5240]",
    pill: "bg-[#dfece4] border-[#b9d2c4]",
  },
  {
    key: "prize_coins",
    label: "Prize coins",
    desc: "Matured rewards from settled matches and tournaments.",
    tone: "text-[#2c5a1f]",
    pill: "bg-[#e7f0d9] border-[#c3d6a5]",
  },
  {
    key: "style_points",
    label: "Style points",
    desc: "Cosmetic-only rewards earned from free practice events.",
    tone: "text-[#4c4b43]",
    pill: "bg-[#e9e4d6] border-[#d6cfbe]",
  },
] as const;

function formatStamp(value: unknown): string {
  const d = new Date(String(value ?? ""));
  if (Number.isNaN(d.getTime())) return String(value ?? "");
  return d.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function visibleNotice(body: unknown): string {
  // Existing account notices may predate the removal of the old credit boilerplate.
  return String(body ?? "").replace(/\s*\(no cash value\)/gi, "").trim();
}

export default async function WalletPage() {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+view+wallet");

  const w = (await get("SELECT * FROM wallets WHERE user_id=$1", [user.id])) as any;
  const ledger = (await all("SELECT * FROM ledger_entries WHERE user_id=$1 ORDER BY id DESC LIMIT 40", [user.id])) as any[];
  const notifs = (await all("SELECT * FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 12", [user.id])) as any[];

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="club-enter club-rule flex flex-wrap items-end justify-between gap-3 pb-4 pt-5">
        <div>
          <p className="club-kicker">Player account</p>
          <h1 className="mt-2 font-display text-[40px] leading-none text-[#14171c] sm:text-[50px]">Credit ledger</h1>
          <p className="mt-2 max-w-xl text-sm text-[#6b6a60]">Your match balances and every recorded credit movement, in one place.</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)]">
        <section className="club-panel relative isolate flex min-h-[238px] flex-col justify-between overflow-hidden p-5 sm:p-6">
          <div className="pointer-events-none absolute -right-10 -top-12 -z-10 h-52 w-52 rounded-full border-[28px] border-[#c9f04b]/10" aria-hidden />
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-[#c9f04b]">Entry account</span>
              <span className="grid h-9 w-9 place-items-center rounded-md bg-[#c9f04b] font-data text-base font-bold text-[#14171c]">cr</span>
            </div>
            <p className="mt-3 font-data text-[52px] font-bold leading-none tabular-nums text-[#f7f4e9] sm:text-[60px]">
              {Number(w?.entry_credits ?? 0).toLocaleString()} <span className="font-sans text-[16px] font-semibold text-[#f7f4e9]/55">credits</span>
            </p>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-[#f7f4e9]/60">Used for 1v1 match and tournament entries.</p>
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
              <p className="mt-4 text-xs leading-relaxed text-[#6b6a60]">{a.desc}</p>
            </section>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="club-card overflow-hidden">
          <div className="club-rule flex flex-wrap items-end justify-between gap-2 px-4 py-4 sm:px-5">
            <div>
              <h2 className="font-display text-[27px] leading-none text-[#14171c]">Activity</h2>
              <p className="mt-1 text-xs text-[#6b6a60]">A read-only record of changes to your virtual balances.</p>
            </div>
            <span className="text-[11px] font-semibold text-[#8b887b]">Latest 40 entries</span>
          </div>
          {ledger.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[#6b6a60]">No credit activity yet. Join a match to get started.</p>
          ) : (
            <>
              <div className="hidden grid-cols-[minmax(0,1fr)_100px_120px] gap-3 border-b border-[#d6cfbe] bg-[#e9e4d6]/70 px-5 py-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#6b6a60] sm:grid">
                <span>Activity</span><span>Type</span><span className="text-right">Change</span>
              </div>
              <ul className="max-h-[560px] divide-y divide-[#e7e1d3] overflow-y-auto">
                {ledger.map((e) => {
                  const isCredit = e.direction === "credit";
                  return (
                    <li key={e.id} className="grid gap-2.5 px-4 py-3.5 transition-colors hover:bg-[#f7f4ea] sm:grid-cols-[minmax(0,1fr)_100px_120px] sm:items-center sm:gap-3 sm:px-5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`h-9 w-1 shrink-0 rounded-full ${isCredit ? "bg-[#10382b]" : "bg-[#c9f04b]"}`} aria-hidden />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold capitalize text-[#14171c]">{String(e.type).replace(/_/g, " ")}</span>
                          <span className="mt-0.5 block truncate text-xs text-[#8b887b]">{String(e.account).replace(/_/g, " ")} · {formatStamp(e.created_at)}</span>
                        </span>
                      </div>
                      <span className={`inline-flex w-fit rounded-md px-2 py-1 text-[10px] font-bold ${isCredit ? "bg-[#dfece4] text-[#1a5240]" : "bg-[#e9e4d6] text-[#4c4b43]"}`}>
                        {isCredit ? "Credit" : "Debit"}
                      </span>
                      <div className="flex items-baseline justify-between gap-3 sm:justify-end">
                        <span className="text-[11px] text-[#8b887b] sm:hidden">Balance {Number(e.balance_after).toLocaleString()} cr</span>
                        <span className={`font-data text-[24px] font-bold leading-none tabular-nums ${isCredit ? "text-[#1a5240]" : "text-[#4c4b43]"}`}>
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

        <section className="club-card flex flex-col overflow-hidden">
          <div className="club-rule px-4 py-4 sm:px-5">
            <h2 className="font-display text-[27px] leading-none text-[#14171c]">Notices</h2>
            <p className="mt-1 text-xs text-[#6b6a60]">Updates about your account and results.</p>
          </div>
          {notifs.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[#6b6a60]">No notices yet.</p>
          ) : (
            <ul className="divide-y divide-[#e7e1d3]">
              {notifs.map((n) => (
                <li key={n.id} className="px-4 py-3.5 sm:px-5">
                  <p className="text-sm leading-relaxed text-[#4c4b43]">{visibleNotice(n.body)}</p>
                  <p className="mt-1.5 text-[11px] text-[#8b887b]">{formatStamp(n.created_at)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
