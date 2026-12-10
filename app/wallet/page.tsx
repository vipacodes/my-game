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

function WalletDecor() {
  return (
    <svg viewBox="0 0 200 120" className="h-[104px] w-[172px] shrink-0" aria-hidden>
      <circle cx="52" cy="92" r="17" fill="#F5C542" stroke="#a97e10" strokeWidth="2" />
      <circle cx="52" cy="92" r="10" fill="none" stroke="#a97e10" strokeWidth="1.5" opacity="0.7" />
      <circle cx="84" cy="100" r="13" fill="#F5C542" stroke="#a97e10" strokeWidth="2" />
      <circle cx="58" cy="70" r="12" fill="#FFD76A" stroke="#a97e10" strokeWidth="2" />
      <rect x="98" y="26" width="94" height="66" rx="10" fill="#121821" stroke="#2EC5FF" strokeOpacity="0.55" strokeWidth="1.5" />
      <rect x="98" y="26" width="94" height="14" rx="7" fill="#1a2432" />
      <path d="M114 74V50l13 16V50h7v24l-13-16v16h-7Z" fill="#D7FF3F" />
      <rect x="172" y="50" width="20" height="26" rx="7" fill="#0B0F14" stroke="#2EC5FF" strokeOpacity="0.55" strokeWidth="1.5" />
      <circle cx="180" cy="63" r="3" fill="#2EC5FF" />
    </svg>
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
      <div className="club-enter relative">
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute -top-3 right-1 hidden h-20 w-20 rotate-6 text-[#2EC5FF]/35 sm:block" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M7 4h10v4a5 5 0 0 1-10 0Zm2 9h6l-1 4h2v3H8v-3h2Zm-5-9h2a4 4 0 0 1-2-3.5V4m14 0h-2a4 4 0 0 1 2-3.5V4" />
        </svg>
        <h1 className="font-display text-[42px] font-extrabold leading-none text-[#F5F7FA] sm:text-[52px]">My Wallet</h1>
        <p className="mt-2 text-sm font-medium text-[#93A1B3]">Manage your credits, winnings and rewards</p>
      </div>

      {/* Entry credits hero (send panel lives here, beside Earn) */}
      <section className="club-card relative overflow-hidden p-5 sm:p-6" aria-label="Entry credits">
        <span aria-hidden className="absolute inset-y-4 left-0 w-[3px] rounded-full bg-gradient-to-b from-[#D7FF3F] to-[#2EC5FF]" />
        <div className="flex items-center justify-between gap-3">
          <p className="flex items-center gap-2.5 text-lg font-extrabold text-[#F5F7FA]">
            <span className="grid h-8 w-8 place-items-center rounded-[8px] bg-[#2EC5FF] text-[#04222e]" aria-hidden>
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="6" width="18" height="13" rx="2.5" />
                <path d="M3 10h18M16 15h2" />
              </svg>
            </span>
            Entry Credits
          </p>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/50 bg-emerald-400/10 px-3 py-1 text-xs font-black text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden /> Active
          </span>
        </div>

        <div className="mt-2 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="font-display text-[64px] font-extrabold leading-none tabular-nums text-[#F5F7FA] sm:text-[76px]">
              {entryCredits.toLocaleString()}
              <span className="ml-2 align-middle font-sans text-lg font-bold text-[#F5F7FA]/50">credits</span>
            </p>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-[#93A1B3]">
              <span aria-hidden>⇄</span> ≈ {formatCreditValue(entryCredits, currency.code)}
              <span aria-hidden>·</span>
              <CurrencySelect value={currency.code} />
            </p>
          </div>
          <div className="hidden shrink-0 md:block">
            <WalletDecor />
          </div>
        </div>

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

      {/* Prize coins + style points */}
      <div className="grid grid-cols-2 gap-3">
        <section className="club-card p-4 sm:p-5" aria-label="Prize coins">
          <div className="flex items-start gap-3">
            <svg viewBox="0 0 48 40" className="h-10 w-12 shrink-0" aria-hidden>
              <circle cx="15" cy="27" r="11" fill="#F5C542" stroke="#a97e10" strokeWidth="2" />
              <circle cx="31" cy="27" r="11" fill="#FFD76A" stroke="#a97e10" strokeWidth="2" />
              <circle cx="23" cy="14" r="11" fill="#F5C542" stroke="#a97e10" strokeWidth="2" />
              <circle cx="23" cy="14" r="5.5" fill="none" stroke="#a97e10" strokeWidth="1.5" opacity="0.7" />
            </svg>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-[#F5F7FA]">
                Prize Coins
                <span title="Matured rewards from settled matches and tournaments" className="grid h-4 w-4 cursor-help place-items-center rounded-full border border-white/30 text-[9px] font-black text-[#93A1B3]" aria-hidden>?</span>
              </p>
              <p className="mt-1 font-display text-[36px] font-extrabold leading-none tabular-nums text-[#F5F7FA]">{prizeCoins.toLocaleString()}</p>
              <p className="mt-1 text-xs font-semibold tabular-nums text-[#93A1B3]">≈ {formatCreditValue(prizeCoins, currency.code)}</p>
            </div>
          </div>
          <a href="#history" className="press mt-4 inline-flex min-h-10 w-full items-center justify-center rounded-[8px] border border-amber-300/60 px-4 text-sm font-black text-amber-300 transition-all hover:bg-amber-300/10 active:scale-[0.98] sm:w-auto">
            View activity ›
          </a>
        </section>

        <section className="club-card p-4 sm:p-5" aria-label="Style points">
          <div className="flex items-start gap-3">
            <svg viewBox="0 0 24 24" className="h-10 w-10 shrink-0 text-violet-400" fill="currentColor" aria-hidden>
              <path d="m12 2.5 2.6 5.4 5.9.8-4.3 4.1 1.1 5.9L12 15.9l-5.3 2.8 1.1-5.9L3.5 8.7l5.9-.8L12 2.5Z" />
            </svg>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-[15px] font-extrabold text-violet-200">
                Style Points
                <span title="Cosmetic-only currency. Spend it on avatar drops from your profile." className="grid h-4 w-4 cursor-help place-items-center rounded-full border border-white/30 text-[9px] font-black text-[#93A1B3]" aria-hidden>?</span>
              </p>
              <p className="mt-1 font-display text-[36px] font-extrabold leading-none tabular-nums text-[#F5F7FA]">{stylePoints.toLocaleString()}</p>
              <p className="mt-1 text-xs font-medium text-[#93A1B3]">Unlock exclusive cosmetics</p>
            </div>
          </div>
          <Link href="/profile" className="press mt-4 inline-flex min-h-10 w-full items-center justify-center rounded-[8px] border border-violet-400/60 px-4 text-sm font-black text-violet-300 transition-all hover:bg-violet-400/10 active:scale-[0.98] sm:w-auto">
            View Collection ›
          </Link>
        </section>
      </div>

      {/* Winnings / pending strip */}
      <section className="club-card grid grid-cols-2 divide-x divide-white/10" aria-label="Winnings and pending">
        <div className="flex items-center gap-3 p-4 sm:p-5">
          <svg viewBox="0 0 24 24" className="h-9 w-9 shrink-0 text-[#2EC5FF]" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M7 4h10v4a5 5 0 0 1-10 0Zm2 9h6l-1 4h2v3H8v-3h2Zm-5-9h2a4 4 0 0 1-2-3.5V4m14 0h-2a4 4 0 0 1 2-3.5V4" />
          </svg>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#F5F7FA]">Credit Winnings</p>
            <p className="font-display text-[26px] font-extrabold leading-tight tabular-nums text-[#F5F7FA]">
              {creditWinnings.toLocaleString()} <span className="font-sans text-xs font-semibold text-[#93A1B3]">credits</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 p-4 sm:p-5">
          <svg viewBox="0 0 24 24" className="h-9 w-9 shrink-0 text-amber-300" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" />
          </svg>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-[#F5F7FA]">Pending Credits</p>
            <p className="font-display text-[26px] font-extrabold leading-tight tabular-nums text-[#F5F7FA]">
              {pendingCredits.toLocaleString()} <span className="font-sans text-xs font-semibold text-[#93A1B3]">credits</span>
            </p>
          </div>
        </div>
      </section>

      {/* Recent activity */}
      <section id="history" className="scroll-mt-24" aria-labelledby="tx-heading">
        <div className="mb-3 flex items-center justify-between gap-2 px-1">
          <h2 id="tx-heading" className="flex items-center gap-2.5 font-display text-[26px] font-extrabold leading-none text-[#F5F7FA]">
            <svg viewBox="0 0 24 24" className="h-6 w-6 text-[#93A1B3]" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2M3.5 12a8.5 8.5 0 1 1 2.5 6" /><path d="M3.5 12H7M3.5 12l1.8-1.8" />
            </svg>
            Recent Activity
          </h2>
          <a href="#history" className="shrink-0 text-sm font-black text-[#2EC5FF] hover:underline">View All ›</a>
        </div>
        <div className="club-card overflow-hidden">
          {ledger.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm font-medium text-[#93A1B3]">No credit activity yet. Join a match to get started.</p>
          ) : (
            <ul className="max-h-[470px] divide-y divide-white/[0.06] overflow-y-auto">
              {ledger.map((e) => {
                const isCredit = e.direction === "credit";
                const inReview = e.type === "prize_under_review";
                const { kind, cls } = ledgerKind(e);
                const title = String(e.note ?? "").trim() || humanType(e.type);
                return (
                  <li key={e.id} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[#18212C]/70 sm:px-5">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${cls}`} aria-hidden>
                      <LedgerGlyph kind={kind} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-[#F5F7FA]">{title}</span>
                      <span className="mt-0.5 block text-[11px] font-medium text-[#93A1B3]">{formatStamp(e.created_at)}</span>
                    </span>
                    <span className={`hidden shrink-0 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wide sm:inline-flex ${inReview ? "border border-amber-300/50 bg-amber-300/10 text-amber-300" : "border border-emerald-400/40 bg-emerald-400/10 text-emerald-300"}`}>
                      {inReview ? "In review" : "Completed"}
                    </span>
                    <span className={`shrink-0 font-data text-[17px] font-black tabular-nums ${inReview ? "text-amber-300" : isCredit ? "text-[#2EC5FF]" : "text-rose-300"}`}>
                      {isCredit ? "+" : "−"}{Number(e.amount).toLocaleString()} cr
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      <p className="text-[11px] leading-relaxed text-[#93A1B3]">
        Credits are virtual and have no cash value. Style Points are cosmetic only — spend them on avatar drops from your profile; they can&apos;t be sent or converted.
      </p>
    </div>
  );
}
