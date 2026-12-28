/**
 * Player WhatsApp contact captured at sign-up.
 *
 * Numbers are stored digits-only in international form (no leading `+`, no
 * spaces or dashes) so the owner can tap one link in the admin panel and
 * open a WhatsApp chat. The number is shown ONLY in the owner-gated admin
 * panel — it is never selected into public player views.
 */

/** Strip formatting down to an international digits-only number. */
export function normalizeWhatsapp(raw: unknown): string {
  return String(raw ?? "").replace(/[^\d]/g, "");
}

/**
 * Validate a sign-up WhatsApp number. Returns the digits-only number, or an
 * error message. Accepts numbers typed with a leading `+`, spaces, dashes or
 * parentheses; requires 8–15 digits (ITU E.164 range).
 */
export function validateWhatsapp(raw: unknown): { ok: true; value: string } | { ok: false; error: string } {
  const value = normalizeWhatsapp(raw);
  if (!value) {
    return { ok: false, error: "Enter your WhatsApp number so the NUZEK team can reach you about your account and credits." };
  }
  if (value.length < 8 || value.length > 15) {
    return {
      ok: false,
      error: "Enter a valid WhatsApp number with country code, for example 2348012345678 for Nigeria.",
    };
  }
  return { ok: true, value };
}

/** wa.me chat link for an owner in the admin panel; null when no number on file. */
export function whatsappChatHref(whatsapp: string | null | undefined): string | null {
  const digits = normalizeWhatsapp(whatsapp);
  if (!digits) return null;
  return `https://wa.me/${digits}`;
}

/** Pretty print for display: `+234 801 234 5678` keeps grouping readable on a phone number. */
export function formatWhatsapp(whatsapp: string | null | undefined): string {
  const digits = normalizeWhatsapp(whatsapp);
  if (!digits) return "";
  if (digits.length === 13) return `+${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 10)} ${digits.slice(10)}`;
  if (digits.length === 11) return `+${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}`;
  return `+${digits}`;
}
