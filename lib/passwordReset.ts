import crypto from "crypto";

/**
 * Email OTP password recovery.
 * Codes are 6 digits, hashed at rest, single-use, expire quickly and are
 * attempt-limited. Sending needs a Resend API key + a verified sender
 * (set RESEND_API_KEY and NUZEK_FROM_EMAIL in the hosting env) — no NUZEK
 * mailbox password or WhatsApp number is ever needed in this codebase.
 */

export const RESET_CODE_TTL_MS = 10 * 60 * 1000;
export const RESET_CODE_MAX_ATTEMPTS = 5;

export function generateResetCode(): string {
  return String(crypto.randomInt(100000, 1000000));
}

export function hashResetCode(code: string, userId: number): string {
  const pepper = process.env.PASSWORD_RESET_SECRET || "nuzek-password-reset";
  return crypto.createHash("sha256").update(`${pepper}:${userId}:${code}`).digest("hex");
}

export function resetCodeIsUsable(row: any, now = new Date()): boolean {
  if (!row || row.used_at) return false;
  if (Number(row.attempts ?? 0) >= RESET_CODE_MAX_ATTEMPTS) return false;
  const exp = new Date(row.expires_at).getTime();
  return !Number.isNaN(exp) && exp > now.getTime();
}

export function passwordResetMailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY);
}

export async function sendPasswordResetEmail(email: string, code: string): Promise<{ sent: boolean; error?: string }> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { sent: false, error: "Email delivery is not switched on yet." };
  const from = process.env.NUZEK_FROM_EMAIL || "NUZEK <onboarding@resend.dev>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [email],
        subject: "Your NUZEK password reset code",
        text: `Your NUZEK password reset code is ${code}.\n\nIt expires in 10 minutes. If you did not ask for this, ignore this email — nobody can change your password without this code.`,
      }),
    });
    if (!res.ok) return { sent: false, error: `Email provider rejected the message (${res.status}).` };
    return { sent: true };
  } catch {
    return { sent: false, error: "Could not send the email. Try again shortly." };
  }
}
