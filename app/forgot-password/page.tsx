import Link from "next/link";
import { requestPasswordResetAction, resetPasswordAction } from "../actions";

export const dynamic = "force-dynamic";

const FIELD = "club-field min-h-11 w-full font-semibold";

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const error = typeof sp.error === "string" ? sp.error : null;
  const sent = typeof sp.sent === "string";
  const emailValue = typeof sp.email === "string" ? sp.email : "";
  const rawCode = typeof sp.code === "string" ? sp.code.trim() : "";
  const codeValue = /^\d{6}$/.test(rawCode) ? rawCode : "";
  const fromEmailLink = Boolean(emailValue && codeValue);

  return (
    <div className="mx-auto w-full max-w-xl space-y-5 pt-6">
      <div>
        <p className="club-kicker">Account recovery</p>
        <h1 className="mt-2 font-display text-[38px] font-extrabold italic leading-none text-[#F5F7FA] sm:text-[46px]">
          Reset your <span className="text-[#2EC5FF]">password</span>
        </h1>
        <p className="mt-2.5 text-[15px] font-medium text-[#AEB9C6]">
          We email a 6-digit code to the address on your account. Codes expire in 10 minutes and can only be used once.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm font-semibold text-rose-300">{error}</div>
      )}
      {sent && (
        <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-bold text-[#2EC5FF]">
          If that email has an account, a reset code is on its way. Check your inbox (and spam folder), then enter it below.
        </div>
      )}
      {!error && fromEmailLink && (
        <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-bold text-[#2EC5FF]">
          Your reset code is loaded — choose a new password below.
        </div>
      )}

      <section className="club-card p-5">
        <h2 className="font-display text-[24px] font-extrabold italic leading-none text-[#F5F7FA]">Step 1 — Get a code</h2>
        <form action={requestPasswordResetAction} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            required
            type="email"
            name="email"
            defaultValue={emailValue}
            placeholder="Email on your account"
            autoComplete="email"
            className={`${FIELD} flex-1`}
          />
          <button type="submit" className="club-matchpoint min-h-11 shrink-0 px-5 text-sm font-black uppercase">Email my code</button>
        </form>
      </section>

      <section id="reset" className="club-card scroll-mt-24 p-5">
        <h2 className="font-display text-[24px] font-extrabold italic leading-none text-[#F5F7FA]">Step 2 — Set a new password</h2>
        <form action={resetPasswordAction} className="mt-4 space-y-2.5">
          <input
            required
            type="email"
            name="email"
            defaultValue={emailValue}
            placeholder="Email on your account"
            autoComplete="email"
            className={FIELD}
          />
          <input
            required
            name="code"
            defaultValue={codeValue}
            inputMode="numeric"
            maxLength={6}
            placeholder="6-digit code"
            autoComplete="one-time-code"
            className={FIELD}
          />
          <input
            required
            type="password"
            name="password"
            autoFocus={fromEmailLink}
            placeholder="New password (min 6 chars)"
            autoComplete="new-password"
            className={FIELD}
          />
          <button type="submit" className="club-matchpoint min-h-11 w-full text-sm font-black uppercase">Reset password</button>
        </form>
      </section>

      <p className="text-center text-sm font-medium text-[#93A1B3]">
        Remembered it?{" "}
        <Link href="/login" className="font-bold text-[#2EC5FF] underline-offset-2 hover:underline">Back to sign in</Link>
      </p>
    </div>
  );
}
