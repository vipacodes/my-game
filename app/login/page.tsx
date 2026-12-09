import Link from "next/link";
import { redirect } from "next/navigation";
import { all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { login, quickLogin, registerUser } from "../actions";
import { PlayerAvatar } from "@/components/PlayerAvatar";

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
  const demoUsers = (await all("SELECT id, username, avatar_key, is_admin FROM users ORDER BY is_admin DESC, id ASC")) as any[];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="club-enter club-rule pb-4 pt-5">
        <p className="club-kicker">Your membership</p>
        <h1 className="mt-2 font-display text-[40px] leading-none text-[#F5F7FA] sm:text-[50px]">Sign in</h1>
        <p className="mt-2 text-sm text-[#93A1B3]">Pick up your record, credits and open matches.</p>
      </div>

      {error && (
        <div className="rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>
      )}
      {sp.reset && (
        <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-semibold text-[#2EC5FF]">
          Password updated. Sign in with your new password.
        </div>
      )}

      <section className="club-card p-5">
        <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Quick player switch</h2>
        <p className="mt-1.5 text-xs text-[#93A1B3]">
          Tap any profile to enter immediately — password is <code className="rounded bg-[#121821] px-1.5 py-0.5 text-[#F5F7FA]">demo1234</code> for password login.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {demoUsers.map((u) => (
            <form key={u.username} action={quickLogin}>
              <input type="hidden" name="username" value={u.username} />
              <button className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#e2dccd] bg-[#18212C] px-2.5 py-2.5 text-xs font-bold text-[#93A1B3] transition-colors hover:border-[#10382b] hover:bg-white/[0.06] hover:text-[#2EC5FF]">
                <PlayerAvatar avatarKey={u.avatar_key} userId={Number(u.id)} label={`@${u.username} avatar`} size={28} />
                <span className="min-w-0 truncate">
                  @{u.username}
                  {Number(u.is_admin) === 1 && (
                    <span className="ml-1.5 rounded-full bg-[#18212C] px-1.5 py-0.5 text-[10px] text-[#2EC5FF]">Admin</span>
                  )}
                </span>
              </button>
            </form>
          ))}
        </div>
      </section>

      <div className="grid gap-6 sm:grid-cols-2">
        <section className="club-card p-5">
          <h2 className="mb-4 font-display text-[22px] leading-none text-[#F5F7FA]">Sign in with password</h2>
          <form action={login} className="space-y-3">
            <input name="username" placeholder="Username" required className={FIELD} />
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
            <input name="username" placeholder="Choose a username" required className={FIELD} />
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
