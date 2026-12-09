import Link from "next/link";
import { redirect } from "next/navigation";
import { all, run } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { avatarKeyForUser } from "@/lib/avatars";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { MessagesLive } from "@/components/MessagesLive";

export const dynamic = "force-dynamic";

/** Direct-message inbox. Text only; messages auto-delete after 3 days. */
export default async function MessagesPage() {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+see+your+messages");
  const userId = Number(user.id);

  await run("DELETE FROM messages WHERE created_at < now() - interval '3 days'").catch(() => {});

  const rows = (await all(
    `SELECT id, sender_id, receiver_id, body, is_read, created_at FROM messages
      WHERE sender_id=$1 OR receiver_id=$1 ORDER BY id DESC LIMIT 300`,
    [userId]
  )) as any[];

  const byOther = new Map<number, { lastBody: string; lastAt: string; unread: number }>();
  for (const m of rows) {
    const otherId = Number(m.sender_id) === userId ? Number(m.receiver_id) : Number(m.sender_id);
    const prev = byOther.get(otherId);
    if (!prev) {
      byOther.set(otherId, {
        lastBody: String(m.body),
        lastAt: String(m.created_at),
        unread: Number(m.receiver_id) === userId && Number(m.is_read) === 0 ? 1 : 0,
      });
    } else if (Number(m.receiver_id) === userId && Number(m.is_read) === 0) {
      prev.unread += 1;
    }
  }

  const others = [...byOther.entries()].map(([id, v]) => ({ id, ...v }));
  const people = others.length
    ? ((await all(`SELECT id, username, display_name, avatar_key FROM users WHERE id = ANY($1::bigint[])`, [
        others.map((o) => o.id),
      ])) as any[])
    : [];
  const personById = new Map(people.map((p) => [Number(p.id), p]));
  others.sort((a, b) => new Date(b.lastAt).getTime() - new Date(a.lastAt).getTime());

  return (
    <div className="w-full space-y-4">
      <MessagesLive />
      <header>
        <p className="club-kicker club-kicker--light">Direct messages</p>
        <h1 className="mt-2 font-display text-[36px] font-extrabold italic uppercase leading-none text-[#F5F7FA] sm:text-[44px]">Messages</h1>
        <p className="mt-2 text-sm text-[#93A1B3]">Text chat with other NUZEK players. Messages auto-delete after 3 days.</p>
      </header>

      {others.length === 0 ? (
        <div className="nz-card px-5 py-10 text-center">
          <p className="font-display text-[22px] font-bold italic uppercase text-[#F5F7FA]">No conversations yet</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-[#93A1B3]">
            Open a player profile and tap <span className="font-bold text-[#F5F7FA]">Message</span> to start chatting.
          </p>
          <Link href="/leaderboard" className="club-matchpoint mt-4 inline-flex min-h-11 px-5 text-sm uppercase">Find players</Link>
        </div>
      ) : (
        <ul className="nz-card divide-y divide-white/[0.06] overflow-hidden">
          {others.map((c) => {
            const person: any = personById.get(c.id);
            if (!person) return null;
            const uname = String(person.username);
            return (
              <li key={c.id}>
                <Link href={`/messages/${encodeURIComponent(uname)}`} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-white/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2EC5FF]">
                  <PlayerAvatar avatarKey={avatarKeyForUser(person.avatar_key, c.id)} userId={c.id} label={`${person.display_name || uname} avatar`} size={44} className="shrink-0 border border-white/15" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate text-sm font-bold text-[#F5F7FA]">{String(person.display_name || uname)}</span>
                      <span className="shrink-0 text-[11px] tabular-nums text-[#93A1B3]">
                        {new Date(c.lastAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}
                      </span>
                    </span>
                    <span className="mt-0.5 flex items-center gap-2">
                      <span className={`min-w-0 flex-1 truncate text-sm ${c.unread > 0 ? "font-semibold text-[#F5F7FA]" : "text-[#93A1B3]"}`}>{c.lastBody}</span>
                      {c.unread > 0 && (
                        <span className="shrink-0 rounded-full bg-[#2EC5FF] px-1.5 py-0.5 font-data text-[10px] font-black tabular-nums text-[#0B0F14]">{c.unread}</span>
                      )}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
