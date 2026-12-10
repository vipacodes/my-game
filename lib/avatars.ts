export const AVATARS = [
  { key: "fox", name: "Ember Fox", title: "Quick-witted trickster", colors: ["#ffb34e", "#ed642e"] },
  { key: "dragon", name: "Jade Dragon", title: "A little brave, a lot legendary", colors: ["#69e2b2", "#148e8e"] },
  { key: "owl", name: "Moon Owl", title: "Calm eyes, clever plays", colors: ["#ffe5a4", "#d59243"] },
  { key: "lion", name: "Sun Lion", title: "Built for the big moment", colors: ["#ffd56c", "#e4772a"] },
  { key: "frog", name: "Moss Sprite", title: "Small hops, huge tactics", colors: ["#b9f66c", "#48bd55"] },
  { key: "panda", name: "Cloud Panda", title: "Soft look, sharp strategy", colors: ["#f7fbff", "#9eabd0"] },
  { key: "unicorn", name: "Star Unicorn", title: "A little magic in every match", colors: ["#ffc2f0", "#9c7bf4"] },
  { key: "wolf", name: "Frost Wolf", title: "Cool head, fearless play", colors: ["#c6efff", "#698bd2"] },
  { key: "slime", name: "Jelly Sprite", title: "Bouncy, bright, unpredictable", colors: ["#a6fff2", "#4d96ef"] },
  { key: "phoenix", name: "Flame Phoenix", title: "Always ready for a comeback", colors: ["#ffd263", "#f24d4d"] },
  { key: "raccoon", name: "Comet Raccoon", title: "A sneaky spark of mischief", colors: ["#d9e2f0", "#767e9c"] },
  { key: "robot", name: "Clockwork Bot", title: "Precision with a friendly face", colors: ["#9ff3f2", "#4a82c7"] },
] as const;

export type AvatarKey = (typeof AVATARS)[number]["key"];

const AVATAR_KEYS = new Set<string>(AVATARS.map((avatar) => avatar.key));

export function isAvatarKey(value: unknown): value is AvatarKey {
  return typeof value === "string" && AVATAR_KEYS.has(value);
}

/**
 * Cosmetic drops: avatars beyond the free starter set are bought with
 * Style Points (cosmetic-only currency). 0 = free for everyone.
 */
export const AVATAR_PRICES: Record<string, number> = {
  fox: 0,
  dragon: 0,
  owl: 0,
  lion: 0,
  frog: 50,
  panda: 50,
  slime: 50,
  wolf: 100,
  raccoon: 100,
  unicorn: 150,
  robot: 150,
  phoenix: 200,
};

export function avatarPrice(key: string): number {
  return AVATAR_PRICES[key] ?? 0;
}

export interface AvatarTier {
  label: "Starter" | "Rare" | "Epic" | "Legendary" | "Mythic";
  color: string;
}

/** Price-driven rarity tier, purely visual (tile frame, plaque and label). */
export function avatarTier(key: string): AvatarTier {
  const price = avatarPrice(key);
  if (price >= 200) return { label: "Mythic", color: "#FF5C8A" };
  if (price >= 150) return { label: "Legendary", color: "#E8B34B" };
  if (price >= 100) return { label: "Epic", color: "#A78BFA" };
  if (price > 0) return { label: "Rare", color: "#2EC5FF" };
  return { label: "Starter", color: "#93A1B3" };
}

/** Hex tint → rgba() string, for tier glows and hairlines. */
export function withAlpha(hex: string, alpha: number): string {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  const n = parseInt(full, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Owned set = free avatars + purchased ones + whatever is currently equipped (grandfathered). */
export function parseOwnedAvatars(raw: unknown, currentKey?: string | null): string[] {
  const owned = new Set<string>();
  for (const a of AVATARS) if (avatarPrice(a.key) === 0) owned.add(a.key);
  for (const part of String(raw ?? "").split(",")) {
    const key = part.trim();
    if (AVATAR_KEYS.has(key)) owned.add(key);
  }
  if (currentKey && AVATAR_KEYS.has(currentKey)) owned.add(currentKey);
  return [...owned];
}

/** A stable, varied default for existing players who have not picked one yet. */
export function avatarKeyForUser(value: unknown, userId: unknown): AvatarKey {
  if (isAvatarKey(value)) return value;
  const id = Number(userId);
  const index = Number.isSafeInteger(id) && id > 0 ? (id - 1) % AVATARS.length : 0;
  return AVATARS[index].key;
}
