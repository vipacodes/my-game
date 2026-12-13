import { normalizeCountry } from "./countries";

/**
 * Verified credit vendors. A player buys credits from their country's vendor
 * over WhatsApp, sends their username, and the vendor credits that username.
 *
 * Only real, verified vendors are listed here. A region without an entry is
 * shown as "coming soon" — never with an invented name or phone number.
 * WhatsApp numbers are stored as international digits and are never rendered
 * as text: the UI only exposes a WhatsApp chat button.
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

export const VENDORS: Vendor[] = [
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

export function vendorForCountry(country: string | null | undefined): Vendor | null {
  const canonical = normalizeCountry(country);
  if (!canonical) return null;
  return VENDORS.find((v) => v.country === canonical) ?? null;
}

export function regionForCountry(country: string | null | undefined): VendorRegion | null {
  const canonical = normalizeCountry(country);
  if (!canonical) return null;
  return VENDOR_REGIONS.find((r) => r.country === canonical) ?? null;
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
export function depositAvailability(country: string | null | undefined): DepositAvailability {
  const canonical = normalizeCountry(country);
  if (!canonical) return { state: "no_country", vendor: null, viewerCountry: "" };
  const vendor = VENDORS.find((v) => v.country === canonical) ?? null;
  if (!vendor) return { state: "other_region", vendor: VENDORS[0] ?? null, viewerCountry: canonical };
  if (vendor.status === "offline") return { state: "offline", vendor, viewerCountry: canonical };
  return { state: "available", vendor, viewerCountry: canonical };
}

/** WhatsApp deep link with the player's username already in the message. */
export function whatsappHref(vendor: Vendor, username: string): string {
  const message = `Hi ${vendor.name}, I would like to buy NUZEK credits. My username is @${username}.`;
  return `https://wa.me/${vendor.whatsapp}?text=${encodeURIComponent(message)}`;
}
