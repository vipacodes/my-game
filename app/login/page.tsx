import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { login, registerUser } from "../actions";
import { AlertBar } from "@/components/AlertBar";

export const dynamic = "force-dynamic";

const FIELD = "club-field";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const user = await currentUser();
  if (user) redirect("/");
  const sp = await searchParams;
  const error = sp.error ? String(sp.error) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="club-enter club-rule pb-4 pt-5">
        <p className="club-kicker">Your membership</p>
        <h1 className="mt-2 font-display text-[40px] leading-none text-[#F5F7FA] sm:text-[50px]">Sign in</h1>
        <p className="mt-2 text-sm text-[#93A1B3]">Pick up your record, credits and open matches.</p>
      </div>

      {error && <AlertBar tone="error" title={error} />}
      {sp.reset && <AlertBar tone="success" title="Password updated." sub="Sign in with your new password." />}

      <div className="grid gap-6 sm:grid-cols-2">
        <section className="club-card p-5">
          <h2 className="mb-4 font-display text-[22px] leading-none text-[#F5F7FA]">Sign in with password</h2>
          <form action={login} className="space-y-3">
            <input name="username" placeholder="Username" required autoCapitalize="off" autoCorrect="off" spellCheck={false} className={FIELD} />
            <input name="password" type="password" placeholder="Password" required className={FIELD} />
            <button className="club-solid w-full py-2.5 text-sm">
              Sign in
            </button>
          </form>
          <p className="mt-3 text-right text-sm">
            <Link href="/forgot-password" className="font-semibold text-[#2EC5FF] underline-offset-2 hover:underline">Forgot password?</Link>
          </p>
        </section>

        <section className="club-card p-5">
          <h2 className="mb-4 font-display text-[22px] leading-none text-[#F5F7FA]">Create account</h2>
          <form action={registerUser} className="space-y-3">
            <input name="username" placeholder="Choose a username" required minLength={3} maxLength={20} autoCapitalize="off" autoCorrect="off" spellCheck={false} className={FIELD} />
            <p className="text-[11px] leading-relaxed text-[#93A1B3]">3–20 characters: letters, numbers or underscores. Every username is unique — no two players can share one.</p>
            <input name="email" type="email" placeholder="Email (for password recovery)" required className={FIELD} />
            <input name="password" type="password" placeholder="Password (min 6 chars)" required className={FIELD} />
            <button className="club-matchpoint w-full py-2.5 text-sm">
              Register — get 500 virtual credits
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
