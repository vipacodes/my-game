import { all, run } from "./db";
import { GAME_LIST } from "./games";

/**
 * Owner-editable site settings (text, numbers, image URLs, switches).
 *
 * Every value has a code default so a fresh database renders exactly the same
 * site as before. The admin control panel writes overrides into
 * `site_settings`; the player site reads them through `getSettings()`.
 * Values are deliberately untyped strings in the table and validated here.
 */

export type SettingType = "text" | "textarea" | "number" | "url" | "boolean";

export type SettingGroup = "games" | "landing" | "brand" | "economy" | "practice" | "announcement";

/** Platform-wide game pause switch and its server-enforced message. */
export const GAMES_PAUSED_KEY = "games.paused";
export const GAMES_PAUSED_MESSAGE = "Games are paused by the platform admin right now. Please check back soon.";

/** Per-game "coming soon" switch key (stored in site_settings, one row per game). */
export function gameSoonKey(slug: string): string {
  return `game.${slug}.coming_soon`;
}

export function comingSoonMessage(name: string): string {
  return `${name} is coming soon — check back shortly.`;
}

export interface SettingDef {
  key: string;
  label: string;
  type: SettingType;
  group: SettingGroup;
  default: string;
  help?: string;
  /** Optional hard bounds for number fields. */
  min?: number;
  max?: number;
}

export const SETTING_GROUPS: Record<SettingGroup, { title: string; blurb: string }> = {
  games: { title: "Game availability", blurb: "Pause all play instantly or mark individual games as coming soon. Changes apply immediately after saving." },
  landing: { title: "Landing page", blurb: "The hero and the three-step explainer anonymous visitors see." },
  brand: { title: "Brand & footer", blurb: "Footer line and small brand copy." },
  economy: { title: "Game economics", blurb: "Entry-fee limits and the amounts hosts can pick." },
  practice: { title: "Practice", blurb: "Solo practice against the house bot." },
  announcement: { title: "Announcement bar", blurb: "A dismissible strip above the header. Leave empty to hide." },
};

export const SETTINGS: SettingDef[] = [
  {
    key: GAMES_PAUSED_KEY,
    label: "Pause all games",
    type: "boolean",
    group: "games",
    default: "0",
    help: "When on, the server blocks new rooms, practice, joins, starts, rematches and tournament creation. Matches already in progress can finish.",
  },
  ...GAME_LIST.map((game) => ({
    key: gameSoonKey(game.slug),
    label: `${game.name} — coming soon`,
    type: "boolean" as const,
    group: "games" as const,
    default: game.slug === "penalty" ? "1" : "0",
    help: "Shows Coming soon, hides play controls and blocks rooms, practice and tournaments for this game.",
  })),
  {
    key: "landing.guest_title",
    label: "Hero headline (signed out)",
    type: "text",
    group: "landing",
    default: "The next move is yours.",
    help: "Signed-in players still see their own greeting.",
  },
  {
    key: "landing.how_kicker",
    label: "Explainer kicker",
    type: "text",
    group: "landing",
    default: "How NUZEK works",
  },
  {
    key: "landing.how_title",
    label: "Explainer heading",
    type: "text",
    group: "landing",
    default: "Join a match in three steps",
  },
  {
    key: "landing.how_sub",
    label: "Explainer intro",
    type: "textarea",
    group: "landing",
    default: "Accounts are free. Credits are what you play for — buy them from your country's verified vendor, then win your rivals' credits.",
  },
  {
    key: "landing.step1_title",
    label: "Step 1 title",
    type: "text",
    group: "landing",
    default: "Create your account",
  },
  {
    key: "landing.step1_body",
    label: "Step 1 text",
    type: "textarea",
    group: "landing",
    default: "Pick a unique username and password. Your username is how vendors and rivals find you.",
  },
  {
    key: "landing.step2_title",
    label: "Step 2 title",
    type: "text",
    group: "landing",
    default: "Add credits",
  },
  {
    key: "landing.step2_body",
    label: "Step 2 text",
    type: "textarea",
    group: "landing",
    default: "Chat with the verified vendor for your country on WhatsApp, send your username, and your credits arrive in your wallet.",
  },
  {
    key: "landing.step3_title",
    label: "Step 3 title",
    type: "text",
    group: "landing",
    default: "Join and win",
  },
  {
    key: "landing.step3_body",
    label: "Step 3 text",
    type: "textarea",
    group: "landing",
    default: "Enter a paid room or tournament, beat your rivals, and the pot lands in your wallet.",
  },
  {
    key: "landing.host_heading",
    label: "Host panel heading",
    type: "text",
    group: "landing",
    default: "Host a match",
  },
  {
    key: "landing.host_blurb",
    label: "Host panel blurb",
    type: "text",
    group: "landing",
    default: "Host a room in the game you pick — rivals join from the challenge board.",
  },
  {
    key: "brand.footer_tagline",
    label: "Footer tagline",
    type: "text",
    group: "brand",
    default: "Head-to-head gaming, tournaments and rankings. Play for credits, win prizes.",
  },
  {
    key: "economy.min_entry",
    label: "Minimum entry (credits)",
    type: "number",
    group: "economy",
    default: "10",
    min: 1,
    max: 10000,
    help: "Rooms below this cannot be hosted or joined.",
  },
  {
    key: "economy.max_entry",
    label: "Maximum entry (credits)",
    type: "number",
    group: "economy",
    default: "500",
    min: 1,
    max: 100000,
  },
  {
    key: "economy.entry_presets",
    label: "Entry amounts offered",
    type: "text",
    group: "economy",
    default: "10,25,50,100,250,500",
    help: "Comma-separated whole numbers between the minimum and maximum.",
  },
  {
    key: "practice.enabled",
    label: "Practice mode enabled",
    type: "boolean",
    group: "practice",
    default: "1",
    help: "When off, /practice sends players back to the games page.",
  },
  {
    key: "announcement.enabled",
    label: "Show announcement bar",
    type: "boolean",
    group: "announcement",
    default: "0",
  },
  {
    key: "announcement.text",
    label: "Announcement text",
    type: "text",
    group: "announcement",
    default: "",
  },
  {
    key: "announcement.href",
    label: "Announcement link",
    type: "url",
    group: "announcement",
    default: "",
    help: "Optional. A site path like /tournaments or an https:// URL.",
  },
];

const BY_KEY = new Map(SETTINGS.map((s) => [s.key, s]));

export function settingDef(key: string): SettingDef | undefined {
  return BY_KEY.get(key);
}

export function gamesPaused(settings: Record<string, string>): boolean {
  return settings[GAMES_PAUSED_KEY] === "1";
}

export function gameComingSoon(settings: Record<string, string>, slug: string): boolean {
  return settings[gameSoonKey(slug)] === "1";
}

export interface GameAvailability {
  playable: boolean;
  paused: boolean;
  comingSoon: boolean;
  /** Player-facing reason when not playable; null when the game is open. */
  message: string | null;
}

/**
 * Resolve one game's availability from the saved owner switches. The global
 * pause wins over an individual coming-soon flag; a static catalogue
 * placeholder is the final fallback.
 */
export function gameAvailability(
  settings: Record<string, string>,
  game: { slug: string; name: string; unavailable?: string | null }
): GameAvailability {
  if (gamesPaused(settings)) {
    return { playable: false, paused: true, comingSoon: false, message: GAMES_PAUSED_MESSAGE };
  }
  if (gameComingSoon(settings, game.slug)) {
    return { playable: false, paused: false, comingSoon: true, message: comingSoonMessage(game.name) };
  }
  if (game.unavailable) {
    return { playable: false, paused: false, comingSoon: true, message: game.unavailable };
  }
  return { playable: true, paused: false, comingSoon: false, message: null };
}

export function defaults(): Record<string, string> {
  return Object.fromEntries(SETTINGS.map((s) => [s.key, s.default]));
}

/** All settings with overrides applied. Never throws. */
export async function getSettings(): Promise<Record<string, string>> {
  const map = defaults();
  try {
    const rows = (await all("SELECT key, value FROM site_settings")) as any[];
    for (const row of rows) {
      const key = String(row.key ?? "");
      if (BY_KEY.has(key)) map[key] = String(row.value ?? "");
    }
  } catch {
    // Fresh database / migration in progress: use defaults.
  }
  return map;
}

export async function getSetting(key: string): Promise<string> {
  const map = await getSettings();
  return map[key] ?? settingDef(key)?.default ?? "";
}

/** Integer list for the host form, always within the configured bounds. */
export function entryPresets(map: Record<string, string>): number[] {
  const min = Number(map["economy.min_entry"] ?? 10);
  const max = Number(map["economy.max_entry"] ?? 500);
  const parsed = String(map["economy.entry_presets"] ?? "")
    .split(",")
    .map((v) => Number(v.trim()))
    .filter((n) => Number.isInteger(n) && n >= min && n <= max);
  return [...new Set(parsed)].sort((a, b) => a - b);
}

export interface SettingsSaveResult {
  ok: boolean;
  error?: string;
}

/** Validate and persist known keys. Unknown keys are ignored. */
export async function saveSettings(
  input: Record<string, string | undefined>,
  userId: number
): Promise<SettingsSaveResult> {
  const clean: Record<string, string> = {};

  for (const def of SETTINGS) {
    const raw = input[def.key];
    if (raw === undefined) continue;
    let value = String(raw).trim();

    if (def.type === "boolean") {
      value = value === "1" || value === "on" || value === "true" ? "1" : "0";
    } else if (def.type === "number") {
      const n = Number(value);
      if (!Number.isInteger(n)) return { ok: false, error: `${def.label} must be a whole number.` };
      if (def.min !== undefined && n < def.min) return { ok: false, error: `${def.label} must be at least ${def.min}.` };
      if (def.max !== undefined && n > def.max) return { ok: false, error: `${def.label} must be at most ${def.max}.` };
      value = String(n);
    } else if (def.type === "url") {
      if (value && !value.startsWith("/") && !value.startsWith("https://")) {
        return { ok: false, error: `${def.label} must be a site path or an https:// URL.` };
      }
      value = value.slice(0, 400);
    } else {
      value = value.slice(0, def.type === "textarea" ? 600 : 160);
    }
    clean[def.key] = value;
  }

  const min = Number(clean["economy.min_entry"] ?? BY_KEY.get("economy.min_entry")!.default);
  const max = Number(clean["economy.max_entry"] ?? BY_KEY.get("economy.max_entry")!.default);
  if (max < min) return { ok: false, error: "Maximum entry must be at least the minimum entry." };

  if (clean["economy.entry_presets"] !== undefined) {
    const presets = clean["economy.entry_presets"]
      .split(",")
      .map((v) => Number(v.trim()))
      .filter((n) => Number.isInteger(n) && n >= min && n <= max);
    if (presets.length === 0) {
      return { ok: false, error: "Add at least one entry amount within the minimum and maximum." };
    }
    clean["economy.entry_presets"] = [...new Set(presets)].sort((a, b) => a - b).join(",");
  }

  for (const [key, value] of Object.entries(clean)) {
    await run(
      `INSERT INTO site_settings (key, value, updated_by, updated_at)
       VALUES ($1,$2,$3,now())
       ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_by=EXCLUDED.updated_by, updated_at=now()`,
      [key, value, userId]
    );
  }
  return { ok: true };
}
