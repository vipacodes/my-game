import { get } from "./db";

/** Homepage advertisement slot (single admin-managed row in platform_ads). */
export interface PlatformAd {
  title: string;
  body: string;
  imageUrl: string;
  ctaLabel: string;
  ctaHref: string;
}

export async function getPlatformAd(): Promise<PlatformAd | null> {
  try {
    const row = await get<any>("SELECT * FROM platform_ads ORDER BY id ASC LIMIT 1");
    if (!row || Number(row.is_active) !== 1 || !String(row.title ?? "").trim()) return null;
    return {
      title: String(row.title),
      body: String(row.body ?? ""),
      imageUrl: String(row.image_url ?? ""),
      ctaLabel: String(row.cta_label ?? ""),
      ctaHref: String(row.cta_href ?? ""),
    };
  } catch {
    return null;
  }
}
