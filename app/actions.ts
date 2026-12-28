"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { all, get, run, hashPassword, verifyPassword } from "@/lib/db";
import { currentUser, setSession, clearSession } from "@/lib/session";
import * as engine from "@/lib/engine";
import { isAvatarKey, avatarPrice, parseOwnedAvatars } from "@/lib/avatars";
import { normalizeCountry } from "@/lib/countries";
import { isPlatformOwner } from "@/lib/owner";
import { GAME_LIST } from "@/lib/games";
import {
  GAMES_PAUSED_MESSAGE,
  comingSoonMessage,
  entryPresets,
  gameComingSoon,
  gamesPaused,
  getSettings,
  SETTINGS,
  saveSettings,
} from "@/lib/settings";
import { deleteVendor, saveVendor, validateVendorInput } from "@/lib/vendors";
import { depositToVault, releaseFromVault } from "@/lib/vault";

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
  const host = (await headers()).get("host")?.toLowerCase().split(":")[0] ?? "";
  const adminHost = (process.env.NEXT_PUBLIC_ADMIN_HOST || "nuzek-platform-admin.vercel.app").toLowerCase();
  if (host === adminHost || host.startsWith("nuzek-platform-admin.")) {
    if (isPlatformOwner(u)) redirect("/admin");
    redirect(`${process.env.NEXT_PUBLIC_PLAYER_URL || "https://nuzek-games.vercel.app"}/?error=admin+only`);
  }
  redirect("/");
}

export async function registerUser(formData: FormData) {
  const username = String(formData.get("username") || "").trim().toLowerCase();
  const password = String(formData.get("password") || "");
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const whatsappInput = String(formData.get("whatsapp") || "");
  // Letters and numbers are both welcome (underscores too). Usernames are
  // stored lowercase and must be unique across all players, case-insensitively.
  if (!/^[a-z0-9_]{3,20}$/.test(username)) redirect("/login?error=Username+must+be+3-20+letters%2C+numbers+or+underscores");
  if (username.startsWith("guest_") || username === "practice_bot") redirect("/login?error=That+username+is+reserved");
  if (password.length < 6) redirect("/login?error=Password+must+be+at+least+6+characters");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) redirect("/login?error=Enter+a+valid+email+%E2%80%94+it+is+used+only+for+password+recovery");
  const { validateWhatsapp } = await import("@/lib/contact");
  const wa = validateWhatsapp(whatsappInput);
  if (!wa.ok) redirect(`/login?error=${encodeURIComponent(wa.error)}`);
  if (await get("SELECT 1 FROM users WHERE lower(username)=$1", [username])) redirect("/login?error=Username+already+taken");
  if (await get("SELECT 1 FROM users WHERE lower(email)=$1", [email])) redirect("/login?error=That+email+already+has+an+account+%E2%80%94+sign+in+or+reset+your+password");
  let id: number;
  try {
    const r = await run(
      "INSERT INTO users (username, email, whatsapp, password_hash, display_name) VALUES ($1,$2,$3,$4,$5) RETURNING id",
      [username, email, wa.value, hashPassword(password), username]
    );
    id = r.id as number;
  } catch (e: any) {
    // Concurrent signups racing for the same name: the UNIQUE index decides.
    if (e?.code === "23505") redirect("/login?error=Username+already+taken");
    throw e;
  }
  // New accounts start empty. Credits only ever arrive when a verified vendor
  // sends them to this username after a purchase.
  await run("INSERT INTO wallets (user_id, entry_credits) VALUES ($1, 0)", [id]);
  await engine.notify(id, "welcome", "Welcome to NUZEK — your account is ready. See you in the arena.");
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
  // Locked cosmetic drops must be bought in the Wallet first.
  const me = await get<any>("SELECT avatar_key, owned_avatars FROM users WHERE id=$1", [Number(user.id)]);
  const owned = parseOwnedAvatars(me?.owned_avatars, me?.avatar_key);
  if (!owned.includes(avatarKey)) {
    redirect(`/profile?error=${encodeURIComponent(`That avatar is locked — buy it in your Wallet for ${avatarPrice(avatarKey)} Style Points.`)}`);
  }
  // Ownership is permanent: the equipped avatar is written into owned_avatars
  // so it stays yours after you switch to another one.
  await run("UPDATE users SET avatar_key=$1, owned_avatars=$2 WHERE id=$3", [avatarKey, owned.join(","), Number(user.id)]);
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
  const isPlatformOwnerUser = isPlatformOwner(user);
  const tournamentState = isPlatformOwnerUser ? "registration_open" : "pending_approval";
  let tid: number;
  try {
    const gameId = Number(formData.get("game_id"));
    const gameRow = await get<any>("SELECT slug FROM games WHERE id=$1", [gameId]);
    const gameMod = gameRow ? GAME_LIST.find((g) => g.slug === String(gameRow.slug)) : undefined;
    if (!gameMod) throw new Error("Choose a valid game.");
    const settings = await getSettings();
    if (gamesPaused(settings)) throw new Error(GAMES_PAUSED_MESSAGE);
    if (gameComingSoon(settings, gameMod.slug)) throw new Error(comingSoonMessage(gameMod.name));
    if (gameMod.unavailable) throw new Error(gameMod.unavailable);
    tid = await engine.createTournament({
      state: tournamentState,
      host_id: Number(user.id),
      game_id: gameId,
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
  if (!isPlatformOwnerUser) {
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
    redirect(`/admin/moderation?error=${encodeURIComponent(e?.message || "Approval failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/tournaments");
  revalidatePath(`/tournaments/${tid}`);
  redirect("/admin/moderation?saved=approved");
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
    redirect(`/admin/moderation?error=${encodeURIComponent(e?.message || "Rejection failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/tournaments");
  revalidatePath(`/tournaments/${tid}`);
  redirect("/admin/moderation?saved=rejected");
}

export async function registerAction(formData: FormData) {
  const uid = await currentUser().then((u) => (u ? Number(u.id) : null));
  if (!uid) redirect("/login?error=Sign+in+to+enter");
  const tid = Number(formData.get("tournament_id"));
  try {
    const settings = await getSettings();
    if (gamesPaused(settings)) throw new Error(GAMES_PAUSED_MESSAGE);
    const gameRow = await get<any>(
      "SELECT g.slug FROM tournaments t JOIN games g ON g.id=t.game_id WHERE t.id=$1",
      [tid]
    );
    if (gameRow && gameComingSoon(settings, String(gameRow.slug))) {
      const slug = String(gameRow.slug);
      const name = GAME_LIST.find((g) => g.slug === slug)?.name ?? slug;
      throw new Error(comingSoonMessage(name));
    }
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
  // Entry limits and offered amounts are owner-configurable in the admin
  // control panel. Every hosted room is paid, so the configured minimum is
  // the floor and only offered amounts can be hosted.
  const settings = await getSettings();
  const minEntry = Math.max(1, Number(settings["economy.min_entry"] ?? 10) || 10);
  const maxEntry = Math.max(minEntry, Number(settings["economy.max_entry"] ?? 500) || 500);
  const presets = entryPresets(settings);
  if (rawEntryFee === "" || !Number.isInteger(entryFeeValue) || entryFeeValue < minEntry || entryFeeValue > maxEntry || !presets.includes(entryFeeValue)) {
    redirect(`/games?host=${encodeURIComponent(game)}&error=${encodeURIComponent(`Choose an entry amount: ${presets.join(", ")} credits.`)}`);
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
  const settings = await getSettings();
  if (settings["practice.enabled"] === "0") redirect("/games?error=" + encodeURIComponent("Practice is currently unavailable."));
  if (gamesPaused(settings)) redirect("/games?error=" + encodeURIComponent(GAMES_PAUSED_MESSAGE));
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
  await requireAdmin();
  const roomId = Number(formData.get("room_id"));
  try {
    const runtime = await import("@/lib/gameRuntime");
    const result = await runtime.settleRoomPrize(roomId);
    if (result.status === "in_review") {
      redirect(`/admin/matches?error=${encodeURIComponent("Prize is held in Credits in review — release or reject it there.")}`);
      return;
    }
    if (result.status === "nothing") {
      redirect(`/admin/matches?error=${encodeURIComponent("This match has no prize left to settle.")}`);
      return;
    }
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin/matches?error=${encodeURIComponent(e?.message || "Settle failed")}`);
    return;
  }
  revalidatePath("/admin");
  redirect("/admin/matches?saved=settle");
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
    redirect(`/admin/rankings?error=${encodeURIComponent(e?.message || "Adjustment failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/leaderboard");
  revalidatePath("/");
  redirect("/admin/rankings?saved=adjustment");
}

/**
 * Vendor top-up: credit a player's username after a verified vendor purchase.
 * This is the only way purchased credits enter a wallet — every entry is an
 * auditable 'purchase' row that the player sees in their wallet history.
 */
export async function adminVendorCreditAction(formData: FormData) {
  await requireAdmin();
  const username = String(formData.get("username") || "").trim().toLowerCase();
  const amount = Math.round(Number(formData.get("amount")));
  const note = String(formData.get("note") || "").trim().slice(0, 140);
  try {
    if (!username) throw new Error("Player username is required.");
    if (!Number.isInteger(amount) || amount <= 0 || amount > 1_000_000)
      throw new Error("Enter a credit amount between 1 and 1,000,000.");
    const target = await get<any>("SELECT id, username FROM users WHERE username=$1", [username]);
    if (!target) throw new Error(`No player named @${username}.`);
    await run("INSERT INTO wallets (user_id, entry_credits) VALUES ($1,0) ON CONFLICT (user_id) DO NOTHING", [Number(target.id)]);
    await engine.ledgerTx(
      Number(target.id),
      "entry_credits",
      "purchase",
      amount,
      "credit",
      `vendor-${Date.now()}-${Number(target.id)}`,
      note ? `Vendor top-up · ${note}` : "Vendor top-up"
    );
    await engine.notify(Number(target.id), "credits", `${amount.toLocaleString()} credits added to your wallet.`);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin/money?error=${encodeURIComponent(e?.message || "Top-up failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/wallet");
  redirect("/admin/money?saved=credits");
}

/** Owner-only vault: store credits in the safe treasury. */
export async function adminVaultDepositAction(formData: FormData) {
  const owner = await requireAdmin();
  try {
    await depositToVault({
      amount: formData.get("amount"),
      reference: formData.get("reference"),
      note: formData.get("note"),
      adminId: Number(owner.id),
    });
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin/money?error=${encodeURIComponent(e?.message || "Could not store credits")}#vault`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/admin/money");
  redirect("/admin/money?saved=vault-deposit#vault");
}

/** Owner-only vault: release credits to a vendor after their WhatsApp transfer clears. */
export async function adminVaultReleaseAction(formData: FormData) {
  const owner = await requireAdmin();
  try {
    await releaseFromVault({
      vendorId: formData.get("vendor_id"),
      amount: formData.get("amount"),
      reference: formData.get("reference"),
      note: formData.get("note"),
      adminId: Number(owner.id),
    });
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin/money?error=${encodeURIComponent(e?.message || "Could not release credits")}#vault`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/admin/money");
  redirect("/admin/money?saved=vault-release#vault");
}

async function adminOnlyRedirect(): Promise<string> {
  const host = (await headers()).get("host")?.toLowerCase() ?? "";
  const adminHost = (process.env.NEXT_PUBLIC_ADMIN_HOST || "nuzek-platform-admin.vercel.app").toLowerCase();
  const playerUrl = process.env.NEXT_PUBLIC_PLAYER_URL || "https://nuzek-games.vercel.app";
  if (host === adminHost || host.startsWith("nuzek-platform-admin.")) return `${playerUrl}/?error=admin+only`;
  return "/?error=admin+only";
}

async function requireAdmin() {
  // Control-panel access is owner-only, not merely "some admin account".
  const user = await currentUser();
  if (!isPlatformOwner(user)) redirect(await adminOnlyRedirect());
  return user;
}

export async function adminFinalize(formData: FormData) {
  await requireAdmin();
  const tid = Number(formData.get("tournament_id"));
  try {
    await engine.finalizeTournament(tid);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin/matches?error=${encodeURIComponent(e.message || "Finalize failed")}`);
    return;
  }
  revalidatePath("/admin");
  redirect("/admin/matches?saved=results");
}

export async function adminSettle(formData: FormData) {
  await requireAdmin();
  const tid = Number(formData.get("tournament_id"));
  try {
    await engine.settleTournament(tid);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin/matches?error=${encodeURIComponent(e.message || "Settle failed")}`);
    return;
  }
  revalidatePath("/admin");
  redirect("/admin/matches?saved=settle");
}

export async function adminMarkPaid(formData: FormData) {
  await requireAdmin();
  await engine.markPaid(Number(formData.get("payout_id")));
  revalidatePath("/admin");
  redirect("/admin/money?saved=payout");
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
    redirect(`/admin/moderation?error=${encodeURIComponent(e?.message || "Restriction failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/leaderboard");
  redirect("/admin/moderation?saved=moderation");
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
  redirect("/admin/moderation?saved=moderation");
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
    redirect(`/admin/moderation?error=${encodeURIComponent(e?.message || "Deletion failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/leaderboard");
  revalidatePath("/");
  redirect("/admin/moderation?saved=moderation");
}

/**
 * Transfer Entry Credits to a friend by exact username.
 * Usernames are stored lowercase and UNIQUE, so the exact-match lookup can
 * only ever resolve to one account; the returned username is verified
 * against the input before any money moves, and the debit+credit happen
 * in a single transaction (both sides or neither).
 */
export async function transferCreditsAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+send+credits");
  const targetName = String(formData.get("username") || "").trim().replace(/^@/, "").toLowerCase();
  const amount = Math.floor(Number(formData.get("amount")));
  let receipt: { username: string; id: number } | null = null;
  try {
    if (!targetName) throw new Error("Enter your friend's exact username.");
    if (!Number.isInteger(amount) || amount <= 0) throw new Error("Enter a positive whole number of credits.");
    const target = await get<any>("SELECT id, username, display_name, is_restricted FROM users WHERE username=$1", [targetName]);
    if (!target) throw new Error(`No player found with username @${targetName}. Double-check the spelling.`);
    if (String(target.username).toLowerCase() !== targetName) throw new Error("That username did not match any account exactly.");
    if (Number(target.id) === Number(user.id)) throw new Error("You cannot send credits to yourself.");
    if (String(target.username).startsWith("guest_") || target.username === "practice_bot")
      throw new Error("Credits can only be sent to registered players.");
    if (Number(target.is_restricted) === 1) throw new Error("That player's account is restricted and cannot receive credits.");

    await engine.transferCreditsAtomic(Number(user.id), { id: Number(target.id), username: String(target.username) }, amount, String(user.username));
    await engine.notify(Number(target.id), "credits_received", `@${user.username} sent you ${amount} credits (NUZEK ID #${user.id}).`);
    await engine.notify(Number(user.id), "credits_sent", `You sent ${amount} credits to @${target.username} (NUZEK ID #${target.id}).`);
    receipt = { username: String(target.username), id: Number(target.id) };
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/wallet?error=${encodeURIComponent(e?.message || "Transfer failed")}`);
    return;
  }
  revalidatePath("/wallet");
  redirect(
    `/wallet?sent=${amount}&to=${encodeURIComponent(receipt!.username)}&tid=${receipt!.id}`
  );
}

/** Update own public profile fields (display name, country, bio). */
export async function updateProfileAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+edit+your+profile");
  const displayName = String(formData.get("display_name") || "").trim().slice(0, 40);
  const countryRaw = String(formData.get("country") || "").trim();
  const country = normalizeCountry(countryRaw);
  const bio = String(formData.get("bio") || "").trim().slice(0, 280);
  try {
    if (displayName.length < 1) throw new Error("Display name cannot be empty.");
    if (countryRaw && !country) throw new Error("Pick your country from the list.");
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

/** Clear (delete) all of my notifications. Transactions are never deletable. */
export async function clearNotificationsAction() {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+clear+notifications");
  await run("DELETE FROM notifications WHERE user_id=$1", [Number(user.id)]);
  revalidatePath("/notifications");
  redirect("/notifications?cleared=1");
}

/** Buy/equip an animated bio style with Style Points (cosmetic only). */
export async function purchaseBioStyleAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+customise+your+bio");
  const styleId = String(formData.get("style") || "plain");
  try {
    const { BIO_STYLES, parseOwnedStyles } = await import("@/lib/bioStyles");
    const style = BIO_STYLES.find((s) => s.id === styleId);
    if (!style) throw new Error("Unknown bio style.");
    const row = await get<any>("SELECT bio_style, bio_styles FROM users WHERE id=$1", [Number(user.id)]);
    const owned = parseOwnedStyles(row?.bio_styles ?? "plain");
    if (!owned.includes(style.id)) {
      if (style.cost > 0) {
        await engine.ledgerTx(Number(user.id), "style_points", "cosmetic_purchase", style.cost, "debit", `bio-style-${style.id}-${Number(user.id)}`, `Bio style: ${style.label}`);
      }
      owned.push(style.id);
    }
    await run("UPDATE users SET bio_style=$1, bio_styles=$2 WHERE id=$3", [
      style.id,
      owned.join(","),
      Number(user.id),
    ]);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/profile?error=${encodeURIComponent(e?.message || "Could not equip bio style")}`);
    return;
  }
  revalidatePath("/profile");
  redirect("/profile?saved=profile");
}

/** Send a plain-text direct message (auto-deleted after 3 days by the inbox pruner). */
export async function sendMessageAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+message+players");
  const receiverId = Number(formData.get("receiver_id"));
  const body = String(formData.get("body") || "").trim().slice(0, 500);
  const back = String(formData.get("back") || "/messages");
  try {
    const { assertNotRestricted } = await import("@/lib/accounts");
    await assertNotRestricted(Number(user.id));
    if (!Number.isInteger(receiverId) || receiverId <= 0) throw new Error("Invalid player.");
    if (receiverId === Number(user.id)) throw new Error("You cannot message yourself.");
    if (!body) throw new Error("Write a message first.");
    const target = await get<any>("SELECT username FROM users WHERE id=$1", [receiverId]);
    if (!target) throw new Error("Player not found.");
    if (String(target.username).startsWith("guest_")) throw new Error("Messages can only be sent to registered players.");
    const last = await get<any>(
      "SELECT created_at FROM messages WHERE sender_id=$1 ORDER BY id DESC LIMIT 1",
      [Number(user.id)]
    );
    if (last && Date.now() - new Date(last.created_at).getTime() < 1000) throw new Error("Slow down — one message at a time.");
    await run("INSERT INTO messages (sender_id, receiver_id, body) VALUES ($1,$2,$3)", [Number(user.id), receiverId, body]);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`${back.startsWith("/") ? back : "/messages"}?error=${encodeURIComponent(e?.message || "Could not send message")}`);
    return;
  }
  redirect(back.startsWith("/") ? back : "/messages");
}

/** Buy (with Style Points) and equip a cosmetic-drop avatar. Owned avatars just equip. */
export async function purchaseAvatarAction(formData: FormData) {
  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+buy+cosmetics");
  const avatarKey = String(formData.get("avatar_key") || "");
  try {
    if (!isAvatarKey(avatarKey)) throw new Error("Unknown avatar.");
    const me = await get<any>("SELECT avatar_key, owned_avatars FROM users WHERE id=$1", [Number(user.id)]);
    const owned = parseOwnedAvatars(me?.owned_avatars, me?.avatar_key);
    const price = avatarPrice(avatarKey);
    if (!owned.includes(avatarKey)) {
      if (price > 0) {
        await engine.ledgerTx(Number(user.id), "style_points", "cosmetic_purchase", price, "debit", `avatar-${avatarKey}-${Number(user.id)}`, `Avatar cosmetic: ${avatarKey}`);
      }
      owned.push(avatarKey);
    }
    await run("UPDATE users SET owned_avatars=$1, avatar_key=$2 WHERE id=$3", [owned.join(","), avatarKey, Number(user.id)]);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/profile?error=${encodeURIComponent(e?.message || "Could not unlock avatar")}`);
    return;
  }
  revalidatePath("/profile");
  revalidatePath("/", "layout");
  redirect("/profile?saved=avatar");
}

/** Admin only: release a held credit to the player's balance, or reject it. */
export async function adminCreditReviewAction(formData: FormData) {
  const admin = await requireAdmin();
  const reviewId = Number(formData.get("review_id"));
  const decision = String(formData.get("decision") || "") === "reject" ? "rejected" : "released";
  try {
    if (!Number.isInteger(reviewId) || reviewId <= 0) throw new Error("Invalid review item.");
    await engine.reviewCreditDecision(reviewId, Number(admin.id), decision);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin/money?error=${encodeURIComponent(e?.message || "Review decision failed")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/wallet");
  redirect("/admin/money?saved=review");
}

/** Password recovery step 1: email a fresh 6-digit code (5-minute expiry), then take the player to the code screen. */
export async function requestPasswordResetAction(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  try {
    const { generateResetCode, hashResetCode, RESET_CODE_TTL_MS, passwordResetMailConfigured, sendPasswordResetEmail } = await import("@/lib/passwordReset");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error("Enter the email address on your account.");
    if (!passwordResetMailConfigured()) throw new Error("Password reset by email is not switched on yet — contact NUZEK support and we will reset it manually.");
    const u = await get<any>("SELECT id, email FROM users WHERE lower(email)=$1 AND email NOT LIKE '%@demo.local' LIMIT 1", [email]);
    // Generic message either way: never reveal whether an email is registered.
    if (u) {
      const userId = Number(u.id);
      // Only the newest code for this account stays valid — every earlier
      // unused code is retired the moment a new one is issued.
      await run("DELETE FROM password_reset_codes WHERE user_id=$1 AND used_at IS NULL", [userId]);
      // Guarantee the new code differs from this account's recent codes.
      const recent = (await all("SELECT code_hash FROM password_reset_codes WHERE user_id=$1 ORDER BY id DESC LIMIT 20", [userId])) as any[];
      const recentHashes = new Set(recent.map((r) => String(r.code_hash)));
      let code = generateResetCode();
      for (let tries = 0; tries < 5 && recentHashes.has(hashResetCode(code, userId)); tries++) {
        code = generateResetCode();
      }
      await run("INSERT INTO password_reset_codes (user_id, code_hash, expires_at) VALUES ($1,$2,$3)", [
        userId,
        hashResetCode(code, userId),
        new Date(Date.now() + RESET_CODE_TTL_MS).toISOString(),
      ]);
      const sent = await sendPasswordResetEmail(email, code);
      if (!sent.sent) throw new Error(sent.error || "Could not send the email. Try again shortly.");
    }
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/forgot-password?error=${encodeURIComponent(e?.message || "Could not send a reset code")}&email=${encodeURIComponent(email)}`);
    return;
  }
  redirect(`/forgot-password?step=code&sent=1&email=${encodeURIComponent(email)}`);
}

/** Password recovery step 2: verify the code and set a new password. */
export async function resetPasswordAction(formData: FormData) {
  const email = String(formData.get("email") || "").trim().toLowerCase();
  const code = String(formData.get("code") || "").trim();
  const password = String(formData.get("password") || "");
  try {
    const { hashResetCode, resetCodeIsUsable } = await import("@/lib/passwordReset");
    if (password.length < 6) throw new Error("New password must be at least 6 characters.");
    if (!/^\d{6}$/.test(code)) throw new Error("Enter the 6-digit code from your email.");
    const u = await get<any>("SELECT id, username FROM users WHERE lower(email)=$1 AND email NOT LIKE '%@demo.local' LIMIT 1", [email]);
    if (!u) throw new Error("That code is invalid or has expired. Request a new one.");
    const row = await get<any>("SELECT * FROM password_reset_codes WHERE user_id=$1 AND used_at IS NULL ORDER BY id DESC LIMIT 1", [Number(u.id)]);
    if (!row || !resetCodeIsUsable(row)) throw new Error("That code is invalid or has expired. Request a new one.");
    // The stored hash is salted with this account's id, so a code only ever
    // matches the account that requested it. Compare in constant time.
    const { timingSafeEqual } = await import("crypto");
    const expected = Buffer.from(String(row.code_hash));
    const given = Buffer.from(hashResetCode(code, Number(u.id)));
    const matches = expected.length === given.length && timingSafeEqual(expected, given);
    if (!matches) {
      await run("UPDATE password_reset_codes SET attempts = attempts + 1 WHERE id=$1", [Number(row.id)]);
      throw new Error("That code does not match. Check the email and try again.");
    }
    await run("UPDATE users SET password_hash=$1 WHERE id=$2", [hashPassword(password), Number(u.id)]);
    await run("UPDATE password_reset_codes SET used_at=now() WHERE id=$1", [Number(row.id)]);
    // Password changed — sign the player straight in, same as a normal login.
    await setSession(Number(u.id));
    const host = (await headers()).get("host")?.toLowerCase().split(":")[0] ?? "";
    const adminHost = (process.env.NEXT_PUBLIC_ADMIN_HOST || "nuzek-platform-admin.vercel.app").toLowerCase();
    if (host === adminHost || host.startsWith("nuzek-platform-admin.")) {
      if (isPlatformOwner(u)) redirect("/admin");
      redirect(`${process.env.NEXT_PUBLIC_PLAYER_URL || "https://nuzek-games.vercel.app"}/`);
    }
    redirect("/");
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/forgot-password?step=code&email=${encodeURIComponent(email)}&error=${encodeURIComponent(e?.message || "Could not reset password")}`);
    return;
  }
  redirect("/login?reset=1");
}

/** Admin: save the homepage advertisement slot (single row). */
export async function adminSaveAdAction(formData: FormData) {
  await requireAdmin();
  const title = String(formData.get("title") || "").trim().slice(0, 120);
  const body = String(formData.get("body") || "").trim().slice(0, 280);
  let imageUrl = String(formData.get("image_url") || "").trim().slice(0, 400);
  // Optional uploaded media: stored inline so no external storage is needed.
  const file = formData.get("image_file");
  if (file instanceof File && file.size > 0) {
    if (!file.type.startsWith("image/")) {
      redirect("/admin/site?error=" + encodeURIComponent("Advertisement media must be an image file."));
      return;
    }
    if (file.size > 1_500_000) {
      redirect("/admin/site?error=" + encodeURIComponent("Advertisement image must be 1.5 MB or smaller."));
      return;
    }
    const buf = Buffer.from(await file.arrayBuffer());
    imageUrl = `data:${file.type};base64,${buf.toString("base64")}`;
  }
  const ctaLabel = String(formData.get("cta_label") || "").trim().slice(0, 60);
  const ctaHref = String(formData.get("cta_href") || "").trim().slice(0, 400);
  const isActive = formData.get("is_active") ? 1 : 0;
  if (ctaHref && !ctaHref.startsWith("/") && !ctaHref.startsWith("https://") && !ctaHref.startsWith("mailto:")) {
    redirect("/admin/site?error=" + encodeURIComponent("Ad link must be a site path, https URL, or mailto."));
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
  redirect("/admin/site?saved=ad");
}

/** Admin control panel: save owner-editable site copy, numbers and switches. */
export async function adminSaveSettingsAction(formData: FormData) {
  const admin = await requireAdmin();
  const input: Record<string, string> = {};
  for (const def of SETTINGS) {
    input[def.key] =
      def.type === "boolean"
        ? formData.get(def.key)
          ? "1"
          : "0"
        : String(formData.get(def.key) ?? "");
  }
  try {
    const result = await saveSettings(input, Number(admin.id));
    if (!result.ok) throw new Error(result.error || "Could not save site settings.");
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin/site?error=${encodeURIComponent(e?.message || "Could not save site settings.")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/", "layout");
  revalidatePath("/games");
  revalidatePath("/practice");
  revalidatePath("/wallet/deposit");
  redirect("/admin/site?saved=settings");
}

/** Admin control panel: create or update the verified vendor for a country. */
export async function adminSaveVendorAction(formData: FormData) {
  await requireAdmin();
  const raw: Record<string, any> = {};
  for (const [key, value] of formData.entries()) raw[key] = value;
  const validated = validateVendorInput(raw);
  if (!validated.ok) {
    redirect(`/admin/money?error=${encodeURIComponent(validated.error)}`);
    return;
  }
  try {
    await saveVendor(validated.data);
    const previous = normalizeCountry(String(formData.get("previous_country") ?? ""));
    if (previous && previous !== validated.data.country) await deleteVendor(previous);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin/money?error=${encodeURIComponent(e?.message || "Could not save vendor.")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/wallet/deposit");
  redirect("/admin/money?saved=vendor");
}

/** Admin control panel: remove a vendor; their region returns to coming soon. */
export async function adminDeleteVendorAction(formData: FormData) {
  await requireAdmin();
  const country = String(formData.get("country") ?? "");
  try {
    await deleteVendor(country);
  } catch (e: any) {
    if (isRedirect(e)) throw e;
    redirect(`/admin/money?error=${encodeURIComponent(e?.message || "Could not remove vendor.")}`);
    return;
  }
  revalidatePath("/admin");
  revalidatePath("/wallet/deposit");
  redirect("/admin/money?saved=vendor");
}