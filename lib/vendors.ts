import { all, run } from "./db";
import { normalizeCountry } from "./countries";

/**
 * Verified credit vendors. A player buys credits from their country's vendor
 * over WhatsApp, sends their username, and the vendor credits that username.
 *
 * The live list lives in the `vendors` table and is edited from the admin
 * control panel. `DEFAULT_VENDORS` mirrors the original seed and is also used
 * as a safe fallback if the table cannot be read.
 *
 * Only real, verified vendors are listed. A region without a row is shown as
 * "coming soon" — never with an invented name or phone number. WhatsApp
 * numbers are stored as international digits and are never rendered as text:
 * the UI only exposes a WhatsApp chat button.
 */

export type VendorStatus = "online" | "offline";

export interface Vendor {
  id: string;
  /** Canonical country name (lib/countries). */
  country: string;
  countryCode: string;
  currency: string;
  name: string;
  /** International WhatsApp number, digits only, without "+". */
  whatsapp: string;
  verified: boolean;
  status: VendorStatus;
  image: string;
  hours: string;
  payments: string[];
}

export const DEFAULT_VENDORS: Vendor[] = [
  {
    id: "ng-james",
    country: "Nigeria",
    countryCode: "NG",
    currency: "NGN",
    name: "James",
    // Local 0911 037 8197 -> international +234 911 037 8197.
    whatsapp: "2349110378197",
    verified: true,
    status: "online",
    image: "/vendors/nigeria.svg",
    hours: "Every day, 8:00–23:00 WAT",
    payments: ["Bank transfer", "USSD"],
  },
];

export interface VendorRegion {
  country: string;
  countryCode: string;
  currency: string;
  image: string;
}

/** Regions the vendor programme is opening in, in launch order. */
export const VENDOR_REGIONS: VendorRegion[] = [
  { country: "Nigeria", countryCode: "NG", currency: "NGN", image: "/vendors/nigeria.svg" },
  { country: "Ghana", countryCode: "GH", currency: "GHS", image: "/vendors/ghana.svg" },
  { country: "Kenya", countryCode: "KE", currency: "KES", image: "/vendors/kenya.svg" },
  { country: "South Africa", countryCode: "ZA", currency: "ZAR", image: "/vendors/south-africa.svg" },
  { country: "United States", countryCode: "US", currency: "USD", image: "/vendors/united-states.svg" },
  { country: "United Kingdom", countryCode: "GB", currency: "GBP", image: "/vendors/united-kingdom.svg" },
  { country: "Canada", countryCode: "CA", currency: "CAD", image: "/vendors/canada.svg" },
  { country: "Germany", countryCode: "DE", currency: "EUR", image: "/vendors/germany.svg" },
  { country: "France", countryCode: "FR", currency: "EUR", image: "/vendors/france.svg" },
  { country: "Netherlands", countryCode: "NL", currency: "EUR", image: "/vendors/netherlands.svg" },
  { country: "Spain", countryCode: "ES", currency: "EUR", image: "/vendors/spain.svg" },
  { country: "Brazil", countryCode: "BR", currency: "BRL", image: "/vendors/brazil.svg" },
  { country: "India", countryCode: "IN", currency: "INR", image: "/vendors/india.svg" },
  { country: "Philippines", countryCode: "PH", currency: "PHP", image: "/vendors/philippines.svg" },
  { country: "Australia", countryCode: "AU", currency: "AUD", image: "/vendors/australia.svg" },
];

function toVendor(r: any): Vendor {
  return {
    id: String(r.id ?? ""),
    country: String(r.country ?? ""),
    countryCode: String(r.country_code ?? ""),
    currency: String(r.currency ?? ""),
    name: String(r.name ?? ""),
    whatsapp: String(r.whatsapp ?? ""),
    verified: Number(r.verified ?? 1) === 1,
    status: r.status === "offline" ? "offline" : "online",
    image: String(r.image ?? ""),
    hours: String(r.hours ?? ""),
    payments: String(r.payments ?? "")
      .split(",")
      .map((p) => p.trim())
      .filter(Boolean),
  };
}

/** Live vendor directory. Returns [] when every vendor is switched off. */
export async function getVendors(): Promise<Vendor[]> {
  try {
    const rows = (await all("SELECT * FROM vendors ORDER BY country ASC, name ASC")) as any[];
    return rows.map(toVendor);
  } catch {
    return DEFAULT_VENDORS;
  }
}

export function vendorForCountry(country: string | null | undefined, vendors: Vendor[]): Vendor | null {
  const canonical = normalizeCountry(country);
  if (!canonical) return null;
  return vendors.find((v) => v.country === canonical) ?? null;
}

export function regionForCountry(country: string | null | undefined): VendorRegion | null {
  const canonical = normalizeCountry(country);
  if (!canonical) return null;
  return VENDOR_REGIONS.find((r) => r.country === canonical) ?? null;
}

export function regionForCode(code: string | null | undefined): VendorRegion | null {
  const needle = String(code ?? "").toUpperCase();
  return VENDOR_REGIONS.find((r) => r.countryCode === needle) ?? null;
}

export type DepositAvailability =
  | { state: "available"; vendor: Vendor; viewerCountry: string }
  | { state: "offline"; vendor: Vendor; viewerCountry: string }
  | { state: "other_region"; vendor: Vendor | null; viewerCountry: string }
  | { state: "no_country"; vendor: null; viewerCountry: "" };

/**
 * What a viewer can do right now:
 * - available: a verified vendor covers their country and is online.
 * - offline: covered, but the vendor is not taking top-ups.
 * - other_region: a vendor exists but not for the viewer's country.
 * - no_country: the profile has no usable country yet.
 */
export function depositAvailability(country: string | null | undefined, vendors: Vendor[]): DepositAvailability {
  const canonical = normalizeCountry(country);
  if (!canonical) return { state: "no_country", vendor: null, viewerCountry: "" };
  const vendor = vendors.find((v) => v.country === canonical) ?? null;
  if (!vendor) return { state: "other_region", vendor: vendors[0] ?? null, viewerCountry: canonical };
  if (vendor.status === "offline") return { state: "offline", vendor, viewerCountry: canonical };
  return { state: "available", vendor, viewerCountry: canonical };
}

/** WhatsApp deep link with the player's username already in the message. */
export function whatsappHref(vendor: Vendor, username: string): string {
  const message = `Hi ${vendor.name}, I would like to buy NUZEK credits. My username is @${username}.`;
  return `https://wa.me/${vendor.whatsapp}?text=${encodeURIComponent(message)}`;
}

// ------------------------------------------------------------- admin writes ---

export interface VendorInput {
  country: string;
  countryCode: string;
  currency: string;
  name: string;
  whatsapp: string;
  verified: boolean;
  status: VendorStatus;
  image: string;
  hours: string;
  payments: string;
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function validateVendorInput(raw: Record<string, any>): { ok: true; data: VendorInput } | { ok: false; error: string } {
  const country = normalizeCountry(String(raw.country ?? ""));
  if (!country) return { ok: false, error: "Choose a country from the vendor programme." };

  const region = VENDOR_REGIONS.find((r) => r.country === country);
  const countryCode = String(raw.countryCode ?? region?.countryCode ?? "").toUpperCase().slice(0, 2);
  const currency = String(raw.currency ?? region?.currency ?? "").toUpperCase().slice(0, 3);
  if (!countryCode) return { ok: false, error: "Country code is required." };

  const name = String(raw.name ?? "").trim().slice(0, 60);
  if (name.length < 2) return { ok: false, error: "Vendor name is required." };

  const whatsapp = String(raw.whatsapp ?? "").replace(/[^\d]/g, "");
  if (whatsapp.length < 8 || whatsapp.length > 15) {
    return { ok: false, error: "WhatsApp number must be 8–15 digits, including the country code." };
  }

  const image = String(raw.image ?? region?.image ?? "").trim().slice(0, 400);
  if (image && !image.startsWith("/") && !image.startsWith("https://")) {
    return { ok: false, error: "Vendor image must be a site path or an https:// URL." };
  }

  const status: VendorStatus = raw.status === "offline" ? "offline" : "online";
  const verified = raw.verified === "1" || raw.verified === "on" || raw.verified === "true";
  const hours = String(raw.hours ?? "").trim().slice(0, 120);
  const payments = String(raw.payments ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 8)
    .join(",");

  return {
    ok: true,
    data: { country, countryCode, currency, name, whatsapp, verified, status, image, hours, payments },
  };
}

/** Create or update the vendor for a country. */
export async function saveVendor(data: VendorInput): Promise<void> {
  const id = `${data.countryCode.toLowerCase()}-${slug(data.name)}`;
  await run(
    `INSERT INTO vendors (id, country, country_code, currency, name, whatsapp, verified, status, image, hours, payments)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
     ON CONFLICT (country) DO UPDATE SET
       country_code=EXCLUDED.country_code,
       currency=EXCLUDED.currency,
       name=EXCLUDED.name,
       whatsapp=EXCLUDED.whatsapp,
       verified=EXCLUDED.verified,
       status=EXCLUDED.status,
       image=EXCLUDED.image,
       hours=EXCLUDED.hours,
       payments=EXCLUDED.payments,
       updated_at=now()`,
    [
      id,
      data.country,
      data.countryCode,
      data.currency,
      data.name,
      data.whatsapp,
      data.verified ? 1 : 0,
      data.status,
      data.image,
      data.hours,
      data.payments,
    ]
  );
}

export async function deleteVendor(country: string): Promise<boolean> {
  const canonical = normalizeCountry(country);
  if (!canonical) return false;
  const res = await run("DELETE FROM vendors WHERE country=$1", [canonical]);
  return res.changes > 0;
}
