/** Animated bio text styles — bought with Style Points, cosmetic only. */
export interface BioStyle {
  id: string;
  label: string;
  cost: number;
  description: string;
}

export const BIO_STYLES: BioStyle[] = [
  { id: "plain", label: "Classic", cost: 0, description: "Clean and simple" },
  { id: "neon", label: "Neon Glow", cost: 50, description: "Pulsing cyan glow" },
  { id: "gold", label: "Gold Shimmer", cost: 100, description: "Flowing gold shine" },
  { id: "royal", label: "Royal Pulse", cost: 200, description: "Violet-to-lime animated gradient" },
];

export function bioStyleById(id: string | null | undefined): BioStyle {
  return BIO_STYLES.find((s) => s.id === id) ?? BIO_STYLES[0];
}

export function parseOwnedStyles(raw: string | null | undefined): string[] {
  const list = String(raw ?? "plain").split(",").map((s) => s.trim()).filter(Boolean);
  return list.includes("plain") ? list : ["plain", ...list];
}

/** CSS class (globals.css) that animates a bio in this style. */
export function bioStyleClass(id: string | null | undefined): string {
  switch (id) {
    case "neon":
      return "bio-style-neon";
    case "gold":
      return "bio-style-gold";
    case "royal":
      return "bio-style-royal";
    default:
      return "";
  }
}
