"use client";

import type { VaultSummary, VaultTransaction } from "@/lib/vault";

type VaultAction = (formData: FormData) => void | Promise<void>;

interface VendorOption {
  id: string;
  name: string;
  country: string;
}

const FIELD = "club-field";
const LABEL = "mb-1 block text-xs font-bold text-[#93A1B3]";
const NUM = (n: number) => n.toLocaleString("en-US");

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // Fixed locale + timezone so server and client markup always match.
  return `${d.toLocaleString("en-GB", {
    timeZone: "UTC",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })} UTC`;
}

/**
 * Owner-only credit vault: store credits, release them to a vendor after the
 * vendor's WhatsApp transfer clears, and read the immutable movement history.
 */
export function VaultPanel({
  summary,
  transactions,
  vendors,
  depositAction,
  releaseAction,
}: {
  summary: VaultSummary;
  transactions: VaultTransaction[];
  vendors: VendorOption[];
  depositAction: VaultAction;
  releaseAction: VaultAction;
}) {
  const canRelease = vendors.length > 0 && summary.balance > 0;

  return (
    <section id="vault" className="club-card scroll-mt-40 p-5" aria-labelledby="vault-heading">
      <div className="club-rule mb-4 flex flex-wrap items-start justify-between gap-2 pb-3">
        <div className="min-w-0">
          <h2 id="vault-heading" className="font-display text-[22px] leading-none text-[#F5F7FA]">
            Platform vault
          </h2>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#93A1B3]">
            Your private credit treasury. Store the platform&apos;s credits here, then release them to a vendor after
            their WhatsApp transfer to you clears. Every movement is recorded below.
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-[#7FE3FF]">
          Owner only
        </span>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <div className="rounded-[10px] border border-[#2EC5FF]/30 bg-[#2EC5FF]/[0.06] px-4 py-3">
          <p className="text-[11px] font-bold text-[#93A1B3]">Safe in vault</p>
          <p className="mt-1 font-display text-[28px] font-extrabold leading-none tabular-nums text-[#F5F7FA]">
            {NUM(summary.balance)}
          </p>
          <p className="mt-1 text-[11px] text-[#93A1B3]">credits available to release</p>
        </div>
        <div className="rounded-[10px] border border-white/10 bg-white/[0.03] px-4 py-3">
          <p className="text-[11px] font-bold text-[#93A1B3]">In flow (released)</p>
          <p className="mt-1 font-display text-[28px] font-extrabold leading-none tabular-nums text-[#F5F7FA]">
            {NUM(summary.released)}
          </p>
          <p className="mt-1 text-[11px] text-[#93A1B3]">credits sent out to vendors</p>
        </div>
        <div className="rounded-[10px] border border-white/10 bg-white/[0.03] px-4 py-3">
          <p className="text-[11px] font-bold text-[#93A1B3]">Total stored</p>
          <p className="mt-1 font-display text-[28px] font-extrabold leading-none tabular-nums text-[#F5F7FA]">
            {NUM(summary.stored)}
          </p>
          <p className="mt-1 text-[11px] text-[#93A1B3]">all credits ever placed in the vault</p>
        </div>
      </div>

      {summary.vendors.length > 0 && (
        <div className="mt-4">
          <p className="text-[11px] font-black uppercase tracking-wider text-[#93A1B3]">Released by vendor</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {summary.vendors.map((v) => (
              <li
                key={v.vendor_id || v.vendor_name}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs font-bold text-[#F5F7FA]/85"
              >
                <span>{v.vendor_name}</span>
                <span className="tabular-nums text-[#7FE3FF]">{NUM(v.total)} cr</span>
                <span className="text-[#93A1B3]">
                  · {v.count} release{v.count === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        {/* Store credits in the vault */}
        <form action={depositAction} className="rounded-[10px] border border-white/10 bg-white/[0.02] p-4">
          <h3 className="text-sm font-extrabold text-[#F5F7FA]">Store credits in vault</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-[#93A1B3]">
            Move credits you are holding into the vault so they can only leave through a recorded release.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className={LABEL}>Credits</span>
              <input
                required
                name="amount"
                type="number"
                min={1}
                max={1_000_000}
                step={1}
                inputMode="numeric"
                className={FIELD}
                placeholder="10000"
              />
            </label>
            <label className="block">
              <span className={LABEL}>Reference / source</span>
              <input
                name="reference"
                className={FIELD}
                placeholder="e.g. Opening float"
                maxLength={140}
                autoComplete="off"
              />
            </label>
            <label className="block">
              <span className={LABEL}>Note (optional)</span>
              <input
                name="note"
                className={FIELD}
                placeholder="Anything to remember"
                maxLength={140}
                autoComplete="off"
              />
            </label>
          </div>
          <button type="submit" className="club-matchpoint mt-3 min-h-11 w-full px-4 text-sm sm:w-auto">
            Store in vault
          </button>
        </form>

        {/* Release credits to a vendor */}
        <form
          action={releaseAction}
          className="rounded-[10px] border border-white/10 bg-white/[0.02] p-4"
          onSubmit={(e) => {
            const form = e.currentTarget;
            const fd = new FormData(form);
            const amount = Math.round(Number(fd.get("amount")));
            const select = form.elements.namedItem("vendor_id") as HTMLSelectElement | null;
            const vendorName = select?.selectedOptions?.[0]?.textContent?.split(" — ")[0] ?? "this vendor";
            const ok = window.confirm(
              `Release ${amount.toLocaleString("en-US")} credits to ${vendorName}? This moves them out of the vault and cannot be undone.`
            );
            if (!ok) e.preventDefault();
          }}
        >
          <h3 className="text-sm font-extrabold text-[#F5F7FA]">Release to a vendor</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-[#93A1B3]">
            Send credits to a vendor only after their payment reaches you by WhatsApp transfer. Add the transfer
            reference so the payout is traceable. Available to release:{" "}
            <span className="font-bold tabular-nums text-[#7FE3FF]">{NUM(summary.balance)} cr</span>.
          </p>
          {vendors.length === 0 ? (
            <p className="mt-3 rounded-[8px] border border-amber-300/40 bg-amber-300/[0.07] px-3 py-2.5 text-xs text-amber-100/90">
              No vendor exists yet. Add one under Credit vendors first, then come back to release credits.
            </p>
          ) : (
            <>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label className="block sm:col-span-2">
                  <span className={LABEL}>Vendor</span>
                  <select name="vendor_id" required defaultValue={vendors[0].id} className={FIELD}>
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} — {v.country}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block">
                  <span className={LABEL}>Credits</span>
                  <input
                    required
                    name="amount"
                    type="number"
                    min={1}
                    max={Math.max(summary.balance, 1)}
                    step={1}
                    inputMode="numeric"
                    className={FIELD}
                    placeholder={summary.balance > 0 ? String(Math.min(summary.balance, 1000)) : "0"}
                  />
                </label>
                <label className="block">
                  <span className={LABEL}>WhatsApp transfer reference</span>
                  <input
                    required
                    name="reference"
                    minLength={2}
                    className={FIELD}
                    placeholder="e.g. Transfer ref / sender name"
                    maxLength={140}
                    autoComplete="off"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className={LABEL}>Note (optional)</span>
                  <input
                    name="note"
                    className={FIELD}
                    placeholder="Anything to remember"
                    maxLength={140}
                    autoComplete="off"
                  />
                </label>
              </div>
              {summary.balance <= 0 && (
                <p className="mt-2 text-[11px] font-semibold text-amber-200/90">
                  The vault is empty. Store credits first, then release them to a vendor.
                </p>
              )}
              <button
                type="submit"
                disabled={!canRelease}
                className="club-matchpoint mt-3 min-h-11 w-full px-4 text-sm disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                Release credits
              </button>
            </>
          )}
        </form>
      </div>

      <div className="mt-5">
        <h3 className="text-sm font-extrabold text-[#F5F7FA]">Vault transactions</h3>
        <p className="mt-0.5 text-xs leading-relaxed text-[#93A1B3]">
          Full record of credits stored and released, newest first. Entries are permanent and cannot be edited or
          deleted.
        </p>
        {transactions.length === 0 ? (
          <p className="mt-3 rounded-[10px] border border-dashed border-white/15 px-4 py-6 text-center text-sm text-[#93A1B3]">
            No vault transactions yet. Store credits to open the vault.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-white/[0.06] overflow-hidden rounded-[10px] border border-white/10 bg-white/[0.02]">
            {transactions.map((t) => {
              const details = [t.reference, t.note].filter(Boolean).join(" · ");
              return (
                <li key={t.id} className="flex flex-wrap items-start gap-x-3 gap-y-1.5 px-4 py-3">
                  <span
                    className={`mt-0.5 inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-black uppercase tracking-wide ${
                      t.kind === "deposit"
                        ? "border-emerald-400/50 bg-emerald-400/10 text-emerald-300"
                        : "border-[#2EC5FF]/50 bg-[#2EC5FF]/10 text-[#7FE3FF]"
                    }`}
                  >
                    {t.kind === "deposit" ? "Stored" : "Released"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#F5F7FA]">
                      {t.kind === "release" && (
                        <span className="mr-1.5 text-[#F5F7FA]/85">{t.vendor_name || "Vendor"} ·</span>
                      )}
                      <span className="tabular-nums">
                        {t.kind === "deposit" ? "+" : "−"}
                        {NUM(t.amount)} cr
                      </span>
                    </p>
                    {details && <p className="mt-0.5 break-words text-xs text-[#93A1B3]">{details}</p>}
                    <p className="mt-0.5 text-[11px] tabular-nums text-[#93A1B3]">
                      {formatWhen(t.created_at)} · balance after: {NUM(t.balance_after)} cr
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
