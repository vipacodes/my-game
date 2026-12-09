"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { all, get, run, hashPassword, verifyPassword } from "@/lib/db";
import { currentUser, setSession, clearSession } from "@/lib/session";
import * as engine from "@/lib/engine";
import { isAvatarKey } from "@/lib/avatars";

/** Next's redirect() throws - never let a catch block swallow it. */
function isRedirect(e: any): boolean {
  return typeof e?.digest === "string" && e.digest.startsWith("NEXT_REDIRECT");
}

export async function login(formData: FormData) {
  const username = String(formData.get("username") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const u = await get<any>("SELECT * FROM users WHERE username=$1", [username]);
  if (!u || !verifyPassword(password, u.password_hash)) redirect("/login?error=Invalid+credentials");
  await setSession(Number(u.id));
  redirect("/");
}

export async function quickLogin(formData: FormData) {
  const username = String(formData.get("username") || "");
  const u = await get<any>("SELECT * FROM users WHERE username=$1", [username]);
  if (!u) redirect("/login?error=Unknown+demo+user");
  await setSession(Number(u.id));
  redirect("/");
}

export async function registerUser(formData: FormData) {
  const username = String(formData.get("username") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  if (!/^[a-z0-9_]{3,20}$/.test(username)) redirect("/login?error=Username+must+be+3-20+letters%2C+numbers+or+underscores");
  if (password.length < 6) redirect("/login?error=Password+must+be+at+least+6+characters");
  if (await get("SELECT 1 FROM users WHERE username=$1", [username])) redirect("/login?error=Username+already+taken");
  const r = await run(
    "INSERT INTO users (username, email, password_hash, display_name) VALUES ($1,$2,$3,$4) RETURNING id",
    [username, `${username}@demo.local`, hashPassword(password), username]
  );
  const id = r.id as number;
  await run("INSERT INTO wallets (user_id, entry_credits) VALUES ($1, 500)", [id]);
  await run(
    `INSERT INTO ledger_entries (user_id, account, type, amount, direction, reference, note, balance_before, balance_after)
     VALUES ($1,'entry_credits','purchase',500,'credit','signup','Welcome - 500 virtual credits',0,500)`,
    [id]
  );
  await engine.notify(id, "welcome", "Welcome! You received 500 virtual credits. Good luck out there.");
  await setSession(id);
  redirect("/");
}

export async function logout() {
  await clearSession();
  redirect("/");
}

export async function setAvatarAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+choose+an+avatar");
  const avatarKey = String(formData.get("avatar_key") ?? "");
  if (!isAvatarKey(avatarKey)) {
    redirect(`/profile?error=${encodeURIComponent("Choose one of the available mascots.")}`);
  }
  await run("UPDATE users SET avatar_key=$1 WHERE id=$2", [avatarKey, Number(user.id)]);
  revalidatePath("/", "layout");
  redirect("/profile?saved=1");
}

export async function createTournamentAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+host");
  const preset = String(formData.get("prize_preset") || "winner");
  let structure: { place: number; pct: number }[];
  if (preset === "winner") structure = [{ place: 1, pct: 100 }];
  else if (preset === "top2") structure = [{ place: 1, pct: 70 }, { place: 2, pct: 30 }];
  else if (preset === "top3") structure = [{ place: 1, pct: 50 }, { place: 2, pct: 30 }, { place: 3, pct: 20 }];
  else {
    const p = (n: string) => Number(formData.get(n) || 0);
    structure = [
      { place: 1, pct: p("p1") },
      { place: 2, pct: p("p2") },
      { place: 3, pct: p("p3") },
    ].filter((x) => x.pct > 0);
    if (structure.length === 0) structure = [{ place: 1, pct: 100 }];
  }
  const entryFee = Number(formData.get("entry_fee") || 0);
  // Verification gate: player-hosted tournaments stay invisible
  // ('pending_approval') until the platform owner approves them in admin.
  // The owner's own events open for registration immediately.
  const isPlatformOwner = Number(user.is_admin) === 1;
  const tournamentState = isPlatformOwner ? "registration_open" : "pending_approval";
  let tid: number;
  try {
    tid = await engine.createTournament({
      state: tournamentState,
      host_id: Number(user.id),
      game_id: Number(formData.get("game_id")),
      title: String(formData.get("title") || "").trim() || "Untitled Tournament",
      mode: String(formData.get("mode") || ""),
      format: String(formData.get("format") || "squad"),
      team_size: Number(formData.get("team_size") || 1),
      capacity: Number(formData.get("capacity") || 10),
      min_players: Number(formData.get("min_players") || 2),
      entry_fee: entryFee,
      prize_structure: entryFee === 0 ? [] : structure,
      rules: String(formData.get("rules") || ""),
      region: String(formData.get("region") || "NG"),
      starts_at: new Date(String(formData.get("starts_at") || Date.now())).toISOString(),
      reg_deadline: new Date(String(formData.get("reg_deadline") || Date.now())).toISOString(),
      room_code: String(formData.get("room_code") || ""),
      room_password: String(formData.get("room_password") || ""),
    });
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/create?error=${encodeURIComponent(e.message || "Could not create tournament")}`);
    return;
  }
  if (!isPlatformOwner) {
    await engine.notify(Number(user.id), "tournament_pending", "Your tournament was submitted and is awaiting platform verification before it opens for registration.");
    const admins = (await all("SELECT id FROM users WHERE is_admin=1")) as any[];
    for (const a of admins) {
      await engine.notify(Number(a.id), "tournament_review", `A new player-hosted tournament "${String(formData.get("title") || "Untitled Tournament").trim() || "Untitled Tournament"}" is awaiting your approval in Admin.`);
    }
    revalidatePath("/tournaments");
    redirect(`/tournaments/${tid}?pending=1`);
  }
  revalidatePath("/tournaments");
  redirect(`/tournaments/${tid}?created=1`);
}

/** Platform-owner verification: approve a pending player-hosted tournament. */
export async function adminApproveTournamentAction(formData: FormData) {
  await requireAdmin();
  const tid = Number(formData.get("tournament_id"));
  try {
    const t = await get<any>("SELECT * FROM tournaments WHERE id=$1", [tid]);
    if (!t) throw new Error("Tournament not found.");
    if (t.state !== "pending_approval") throw new Error("This tournament is not awaiting approval.");
    await run("UPDATE tournaments SET state='registration_open' WHERE id=$1", [tid]);
    await engine.notify(Number(t.host_id), "tournament_approved", `"${t.title}" was approved and is now open for registration.`);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin?error=${encodeURIComponent(e?.message || "Approval failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/tournaments");
  revalidatePath(`/tournaments/${tid}`);
  redirect("/admin?saved=approved");
}

/** Platform-owner verification: reject a pending player-hosted tournament. */
export async function adminRejectTournamentAction(formData: FormData) {
  await requireAdmin();
  const tid = Number(formData.get("tournament_id"));
  try {
    const t = await get<any>("SELECT * FROM tournaments WHERE id=$1", [tid]);
    if (!t) throw new Error("Tournament not found.");
    if (t.state !== "pending_approval") throw new Error("This tournament is not awaiting approval.");
    await run("UPDATE tournaments SET state='rejected' WHERE id=$1", [tid]);
    await engine.notify(Number(t.host_id), "tournament_rejected", `"${t.title}" was not approved by the platform team. You can create a new event any time.`);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin?error=${encodeURIComponent(e?.message || "Rejection failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/tournaments");
  revalidatePath(`/tournaments/${tid}`);
  redirect("/admin?saved=rejected");
}

export async function registerAction(formData: FormData) {
  const uid = await currentUser().then((u) => (u ? Number(u.id) : null));
  if (!uid) redirect("/login?error=Sign+in+to+enter");
  const tid = Number(formData.get("tournament_id"));
  try {
    await engine.registerTournament(uid, tid);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/tournaments/${tid}?error=${encodeURIComponent(e.message || "Could not register")}`);
    return;
  }
  revalidatePath(`/tournaments/${tid}`);
  revalidatePath("/tournaments");
  redirect(`/tournaments/${tid}?registered=1`);
}

// ============ First-party game rooms ============

/**
 * Host a match for one specific game. The form only carries what varies:
 * entry fee, that game's duration setting and the win-pot split preset.
 */
export async function createRoomAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+host");
  const game = String(formData.get("game") || "");
  const rawEntryFee = String(formData.get("entry_fee") ?? "").trim();
  const entryFeeValue = Number(rawEntryFee);
  if (rawEntryFee === "" || !Number.isInteger(entryFeeValue) || entryFeeValue < 0 || entryFeeValue > 500) {
    redirect(`/games?host=${encodeURIComponent(game)}&error=${encodeURIComponent("Choose an entry amount from 0 to 500 credits.")}`);
  }
  const entryFee = entryFeeValue;
  if (String(formData.get("confirm_entry") ?? "") !== "yes") {
    redirect(`/games?host=${encodeURIComponent(game)}&error=${encodeURIComponent("Confirm the selected entry amount before creating the room.")}`);
  }
  const preset = String(formData.get("prize_preset") || "winner");
  const structure: { place: number; pct: number }[] =
    preset === "split60"
      ? [
          { place: 1, pct: 60 },
          { place: 2, pct: 40 },
        ]
      : preset === "split503020"
        ? [
            { place: 1, pct: 50 },
            { place: 2, pct: 30 },
            { place: 3, pct: 20 },
          ]
        : [{ place: 1, pct: 100 }];

  // Only the selected game's duration/topic setting is sent; the rest come from module defaults.
  const config: Record<string, any> = {};
  const num = (key: string, fallback: number) => {
    const v = Math.floor(Number(formData.get(key) || fallback));
    return Number.isFinite(v) && v > 0 ? v : fallback;
  };
  if (game === "chess") config.minutesPerSide = Math.min(60, num("minutes_per_side", 10));
  if (game === "match3") config.seconds = Math.min(300, Math.max(30, num("seconds", 90)));
  if (game === "quiz") {
    const cat = String(formData.get("quiz_category") ?? "").trim().slice(0, 60);
    config.categories = cat ? [cat] : [];
  }
  if (game === "penalty") {
    const kicks = num("kicks_per_player", 5);
    config.kicksPerPlayer = [3, 5, 10].includes(kicks) ? kicks : 5;
  }
  if (game === "wordfrenzy") {
    const secs = num("seconds", 120);
    config.seconds = [60, 120, 180].includes(secs) ? secs : 120;
    const seats = num("max_players", 4);
    config.seats = seats >= 2 && seats <= 4 ? seats : 4;
  }
  // pool: no clock setting exists

  let roomId: number;
  try {
    const runtime = await import("@/lib/gameRuntime");
    roomId = await runtime.createRoom({
      game,
      hostId: Number(user.id),
      entryFee,
      prizeStructure: entryFee === 0 ? [] : structure,
      maxPlayers: game === "wordfrenzy" ? Number(config.seats ?? 4) : 2,
      config,
    });
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/games?host=${encodeURIComponent(game)}&error=${encodeURIComponent(e?.message || "Could not create match")}`);
    return;
  }
  revalidatePath("/games");
  redirect(`/play/${roomId}?created=1`);
}

/**
 * Practice session: a free, creditless match against the house practice bot.
 * Starts immediately, never settles prizes, never appears in open matches.
 */
export async function createPracticeAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+practice");
  const game = String(formData.get("game") || "");
  // Explicit form choice wins; otherwise fall back to the player's remembered bot level.
  const formDiff = formData.get("difficulty");
  const { getPrefs } = await import("@/lib/preferences");
  const rawDiff = formDiff ? String(formDiff) : (await getPrefs()).difficulty || "medium";
  const difficulty = ["easy", "medium", "hard"].includes(rawDiff) ? rawDiff : "medium";
  try {
    const { getGame } = await import("@/lib/games");
    const { ensurePracticeBot } = await import("@/lib/practiceBot");
    const runtime = await import("@/lib/gameRuntime");
    const botId = await ensurePracticeBot();
    const roomId = await runtime.createRoom({
      game,
      hostId: Number(user.id),
      title: `Practice — ${getGame(game).name}`,
      entryFee: 0,
      prizeStructure: [],
      maxPlayers: 2,
      practice: true,
      config: { difficulty },
    });
    // Practice chess colour choice (form field or remembered): the host is
    // seat 0, and chess colours come from seed parity (even = seat 0 White).
    // Adjust the seed before the bot joins (joining auto-starts the match).
    if (game === "chess") {
      const pref = String(formData.get("preferred_color") || "");
      if (pref === "w" || pref === "b") {
        const room = await runtime.getRoom(roomId);
        if (room) {
          let seed = Number(room.seed ?? 1);
          const wantEven = pref === "w";
          if ((seed % 2 === 0) !== wantEven) seed += 1;
          await run("UPDATE game_rooms SET seed=$1 WHERE id=$2", [seed, roomId]);
        }
      }
    }
    await runtime.joinRoom(roomId, botId);
    await runtime.startRoom(roomId, Number(user.id));
    revalidatePath("/games");
    redirect(`/play/${roomId}?practice=1`);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/games?error=${encodeURIComponent(e?.message || "Could not start practice")}`);
    return;
  }
}

export async function adminSettleRoomAction(formData: FormData) {
  const user = await currentUser();
  if (!user || Number(user.is_admin) !== 1) redirect("/?error=admin+only");
  const roomId = Number(formData.get("room_id"));
  try {
    const runtime = await import("@/lib/gameRuntime");
    await runtime.settleRoomPrize(roomId);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin?error=${encodeURIComponent(e?.message || "Settle failed")}`);
    return;
  }
  revalidatePath("/admin");
  redirect("/admin");
}

/**
 * Audited ranking correction: adds a reasoned points adjustment that the
 * leaderboard engine applies openly. Nothing is changed silently — every
 * adjustment is stored with author, reason and timestamp.
 */
export async function adminAdjustPointsAction(formData: FormData) {
  const admin = await requireAdmin();
  const username = String(formData.get("username") || "").trim().toLowerCase();
  const gameRaw = String(formData.get("game") || "").trim();
  const delta = Math.round(Number(formData.get("points_delta")));
  const reason = String(formData.get("reason") || "").trim().slice(0, 280);
  try {
    if (!username) throw new Error("Player username is required.");
    if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100000)
      throw new Error("Enter a non-zero points adjustment (max 100000).");
    if (!reason) throw new Error("A reason is required — adjustments are audited.");
    const known = ["chess", "match3", "quiz", "pool", "penalty"];
    const game = gameRaw === "" || gameRaw === "global" ? null : gameRaw;
    if (game && !known.includes(game)) throw new Error("Unknown game.");
    const target = await get<any>("SELECT id FROM users WHERE username=$1", [username]);
    if (!target) throw new Error(`No player named @${username}.`);
    await run(
      "INSERT INTO ranking_adjustments (user_id, game, points_delta, reason, created_by) VALUES ($1,$2,$3,$4,$5)",
      [Number(target.id), game, delta, reason, Number(admin.id)]
    );
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin?error=${encodeURIComponent(e?.message || "Adjustment failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/leaderboard");
  revalidatePath("/");
  redirect("/admin?saved=adjustment");
}

async function requireAdmin() {
  const user = await currentUser();
  if (!user || Number(user.is_admin) !== 1) redirect("/?error=admin+only");
  return user;
}

export async function adminFinalize(formData: FormData) {
  await requireAdmin();
  const tid = Number(formData.get("tournament_id"));
  try {
    await engine.finalizeTournament(tid);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin?error=${encodeURIComponent(e.message || "Finalize failed")}`);
    return;
  }
  revalidatePath("/admin");
  redirect("/admin");
}

export async function adminSettle(formData: FormData) {
  await requireAdmin();
  const tid = Number(formData.get("tournament_id"));
  try {
    await engine.settleTournament(tid);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin?error=${encodeURIComponent(e.message || "Settle failed")}`);
    return;
  }
  revalidatePath("/admin");
  redirect("/admin");
}

export async function adminMarkPaid(formData: FormData) {
  await requireAdmin();
  await engine.markPaid(Number(formData.get("payout_id")));
  revalidatePath("/admin");
  redirect("/admin");
}

/** Self-service account deletion: wipes the user and all their data from Supabase. */
export async function deleteAccountAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+delete+your+account");
  const isGuest = String(user.username).startsWith("guest_");
  try {
    if (!isGuest) {
      const password = String(formData.get("password") || "");
      const fresh = await get<any>("SELECT password_hash FROM users WHERE id=$1", [Number(user.id)]);
      if (!fresh || !verifyPassword(password, fresh.password_hash)) throw new Error("Password is incorrect.");
    }
    const { deleteUserEverywhere } = await import("@/lib/accounts");
    await deleteUserEverywhere(Number(user.id));
    const { clearSession, suppressGuestAfterDeletion } = await import("@/lib/session");
    await clearSession();
    await suppressGuestAfterDeletion();
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/profile?error=${encodeURIComponent(e?.message || "Could not delete account")}`);
    return;
  }
  revalidatePath("/", "layout");
  redirect("/?deleted=1");
}

/** Report another player. Landed in the admin moderation queue. */
export async function reportUserAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+report+a+player");
  const reportedId = Number(formData.get("reported_id"));
  const reason = String(formData.get("reason") || "").trim().slice(0, 500);
  const back = String(formData.get("back") || "/");
  try {
    if (!Number.isInteger(reportedId) || reportedId <= 0) throw new Error("Invalid player.");
    if (reportedId === Number(user.id)) throw new Error("You cannot report yourself.");
    if (reason.length < 10) throw new Error("Please describe what happened (at least 10 characters).");
    const target = await get<any>("SELECT username FROM users WHERE id=$1", [reportedId]);
    if (!target) throw new Error("Player not found.");
    await run("INSERT INTO user_reports (reporter_id, reported_id, reason) VALUES ($1,$2,$3)", [
      Number(user.id),
      reportedId,
      reason,
    ]);
    const admins = (await all("SELECT id FROM users WHERE is_admin=1")) as any[];
    for (const a of admins) {
      await engine.notify(Number(a.id), "user_report", `New report against @${target.username}. Review it in Admin.`);
    }
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`${back.startsWith("/") ? back : "/"}?error=${encodeURIComponent(e?.message || "Could not submit report")}`);
    return;
  }
  redirect(`${back.startsWith("/") ? back : "/"}?reported=1`);
}

/** Admin: restrict or unrestrict a user (recorded against the report, if any). */
export async function adminRestrictUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const targetId = Number(formData.get("user_id"));
  const restrict = String(formData.get("restrict") || "1") === "1";
  const reportId = Number(formData.get("report_id") || 0);
  try {
    const target = await get<any>("SELECT * FROM users WHERE id=$1", [targetId]);
    if (!target) throw new Error("User not found.");
    if (Number(target.is_admin) === 1) throw new Error("Admin accounts cannot be restricted.");
    const { setRestricted } = await import("@/lib/accounts");
    await setRestricted(targetId, restrict, Number(admin.id));
    if (reportId) {
      await run("UPDATE user_reports SET status='actioned', action_taken=$1, reviewed_by=$2, reviewed_at=now() WHERE id=$3", [
        restrict ? "restricted" : "unrestricted",
        Number(admin.id),
        reportId,
      ]);
    }
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin?error=${encodeURIComponent(e?.message || "Restriction failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/leaderboard");
  redirect("/admin?saved=moderation");
}

/** Admin: dismiss a report without action. */
export async function adminDismissReportAction(formData: FormData) {
  const admin = await requireAdmin();
  const reportId = Number(formData.get("report_id"));
  await run("UPDATE user_reports SET status='dismissed', action_taken='dismissed', reviewed_by=$1, reviewed_at=now() WHERE id=$2 AND status='open'", [
    Number(admin.id),
    reportId,
  ]);
  revalidatePath("/admin");
  redirect("/admin?saved=moderation");
}

/** Admin: delete a reported account entirely (same wipe as self-deletion). */
export async function adminDeleteUserAction(formData: FormData) {
  const admin = await requireAdmin();
  const targetId = Number(formData.get("user_id"));
  const reportId = Number(formData.get("report_id") || 0);
  try {
    if (targetId === Number(admin.id)) throw new Error("You cannot delete your own admin account here.");
    const target = await get<any>("SELECT username FROM users WHERE id=$1", [targetId]);
    if (!target) throw new Error("User not found.");
    const { deleteUserEverywhere } = await import("@/lib/accounts");
    await deleteUserEverywhere(targetId);
    if (reportId) {
      // Reporter may be gone with the wipe if targets overlapped; best-effort.
      await run("UPDATE user_reports SET status='actioned', action_taken='account deleted', reviewed_by=$1, reviewed_at=now() WHERE id=$2", [
        Number(admin.id),
        reportId,
      ]).catch(() => {});
    }
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin?error=${encodeURIComponent(e?.message || "Deletion failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/leaderboard");
  revalidatePath("/");
  redirect("/admin?saved=moderation");
}

/** Transfer Entry Credits to a friend by username (atomic ledger both sides). */
export async function transferCreditsAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+send+credits");
  const targetName = String(formData.get("username") || "").trim().replace(/^@/, "").toLowerCase();
  const amount = Math.floor(Number(formData.get("amount")));
  try {
    if (!targetName) throw new Error("Enter your friend's username.");
    if (!Number.isInteger(amount) || amount <= 0) throw new Error("Enter a positive whole number of credits.");
    const target = await get<any>("SELECT id, username, display_name FROM users WHERE lower(username)=$1", [targetName]);
    if (!target) throw new Error(`No player found with username @${targetName}.`);
    if (Number(target.id) === Number(user.id)) throw new Error("You cannot send credits to yourself.");
    if (String(target.username).startsWith("guest_") || target.username === "practice_bot")
      throw new Error("Credits can only be sent to registered players.");
    const targetRestricted = await get<any>("SELECT is_restricted FROM users WHERE id=$1", [Number(target.id)]);
    if (targetRestricted && Number(targetRestricted.is_restricted) === 1) throw new Error("That player's account is restricted and cannot receive credits.");

    const wallet = await engine.getWallet(Number(user.id));
    let remaining = amount;
    const fromEntry = Math.min(Number(wallet.entry_credits ?? 0), remaining);
    const ref = `transfer-${Date.now()}-${Number(user.id)}-${Number(target.id)}`;
    if (fromEntry > 0) {
      await engine.ledgerTx(Number(user.id), "entry_credits", "transfer_out", fromEntry, "debit", ref, `Sent to @${target.username}`);
      remaining -= fromEntry;
    }
    if (remaining > 0) {
      await engine.ledgerTx(Number(user.id), "pending_credits", "transfer_out", remaining, "debit", `${ref}-p`, `Sent to @${target.username}`);
    }
    await engine.ledgerTx(Number(target.id), "entry_credits", "transfer_in", amount, "credit", ref, `Received from @${user.username}`);
    await engine.notify(Number(target.id), "credits_received", `@${user.username} sent you ${amount} credits.`);
    await engine.notify(Number(user.id), "credits_sent", `You sent ${amount} credits to @${target.username}.`);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/wallet?error=${encodeURIComponent(e?.message || "Transfer failed")}`);
    return;
  }
  revalidatePath("/wallet");
  redirect("/wallet?sent=1");
}

/** Update own public profile fields (display name, country, bio). */
export async function updateProfileAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+edit+your+profile");
  const displayName = String(formData.get("display_name") || "").trim().slice(0, 40);
  const country = String(formData.get("country") || "").trim().slice(0, 60);
  const bio = String(formData.get("bio") || "").trim().slice(0, 280);
  try {
    if (displayName.length < 1) throw new Error("Display name cannot be empty.");
    await run("UPDATE users SET display_name=$1, country=$2, bio=$3 WHERE id=$4", [
      displayName,
      country,
      bio,
      Number(user.id),
    ]);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/profile?error=${encodeURIComponent(e?.message || "Could not save profile")}`);
    return;
  }
  revalidatePath("/profile");
  revalidatePath(`/players/${encodeURIComponent(String(user.username))}`);
  redirect("/profile?saved=profile");
}

/** Follow or unfollow a registered player. */
export async function followUserAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+follow+players");
  const targetId = Number(formData.get("target_id"));
  const follow = String(formData.get("follow") || "1") === "1";
  const back = String(formData.get("back") || "/");
  try {
    if (!Number.isInteger(targetId) || targetId <= 0) throw new Error("Invalid player.");
    if (targetId === Number(user.id)) throw new Error("You cannot follow yourself.");
    const target = await get<any>("SELECT username FROM users WHERE id=$1", [targetId]);
    if (!target) throw new Error("Player not found.");
    if (String(target.username).startsWith("guest_")) throw new Error("Guest test accounts cannot be followed.");
    if (follow) {
      await run(
        "INSERT INTO user_follows (follower_id, following_id) VALUES ($1,$2) ON CONFLICT DO NOTHING",
        [Number(user.id), targetId]
      );
      await engine.notify(targetId, "new_follower", `@${user.username} started following you.`);
    } else {
      await run("DELETE FROM user_follows WHERE follower_id=$1 AND following_id=$2", [Number(user.id), targetId]);
    }
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`${back.startsWith("/") ? back : "/"}?error=${encodeURIComponent(e?.message || "Could not update follow")}`);
    return;
  }
  revalidatePath(back.startsWith("/") ? back : "/");
  revalidatePath("/profile");
  redirect(back.startsWith("/") ? back : "/");
}

/** Admin: save the homepage advertisement slot (single row). */
export async function adminSaveAdAction(formData: FormData) {
  await requireAdmin();
  const title = String(formData.get("title") || "").trim().slice(0, 120);
  const body = String(formData.get("body") || "").trim().slice(0, 280);
  const imageUrl = String(formData.get("image_url") || "").trim().slice(0, 400);
  const ctaLabel = String(formData.get("cta_label") || "").trim().slice(0, 60);
  const ctaHref = String(formData.get("cta_href") || "").trim().slice(0, 400);
  const isActive = formData.get("is_active") ? 1 : 0;
  if (ctaHref && !ctaHref.startsWith("/") && !ctaHref.startsWith("https://") && !ctaHref.startsWith("mailto:")) {
    redirect("/admin?error=" + encodeURIComponent("Ad link must be a site path, https URL, or mailto."));
    return;
  }
  const existing = await get<any>("SELECT id FROM platform_ads ORDER BY id ASC LIMIT 1");
  if (existing) {
    await run(
      "UPDATE platform_ads SET title=$1, body=$2, image_url=$3, cta_label=$4, cta_href=$5, is_active=$6, updated_at=now() WHERE id=$7",
      [title, body, imageUrl, ctaLabel, ctaHref, isActive, Number(existing.id)]
    );
  } else {
    await run(
      "INSERT INTO platform_ads (title, body, image_url, cta_label, cta_href, is_active) VALUES ($1,$2,$3,$4,$5,$6)",
      [title, body, imageUrl, ctaLabel, ctaHref, isActive]
    );
  }
  revalidatePath("/admin");
  revalidatePath("/");
  redirect("/admin?saved=ad");
}