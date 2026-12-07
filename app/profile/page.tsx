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
      <section className="club-panel club-enter overflow-hidden p-5 sm:p-7">
        <div className="flex flex-wrap items-center gap-4 sm:gap-5">
          <PlayerAvatar
            avatarKey={selected}
            userId={Number(user.id)}
            label={`${selectedAvatar.name} avatar`}
            size={88}
            className="border-2 border-[#c9f04b] shadow-[0_0_0_4px_rgba(201,240,75,0.14),0_10px_28px_rgba(0,0,0,.4)]"
          />
          <div className="min-w-0 flex-1">
            <p className="club-kicker club-kicker--light">Player profile</p>
            <h1 className="mt-2 truncate font-display text-[36px] leading-none text-[#f7f4e9] sm:text-[44px]">{displayName}</h1>
            <p className="mt-1.5 text-sm text-[#f7f4e9]/60">
              @{user.username} · Your mascot: <span className="font-bold text-[#c9f04b]">{selectedAvatar.name}</span>
            </p>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#f7f4e9]/70">
              Choose a mascot for your player card. It appears beside your name in lobbies, rosters, chat and tournament line-ups.
            </p>
          </div>
          <Link href="/" className="rounded-lg border border-white/20 px-3.5 py-2 text-xs font-bold text-[#f7f4e9]/80 transition hover:border-white/35 hover:bg-white/5">
            Back to arena
          </Link>
        </div>
      </section>

      {params.saved && (
        <div role="status" className="rounded-xl border border-[#c3d6a5] bg-[#e7f0d9] px-4 py-3 text-sm font-semibold text-[#2c5a1f]">
          Avatar saved — you&apos;ll see it across the arena.
        </div>
      )}
      {params.error && (
        <div role="alert" className="rounded-xl border border-[#e3bfb4] bg-[#f4ddd6] px-4 py-3 text-sm text-[#8c3520]">{String(params.error)}</div>
      )}

      <section aria-labelledby="avatar-picker-heading">
        <div className="club-rule mb-4 flex flex-wrap items-end justify-between gap-3 pt-5">
          <div>
            <p className="club-kicker">Pick your look</p>
            <h2 id="avatar-picker-heading" className="mt-2 font-display text-[30px] leading-none text-[#14171c] sm:text-[36px]">Choose a mascot</h2>
          </div>
          <span className="rounded-full border border-[#d6cfbe] bg-[#fffdf8] px-3 py-1.5 text-xs font-bold text-[#10382b]">{AVATARS.length} avatars · change anytime</span>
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
                  className={`group relative flex min-h-[180px] w-full flex-col items-center justify-center overflow-hidden rounded-xl border p-4 text-center transition duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10382b] focus-visible:ring-offset-2 focus-visible:ring-offset-[#f2efe6] ${
                    isSelected
                      ? "border-[#10382b] bg-[#e3ece6] shadow-[0_0_0_2px_rgba(16,56,43,0.12)]"
                      : "border-[#d6cfbe] bg-[#fffdf8] hover:border-[#b8b09c]"
                  }`}
                >
                  <span className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-white/70 to-transparent" />
                  <PlayerAvatar avatarKey={avatar.key} userId={Number(user.id)} label={avatar.name} size={84} className={`relative z-10 border-2 ${isSelected ? "border-[#10382b]" : "border-white group-hover:ring-2 group-hover:ring-[#d6cfbe]"}`} />
                  <span className="relative z-10 mt-3 font-display text-[19px] leading-none text-[#14171c]">{avatar.name}</span>
                  <span className="relative z-10 mt-1 text-[11px] text-[#8b887b]">{avatar.title}</span>
                  <span className={`relative z-10 mt-3 rounded-full px-3 py-1 text-[10px] font-bold ${isSelected ? "bg-[#10382b] text-[#c9f04b]" : "bg-[#e9e4d6] text-[#4c4b43] group-hover:bg-[#e3ece6]"}`}>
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
