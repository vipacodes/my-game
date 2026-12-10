import Link from "next/link";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { get, all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { CurrencySelect } from "@/components/CurrencySelect";
import { currencyOption, formatCreditValue } from "@/lib/currency";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { avatarKeyForUser } from "@/lib/avatars";
import { transferCreditsAction } from "@/app/actions";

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
  if (type === "transfer_in") return { kind: "in", cls: "bg-[#D7FF3F]/10 text-[#D7FF3F]" };
  if (type === "transfer_out") return { kind: "out", cls: "bg-amber-300/10 text-amber-300" };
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
     ORDER BY f.created_at DESC LIMIT 3`,
    [Number(user.id)]
  ).catch(() => [])) as any[];

  const entryCredits = Number(w?.entry_credits ?? 0);
  const pendingCredits = Number(w?.pending_credits ?? 0);
  const prizeCoins = Number(w?.prize_coins ?? 0);
  const stylePoints = Number(w?.style_points ?? 0);
  const totalCredits = entryCredits + pendingCredits;
  const prefillTo = !sp.sent && typeof sp.to === "string" ? String(sp.to) : "";

  return (
    <div className="w-full space-y-5 pb-2 pt-2">
      {/* Header */}
      <div className="club-enter flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[42px] font-extrabold italic leading-none text-[#F5F7FA] sm:text-[52px]">Wallet</h1>
          <p className="mt-2 text-sm font-medium text-[#93A1B3]">Your credits, rewards and next big unlock.</p>
        </div>
        <div className="rounded-[8px] border border-white/15 bg-[#121821] px-3 py-2">
          <CurrencySelect value={currency.code} />
        </div>
      </div>

      {/* Hero banners */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.85fr)_minmax(0,1fr)]">
        <section
          aria-label="Total credits"
          className="relative overflow-hidden p-5 text-[#0B0F14] sm:p-7"
          style={{
            clipPath: "polygon(0 0, calc(100% - 54px) 0, 100% 54px, 100% 100%, 0 100%)",
            backgroundColor: "#D7FF3F",
            backgroundImage:
              "linear-gradient(rgba(11,15,20,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(11,15,20,0.07) 1px, transparent 1px)",
            backgroundSize: "34px 34px",
          }}
        >
          <div className="flex items-start justify-between gap-3">
            <p className="text-[12px] font-black uppercase tracking-[0.22em] text-[#0B0F14]/60">Total credits</p>
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#0B0F14] px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-white">
              <span className={`h-1.5 w-1.5 rounded-full ${entryCredits > 0 ? "bg-[#D7FF3F]" : "bg-amber-300"}`} aria-hidden />
              {entryCredits > 0 ? "Ready to play" : "Win matches to earn"}
            </span>
          </div>
          <p className="mt-3 font-display text-[64px] font-extrabold leading-none tabular-nums sm:text-[84px]">
            {totalCredits.toLocaleString()}
            <span className="ml-2 align-middle font-sans text-lg font-bold text-[#0B0F14]/55">credits</span>
          </p>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="font-data text-2xl font-black tabular-nums">≈ {formatCreditValue(totalCredits, currency.code)}</span>
            <span className="text-[11px] font-bold text-[#0B0F14]/55">Indicative value · no cash value</span>
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            <Link href="/games" className="press inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] bg-[#0B0F14] px-5 text-sm font-black text-white transition-all hover:bg-[#1a2230] active:scale-[0.98]">
              Find a match
            </Link>
            <a href="#send" className="press inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] border-2 border-[#0B0F14]/60 px-5 text-sm font-black text-[#0B0F14] transition-all hover:bg-[#0B0F14]/10 active:scale-[0.98]">
              ↗ Send credits
            </a>
            <span className="text-[11px] font-bold text-[#0B0F14]/60">
              {entryCredits.toLocaleString()} available · {pendingCredits.toLocaleString()} pending
            </span>
          </div>
        </section>

        <section
          aria-label="Style points"
          className="relative overflow-hidden p-5 text-[#160b24] sm:p-6"
          style={{
            clipPath: "polygon(54px 0, 100% 0, 100% 100%, 0 100%, 0 54px)",
            background: "linear-gradient(150deg, #cf9df5 0%, #b57edc 55%, #9d68cf 100%)",
          }}
        >
          <div className="pointer-events-none absolute -right-10 -top-14 h-44 w-44 rounded-full bg-white/20" aria-hidden />
          <div className="pointer-events-none absolute -bottom-16 -left-8 h-40 w-40 rounded-full bg-white/10" aria-hidden />
          <div className="relative flex items-start justify-between gap-3">
            <div>
              <p className="text-[12px] font-black uppercase tracking-[0.22em] text-[#160b24]/60">Style stash</p>
              <p className="mt-2 font-display text-[54px] font-extrabold leading-none tabular-nums sm:text-[64px]">{stylePoints.toLocaleString()}</p>
              <p className="mt-1.5 text-sm font-bold text-[#160b24]/75">cosmetic rewards</p>
              <p className="mt-1 text-[11px] font-semibold text-[#160b24]/60">Costumes &amp; designs only — never converts to credits.</p>
            </div>
            <div className="relative shrink-0 pt-1">
              <span className="grid h-24 w-24 place-items-center overflow-hidden rounded-full bg-white/35 ring-2 ring-white/70 sm:h-28 sm:w-28">
                <PlayerAvatar avatarKey={user.avatar_key} userId={Number(user.id)} label="Your avatar" size={104} />
              </span>
              <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#160b24] px-2.5 py-1 text-[9px] font-black uppercase tracking-wider text-white">
                In your profile
              </span>
            </div>
          </div>
          <Link href="/profile" className="press relative mt-6 inline-flex min-h-11 items-center justify-center gap-2 rounded-[8px] bg-[#160b24] px-5 text-sm font-black text-white transition-all hover:bg-[#2a1440] active:scale-[0.98]">
            Browse collection →
          </Link>
        </section>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <section className="club-card p-4 sm:p-5" aria-label="Available credits">
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#93A1B3]">Available</p>
          <p className="mt-2 font-display text-[34px] font-extrabold leading-none tabular-nums text-[#F5F7FA]">
            {entryCredits.toLocaleString()}
            <span className="ml-1.5 align-middle font-sans text-[10px] font-black uppercase tracking-wide text-[#D7FF3F]">Play / share</span>
          </p>
          <p className="mt-2 text-[11px] font-medium text-[#93A1B3]">Gaming credits only</p>
        </section>

        <section className="club-card p-4 sm:p-5" aria-label="Pending credits">
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#93A1B3]">Pending</p>
          <p className="mt-2 font-display text-[34px] font-extrabold leading-none tabular-nums text-[#F5F7FA]">
            {pendingCredits.toLocaleString()}
            <span className="ml-1.5 align-middle font-sans text-[10px] font-black uppercase tracking-wide text-amber-300">In review</span>
          </p>
          <p className="mt-2 text-[11px] font-medium text-[#93A1B3]">Unlocks after confirmation</p>
        </section>

        <section className="club-card p-4 sm:p-5" aria-label="Prize coins">
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#93A1B3]">Prize coins</p>
          <p className="mt-2 font-display text-[34px] font-extrabold leading-none tabular-nums text-[#F5F7FA]">
            {prizeCoins.toLocaleString()}
            <span className="ml-1.5 align-middle font-sans text-[10px] font-black uppercase tracking-wide text-[#2EC5FF]">Rewards</span>
          </p>
          <p className="mt-2 text-[11px] font-medium text-[#93A1B3]">Matured match rewards</p>
        </section>

        <section className="club-card p-4 sm:p-5" aria-label="Quick send">
          <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#93A1B3]">Quick send</p>
          <div className="mt-2.5 flex items-center justify-between gap-2">
            {followed.length > 0 ? (
              <span className="flex -space-x-2">
                {followed.map((f: any) => (
                  <Link key={f.id} href={`/wallet?to=${encodeURIComponent(String(f.username))}#send`} aria-label={`Send credits to @${f.username}`} className="press grid h-9 w-9 place-items-center overflow-hidden rounded-full ring-2 ring-[#0e141b] transition-transform hover:scale-110">
                    <PlayerAvatar avatarKey={f.avatar_key} userId={Number(f.id)} label={`@${f.username}`} size={36} />
                  </Link>
                ))}
              </span>
            ) : (
              <span className="grid h-9 w-9 place-items-center rounded-full border border-dashed border-white/25 font-data text-[10px] font-black text-[#93A1B3]" aria-hidden>?</span>
            )}
            <a href="#send" className="press inline-flex min-h-9 items-center justify-center rounded-[8px] bg-[#D7FF3F] px-3.5 text-xs font-black text-[#0B0F14] transition-all hover:bg-[#c6f02e] active:scale-[0.97]">
              Send →
            </a>
          </div>
          <p className="mt-2 text-[11px] font-medium text-[#93A1B3]">
            {followed.length > 0 ? "Send available credits to a friend" : "Follow players to send faster — or type a username below."}
          </p>
        </section>
      </div>

      {typeof sp.error === "string" && (
        <div role="alert" className="nz-card px-4 py-3 text-sm font-semibold text-rose-200" style={{ borderTopColor: "rgba(251, 113, 133, 0.6)" }}>{String(sp.error)}</div>
      )}
      {sp.sent && (
        <div role="status" className="nz-card px-4 py-3 text-sm font-bold text-[#2EC5FF]" style={{ borderTopColor: "rgba(46, 197, 255, 0.6)" }}>
          Sent {String(sp.sent)} credits to @{String(sp.to ?? "")} (NUZEK ID #{String(sp.tid ?? "")}). Confirmed in their wallet now.
        </div>
      )}

      {/* Send + latest moves */}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <section id="send" className="club-card scroll-mt-24 p-5" aria-labelledby="send-heading">
          <h2 id="send-heading" className="font-display text-[28px] font-extrabold italic leading-none text-[#F5F7FA]">Send credits</h2>
          <p className="mt-1.5 text-sm font-medium leading-relaxed text-[#AEB9C6]">
            Type their <span className="font-bold text-[#F5F7FA]">exact username</span> — credits land in their wallet instantly, and they see your username on the receipt. Double-check the spelling first.
          </p>
          <form action={transferCreditsAction} className="mt-4 grid gap-2">
            <input required name="username" defaultValue={prefillTo} placeholder="Friend's exact username (e.g. tunde_pro)" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="club-field min-h-11 font-semibold" />
            <input required name="amount" type="number" min="1" step="1" placeholder="Amount (credits)" className="club-field min-h-11 font-semibold tabular-nums" />
            <button type="submit" className="club-matchpoint min-h-11 px-5 text-sm font-black uppercase">Send credits</button>
          </form>
          <p className="mt-3 text-[11px] leading-relaxed text-[#93A1B3]">
            Sending uses your <span className="font-bold text-[#F5F7FA]">available</span> balance ({entryCredits.toLocaleString()} cr). Pending credits can&apos;t be sent.
          </p>
        </section>

        <section id="history" className="club-card scroll-mt-24 overflow-hidden" aria-labelledby="tx-heading">
          <div className="flex items-end justify-between gap-2 px-4 pb-3 pt-4 sm:px-5">
            <h2 id="tx-heading" className="font-display text-[28px] font-extrabold italic leading-none text-[#F5F7FA]">Latest moves</h2>
            <a href="#history" className="text-xs font-black text-[#D7FF3F] hover:underline">View all →</a>
          </div>
          {ledger.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm font-medium text-[#93A1B3]">No credit activity yet. Join a match to get started.</p>
          ) : (
            <ul className="max-h-[460px] divide-y divide-white/[0.06] overflow-y-auto">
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
                      <span className="block truncate text-sm font-bold text-[#F5F7FA]">{title}</span>
                      <span className="mt-0.5 block truncate text-[11px] font-medium text-[#93A1B3]">
                        {humanType(e.type)} · {formatStamp(e.created_at)}{inReview ? " · In review" : ""}
                      </span>
                    </span>
                    <span className={`shrink-0 font-data text-[17px] font-black tabular-nums ${inReview ? "text-amber-300" : isCredit ? "text-[#D7FF3F]" : "text-amber-300"}`}>
                      {isCredit ? "+" : "−"}{Number(e.amount).toLocaleString()} cr
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      <p className="text-[11px] leading-relaxed text-[#93A1B3]">
        Credits are virtual and have no cash value. Style Points are cosmetic only — spend them on avatar drops from your profile; they can&apos;t be sent or converted.
      </p>
    </div>
  );
}
