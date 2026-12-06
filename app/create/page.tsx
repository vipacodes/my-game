import Link from "next/link";
import { redirect } from "next/navigation";
import { all } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { createTournamentAction } from "../actions";
import { GAME_LIST } from "@/lib/games";

export const dynamic = "force-dynamic";

const FIELD =
  "w-full rounded-xl border border-slate-200 bg-[#F7F7F8] px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 outline-none transition-colors focus:border-[#4B3BA8] focus:bg-white";

export default async function CreatePage({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+host");
  const sp = await searchParams;
  const error = sp.error ? String(sp.error) : null;

  // Only games that are playable in code can host a bracket (catalogue placeholders can't).
  const playable = new Set(GAME_LIST.filter((g) => !g.unavailable).map((g) => g.slug));
  const games = ((await all("SELECT * FROM games ORDER BY status='active' DESC, id ASC")) as any[]).filter((g) =>
    playable.has(String(g.slug))
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          Host a tournament
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Schedule a bracket event for players to enter. For instant 1v1 matches, use{" "}
          <Link href="/games" className="font-bold text-[#4B3BA8] underline underline-offset-2 hover:text-[#35297D]">
            Games
          </Link>{" "}
          instead.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <form action={createTournamentAction} className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-2xs">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-slate-700">Title</span>
          <input name="title" required placeholder="Friday Night Championship" className={FIELD} />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Game</span>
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
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Mode</span>
            <input name="mode" placeholder="Solo · Best of 1" className={FIELD} />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Format</span>
            <select name="format" defaultValue="solo" className={FIELD}>
              <option value="solo_practice">Solo practice (free)</option>
              <option value="solo">Solo</option>
              <option value="duo">Duo</option>
              <option value="squad">Squad</option>
            </select>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Team size</span>
            <input name="team_size" type="number" min={1} max={6} defaultValue={1} className={FIELD} />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Capacity</span>
            <input name="capacity" type="number" min={2} max={100} defaultValue={12} className={FIELD} />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Minimum players</span>
            <input name="min_players" type="number" min={2} max={100} defaultValue={12} className={FIELD} />
            <span className="mt-1 block text-xs text-slate-500">
              Paid events cannot start below this threshold.
            </span>
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Entry fee (credits)</span>
            <input name="entry_fee" type="number" min={0} defaultValue={50} className={FIELD} />
          </label>

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Prize split</span>
            <select name="prize_preset" defaultValue="winner" className={FIELD}>
              <option value="winner">Winner takes all (100%)</option>
              <option value="top2">Top 2 — 70% / 30%</option>
              <option value="top3">Top 3 — 50% / 30% / 20%</option>
            </select>
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Custom room code</span>
            <input name="room_code" placeholder="PM-4471" className={FIELD} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-slate-700">Room password</span>
            <input name="room_password" placeholder="arena26" className={FIELD} />
            <span className="mt-1 block text-xs text-slate-500">Revealed to players only when the field locks.</span>
          </label>
        </div>

        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-slate-700">Rules</span>
          <textarea
            name="rules"
            rows={3}
            placeholder="Winner takes all. Disputes reviewed by the host."
            className={FIELD}
          />
        </label>

        <button
          type="submit"
          className="w-full cursor-pointer rounded-xl bg-[#4B3BA8] px-5 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#3B2E8C]"
        >
          Publish tournament
        </button>
      </form>
    </div>
  );
}
