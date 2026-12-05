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
    tone: "text-[#176B89]",
    pill: "bg-[#E7F4F8] border-[#B8DDE8]",
  },
  {
    key: "prize_coins",
    label: "Prize coins",
    desc: "Matured rewards from settled matches and tournaments.",
    tone: "text-emerald-800",
    pill: "bg-emerald-50 border-emerald-200",
  },
  {
    key: "style_points",
    label: "Style points",
    desc: "Cosmetic-only rewards earned from free practice events.",
    tone: "text-[#343642]",
    pill: "bg-[#F1F1F4] border-[#D8DAE2]",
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
      <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#D8DAE2] pb-4">
        <div>
          <p className="text-xs font-bold text-[#4B3BA8]">Player account</p>
          <h1 className="mt-1 font-display text-[36px] font-bold leading-none text-[#171821] sm:text-[42px]">Credit ledger</h1>
          <p className="mt-2 max-w-xl text-sm text-[#5C6070]">Your match balances and every recorded credit movement, in one place.</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)]">
        <section className="relative isolate flex min-h-[238px] flex-col justify-between overflow-hidden rounded-[20px] bg-[#191923] p-5 text-white sm:p-6">
          <div className="pointer-events-none absolute -right-10 -top-12 -z-10 h-52 w-52 rounded-full border-[28px] border-[#D5F26E]/10" aria-hidden />
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-bold text-[#D5F26E]">Entry account</span>
              <span className="grid h-9 w-9 place-items-center rounded-md bg-[#D5F26E] font-display text-lg font-bold text-[#171821]">cr</span>
            </div>
            <p className="mt-3 font-display text-[52px] font-bold leading-none tabular-nums text-white sm:text-[60px]">
              {Number(w?.entry_credits ?? 0).toLocaleString()} <span className="text-[20px] text-[#BFC1D0]">credits</span>
            </p>
            <p className="mt-2 max-w-sm text-xs leading-relaxed text-[#C8C8D1]">Used for 1v1 match and tournament entries.</p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link href="/games" className="inline-flex min-h-10 items-center justify-center rounded-md bg-[#D5F26E] px-4 text-xs font-extrabold text-[#171821] transition-colors hover:bg-[#C2E65A]">Find a match</Link>
            <Link href="/practice" className="inline-flex min-h-10 items-center justify-center rounded-md border border-white/20 px-4 text-xs font-bold text-white transition-colors hover:bg-white/10">Free practice</Link>
          </div>
        </section>

        <div className="grid gap-3 sm:grid-cols-3">
          {SECONDARY_ACCOUNTS.map((a) => (
            <section key={a.key} className="flex flex-col justify-between rounded-[17px] border border-[#D8DAE2] bg-white p-4 sm:p-5">
              <div>
                <span className={`inline-flex rounded-md border px-2.5 py-1 text-[11px] font-bold ${a.pill} ${a.tone}`}>{a.label}</span>
                <p className={`mt-4 font-display text-[34px] font-bold leading-none tabular-nums ${a.tone}`}>
                  {Number(w?.[a.key] ?? 0).toLocaleString()}
                </p>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-[#5C6070]">{a.desc}</p>
            </section>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section className="overflow-hidden rounded-[18px] border border-[#D8DAE2] bg-white">
          <div className="flex flex-wrap items-end justify-between gap-2 border-b border-[#E7E8EC] px-4 py-4 sm:px-5">
            <div>
              <h2 className="font-display text-[27px] font-bold leading-none text-[#171821]">Activity</h2>
              <p className="mt-1 text-xs text-[#5C6070]">A read-only record of changes to your virtual balances.</p>
            </div>
            <span className="text-[11px] font-semibold text-[#686C79]">Latest 40 entries</span>
          </div>
          {ledger.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[#5C6070]">No credit activity yet. Join a match to get started.</p>
          ) : (
            <>
              <div className="hidden grid-cols-[minmax(0,1fr)_100px_120px] gap-3 border-b border-[#E7E8EC] bg-[#F7F7F8] px-5 py-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-[#686C79] sm:grid">
                <span>Activity</span><span>Type</span><span className="text-right">Change</span>
              </div>
              <ul className="max-h-[560px] divide-y divide-[#ECECF0] overflow-y-auto">
                {ledger.map((e) => {
                  const isCredit = e.direction === "credit";
                  return (
                    <li key={e.id} className="grid gap-2.5 px-4 py-3.5 transition-colors hover:bg-[#F8F8FA] sm:grid-cols-[minmax(0,1fr)_100px_120px] sm:items-center sm:gap-3 sm:px-5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`h-9 w-1 shrink-0 rounded-full ${isCredit ? "bg-[#4B3BA8]" : "bg-[#D5F26E]"}`} aria-hidden />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold capitalize text-[#171821]">{String(e.type).replace(/_/g, " ")}</span>
                          <span className="mt-0.5 block truncate text-xs text-[#686C79]">{String(e.account).replace(/_/g, " ")} · {formatStamp(e.created_at)}</span>
                        </span>
                      </div>
                      <span className={`inline-flex w-fit rounded-md px-2 py-1 text-[10px] font-bold ${isCredit ? "bg-[#EEEBFA] text-[#35297D]" : "bg-[#F1F1F4] text-[#454856]"}`}>
                        {isCredit ? "Credit" : "Debit"}
                      </span>
                      <div className="flex items-baseline justify-between gap-3 sm:justify-end">
                        <span className="text-[11px] text-[#686C79] sm:hidden">Balance {Number(e.balance_after).toLocaleString()} cr</span>
                        <span className={`font-display text-[22px] font-bold leading-none tabular-nums ${isCredit ? "text-[#35297D]" : "text-[#454856]"}`}>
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

        <section className="flex flex-col overflow-hidden rounded-[18px] border border-[#D8DAE2] bg-white">
          <div className="border-b border-[#E7E8EC] px-4 py-4 sm:px-5">
            <h2 className="font-display text-[27px] font-bold leading-none text-[#171821]">Notices</h2>
            <p className="mt-1 text-xs text-[#5C6070]">Updates about your account and results.</p>
          </div>
          {notifs.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[#5C6070]">No notices yet.</p>
          ) : (
            <ul className="divide-y divide-[#ECECF0]">
              {notifs.map((n) => (
                <li key={n.id} className="px-4 py-3.5 sm:px-5">
                  <p className="text-sm leading-relaxed text-[#343642]">{visibleNotice(n.body)}</p>
                  <p className="mt-1.5 text-[11px] text-[#686C79]">{formatStamp(n.created_at)}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
