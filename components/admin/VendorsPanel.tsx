"use client";

import { COUNTRIES } from "@/lib/countries";
import type { Vendor } from "@/lib/vendors";

type VendorAction = (formData: FormData) => void | Promise<void>;

const FIELD = "club-field";
const LABEL = "mb-1 block text-xs font-bold text-[#93A1B3]";

function VendorFields({ vendor }: { vendor?: Vendor }) {
  return (
    <>
      <label className="block">
        <span className={LABEL}>Country</span>
        <select name="country" required defaultValue={vendor?.country ?? "Ghana"} className={FIELD}>
          {COUNTRIES.map((c) => (
            <option key={c.code2} value={c.name}>
              {c.name} ({c.code2})
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className={LABEL}>Vendor name</span>
        <input required name="name" defaultValue={vendor?.name ?? ""} className={FIELD} placeholder="e.g. James" maxLength={60} autoComplete="off" />
      </label>
      <label className="block">
        <span className={LABEL}>WhatsApp number (international, digits only)</span>
        <input required name="whatsapp" defaultValue={vendor?.whatsapp ?? ""} className={FIELD} placeholder="2348012345678" inputMode="numeric" maxLength={20} autoComplete="off" />
        <span className="mt-1 block text-[11px] text-[#93A1B3]">Shown to players only as a WhatsApp button — never as text.</span>
      </label>
      <label className="block">
        <span className={LABEL}>Country code</span>
        <input name="countryCode" defaultValue={vendor?.countryCode ?? ""} className={FIELD} placeholder="NG" maxLength={2} autoComplete="off" />
      </label>
      <label className="block">
        <span className={LABEL}>Currency code</span>
        <input name="currency" defaultValue={vendor?.currency ?? ""} className={FIELD} placeholder="NGN" maxLength={3} autoComplete="off" />
      </label>
      <label className="block">
        <span className={LABEL}>Status</span>
        <select name="status" defaultValue={vendor?.status ?? "online"} className={FIELD}>
          <option value="online">Online — taking top-ups</option>
          <option value="offline">Offline</option>
        </select>
      </label>
      <label className="block sm:col-span-2">
        <span className={LABEL}>Image URL</span>
        <input name="image" defaultValue={vendor?.image ?? ""} className={FIELD} placeholder="/vendors/nigeria.svg or https://…" maxLength={400} autoComplete="off" />
      </label>
      <label className="block">
        <span className={LABEL}>Opening hours</span>
        <input name="hours" defaultValue={vendor?.hours ?? ""} className={FIELD} placeholder="Every day, 8:00–23:00" maxLength={120} autoComplete="off" />
      </label>
      <label className="block">
        <span className={LABEL}>Payment methods (comma-separated)</span>
        <input name="payments" defaultValue={vendor?.payments.join(", ") ?? ""} className={FIELD} placeholder="Bank transfer, USSD" maxLength={240} autoComplete="off" />
      </label>
      <label className="flex items-center gap-2 text-sm font-semibold text-[#F5F7FA]/80 sm:col-span-2">
        <input type="checkbox" name="verified" value="1" defaultChecked={vendor ? vendor.verified : true} className="h-4 w-4 accent-[#2EC5FF]" />
        Verified vendor (shows the verified badge)
      </label>
    </>
  );
}

/**
 * Owner control panel: the verified-vendor directory players see on
 * /wallet/deposit. One live vendor per country; removing a vendor returns
 * that region to "coming soon" without inventing a replacement.
 */
export function VendorsPanel({
  vendors,
  saveAction,
  deleteAction,
}: {
  vendors: Vendor[];
  saveAction: VendorAction;
  deleteAction: VendorAction;
}) {
  return (
    <section id="vendors" className="club-card scroll-mt-40 p-5" aria-labelledby="vendors-heading">
      <div className="club-rule mb-4 pb-3">
        <h2 id="vendors-heading" className="font-display text-[22px] leading-none text-[#F5F7FA]">Credit vendors</h2>
        <p className="mt-1 text-xs text-[#93A1B3]">
          The WhatsApp vendors players buy credits from, by country. Numbers here are never shown as text on the
          player site — only the WhatsApp button links out.
        </p>
      </div>

      <div className="space-y-5">
        {vendors.map((vendor) => (
          <article key={vendor.id} className="rounded-[10px] border border-white/10 bg-white/[0.02] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[#F5F7FA]">
                {vendor.country} — {vendor.name}{" "}
                <span className={vendor.status === "online" ? "text-emerald-300" : "text-amber-300"}>
                  · {vendor.status === "online" ? "online" : "offline"}
                </span>
              </h3>
              <span className="text-[11px] font-bold text-[#93A1B3]">{vendor.verified ? "Verified" : "Not verified"}</span>
            </div>
            <form action={saveAction} className="grid gap-3 sm:grid-cols-2">
              <input type="hidden" name="previous_country" value={vendor.country} />
              <VendorFields vendor={vendor} />
              <div className="flex flex-wrap items-end gap-2 sm:col-span-2">
                <button type="submit" className="club-solid min-h-10 px-4 text-sm">Save vendor</button>
              </div>
            </form>
            <form
              action={deleteAction}
              className="mt-3 border-t border-white/[0.07] pt-3"
              onSubmit={(e) => {
                if (!window.confirm(`Remove the ${vendor.country} vendor? That region will show as coming soon.`)) e.preventDefault();
              }}
            >
              <input type="hidden" name="country" value={vendor.country} />
              <button type="submit" className="rounded-[8px] border border-rose-400/50 px-3 py-1.5 text-xs font-bold text-rose-300 transition-colors hover:bg-rose-500/10">
                Remove vendor
              </button>
            </form>
          </article>
        ))}

        <div className="rounded-[10px] border border-dashed border-white/15 p-4">
          <h3 className="mb-3 text-sm font-extrabold text-[#F5F7FA]">Add a vendor</h3>
          <form action={saveAction} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="previous_country" value="" />
            <VendorFields />
            <div className="sm:col-span-2">
              <button type="submit" className="club-matchpoint min-h-10 px-4 text-sm">Add vendor</button>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}
