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

/** A stable, varied default for existing players who have not picked one yet. */
export function avatarKeyForUser(value: unknown, userId: unknown): AvatarKey {
  if (isAvatarKey(value)) return value;
  const id = Number(userId);
  const index = Number.isSafeInteger(id) && id > 0 ? (id - 1) % AVATARS.length : 0;
  return AVATARS[index].key;
}
