import crypto from "crypto";
import nodemailer from "nodemailer";

/**
 * Email OTP password recovery.
 * Codes are 6 digits, hashed at rest, single-use, expire quickly and are
 * attempt-limited. Sending uses Gmail SMTP when GMAIL_USER +
 * GMAIL_APP_PASSWORD are set (the Gmail account's generated App Password, not
 * its normal password), otherwise Resend when RESEND_API_KEY is set.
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

function gmailCredentials(): { user: string; pass: string } | null {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "") ?? "";
  return user && pass ? { user, pass } : null;
}

export function passwordResetMailConfigured(): boolean {
  return Boolean(gmailCredentials() || process.env.RESEND_API_KEY?.trim());
}

function resetAppUrl(): string {
  return (
    process.env.NUZEK_APP_URL ||
    process.env.NEXT_PUBLIC_PLAYER_URL ||
    "https://nuzek-games.vercel.app"
  ).replace(/\/+$/, "");
}

/** One-click link that opens the reset form with the email and code filled in. */
export function passwordResetLink(email: string, code: string, appUrl = resetAppUrl()): string {
  const url = new URL("/forgot-password", appUrl);
  url.searchParams.set("email", email);
  url.searchParams.set("code", code);
  url.hash = "reset";
  return url.toString();
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildPasswordResetEmail(input: {
  email: string;
  code: string;
  appUrl?: string;
}): { subject: string; text: string; html: string } {
  const link = passwordResetLink(input.email, input.code, input.appUrl);
  const safeLink = escapeHtml(link);
  const safeCode = escapeHtml(input.code);
  const subject = "Reset your NUZEK password";
  const text = [
    "We received a request to reset the password for your NUZEK account.",
    "",
    `Your reset code is: ${input.code}`,
    "",
    "Or open this link to enter it for you and choose a new password:",
    link,
    "",
    "The code expires in 10 minutes and can only be used once.",
    "If you did not ask for this, you can ignore this email — nobody can change your password without this code.",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${subject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#06090d;font-family:Arial,Helvetica,sans-serif;color:#F5F7FA;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Your NUZEK password reset code is ${safeCode}. It expires in 10 minutes.</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#06090d;padding:24px 12px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#0D131A;border:1px solid #1F2A37;border-radius:16px;overflow:hidden;">
            <tr>
              <td align="center" style="background-color:#2EC5FF;padding:22px 24px;">
                <span style="font-size:26px;line-height:1;font-weight:900;letter-spacing:1px;color:#04222e;">NUZEK <span style="font-weight:700;">GAMES</span></span>
              </td>
            </tr>
            <tr>
              <td style="padding:32px 28px 12px 28px;">
                <h1 style="margin:0 0 14px 0;font-size:28px;line-height:1.15;font-weight:800;color:#F5F7FA;">Reset your password</h1>
                <p style="margin:0;font-size:16px;line-height:1.55;color:#AEB9C6;">
                  We received a request to reset the password for your NUZEK account. Enter the code below on the reset page, or tap the button to choose a new one.
                </p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:18px 28px 6px 28px;">
                <div style="display:inline-block;padding:14px 24px;border:1px dashed #2EC5FF;border-radius:12px;background-color:#131C26;font-size:32px;line-height:1;font-weight:800;letter-spacing:8px;color:#F5F7FA;">${safeCode}</div>
                <p style="margin:10px 0 0 0;font-size:12px;line-height:1.4;color:#7E8A99;text-transform:uppercase;letter-spacing:1.4px;">Your 6-digit reset code</p>
              </td>
            </tr>
            <tr>
              <td align="center" style="padding:22px 28px 8px 28px;">
                <a href="${safeLink}" style="display:inline-block;background-color:#2EC5FF;color:#04222e;text-decoration:none;font-size:16px;line-height:1.2;font-weight:800;padding:15px 28px;border-radius:10px;">Reset my password</a>
              </td>
            </tr>
            <tr>
              <td style="padding:18px 28px 28px 28px;">
                <p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:#93A1B3;text-align:center;">
                  If the button does not work, copy and paste this link into your browser:
                </p>
                <p style="margin:0;font-size:12px;line-height:1.55;color:#2EC5FF;word-break:break-all;text-align:center;">
                  <a href="${safeLink}" style="color:#2EC5FF;text-decoration:underline;">${safeLink}</a>
                </p>
                <p style="margin:22px 0 0 0;font-size:13px;line-height:1.6;color:#93A1B3;text-align:center;">
                  This code expires in 10 minutes and can only be used once. If you did not ask for this, you can ignore this email — nobody can change your password without this code.
                </p>
              </td>
            </tr>
          </table>
          <p style="margin:16px 0 0 0;font-size:11px;line-height:1.5;color:#5B6675;text-align:center;">
            NUZEK GAMES — automated account recovery message. Do not reply to this email.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export async function sendPasswordResetEmail(
  email: string,
  code: string
): Promise<{ sent: boolean; error?: string }> {
  const message = buildPasswordResetEmail({ email, code });
  const replyTo = process.env.NUZEK_REPLY_TO?.trim();
  const gmail = gmailCredentials();

  if (gmail) {
    const from = process.env.NUZEK_FROM_EMAIL?.trim() || `NUZEK GAMES <${gmail.user}>`;
    try {
      const transporter = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        auth: { user: gmail.user, pass: gmail.pass },
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 15_000,
      });
      await transporter.sendMail({
        from,
        to: email,
        replyTo: replyTo || undefined,
        subject: message.subject,
        html: message.html,
        text: message.text,
      });
      return { sent: true };
    } catch (err: any) {
      const codeName = String(err?.code ?? "");
      console.error(`Gmail password reset email failed (${codeName || "unknown"}): ${String(err?.message ?? "").slice(0, 300)}`);
      if (codeName === "EAUTH") {
        return {
          sent: false,
          error: "Email sign-in failed. Check GMAIL_USER and the Gmail App Password in the hosting env.",
        };
      }
      return { sent: false, error: "Could not send the email. Try again shortly." };
    }
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) return { sent: false, error: "Email delivery is not switched on yet." };
  const from = process.env.NUZEK_FROM_EMAIL?.trim() || "NUZEK GAMES <onboarding@resend.dev>";
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [email],
        subject: message.subject,
        html: message.html,
        text: message.text,
        ...(replyTo ? { reply_to: replyTo } : {}),
      }),
    });
    if (!res.ok) {
      // Keep the detailed provider response in server logs only; never leak
      // account or configuration details to the password-reset page.
      let detail = "";
      try {
        detail = (await res.text()).slice(0, 300);
      } catch {
        detail = "";
      }
      console.error(`Password reset email rejected by Resend (${res.status}): ${detail}`);
      if (res.status === 403) {
        return {
          sent: false,
          error: "Email sender is not verified yet. Check NUZEK_FROM_EMAIL / the sending domain in Resend.",
        };
      }
      return { sent: false, error: `Email provider rejected the message (${res.status}).` };
    }
    return { sent: true };
  } catch {
    return { sent: false, error: "Could not send the email. Try again shortly." };
  }
}
