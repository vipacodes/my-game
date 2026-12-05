import { redirect } from "next/navigation";
import { all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { login, quickLogin, registerUser } from "../actions";
import { PlayerAvatar } from "@/components/PlayerAvatar";

export const dynamic = "force-dynamic";

const FIELD =
  "w-full rounded-xl border border-slate-200 bg-[#F7F7F8] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-[#4B3BA8] focus:bg-white";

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
      <div className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">Sign in</h1>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
        <h2 className="font-display text-sm font-extrabold text-slate-900">Quick player switch</h2>
        <p className="mt-1 text-xs text-slate-500">
          Tap any profile to enter immediately — password is <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800">demo1234</code> for password login.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {demoUsers.map((u) => (
            <form key={u.username} action={quickLogin}>
              <input type="hidden" name="username" value={u.username} />
              <button className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-[#F7F7F8] px-2.5 py-2.5 text-xs font-bold text-slate-700 transition-colors hover:border-[#4B3BA8]/40 hover:bg-[#EEEBFA] hover:text-[#35297D]">
                <PlayerAvatar avatarKey={u.avatar_key} userId={Number(u.id)} label={`@${u.username} avatar`} size={28} />
                <span className="min-w-0 truncate">
                  @{u.username}
                  {Number(u.is_admin) === 1 && (
                    <span className="ml-1.5 rounded-full bg-[#EEEBFA] px-1.5 py-0.5 text-[10px] text-[#35297D]">Admin</span>
                  )}
                </span>
              </button>
            </form>
          ))}
        </div>
      </section>

      <div className="grid gap-6 sm:grid-cols-2">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <h2 className="mb-4 font-display text-sm font-extrabold text-slate-900">Sign in with password</h2>
          <form action={login} className="space-y-3">
            <input name="username" placeholder="Username" required className={FIELD} />
            <input name="password" type="password" placeholder="Password" required className={FIELD} />
            <button className="w-full cursor-pointer rounded-xl bg-[#4B3BA8] py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#3B2E8C]">
              Sign in
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <h2 className="mb-4 font-display text-sm font-extrabold text-slate-900">Create account</h2>
          <form action={registerUser} className="space-y-3">
            <input name="username" placeholder="Choose a username" required className={FIELD} />
            <input name="password" type="password" placeholder="Password (min 6 chars)" required className={FIELD} />
            <button className="w-full cursor-pointer rounded-xl bg-[#EEEBFA] py-2.5 text-sm font-bold text-[#35297D] transition-colors hover:bg-[#E1DDF5]">
              Register — get 500 virtual credits
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
