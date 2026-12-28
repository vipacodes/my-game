import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { all, get } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { isPlatformOwner } from "@/lib/owner";
import { adminFinalize, adminSettle, adminMarkPaid, adminSettleRoomAction, adminAdjustPointsAction, adminVendorCreditAction, adminVaultDepositAction, adminVaultReleaseAction, adminApproveTournamentAction, adminRejectTournamentAction, adminRestrictUserAction, adminDismissReportAction, adminDeleteUserAction, adminSaveAdAction, adminCreditReviewAction, adminSaveSettingsAction, adminSaveVendorAction, adminDeleteVendorAction } from "../actions";
import { CREDIT_REVIEW_REASON_LABELS } from "@/lib/creditReview";
import { listOpenRooms, roomPlayers } from "@/lib/gameRuntime";
import { getGlobalLeaderboard } from "@/lib/leaderboard";
import { GAME_LIST } from "@/lib/games";
import { GameIcon } from "@/components/GameIcon";
import { PlayerAvatar } from "@/components/PlayerAvatar";
import { QuizBankManager } from "@/components/admin/QuizBankManager";
import { SlidesManager } from "@/components/admin/SlidesManager";
import { SettingsPanel } from "@/components/admin/SettingsPanel";
import { VendorsPanel } from "@/components/admin/VendorsPanel";
import { VaultPanel } from "@/components/admin/VaultPanel";
import { AutoDismiss } from "@/components/admin/AutoDismiss";
import { AdminNav } from "@/components/admin/AdminNav";
import { getSettings } from "@/lib/settings";
import { getVendors } from "@/lib/vendors";
import { getVaultSummary, listVaultTransactions } from "@/lib/vault";
import { getSiteStats } from "@/lib/siteStats";
import { formatWhatsapp, whatsappChatHref } from "@/lib/contact";

export const dynamic = "force-dynamic";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ [k: string]: string | string[] | undefined }>;
}) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+as+the+platform+owner");
  if (!isPlatformOwner(user)) {
    const host = (await headers()).get("host")?.toLowerCase() ?? "";
    const adminHost = (process.env.NEXT_PUBLIC_ADMIN_HOST || "nuzek-platform-admin.vercel.app").toLowerCase();
    const playerUrl = process.env.NEXT_PUBLIC_PLAYER_URL || "https://nuzek-games.vercel.app";
    if (host === adminHost || host.startsWith("nuzek-platform-admin.")) redirect(`${playerUrl}/?error=admin+only`);
    redirect("/?error=admin+only");
  }
  const sp = await searchParams;
  const error = sp.error ? String(sp.error) : null;
  const saved = sp.saved ? String(sp.saved) : null;
  const rawView = typeof sp.view === "string" ? sp.view : "overview";
  const view = ["overview", "site", "money", "moderation", "matches", "rankings"].includes(rawView) ? rawView : "overview";

  const tournaments = (await all(
    `SELECT t.*, u.id AS host_id, u.avatar_key AS host_avatar_key, u.username AS host FROM tournaments t JOIN users u ON u.id=t.host_id
       WHERE t.state IN ('ready','in_progress','awaiting_results') ORDER BY t.id DESC`
  )) as any[];

  const finishedRooms = (await all(
    `SELECT r.*, u.username AS host, w.username AS winner, w.avatar_key AS winner_avatar_key, w.display_name AS winner_display_name
       FROM game_rooms r JOIN users u ON u.id=r.host_id
       LEFT JOIN users w ON w.id=r.winner_user_id
       WHERE r.state='finished' AND r.winner_user_id IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM ledger_entries l
           WHERE l.user_id=r.winner_user_id AND l.type='prize_pending' AND l.direction='credit'
             AND l.reference = CONCAT('room-prize-', r.id)
         )
         AND NOT EXISTS (
           SELECT 1 FROM ledger_entries s
           WHERE s.type='prize_matured' AND s.reference = CONCAT('room-settle-', r.id)
         )
         AND NOT EXISTS (
           SELECT 1 FROM credit_reviews cr
           WHERE cr.source_type='room' AND cr.source_id=r.id AND cr.status='in_review'
         )
       ORDER BY r.id DESC LIMIT 30`
  )) as any[];

  const payouts = (await all(
    `SELECT p.*, u.id AS user_id, u.avatar_key, u.display_name, u.username FROM payouts p JOIN users u ON u.id=p.user_id
       ORDER BY p.status ASC, p.id DESC LIMIT 40`
  )) as any[];

  const openRooms = await listOpenRooms({ state: "lobby", includeHidden: true });
  const seatedByRoom = new Map<number, number>();
  for (const r of openRooms) {
    seatedByRoom.set(Number(r.id), (await roomPlayers(Number(r.id))).length);
  }

  const pendingTournaments = (await all(
    `SELECT t.*, g.name AS game_name, u.username AS host FROM tournaments t
     JOIN games g ON g.id=t.game_id JOIN users u ON u.id=t.host_id
     WHERE t.state='pending_approval' ORDER BY t.id ASC`
  )) as any[];

  const openReports = (await all(
    `SELECT r.*, ru.username AS reporter_name, tu.username AS reported_name, tu.is_restricted AS reported_restricted
     FROM user_reports r JOIN users ru ON ru.id=r.reporter_id JOIN users tu ON tu.id=r.reported_id
     WHERE r.status='open' ORDER BY r.id ASC LIMIT 50`
  ).catch(() => [])) as any[];
  const managedUsers = (await all(
    `SELECT u.id, u.username, u.display_name, u.email, u.whatsapp, u.avatar_key, u.is_admin, u.is_restricted, u.created_at,
            (SELECT COUNT(*) FROM game_room_players p JOIN game_rooms rm ON rm.id=p.room_id WHERE p.user_id=u.id AND rm.state='finished' AND rm.is_practice=0) AS matches
     FROM users u WHERE u.username <> 'practice_bot' ORDER BY u.id DESC LIMIT 100`
  ).catch(() => [])) as any[];
  const siteStats = view === "overview" ? await getSiteStats() : null;
  const platformAd = (await get<any>("SELECT * FROM platform_ads ORDER BY id ASC LIMIT 1").catch(() => null)) as any;
  const settings = await getSettings();
  const vendors = await getVendors();
  const vaultSummary = view === "money" ? await getVaultSummary() : null;
  const vaultTransactions = view === "money" ? await listVaultTransactions(50) : [];

  const heldCredits = (await all(
    `SELECT cr.*, u.username, u.display_name FROM credit_reviews cr JOIN users u ON u.id=cr.user_id
      WHERE cr.status='in_review' ORDER BY cr.id ASC LIMIT 100`
  ).catch(() => [])) as any[];

  const topGlobal = (await getGlobalLeaderboard("all")).rows.slice(0, 15);
  let adjustments: any[] = [];
  try {
    adjustments = (await all(
      `SELECT a.*, u.username AS target_name, c.username AS creator_name
       FROM ranking_adjustments a
       JOIN users u ON u.id = a.user_id
       LEFT JOIN users c ON c.id = a.created_by
       ORDER BY a.id DESC LIMIT 20`
    )) as any[];
  } catch {
    adjustments = [];
  }

  const unpaidPayouts = payouts.filter((p) => p.status !== "paid").length;
  const attentionTotal = pendingTournaments.length + openReports.length + heldCredits.length + unpaidPayouts + finishedRooms.length;
  const categories = [
    {
      slug: "overview",
      href: "/admin",
      label: "Overview",
      blurb: "Status, queues and quick top-up",
      count: attentionTotal,
      children: [],
    },
    {
      slug: "site",
      href: "/admin/site",
      label: "Site & content",
      blurb: "Game pause, coming soon, text and slides",
      children: [
        { href: "/admin/site#site-settings", label: "Game availability & site settings" },
        { href: "/admin/site#advertisement", label: "Advertisement" },
        { href: "/admin/site#slides", label: "Homepage slides" },
      ],
    },
    {
      slug: "money",
      href: "/admin/money",
      label: "Money & vendors",
      blurb: "Vendors, vault, top-ups, held credits and payouts",
      count: heldCredits.length + unpaidPayouts,
      children: [
        { href: "/admin/money#vendors", label: "Credit vendors" },
        { href: "/admin/money#vault", label: "Credit vault" },
        { href: "/admin/money#credit-review", label: "Credits in review", count: heldCredits.length },
        { href: "/admin/money#topups", label: "Vendor top-ups" },
        { href: "/admin/money#payouts", label: "Payout queue", count: unpaidPayouts },
      ],
    },
    {
      slug: "moderation",
      href: "/admin/moderation",
      label: "Moderation",
      blurb: "Approvals, reports and users",
      count: pendingTournaments.length + openReports.length,
      children: [
        { href: "/admin/moderation#approvals", label: "Tournament approvals", count: pendingTournaments.length },
        { href: "/admin/moderation#reports", label: "Player reports", count: openReports.length },
        { href: "/admin/moderation#users", label: "Users" },
      ],
    },
    {
      slug: "matches",
      href: "/admin/matches",
      label: "Matches",
      blurb: "Settlement and live lobbies",
      count: finishedRooms.length + tournaments.length + openRooms.length,
      children: [
        { href: "/admin/matches#matches", label: "Finished matches", count: finishedRooms.length },
        { href: "/admin/matches#tournaments-settlement", label: "Tournaments", count: tournaments.length },
        ...(openRooms.length > 0 ? [{ href: "/admin/matches#lobbies", label: "Live lobbies", count: openRooms.length }] : []),
      ],
    },
    {
      slug: "rankings",
      href: "/admin/rankings",
      label: "Rankings & quiz",
      blurb: "Global rankings and question bank",
      children: [
        { href: "/admin/rankings#rankings", label: "Global rankings" },
        { href: "/admin/rankings#quiz-bank", label: "Quiz bank" },
      ],
    },
  ];
  const currentCategory = categories.find((c) => c.slug === view) ?? categories[0];
  const statCards = [
    { href: "/admin/moderation#approvals", label: "Awaiting approval", value: pendingTournaments.length },
    { href: "/admin/moderation#reports", label: "Open reports", value: openReports.length },
    { href: "/admin/money#credit-review", label: "Credits in review", value: heldCredits.length },
    { href: "/admin/money#payouts", label: "Payouts waiting", value: unpaidPayouts },
  ];

  return (
    <div className="mx-auto w-full max-w-[1040px] space-y-6">
      <div id="top" className="club-enter relative scroll-mt-40 overflow-hidden rounded-[14px] border border-[#2EC5FF]/25 bg-[linear-gradient(120deg,#0D1A28_0%,#0B0F14_62%)] p-5 sm:p-7">
        <span aria-hidden className="absolute inset-y-0 left-0 w-[4px] bg-[#2EC5FF]" />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[11px] font-black uppercase tracking-[0.22em] text-[#7FE3FF]">Operations · Owner only</p>
            <h1 className="mt-2 font-display text-[42px] font-extrabold italic leading-none text-[#F5F7FA] sm:text-[54px]">
              {view === "overview" ? "Platform control" : currentCategory.label}
            </h1>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#F5F7FA]/65">
              {view === "overview"
                ? "Run the player website from here: site text and numbers, vendors, credits, tournaments and moderation. Commission figures stay private and never appear on public pages."
                : `${currentCategory.blurb}. Commission figures stay private and never appear on public pages.`}
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-[10px] border border-white/10 bg-white/[0.04] px-3.5 py-2.5">
            <PlayerAvatar avatarKey={user.avatar_key} userId={Number(user.id)} label={`${String(user.display_name ?? "NUZEK Platform Admin")} avatar`} size={38} />
            <span className="min-w-0">
              <span className="block truncate text-sm font-extrabold text-[#F5F7FA]">{String(user.display_name ?? "NUZEK Platform Admin")}</span>
              <span className="block text-xs text-[#93A1B3]">@{String(user.username ?? "")} · controlling account</span>
            </span>
          </div>
        </div>
        {view === "overview" && (
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {statCards.map((s) => (
            <a
              key={s.href}
              href={s.href}
              className="group rounded-[10px] border border-white/10 bg-[#0B0F14]/70 px-4 py-3 transition-colors hover:border-[#2EC5FF]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]"
            >
              <span className="block font-display text-[28px] font-extrabold leading-none tabular-nums text-[#F5F7FA] group-hover:text-[#7FE3FF]">{s.value}</span>
              <span className="mt-1.5 block text-[11px] font-bold text-[#93A1B3]">{s.label}</span>
            </a>
          ))}
        </div>
        )}
      </div>

      {error && (
        <div className="rounded-[8px] border border-rose-400/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{error}</div>
      )}

      {saved && (
        <AutoDismiss ms={3000} clearKeys={["saved"]}>
        <div role="status" className="rounded-[8px] border border-[#2EC5FF]/40 bg-[#2EC5FF]/10 px-4 py-3 text-sm font-semibold text-[#2EC5FF]">
          Saved{saved === "adjustment" ? " — ranking adjustment recorded with audit trail." : saved === "settings" ? " — site settings updated." : saved === "vendor" ? " — vendor directory updated." : saved === "credits" ? " — credits sent to the player." : saved === "ad" ? " — advertisement updated." : saved === "review" ? " — credit review updated." : saved === "approved" || saved === "rejected" ? " — tournament updated." : saved === "settle" ? " — match settled and payout queued." : saved === "results" ? " — tournament results recorded." : saved === "payout" ? " — payout marked paid." : saved === "vault-deposit" ? " — credits stored in the vault." : saved === "vault-release" ? " — credits released to the vendor." : saved === "moderation" ? " — moderation action saved." : "."}
        </div>
        </AutoDismiss>
      )}

      <AdminNav categories={categories} currentLabel={currentCategory.label} currentHref={currentCategory.href} attention={attentionTotal} />

      <div className="min-w-0 space-y-6">
      {view === "overview" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="club-card p-5" aria-labelledby="overview-snapshot">
            <div className="club-rule mb-4 pb-3">
              <h2 id="overview-snapshot" className="font-display text-[22px] leading-none text-[#F5F7FA]">Platform at a glance</h2>
              <p className="mt-1 text-xs text-[#93A1B3]">
                Live totals from the player website. Online counts signed-in players active in the last 90 seconds; visits count real player-site page loads.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {[
                { href: "/admin/moderation#users", label: "Players registered", value: siteStats?.registeredPlayers ?? 0 },
                { href: "/admin/moderation#users", label: "Players online", value: siteStats?.onlinePlayers ?? 0 },
                { href: "/admin/moderation#users", label: "Total web visits", value: siteStats?.totalVisits ?? 0 },
                { href: "/admin/matches#lobbies", label: "Live rooms", value: openRooms.length },
                { href: "/admin/matches#tournaments-settlement", label: "Tournaments running", value: tournaments.length },
                { href: "/admin/money#vendors", label: "Vendor countries", value: vendors.length },
              ].map((s) => (
                <a key={s.label} href={s.href} className="group rounded-[10px] border border-white/10 bg-white/[0.03] px-4 py-3 transition-colors hover:border-[#2EC5FF]/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF]">
                  <span className="block font-display text-[26px] font-extrabold leading-none tabular-nums text-[#F5F7FA] group-hover:text-[#7FE3FF]">{Number(s.value).toLocaleString()}</span>
                  <span className="mt-1.5 block text-[11px] font-bold text-[#93A1B3]">{s.label}</span>
                </a>
              ))}
            </div>
          </section>

          <section className="club-card p-5" aria-labelledby="overview-new">
            <div className="club-rule mb-4 pb-3">
              <h2 id="overview-new" className="font-display text-[22px] leading-none text-[#F5F7FA]">Newest accounts</h2>
              <p className="mt-1 text-xs text-[#93A1B3]">The last five sign-ups on the player site.</p>
            </div>
            {managedUsers.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#93A1B3]">No accounts yet.</p>
            ) : (
              <ul className="divide-y divide-white/[0.06]">
                {managedUsers.slice(0, 5).map((u) => (
                  <li key={u.id} className="flex items-center gap-2.5 py-2.5">
                    <PlayerAvatar avatarKey={u.avatar_key} userId={Number(u.id)} label={`${u.display_name || u.username} avatar`} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-[#F5F7FA]">{u.display_name || `@${u.username}`}</span>
                      <span className="block truncate text-xs text-[#93A1B3]">@{u.username}</span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-[#93A1B3]">
                      {new Date(u.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <a href="/admin/moderation#users" className="mt-3 inline-flex text-xs font-bold text-[#7FE3FF] underline decoration-2 underline-offset-2 hover:opacity-80">
              Manage all users
            </a>
          </section>

        </div>
      )}

      {view === "site" && <SettingsPanel settings={settings} action={adminSaveSettingsAction} />}
      {view === "money" && <VendorsPanel vendors={vendors} saveAction={adminSaveVendorAction} deleteAction={adminDeleteVendorAction} />}
      {view === "money" && vaultSummary && (
        <VaultPanel
          summary={vaultSummary}
          transactions={vaultTransactions}
          vendors={vendors.map((v) => ({ id: v.id, name: v.name, country: v.country }))}
          depositAction={adminVaultDepositAction}
          releaseAction={adminVaultReleaseAction}
        />
      )}

      {view === "moderation" && (
      <>
      {/* Tournament verification queue */}
      <section id="approvals" className="club-card scroll-mt-40 overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Tournament approvals</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Player-hosted events stay hidden until you approve them here. Your own events open immediately.
          </p>
        </div>
        {pendingTournaments.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">Nothing awaiting verification.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {pendingTournaments.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-[220px] flex-1">
                  <p className="truncate text-sm font-bold text-[#F5F7FA]">{t.title}</p>
                  <p className="mt-0.5 text-xs tabular-nums text-[#93A1B3]">
                    {t.game_name} · hosted by @{t.host} · entry {t.entry_fee} cr · capacity {t.capacity} · starts{" "}
                    {t.starts_at ? new Date(t.starts_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short" }) : "TBC"}
                  </p>
                </div>
                <form action={adminApproveTournamentAction}>
                  <input type="hidden" name="tournament_id" value={t.id} />
                  <button className="club-matchpoint px-3.5 py-1.5 text-xs">Approve &amp; publish</button>
                </form>
                <form action={adminRejectTournamentAction}>
                  <input type="hidden" name="tournament_id" value={t.id} />
                  <button className="rounded-[8px] border border-rose-400/50 px-3.5 py-1.5 text-xs font-bold text-rose-300 transition-colors hover:bg-rose-500/10">
                    Reject
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
      </>
      )}

      {view === "moderation" && (
      <>
      {/* Moderation: reports */}
      <section id="reports" className="club-card scroll-mt-40 overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Player reports</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">Restrict stops hosting/joining/registering/chatting. Deletion wipes the account completely.</p>
        </div>
        {openReports.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">No open reports.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {openReports.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-[240px] flex-1">
                  <p className="text-sm font-bold text-[#F5F7FA]">
                    @{r.reported_name}
                    {Number(r.reported_restricted) === 1 && <span className="ml-2 rounded border border-rose-400/50 px-1.5 py-0.5 text-[10px] font-black text-rose-300">RESTRICTED</span>}
                  </p>
                  <p className="mt-0.5 text-xs text-[#93A1B3]">
                    by @{r.reporter_name} · {new Date(r.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                  </p>
                  <p className="mt-1 max-w-xl text-sm text-[#F5F7FA]/80">“{r.reason}”</p>
                </div>
                <form action={adminRestrictUserAction} className="flex gap-1.5">
                  <input type="hidden" name="user_id" value={r.reported_id} />
                  <input type="hidden" name="report_id" value={r.id} />
                  <input type="hidden" name="restrict" value={Number(r.reported_restricted) === 1 ? "0" : "1"} />
                  <button className="club-ghost px-3 py-1.5 text-xs">{Number(r.reported_restricted) === 1 ? "Lift restriction" : "Restrict user"}</button>
                </form>
                <form action={adminDeleteUserAction}>
                  <input type="hidden" name="user_id" value={r.reported_id} />
                  <input type="hidden" name="report_id" value={r.id} />
                  <button className="rounded-[8px] border border-rose-400/50 px-3 py-1.5 text-xs font-bold text-rose-300 transition-colors hover:bg-rose-500/10">Delete account</button>
                </form>
                <form action={adminDismissReportAction}>
                  <input type="hidden" name="report_id" value={r.id} />
                  <button className="club-ghost px-3 py-1.5 text-xs">Dismiss</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
      </>
      )}

      {view === "money" && (
      <>
      {/* Credits held for review — admin-only release/reject */}
      <section id="credit-review" className="club-card scroll-mt-40 overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Credits in review</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Flagged prize credits sit in the player&apos;s Pending balance. Only you can clear them: release sends them to their total balance, reject removes them. Clean credits never wait here.
          </p>
        </div>
        {heldCredits.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">Nothing held for review.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {heldCredits.map((r) => {
              let reasons: string[] = [];
              try {
                reasons = JSON.parse(String(r.reasons || "[]")) as string[];
              } catch {
                reasons = [];
              }
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                  <div className="min-w-[240px] flex-1">
                    <p className="text-sm font-bold text-[#F5F7FA]">
                      {Number(r.amount).toLocaleString()} cr → @{r.username}{" "}
                      <span className="rounded border border-white/20 bg-white/[0.05] px-1.5 py-0.5 font-data text-[10px] font-bold tabular-nums text-[#93A1B3]">NUZEK ID #{r.user_id}</span>
                    </p>
                    <p className="mt-0.5 text-xs text-[#93A1B3]">
                      {reasons.map((x) => CREDIT_REVIEW_REASON_LABELS[x] ?? x).join(" · ") || "Flagged by the safety rules"} ·{" "}
                      {r.source_type} #{r.source_id ?? "—"} · {new Date(r.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </p>
                  </div>
                  <form action={adminCreditReviewAction} className="flex gap-1.5">
                    <input type="hidden" name="review_id" value={r.id} />
                    <input type="hidden" name="decision" value="release" />
                    <button className="club-matchpoint px-3 py-1.5 text-xs">Release to balance</button>
                  </form>
                  <form action={adminCreditReviewAction} className="flex gap-1.5">
                    <input type="hidden" name="review_id" value={r.id} />
                    <input type="hidden" name="decision" value="reject" />
                    <button className="rounded-[8px] border border-rose-400/50 px-3 py-1.5 text-xs font-bold text-rose-300 transition-colors hover:bg-rose-500/10">Reject</button>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      </>
      )}

      {view === "moderation" && (
      <>
      {/* User management */}
      <section id="users" className="club-card scroll-mt-40 overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Users</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">Latest 100 accounts, with each player&apos;s email and WhatsApp number from sign-up (owner-only — tap the number to open a WhatsApp chat). Restricting blocks hosting, joining, tournament registration and chat.</p>
        </div>
        <ul className="divide-y divide-white/[0.06]">
          {managedUsers.map((u) => {
            const waHref = whatsappChatHref(u.whatsapp);
            const waLabel = formatWhatsapp(u.whatsapp);
            return (
            <li key={u.id} className="flex flex-wrap items-center gap-2.5 px-5 py-2.5 text-sm">
              <span className="min-w-[220px] flex-1">
                <span className="font-bold text-[#F5F7FA]">@{u.username}</span>{" "}
                <span className="rounded border border-white/20 bg-white/[0.05] px-1.5 py-0.5 font-data text-[10px] font-bold tabular-nums text-[#93A1B3]">ID #{u.id}</span>{" "}
                <span className="text-xs tabular-nums text-[#93A1B3]">
                  {u.display_name} · {Number(u.matches ?? 0)} matches{Number(u.is_admin) === 1 ? " · ADMIN" : ""}
                </span>
                {Number(u.is_restricted) === 1 && <span className="ml-2 rounded border border-rose-400/50 px-1.5 py-0.5 text-[10px] font-black text-rose-300">RESTRICTED</span>}
                <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                  {u.email ? (
                    <a href={`mailto:${u.email}`} className="font-semibold text-[#7FE3FF] underline decoration-2 underline-offset-2 transition-opacity hover:opacity-80">
                      {u.email}
                    </a>
                  ) : (
                    <span className="text-[#93A1B3]/60">No email on file</span>
                  )}
                  {waHref ? (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noreferrer"
                      title="Open WhatsApp chat"
                      className="font-semibold tabular-nums text-emerald-300 underline decoration-emerald-300/40 decoration-2 underline-offset-2 transition-opacity hover:opacity-80"
                    >
                      WhatsApp {waLabel}
                    </a>
                  ) : (
                    <span className="text-[#93A1B3]/60">No WhatsApp on file</span>
                  )}
                </span>
              </span>
              {Number(u.is_admin) !== 1 && (
                <>
                  <form action={adminRestrictUserAction}>
                    <input type="hidden" name="user_id" value={u.id} />
                    <input type="hidden" name="restrict" value={Number(u.is_restricted) === 1 ? "0" : "1"} />
                    <button className="club-ghost px-3 py-1.5 text-xs">{Number(u.is_restricted) === 1 ? "Unrestrict" : "Restrict"}</button>
                  </form>
                  <form action={adminDeleteUserAction}>
                    <input type="hidden" name="user_id" value={u.id} />
                    <button className="rounded-[8px] border border-rose-400/50 px-3 py-1.5 text-xs font-bold text-rose-300 transition-colors hover:bg-rose-500/10">Delete</button>
                  </form>
                </>
              )}
            </li>
            );
          })}
        </ul>
      </section>
      </>
      )}

      {view === "money" && (
      <>
      {/* Vendor top-ups */}
      <section id="topups" className="club-card scroll-mt-40 p-5">
        <div className="club-rule mb-4 pb-3">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Vendor top-ups</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Credit a player after a verified vendor purchase clears. The amount lands in their entry credits and shows
            as a Top-up row in their wallet history.
          </p>
        </div>
        <form action={adminVendorCreditAction} className="grid gap-3 sm:grid-cols-[1fr_150px_1fr_auto]">
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Player username</span>
            <input required name="username" className="club-field" placeholder="exact username" autoComplete="off" autoCapitalize="off" maxLength={20} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Credits</span>
            <input required name="amount" type="number" min={1} max={1_000_000} step={1} className="club-field" placeholder="1000" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Vendor / reference</span>
            <input name="note" className="club-field" placeholder="e.g. James · WhatsApp ref" maxLength={140} />
          </label>
          <div className="flex items-end">
            <button type="submit" className="club-matchpoint min-h-11 w-full px-4 text-sm sm:w-auto">
              Send credits
            </button>
          </div>
        </form>
      </section>
      </>
      )}

      {view === "site" && (
      <>
      {/* Homepage advertisement slot */}
      <section id="advertisement" className="club-card scroll-mt-40 p-5">
        <div className="club-rule mb-4 pb-3">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Homepage advertisement</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">Paid slot shown above the slideshow. Leave inactive to show the house placeholder.</p>
        </div>
        <form action={adminSaveAdAction} className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Advertiser / headline</span>
            <input name="title" defaultValue={platformAd?.title ?? ""} className="club-field" placeholder="e.g. Turbo Energy Drink" maxLength={120} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Button label</span>
            <input name="cta_label" defaultValue={platformAd?.cta_label ?? ""} className="club-field" placeholder="Visit sponsor" maxLength={60} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Line</span>
            <input name="body" defaultValue={platformAd?.body ?? ""} className="club-field" placeholder="Short advert copy" maxLength={280} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Button link</span>
            <input name="cta_href" defaultValue={platformAd?.cta_href ?? ""} className="club-field" placeholder="/tournaments or https://…" maxLength={400} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">Image URL (optional)</span>
            <input name="image_url" defaultValue={String(platformAd?.image_url ?? "").startsWith("data:") ? "" : (platformAd?.image_url ?? "")} className="club-field" placeholder="/games/wordfrenzy.jpg" maxLength={400} />
          </label>
          <label className="block sm:col-span-2">
            <span className="mb-1 block text-xs font-bold text-[#93A1B3]">…or upload advertisement media (image, up to 1.5 MB)</span>
            <input type="file" name="image_file" accept="image/*" className="club-field file:mr-3 file:rounded-md file:border-0 file:bg-[#2EC5FF] file:px-3 file:py-1.5 file:text-xs file:font-black file:text-[#0B0F14]" />
            <span className="mt-1 block text-[11px] text-[#93A1B3]">An uploaded file replaces the URL above. Leave both empty for a text-only advert.</span>
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold text-[#F5F7FA]/80 sm:col-span-2">
            <input type="checkbox" name="is_active" value="1" defaultChecked={Number(platformAd?.is_active ?? 0) === 1} className="h-4 w-4 accent-[#2EC5FF]" />
            Show advertisement on homepage
          </label>
          <button type="submit" className="club-solid w-fit px-4 py-2 text-sm">Save advertisement</button>
        </form>
      </section>
      </>
      )}

      {view === "matches" && (
      <>
      {/* Game room settlement */}
      <section id="matches" className="club-card scroll-mt-40 overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Finished matches</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Settle moves the winner&apos;s Pending Credits into Prize Coins and queues the payout.
          </p>
        </div>
        {finishedRooms.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">No finished matches awaiting settlement.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {finishedRooms.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-[#2EC5FF]">
                  <GameIcon slug={r.game} className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[#F5F7FA]">{r.title}</p>
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#93A1B3]">
                    <span>Room #{r.id} · entry {r.entry_fee} · winner:</span>
                    {r.winner ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[#2EC5FF]">
                        <PlayerAvatar avatarKey={r.winner_avatar_key} userId={r.winner_user_id} label={`${r.winner_display_name || r.winner} avatar`} size={23} />
                        {r.winner_display_name || `@${r.winner}`}
                      </span>
                    ) : (
                      <span className="font-semibold text-[#93A1B3]">draw — entries refunded</span>
                    )}
                  </p>
                </div>
                {r.winner_user_id && (
                  <form action={adminSettleRoomAction}>
                    <input type="hidden" name="room_id" value={r.id} />
                    <button className="club-solid px-3.5 py-1.5 text-xs">
                      Settle prize
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      </>
      )}

      {view === "matches" && (
      <>
      {/* Tournament settlement */}
      <section id="tournaments-settlement" className="club-card scroll-mt-40 overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Tournaments</h2>
        </div>
        {tournaments.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">Nothing awaiting settlement.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {tournaments.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[#F5F7FA]">{t.title}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-[#93A1B3]">
                    <span>#{t.id} · {t.state} ·</span>
                    <span className="inline-flex items-center gap-1.5">
                      <PlayerAvatar avatarKey={t.host_avatar_key} userId={Number(t.host_id)} label={`Host ${t.host} avatar`} size={22} />
                      host @{t.host}
                    </span>
                  </div>
                </div>
                {["ready", "in_progress"].includes(t.state) && (
                  <form action={adminFinalize}>
                    <input type="hidden" name="tournament_id" value={t.id} />
                    <button className="club-ghost px-3.5 py-1.5 text-xs">
                      Record results
                    </button>
                  </form>
                )}
                {t.state === "awaiting_results" && (
                  <form action={adminSettle}>
                    <input type="hidden" name="tournament_id" value={t.id} />
                    <button className="club-solid px-3.5 py-1.5 text-xs">
                      Settle
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      </>
      )}

      {view === "money" && (
      <>
      {/* Payout queue */}
      <section id="payouts" className="club-card scroll-mt-40 overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Payout queue</h2>
        </div>
        {payouts.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">Queue is empty.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-5 py-3.5">
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <PlayerAvatar avatarKey={p.avatar_key} userId={Number(p.user_id)} label={`${p.display_name || p.username} avatar`} size={34} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[#F5F7FA]">{p.display_name || `@${p.username}`}</p>
                    <p className="text-xs text-[#93A1B3]">
                      {p.amount_credits} credits · {p.status.replace(/_/g, " ")}
                    </p>
                  </div>
                </div>
                {p.status !== "paid" && (
                  <form action={adminMarkPaid}>
                    <input type="hidden" name="payout_id" value={p.id} />
                    <button className="club-ghost px-3.5 py-1.5 text-xs">
                      Mark paid
                    </button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      </>
      )}

      {view === "matches" && openRooms.length > 0 && (
        <section id="lobbies" className="club-card scroll-mt-40 p-5">
          <h2 className="mb-3 font-display text-[22px] leading-none text-[#F5F7FA]">
            Live lobbies ({openRooms.length})
          </h2>
          <ul className="space-y-1 text-xs text-[#93A1B3]">
            {openRooms.map((r) => (
              <li key={r.id}>
                #{r.id} · {r.title} · {seatedByRoom.get(Number(r.id)) ?? 0}/{r.max_players} seated · entry {r.entry_fee}
              </li>
            ))}
          </ul>
        </section>
      )}

      {view === "site" && (
      <>
      {/* Homepage promo slides */}
      <section id="slides" className="club-card scroll-mt-40 p-5">
        <div className="club-rule mb-4 pb-3">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Homepage slides</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Promotional carousel shown at the top of the homepage. Real announcements only — no invented prizes.
          </p>
        </div>
        <SlidesManager />
      </section>
      </>
      )}

      {view === "rankings" && (
      <>
      {/* Leaderboard inspection + audited adjustments */}
      <section id="rankings" className="club-card scroll-mt-40 overflow-hidden">
        <div className="club-rule px-5 py-4">
          <h2 className="font-display text-[22px] leading-none text-[#F5F7FA]">Global rankings (live)</h2>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Verified points from finished matches. Corrections below are stored with author and reason — nothing is changed silently.
          </p>
        </div>
        {topGlobal.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-[#93A1B3]">No verified ranked players yet.</p>
        ) : (
          <ul className="divide-y divide-white/[0.06]">
            {topGlobal.map((r, i) => (
              <li key={r.userId} className="flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm">
                <span className="w-7 shrink-0 font-data text-base font-black tabular-nums text-[#93A1B3]">{i + 1}</span>
                <PlayerAvatar avatarKey={r.avatarKey} userId={r.userId} label={`${r.name} avatar`} size={30} />
                <span className="min-w-[140px] flex-1">
                  <span className="block truncate font-bold text-[#F5F7FA]">{r.name}</span>
                  <span className="block text-xs tabular-nums text-[#93A1B3]">@{r.username}</span>
                </span>
                <span className="tabular-nums text-[#93A1B3]">{r.points.toLocaleString()} pts</span>
                <span className="tabular-nums text-[#93A1B3]">Lv {r.level}</span>
                <span className="tabular-nums text-[#93A1B3]">{r.wins}W/{r.matches}M</span>
                <span className="tabular-nums text-[#93A1B3]">{r.hours.toFixed(1)}h</span>
              </li>
            ))}
          </ul>
        )}

        <div className="border-t border-white/10 px-5 py-4">
          <h3 className="text-sm font-bold text-[#F5F7FA]">Record a points adjustment</h3>
          <p className="mt-1 text-xs text-[#93A1B3]">
            Use only to correct verified data errors. Every adjustment is public in this audit list with its reason.
          </p>
          <form action={adminAdjustPointsAction} className="mt-3 grid gap-2 sm:grid-cols-[1fr_180px_140px_1fr_auto]">
            <input required name="username" placeholder="Player username (no @)" className="club-field" autoComplete="off" />
            <select name="game" className="club-field" defaultValue="">
              <option value="">Global only</option>
              {GAME_LIST.map((g) => (
                <option key={g.slug} value={g.slug}>{g.name}</option>
              ))}
            </select>
            <input required name="points_delta" type="number" step="1" placeholder="± points" className="club-field" />
            <input required name="reason" placeholder="Reason (required, audited)" className="club-field" maxLength={280} />
            <button type="submit" className="club-solid px-4 py-2 text-sm">Record</button>
          </form>

          {adjustments.length > 0 && (
            <ul className="mt-4 space-y-1.5 text-xs text-[#93A1B3]">
              {adjustments.map((a) => (
                <li key={a.id} className="rounded-lg border border-[#e7e1d3] bg-[#121821] px-3 py-2">
                  <span className={`font-data font-black tabular-nums ${Number(a.points_delta) >= 0 ? "text-[#2EC5FF]" : "text-rose-300"}`}>
                    {Number(a.points_delta) >= 0 ? "+" : ""}{Number(a.points_delta).toLocaleString()} pts
                  </span>{" "}
                  @{a.target_name} · {a.game ?? "Global"} — “{a.reason}” · by @{a.creator_name ?? "admin"} ·{" "}
                  {new Date(a.created_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
      </>
      )}

      {view === "rankings" && (
      <div id="quiz-bank" className="scroll-mt-40">
        <QuizBankManager />
      </div>
      )}
      </div>
    </div>
  );
}
