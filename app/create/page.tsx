import Link from "next/link";
import { redirect } from "next/navigation";
import { all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { createTournamentAction } from "../actions";
import { GAME_LIST } from "@/lib/games";
import { GAMES_PAUSED_MESSAGE, gameAvailability, getSettings, gamesPaused } from "@/lib/settings";

export const dynamic = "force-dynamic";

const FIELD = "club-field";

export default async function CreatePage({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+host");
  const sp = await searchParams;
  const error = sp.error ? String(sp.error) : null;
  const settings = await getSettings();
  const paused = gamesPaused(settings);

  // Only games open on the player site (not coming soon, not globally paused) can host an event.
  const playable = new Set(
    GAME_LIST.filter((g) => gameAvailability(settings, g).playable).map((g) => g.slug)
  );
  const games = ((await all("SELECT * FROM games ORDER BY status='active' DESC, id ASC")) as any[]).filter((g) =>
    playable.has(String(g.slug))
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="club-enter club-rule pb-4 pt-5">
        <p className="club-kicker">New event</p>
        <h1 className="mt-2 font-display text-[40px] leading-none text-[#F5F7FA] sm:text-[50px]">
          Host a tournament
        </h1>
        <p className="mt-2 text-sm text-[#93A1B3]">
          Schedule a tournament event for players to enter. For instant 1v1 matches, use{" "}
          <Link href="/games" className="font-bold text-[#2EC5FF] underline decoration-white/25 underline-offset-4 hover:text-[#2EC5FF]">
            Games
          </Link>{" "}
          instead.
        </p>
        <p className="mt-2 text-xs font-semibold text-amber-200">
          Player-hosted events are reviewed by the NUZEK team before they open for registration.
        </p>
      </div>

      {error && (
        <div className="rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>
      )}

      {paused ? (
        <div role="status" className="rounded-[8px] border border-amber-300/35 bg-amber-300/10 px-4 py-3 text-sm font-semibold text-amber-100">
          {GAMES_PAUSED_MESSAGE}
        </div>
      ) : (
      <form action={createTournamentAction} className="club-card space-y-5 p-6">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Title</span>
          <input name="title" required placeholder="Friday Night Championship" className={FIELD} />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Game</span>
            <select
              name="game_id"
              required
              defaultValue={games.find((g) => g.status === "active")?.id ?? games[0]?.id}
              className={FIELD}
            >
              {games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                  {g.status !== "active" ? ` (${g.status.replace(/_/g, " ")})` : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Mode</span>
            <input name="mode" placeholder="Solo · Best of 1" className={FIELD} />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Format</span>
            <select name="format" defaultValue="solo" className={FIELD}>
              <option value="solo_practice">Solo practice (free)</option>
              <option value="solo">Solo</option>
              <option value="duo">Duo</option>
              <option value="squad">Squad</option>
            </select>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Team size</span>
            <input name="team_size" type="number" min={1} max={6} defaultValue={1} className={FIELD} />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Capacity</span>
            <input name="capacity" type="number" min={2} max={100} defaultValue={12} className={FIELD} />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Minimum players</span>
            <input name="min_players" type="number" min={2} max={100} defaultValue={12} className={FIELD} />
            <span className="mt-1 block text-xs text-[#93A1B3]">
              Paid events cannot start below this threshold.
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Entry fee (credits)</span>
            <input name="entry_fee" type="number" min={0} defaultValue={50} className={FIELD} />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Prize split</span>
            <select name="prize_preset" defaultValue="winner" className={FIELD}>
              <option value="winner">Winner takes all (100%)</option>
              <option value="top2">Top 2 — 70% / 30%</option>
              <option value="top3">Top 3 — 50% / 30% / 20%</option>
            </select>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Custom room code</span>
            <input name="room_code" placeholder="PM-4471" className={FIELD} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Room password</span>
            <input name="room_password" placeholder="arena26" className={FIELD} />
            <span className="mt-1 block text-xs text-[#93A1B3]">Revealed to players only when the field locks.</span>
          </label>
        </div>

        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-[#93A1B3]">Rules</span>
          <textarea
            name="rules"
            rows={3}
            placeholder="Winner takes all. Disputes reviewed by the host."
            className={FIELD}
          />
        </label>

        <button type="submit" className="club-matchpoint w-full px-5 py-3 text-sm">
          Publish tournament
        </button>
      </form>
      )}
    </div>
  );
}
