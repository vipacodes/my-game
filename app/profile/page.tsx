import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/session";
import { AVATARS, avatarKeyForUser } from "@/lib/avatars";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { setAvatarAction } from "@/app/actions";

export const dynamic = "force-dynamic";

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+choose+an+avatar");
  const params = await searchParams;
  const selected = avatarKeyForUser(user.avatar_key, user.id);
  const selectedAvatar = AVATARS.find((avatar) => avatar.key === selected)!;
  const displayName = String(user.display_name ?? user.username ?? "Player");

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <section className="overflow-hidden rounded-[24px] border border-[#d8d3ef] bg-gradient-to-br from-[#211e39] via-[#171923] to-[#0e111a] p-5 text-white shadow-[0_20px_50px_-30px_rgba(28,24,60,.7)] sm:p-7">
        <div className="flex flex-wrap items-center gap-4 sm:gap-5">
          <PlayerAvatar avatarKey={selected} userId={Number(user.id)} label={`${selectedAvatar.name} avatar`} size={88} className="border-[3px] border-[#fff0a8] shadow-[0_0_0_4px_rgba(255,232,154,.16),0_10px_28px_rgba(0,0,0,.4)]" />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-black uppercase tracking-[0.2em] text-[#d5f26e]">Player profile</p>
            <h1 className="mt-1 truncate font-display text-3xl font-extrabold sm:text-4xl">{displayName}</h1>
            <p className="mt-1 text-sm text-white/60">@{user.username} · Your mascot: <span className="font-bold text-[#fff0a8]">{selectedAvatar.name}</span></p>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/70">Choose a glossy ArenaHub mascot. Your avatar appears with your name in match lobbies, player lists, chat, tournament rosters and the dashboard.</p>
          </div>
          <Link href="/" className="rounded-lg border border-white/15 px-3.5 py-2 text-xs font-bold text-white/80 transition hover:border-white/30 hover:bg-white/5">Back to arena</Link>
        </div>
      </section>

      {params.saved && (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
          Avatar saved — you&apos;ll see it across the arena.
        </div>
      )}
      {params.error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{String(params.error)}</div>
      )}

      <section aria-labelledby="avatar-picker-heading">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold text-[#4B3BA8]">Pick your look</p>
            <h2 id="avatar-picker-heading" className="mt-1 font-display text-2xl font-extrabold text-[#171821] sm:text-3xl">Choose a mascot</h2>
          </div>
          <span className="rounded-full border border-[#d8d3ef] bg-white px-3 py-1.5 text-xs font-bold text-[#4B3BA8]">{AVATARS.length} avatars · change anytime</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {AVATARS.map((avatar) => {
            const isSelected = avatar.key === selected;
            return (
              <form key={avatar.key} action={setAvatarAction}>
                <input type="hidden" name="avatar_key" value={avatar.key} />
                <button
                  type="submit"
                  aria-label={isSelected ? `${avatar.name} — selected` : `Choose ${avatar.name}`}
                  aria-pressed={isSelected}
                  className={`group relative flex min-h-[180px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border-2 p-4 text-center transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_28px_-18px_rgba(41,35,81,.5)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#4B3BA8]/25 ${
                    isSelected
                      ? "border-[#4B3BA8] bg-gradient-to-b from-[#f3f0ff] to-white shadow-[0_0_0_3px_rgba(75,59,168,.13)]"
                      : "border-[#e0e1e8] bg-white hover:border-[#bdb5e7]"
                  }`}
                >
                  <span className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-white/80 to-transparent" />
                  <PlayerAvatar avatarKey={avatar.key} userId={Number(user.id)} label={avatar.name} size={84} className={`relative z-10 border-2 ${isSelected ? "border-white ring-2 ring-[#4B3BA8]/25" : "border-white group-hover:ring-2 group-hover:ring-[#d8d3ef]"}`} />
                  <span className="relative z-10 mt-3 font-display text-lg font-extrabold text-[#171821]">{avatar.name}</span>
                  <span className="relative z-10 mt-0.5 text-[11px] text-[#686C79]">{avatar.title}</span>
                  <span className={`relative z-10 mt-3 rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-[0.12em] ${isSelected ? "bg-[#4B3BA8] text-white" : "bg-[#f0eff8] text-[#4B3BA8] group-hover:bg-[#e5e1f7]"}`}>
                    {isSelected ? "Current avatar" : "Choose mascot"}
                  </span>
                </button>
              </form>
            );
          })}
        </div>
      </section>
    </div>
  );
}
