/**
 * Indicative credit values for display only. NUZEK credits are virtual with
 * no cash value — this converts the balance into the player's chosen
 * currency at a fixed reference rate so the number feels concrete.
 * 1 credit ≈ $0.01 (USD base); others are fixed crosses from USD.
 */
export interface CurrencyOption {
  code: string;
  label: string;
  /** Value of 1 credit in this currency. */
  perCredit: number;
  decimals: number;
  locale: string;
}

export const CURRENCIES: CurrencyOption[] = [
  { code: "NGN", label: "Nigerian Naira (₦)", perCredit: 15, decimals: 0, locale: "en-NG" },
  { code: "USD", label: "US Dollar ($)", perCredit: 0.01, decimals: 2, locale: "en-US" },
  { code: "GBP", label: "British Pound (£)", perCredit: 0.008, decimals: 2, locale: "en-GB" },
  { code: "EUR", label: "Euro (€)", perCredit: 0.009, decimals: 2, locale: "en-IE" },
  { code: "GHS", label: "Ghanaian Cedi (GH₵)", perCredit: 0.12, decimals: 2, locale: "en-GH" },
  { code: "KES", label: "Kenyan Shilling (KSh)", perCredit: 1.3, decimals: 0, locale: "en-KE" },
];

export function currencyOption(code: string | null | undefined): CurrencyOption {
  return CURRENCIES.find((c) => c.code === code) ?? CURRENCIES[0];
}

export function formatCreditValue(credits: number, code: string | null | undefined): string {
  const cur = currencyOption(code);
  const value = Math.max(0, Number(credits) || 0) * cur.perCredit;
  try {
    return new Intl.NumberFormat(cur.locale, {
      style: "currency",
      currency: cur.code,
      minimumFractionDigits: cur.decimals,
      maximumFractionDigits: cur.decimals,
    }).format(value);
  } catch {
    return `${value.toFixed(cur.decimals)} ${cur.code}`;
  }
}
