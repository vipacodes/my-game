import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { all, get, run } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { avatarKeyForUser } from "@/lib/avatars";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { MessagesLive } from "@/components/MessagesLive";
import { CopyUsername } from "@/components/CopyUsername";
import { sendMessageAction } from "@/app/actions";

export const dynamic = "force-dynamic";

/** 1-to-1 text conversation. Messages auto-delete after 3 days. */
export default async function ThreadPage({
  params,
  searchParams,
}: {
  params: Promise<{ username: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { username } = await params;
  const sp = await searchParams;
  const viewer = await currentUser();
  if (!viewer) redirect("/login?error=Sign+in+to+message+players");

  const target = await get<any>(
    "SELECT id, username, display_name, avatar_key FROM users WHERE username=$1",
    [decodeURIComponent(username)]
  );
  if (!target || String(target.username).startsWith("guest_")) notFound();
  if (Number(target.id) === Number(viewer.id)) redirect("/messages");

  const viewerId = Number(viewer.id);
  const targetId = Number(target.id);
  const back = `/messages/${encodeURIComponent(String(target.username))}`;

  await run("DELETE FROM messages WHERE created_at < now() - interval '3 days'").catch(() => {});
  await run("UPDATE messages SET is_read=1 WHERE receiver_id=$1 AND sender_id=$2 AND is_read=0", [
    viewerId,
    targetId,
  ]).catch(() => {});

  const msgs = (await all(
    `SELECT * FROM messages
      WHERE (sender_id=$1 AND receiver_id=$2) OR (sender_id=$2 AND receiver_id=$1)
      ORDER BY id ASC LIMIT 200`,
    [viewerId, targetId]
  )) as any[];

  const targetName = String(target.display_name || target.username);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <MessagesLive />
      <header className="nz-card flex items-center gap-3 px-4 py-3">
        <Link href="/messages" className="nz-ghost min-h-9 shrink-0 px-2.5 text-xs" aria-label="Back to all conversations">←</Link>
        <PlayerAvatar avatarKey={avatarKeyForUser(target.avatar_key, targetId)} userId={targetId} label={`${targetName} avatar`} size={44} className="shrink-0 border border-white/15" />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-[20px] font-bold italic uppercase leading-none text-[#F5F7FA]">{targetName}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#93A1B3]">
            <CopyUsername username={String(target.username)} textClassName="text-[11px]" iconSize={11} label="player username" />
            <span aria-hidden>·</span>
            <span>text only · auto-deletes in 3 days</span>
          </span>
        </span>
        <Link href={`/players/${encodeURIComponent(String(target.username))}`} className="nz-ghost min-h-9 shrink-0 px-3 text-xs">Profile</Link>
      </header>

      {typeof sp.error === "string" && (
        <div role="alert" className="rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{String(sp.error)}</div>
      )}

      <section aria-label="Conversation" className="nz-card flex min-h-[320px] flex-col gap-2 p-4">
        {msgs.length === 0 ? (
          <p className="m-auto max-w-sm text-center text-sm text-[#93A1B3]">
            No messages yet. Say hello to {targetName} — remember, messages disappear after 3 days.
          </p>
        ) : (
          msgs.map((m) => {
            const mine = Number(m.sender_id) === viewerId;
            return (
              <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[82%] rounded-[10px] px-3.5 py-2.5 ${
                    mine ? "rounded-br-[4px] bg-[#2EC5FF] text-[#0B0F14]" : "rounded-bl-[4px] border border-white/10 bg-white/[0.06] text-[#F5F7FA]"
                  }`}
                >
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{String(m.body)}</p>
                  <p className={`mt-1 text-right text-[10px] tabular-nums ${mine ? "text-[#0B0F14]/60" : "text-[#93A1B3]"}`}>
                    {new Date(m.created_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </p>
                </div>
              </div>
            );
          })
        )}
      </section>

      <form action={sendMessageAction} className="flex gap-2">
        <input type="hidden" name="receiver_id" value={targetId} />
        <input type="hidden" name="back" value={back} />
        <input
          required
          name="body"
          maxLength={500}
          placeholder={`Message ${targetName}…`}
          aria-label={`Message ${targetName}`}
          autoComplete="off"
          className="club-field min-h-12 flex-1"
        />
        <button type="submit" className="club-matchpoint min-h-12 shrink-0 px-5 text-sm uppercase">Send</button>
      </form>
      <p className="text-center text-[11px] text-[#93A1B3]">Text only · messages auto-delete after 3 days · be respectful — reports go to admins</p>
    </div>
  );
}
