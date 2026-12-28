import Link from "next/link";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { currentUser } from "@/lib/session";
import { isPlatformOwner } from "@/lib/owner";
import { login, registerUser } from "../actions";
import { AlertBar } from "@/components/AlertBar";

export const dynamic = "force-dynamic";

const FIELD = "club-field";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const host = (await headers()).get("host")?.toLowerCase().split(":")[0] ?? "";
  const adminHost = (process.env.NEXT_PUBLIC_ADMIN_HOST || "nuzek-platform-admin.vercel.app").toLowerCase();
  const isAdminHost = host === adminHost || host.startsWith("nuzek-platform-admin.");
  const playerUrl = process.env.NEXT_PUBLIC_PLAYER_URL || "https://nuzek-games.vercel.app";

  const user = await currentUser();
  if (user) {
    if (isAdminHost) redirect(isPlatformOwner(user) ? "/admin" : `${playerUrl}/?error=admin+only`);
    else redirect("/");
  }
  const sp = await searchParams;
  const error = sp.error ? String(sp.error) : null;

  if (isAdminHost) {
    return (
      <div className="mx-auto max-w-xl space-y-6">
        <div className="club-enter club-rule pb-4 pt-5">
          <p className="club-kicker">Platform control</p>
          <h1 className="mt-2 font-display text-[40px] leading-none text-[#F5F7FA] sm:text-[50px]">Owner sign in</h1>
          <p className="mt-2 text-sm text-[#93A1B3]">
            Sign in with the controlling NUZEK Platform Admin account. Player accounts cannot open this panel, and a
            player-site login does not carry across to this domain.
          </p>
        </div>

        {error && <AlertBar tone="error" title={error} />}
        {sp.reset && <AlertBar tone="success" title="Password updated." sub="Sign in with your new password." />}

        <section className="club-card p-5">
          <h2 className="mb-4 font-display text-[22px] leading-none text-[#F5F7FA]">Sign in to the control panel</h2>
          <form action={login} className="space-y-3">
            <input name="username" placeholder="Owner username" required autoCapitalize="off" autoCorrect="off" spellCheck={false} className={FIELD} />
            <input name="password" type="password" placeholder="Password" required className={FIELD} />
            <button className="club-solid w-full py-2.5 text-sm">
              Sign in to admin
            </button>
          </form>
          <p className="mt-3 text-right text-sm">
            <Link href="/forgot-password" className="font-semibold text-[#2EC5FF] underline-offset-2 hover:underline">Forgot password?</Link>
          </p>
        </section>
      </div>
    );
  }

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
            <input
              name="whatsapp"
              type="tel"
              inputMode="tel"
              placeholder="WhatsApp number (with country code)"
              required
              autoComplete="tel"
              className={FIELD}
            />
            <p className="text-[11px] leading-relaxed text-[#93A1B3]">
              Include your country code, e.g. <span className="font-bold text-[#F5F7FA]/80">2348012345678</span> for Nigeria. Only the NUZEK team
              uses this to reach you about your account and credits — it is never shown on public pages.
            </p>
            <input name="password" type="password" placeholder="Password (min 6 chars)" required className={FIELD} />
            <button className="club-matchpoint w-full py-2.5 text-sm">
              Register
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
