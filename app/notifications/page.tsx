import Link from "next/link";
import { redirect } from "next/navigation";
import { all, run } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { clearNotificationsAction } from "@/app/actions";

export const dynamic = "force-dynamic";

/** Notifications inbox — notifications only, nothing else on the page. Opening it marks all as read. */
export default async function NotificationsPage() {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+see+notifications");

  // Read notifications auto-clear after 7 days (unread ones stay until opened).
  await run(
    "DELETE FROM notifications WHERE user_id=$1 AND is_read=1 AND created_at < now() - interval '7 days'",
    [Number(user.id)]
  ).catch(() => {});

  const notifs = (await all(
    "SELECT * FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 60",
    [Number(user.id)]
  )) as any[];
  const unread = notifs.filter((n) => Number(n.is_read) === 0).length;
  if (unread > 0) {
    await run("UPDATE notifications SET is_read=1 WHERE user_id=$1 AND is_read=0", [Number(user.id)]).catch(() => {});
  }

  return (
    <div className="w-full space-y-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="club-kicker club-kicker--light">Your inbox</p>
          <h1 className="mt-2 font-display text-[36px] font-extrabold italic uppercase leading-none text-[#F5F7FA] sm:text-[44px]">
            Notifications
          </h1>
        </div>
        <span className="flex items-center gap-2">
          <span className="rounded-[8px] border border-white/15 bg-[#18212C] px-3 py-1.5 text-xs font-bold tabular-nums text-[#93A1B3]">
            {unread} unread · {notifs.length} total
          </span>
          {notifs.length > 0 && (
            <form action={clearNotificationsAction}>
              <button type="submit" className="min-h-9 rounded-[8px] border border-rose-400/50 bg-rose-500/10 px-3 text-xs font-bold text-rose-200 transition-all hover:bg-rose-500/20 active:translate-y-px">
                Clear all
              </button>
            </form>
          )}
        </span>
      </header>
      <p className="text-xs text-[#93A1B3]">Read notifications auto-clear after 7 days. Clearing here only deletes notifications — your transactions in Wallet are permanent records and can never be deleted.</p>

      {notifs.length === 0 ? (
        <div className="nz-card px-5 py-12 text-center">
          <p className="font-display text-[24px] font-bold italic uppercase text-[#F5F7FA]">All quiet</p>
          <p className="mx-auto mt-2 max-w-sm text-sm text-[#93A1B3]">
            Match results, credit movements and moderation decisions will appear here.
          </p>
          <Link href="/games" className="club-matchpoint mt-4 inline-flex min-h-11 px-5 text-sm uppercase">
            Find a match
          </Link>
        </div>
      ) : (
        <ul className="nz-card divide-y divide-white/[0.06] overflow-hidden">
          {notifs.map((n) => {
            const isUnread = Number(n.is_read) === 0;
            return (
              <li key={n.id} className={`flex items-start gap-3 px-4 py-3.5 sm:px-5 ${isUnread ? "bg-[#2EC5FF]/[0.05]" : ""}`}>
                <span
                  aria-hidden
                  className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${isUnread ? "bg-[#2EC5FF]" : "bg-white/20"}`}
                />
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm leading-relaxed ${isUnread ? "font-semibold text-[#F5F7FA]" : "text-[#F5F7FA]/75"}`}>
                    {String(n.body)}
                  </span>
                  <span className="mt-0.5 block text-[11px] tabular-nums text-[#93A1B3]">
                    {new Date(n.created_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                    {isUnread ? " · new" : ""}
                  </span>
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
