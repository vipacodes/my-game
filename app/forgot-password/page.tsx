import Link from "next/link";
import { requestPasswordResetAction, resetPasswordAction } from "../actions";

export const dynamic = "force-dynamic";

const FIELD = "club-field min-h-11 w-full font-semibold";

/**
 * Two-screen password recovery:
 * 1. Enter the account email — we email a 6-digit code (valid 5 minutes,
 *    single use, only for that account) and move to screen 2.
 * 2. Enter the code and choose a new password.
 * The one-click link in the email lands directly on screen 2 with the email
 * and code already filled in.
 */
export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const sent = typeof sp.sent === "string";
  const step = typeof sp.step === "string" ? sp.step : "";
  const emailValue = typeof sp.email === "string" ? sp.email : "";
  const rawCode = typeof sp.code === "string" ? sp.code.trim() : "";
  const codeValue = /^\d{6}$/.test(rawCode) ? rawCode : "";
  const fromEmailLink = Boolean(emailValue && codeValue);
  const onCodeStep = fromEmailLink || step === "code";

  return (
    <div className="mx-auto w-full max-w-xl space-y-5 pt-6">
      <div>
        <p className="club-kicker">Account recovery</p>
        <h1 className="mt-2 font-display text-[38px] font-extrabold italic leading-none text-[#F5F7FA] sm:text-[46px]">
          Reset your <span className="text-[#2EC5FF]">password</span>
        </h1>
        <p className="mt-2.5 text-[15px] font-medium text-[#AEB9C6]">
          {onCodeStep
            ? "Enter the 6-digit code we emailed you, then choose a new password. The code expires in 5 minutes and can only be used once."
            : "Enter the email on your account and we'll send you a 6-digit reset code. It expires in 5 minutes and can only be used once."}
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm font-semibold text-rose-300">{error}</div>
      )}
      {sent && onCodeStep && !fromEmailLink && (
        <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-bold text-[#2EC5FF]">
          If that email has an account, a reset code is on its way to {emailValue || "your inbox"}. Check your inbox (and spam folder), then enter it below.
        </div>
      )}
      {!error && fromEmailLink && (
        <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-bold text-[#2EC5FF]">
          Your reset code is loaded — choose a new password below.
        </div>
      )}

      {!onCodeStep ? (
        <section className="club-card p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#2EC5FF]">Step 1 of 2</p>
          <h2 className="mt-1.5 font-display text-[24px] font-extrabold italic leading-none text-[#F5F7FA]">Your email</h2>
          <form action={requestPasswordResetAction} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
            <input
              required
              type="email"
              name="email"
              defaultValue={emailValue}
              placeholder="Email on your account"
              autoComplete="email"
              autoFocus
              className={`${FIELD} flex-1`}
            />
            <button type="submit" className="club-matchpoint min-h-11 shrink-0 px-5 text-sm font-black uppercase">Email my code</button>
          </form>
          <p className="mt-3 text-xs leading-snug text-[#93A1B3]">
            Next, you&apos;ll enter the code we send to that email address.
          </p>
        </section>
      ) : (
        <section id="reset" className="club-card scroll-mt-24 p-5">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#2EC5FF]">Step 2 of 2</p>
          <h2 className="mt-1.5 font-display text-[24px] font-extrabold italic leading-none text-[#F5F7FA]">Enter your code</h2>
          {emailValue && (
            <p className="mt-2 text-sm font-medium text-[#93A1B3]">
              Resetting the password for <span className="font-bold text-[#F5F7FA]">{emailValue}</span>
            </p>
          )}
          <form action={resetPasswordAction} className="mt-4 space-y-2.5">
            {emailValue ? (
              <input type="hidden" name="email" value={emailValue} />
            ) : (
              <input
                required
                type="email"
                name="email"
                placeholder="Email on your account"
                autoComplete="email"
                className={FIELD}
              />
            )}
            <input
              required
              name="code"
              defaultValue={codeValue}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              autoFocus
              placeholder="6-digit code from your email"
              aria-label="6-digit reset code"
              className={`${FIELD} text-center text-lg tracking-[0.4em]`}
            />
            <input
              required
              type="password"
              name="password"
              placeholder="New password (min 6 chars)"
              autoComplete="new-password"
              className={FIELD}
            />
            <button type="submit" className="club-matchpoint min-h-11 w-full text-sm font-black uppercase">Reset password</button>
          </form>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3.5 text-xs font-semibold">
            {emailValue ? (
              <form action={requestPasswordResetAction}>
                <input type="hidden" name="email" value={emailValue} />
                <button
                  type="submit"
                  className="font-bold text-[#2EC5FF] underline-offset-2 transition-opacity hover:opacity-80 hover:underline"
                >
                  Didn&apos;t get it? Resend the code
                </button>
              </form>
            ) : (
              <span className="text-[#93A1B3]">Didn&apos;t get a code yet?</span>
            )}
            <Link href="/forgot-password" className="font-bold text-[#93A1B3] underline-offset-2 transition-colors hover:text-[#F5F7FA] hover:underline">
              Use a different email
            </Link>
          </div>
        </section>
      )}

      <p className="text-center text-sm font-medium text-[#93A1B3]">
        Remembered it?{" "}
        <Link href="/login" className="font-bold text-[#2EC5FF] underline-offset-2 hover:underline">Back to sign in</Link>
      </p>
    </div>
  );
}
