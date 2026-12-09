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