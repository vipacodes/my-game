import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import type { CSSProperties } from "react";
import { get, all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { CurrencySelect } from "@/components/CurrencySelect";
import { currencyOption, formatCreditValue } from "@/lib/currency";
import { AVATARS, avatarPrice, avatarTier, parseOwnedAvatars, withAlpha } from "@/lib/avatars";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { transferCreditsAction, purchaseAvatarAction } from "@/app/actions";

export const dynamic = "force-dynamic";

const SECONDARY_ACCOUNTS = [
  {
    key: "pending_credits",
    label: "Pending credits · in review",
    desc: "Held for a safety review. Only a platform admin can release pending credits — they cannot be spent or sent.",
    tone: "text-[#F5C542]",
    pill: "bg-[#F5C542]/10 border-[#F5C542]/40",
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
    desc: "Cosmetic-only. Spend them in Cosmetic drops below.",
    tone: "text-[#F5F7FA]",
    pill: "bg-[#121821] border-white/20",
  },
] as const;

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
  };
  const key = String(t ?? "");
  return map[key] ?? key.replace(/_/g, " ");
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
  const me = (await get<any>("SELECT avatar_key, owned_avatars FROM users WHERE id=$1", [Number(user.id)]).catch(() => null)) as any;
  const ledger = (await all("SELECT * FROM ledger_entries WHERE user_id=$1 ORDER BY id DESC LIMIT 40", [user.id])) as any[];
  const entryCredits = Number(w?.entry_credits ?? 0);
  const ownedAvatars = parseOwnedAvatars(me?.owned_avatars, me?.avatar_key);
  const paidAvatars = AVATARS.filter((a) => avatarPrice(a.key) > 0);

  return (
    <div className="w-full space-y-8">
      <div className="club-enter club-rule flex flex-wrap items-end justify-between gap-3 pb-4 pt-5">
        <div>
          <p className="club-kicker">Player account</p>
          <h1 className="mt-2 font-display text-[42px] font-extrabold italic leading-none text-[#F5F7FA] sm:text-[54px]">
            Your <span className="text-[#2EC5FF]">Balance</span>
          </h1>
          <p className="mt-2.5 max-w-xl text-[15px] font-medium text-[#AEB9C6]">
            Credits land in your balance right away. Anything flagged for a safety review sits in Pending until a platform admin releases it.
          </p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)]">
        <section className="club-panel relative isolate flex min-h-[238px] flex-col justify-between overflow-hidden p-5 sm:p-6" aria-label="Total credits">
          <div className="pointer-events-none absolute -right-10 -top-12 -z-10 h-52 w-52 rounded-full border-[28px] border-[#2EC5FF]/10" aria-hidden />
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[13px] font-black uppercase tracking-[0.14em] text-[#2EC5FF]">Total credits</span>
              <span className="grid h-9 w-9 place-items-center rounded-md bg-[#2EC5FF] font-data text-base font-black text-[#0B0F14]">cr</span>
            </div>
            <p className="mt-3 font-data text-[54px] font-black leading-none tabular-nums text-[#F5F7FA] sm:text-[62px]">
              {entryCredits.toLocaleString()} <span className="font-sans text-[16px] font-bold text-[#F5F7FA]/60">credits</span>
            </p>
            <p className="mt-1.5 font-data text-lg font-extrabold tabular-nums text-[#2EC5FF]">
              ≈ {formatCreditValue(entryCredits, currency.code)}
              <span className="ml-2 align-middle font-sans text-[10px] font-bold uppercase tracking-wider text-[#F5F7FA]/45">
                indicative · virtual credits have no cash value
              </span>
            </p>
            <div className="mt-2.5">
              <CurrencySelect value={currency.code} />
            </div>
            <p className="mt-2 max-w-sm text-[13px] font-medium leading-relaxed text-[#F5F7FA]/65">
              Your spendable balance for matches, tournaments and sending credits to friends.
            </p>
          </div>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <Link href="/games" className="club-matchpoint min-h-11 px-4 text-[13px] font-black uppercase">Find a match</Link>
            <Link href="/practice" className="inline-flex min-h-11 items-center justify-center rounded-lg border border-white/25 px-4 text-[13px] font-bold text-[#F5F7FA] transition-colors hover:bg-white/10">Free practice</Link>
          </div>
        </section>

        <div className="grid gap-3 sm:grid-cols-3">
          {SECONDARY_ACCOUNTS.map((a) => (
            <section key={a.key} className="club-card flex flex-col justify-between p-4 sm:p-5" aria-label={a.label}>
              <div>
                <span className={`inline-flex rounded-md border px-2.5 py-1 text-[11px] font-black uppercase tracking-wide ${a.pill} ${a.tone}`}>{a.label}</span>
                <p className={`mt-4 font-data text-[38px] font-black leading-none tabular-nums ${a.tone}`}>
                  {Number(w?.[a.key] ?? 0).toLocaleString()}
                </p>
              </div>
              <p className="mt-4 text-[13px] font-medium leading-relaxed text-[#AEB9C6]">{a.desc}</p>
            </section>
          ))}
        </div>
      </div>

      {typeof sp.error === "string" && (
        <div role="alert" className="rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm font-semibold text-rose-300">{String(sp.error)}</div>
      )}
      {sp.sent && (
        <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-bold text-[#2EC5FF]">
          Sent {String(sp.sent)} credits to @{String(sp.to ?? "")} (NUZEK ID #{String(sp.tid ?? "")}). Confirmed in their wallet now.
        </div>
      )}
      {sp.drops && (
        <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-bold text-[#2EC5FF]">
          Cosmetic equipped — it is live on your profile everywhere.
        </div>
      )}

      <section className="club-card p-5">
        <h2 className="font-display text-[28px] font-extrabold italic leading-none text-[#F5F7FA]">Send credits to a friend</h2>
        <p className="mt-1.5 max-w-xl text-sm font-medium text-[#AEB9C6]">
          Type their <span className="font-bold text-[#F5F7FA]">exact username</span> — credits go straight to that player&apos;s wallet, and you get a receipt with their NUZEK ID. Double-check the spelling first.
        </p>
        <form action={transferCreditsAction} className="mt-4 grid gap-2 sm:grid-cols-[1fr_160px_auto]">
          <input required name="username" placeholder="Friend's exact username (e.g. tunde_pro)" autoComplete="off" className="club-field min-h-11 font-semibold" />
          <input required name="amount" type="number" min="1" step="1" placeholder="Amount (credits)" className="club-field min-h-11 font-semibold" />
          <button type="submit" className="club-matchpoint min-h-11 px-5 text-sm font-black uppercase">Send credits</button>
        </form>
      </section>

      <section id="drops" className="club-card scroll-mt-24 p-5" aria-labelledby="drops-heading">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 id="drops-heading" className="font-display text-[28px] font-extrabold italic leading-none text-[#F5F7FA]">Cosmetic drops</h2>
            <p className="mt-1.5 text-sm font-medium text-[#AEB9C6]">Avatar cosmetics bought with Style Points — pure style, no gameplay effect.</p>
          </div>
          <span className="rounded-[8px] border border-white/20 bg-[#121821] px-3 py-1.5 font-data text-sm font-black tabular-nums text-[#F5F7FA]">
            {Number(w?.style_points ?? 0).toLocaleString()} SP
          </span>
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {paidAvatars.map((a) => {
            const owned = ownedAvatars.includes(a.key);
            const equipped = me?.avatar_key === a.key;
            const tier = avatarTier(a.key);
            const tierStyle = {
              "--tier": tier.color,
              "--tier-soft": withAlpha(tier.color, 0.16),
              "--tier-line": withAlpha(tier.color, 0.45),
              "--tier-glow": withAlpha(tier.color, 0.4),
            } as CSSProperties;
            return (
              <li
                key={a.key}
                style={tierStyle}
                className={`nz-drop flex flex-col items-center justify-between gap-1.5 px-3 pb-3 pt-2.5 text-center ${equipped ? "border-[#2EC5FF]" : ""}`}
              >
                <span className="nz-drop-tier">{tier.label}</span>
                <span className="nz-drop-art relative grid place-items-center">
                  <PlayerAvatar avatarKey={a.key} userId={Number(user.id)} label={a.name} size={64} />
                  {!owned && (
                    <span className="nz-drop-lock" aria-hidden>
                      <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                        <rect x="4.5" y="10.5" width="15" height="10" rx="2" />
                        <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" />
                      </svg>
                    </span>
                  )}
                </span>
                <span className="text-sm font-extrabold text-[#F5F7FA]">{a.name}</span>
                <span className="text-[11px] font-medium leading-tight text-[#93A1B3]">{a.title}</span>
                <form action={purchaseAvatarAction} className="mt-1 w-full">
                  <input type="hidden" name="avatar_key" value={a.key} />
                  <button
                    type="submit"
                    className={`min-h-10 w-full rounded-[6px] px-3 text-xs font-black uppercase transition-all active:scale-95 ${equipped ? "cursor-default border border-[#2EC5FF]/60 text-[#2EC5FF]" : owned ? "club-ghost" : "club-matchpoint"}`}
                    aria-pressed={equipped}
                  >
                    {equipped ? "Equipped" : owned ? "Equip" : `Unlock · ${avatarPrice(a.key)} SP`}
                  </button>
                </form>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="club-card overflow-hidden" aria-labelledby="tx-heading">
        <div className="club-rule flex flex-wrap items-end justify-between gap-2 px-4 py-4 sm:px-5">
          <div>
            <h2 id="tx-heading" className="font-display text-[28px] font-extrabold italic leading-none text-[#F5F7FA]">Transaction history</h2>
            <p className="mt-1 text-[13px] font-medium text-[#AEB9C6]">Every credit movement on your account, newest first. Records are permanent.</p>
          </div>
          <span className="text-[11px] font-bold text-[#93A1B3]">Latest 40 entries</span>
        </div>
        {ledger.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm font-medium text-[#93A1B3]">No credit activity yet. Join a match to get started.</p>
        ) : (
          <>
            <div className="hidden grid-cols-[minmax(0,1fr)_110px_130px] gap-3 border-b border-white/10 bg-[#121821]/70 px-5 py-2.5 text-[10px] font-black uppercase tracking-[0.08em] text-[#93A1B3] sm:grid">
              <span>Transaction</span><span>Type</span><span className="text-right">Change</span>
            </div>
            <ul className="max-h-[560px] divide-y divide-white/[0.06] overflow-y-auto">
              {ledger.map((e) => {
                const isCredit = e.direction === "credit";
                const inReview = e.type === "prize_under_review";
                return (
                  <li key={e.id} className="grid gap-2.5 px-4 py-3.5 transition-colors hover:bg-[#18212C] sm:grid-cols-[minmax(0,1fr)_110px_130px] sm:items-center sm:gap-3 sm:px-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className={`h-9 w-1 shrink-0 rounded-full ${inReview ? "bg-[#F5C542]" : isCredit ? "bg-[#2EC5FF]" : "bg-[#FF5C5C]"}`} aria-hidden />
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-extrabold capitalize text-[#F5F7FA]">{humanType(e.type)}</span>
                        <span className="mt-0.5 block truncate text-xs font-medium text-[#93A1B3]">{String(e.note ?? `${String(e.account).replace(/_/g, " ")} · ${formatStamp(e.created_at)}`)}</span>
                        <span className="block text-[11px] text-[#93A1B3]/80">{formatStamp(e.created_at)}</span>
                      </span>
                    </div>
                    <span className={`inline-flex w-fit rounded-md px-2 py-1 text-[10px] font-black uppercase ${inReview ? "border border-[#F5C542]/50 bg-[#F5C542]/10 text-[#F5C542]" : isCredit ? "border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 text-[#2EC5FF]" : "border border-white/10 bg-[#18212C] text-[#93A1B3]"}`}>
                      {inReview ? "In review" : isCredit ? "Credit" : "Debit"}
                    </span>
                    <div className="flex items-baseline justify-between gap-3 sm:justify-end">
                      <span className="text-[11px] font-medium text-[#93A1B3] sm:hidden">Balance {Number(e.balance_after).toLocaleString()} cr</span>
                      <span className={`font-data text-[24px] font-black leading-none tabular-nums ${inReview ? "text-[#F5C542]" : isCredit ? "text-[#2EC5FF]" : "text-[#93A1B3]"}`}>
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
  );
}
