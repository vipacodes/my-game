"use client";

import { useRouter } from "next/navigation";
import { CURRENCIES } from "@/lib/currency";

/** Chosen-currency picker: persists to the nuzek_currency cookie (1 year). */
export function CurrencySelect({ value }: { value: string }) {
  const router = useRouter();
  return (
    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#93A1B3]">
      Show values in
      <select
        value={value}
        aria-label="Display currency"
        onChange={(e) => {
          document.cookie = `nuzek_currency=${e.target.value}; path=/; max-age=31536000; SameSite=Lax`;
          router.refresh();
        }}
        className="club-field min-h-9 w-auto px-2.5 py-1.5 text-xs font-bold"
      >
        {CURRENCIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.code}
          </option>
        ))}
      </select>
    </label>
  );
}
