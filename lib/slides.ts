import { all, run } from "./db";

/**
 * Homepage promo slides (admin-managed). Rows live in `homepage_slides`
 * (supabase/migrations/20261208000000_nuzek_homepage.sql). The homepage
 * merges these with live tournament spotlights generated from real
 * tournament rows — admins never invent prize figures here.
 */

export type SlideTone = "emerald" | "fuchsia" | "sky" | "amber" | "zinc";

export interface HomepageSlide {
  id: number;
  eyebrow: string;
  title: string;
  sub: string;
  imageUrl: string;
  ctaLabel: string;
  ctaHref: string;
  tone: SlideTone;
  sortOrder: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

export interface SlideInput {
  eyebrow: string;
  title: string;
  sub: string;
  imageUrl: string;
  ctaLabel: string;
  ctaHref: string;
  tone: SlideTone;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
}

const TONES: SlideTone[] = ["emerald", "fuchsia", "sky", "amber", "zinc"];

function toSlide(r: any): HomepageSlide {
  return {
    id: Number(r.id),
    eyebrow: String(r.eyebrow ?? ""),
    title: String(r.title ?? ""),
    sub: String(r.sub ?? ""),
    imageUrl: String(r.image_url ?? ""),
    ctaLabel: String(r.cta_label ?? ""),
    ctaHref: String(r.cta_href ?? ""),
    tone: (TONES.includes(r.tone) ? r.tone : "emerald") as SlideTone,
    sortOrder: Number(r.sort_order ?? 0),
    isActive: Number(r.is_active ?? 1) === 1,
    startsAt: r.starts_at ?? null,
    endsAt: r.ends_at ?? null,
  };
}

export function validateSlideInput(raw: any): { ok: true; data: SlideInput } | { ok: false; error: string } {
  const title = String(raw?.title ?? "").trim().slice(0, 120);
  if (!title) return { ok: false, error: "Headline is required." };
  const eyebrow = String(raw?.eyebrow ?? "").trim().slice(0, 80);
  const sub = String(raw?.sub ?? "").trim().slice(0, 280);
  const imageUrl = String(raw?.imageUrl ?? raw?.image_url ?? "").trim().slice(0, 400);
  const ctaLabel = String(raw?.ctaLabel ?? raw?.cta_label ?? "").trim().slice(0, 60);
  const ctaHref = String(raw?.ctaHref ?? raw?.cta_href ?? "").trim().slice(0, 400);
  if (ctaLabel && !ctaHref) return { ok: false, error: "CTA button needs a link." };
  if (ctaHref && !ctaHref.startsWith("/") && !ctaHref.startsWith("https://")) {
    return { ok: false, error: "CTA link must be a site path or https URL." };
  }
  const toneRaw = String(raw?.tone ?? "emerald").trim().toLowerCase();
  const tone = (TONES.includes(toneRaw as SlideTone) ? toneRaw : "emerald") as SlideTone;
  const isActive = !(raw?.isActive === false || raw?.is_active === 0 || raw?.is_active === false);
  const parseDate = (v: any): string | null => {
    if (!v) return null;
    const d = new Date(String(v));
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  };
  const startsAt = parseDate(raw?.startsAt ?? raw?.starts_at);
  const endsAt = parseDate(raw?.endsAt ?? raw?.ends_at);
  if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
    return { ok: false, error: "End time must be after start time." };
  }
  return {
    ok: true,
    data: { eyebrow, title, sub, imageUrl, ctaLabel, ctaHref, tone, isActive, startsAt, endsAt },
  };
}

/** Active slides inside their schedule window, in display order. Never throws. */
export async function getActiveSlides(): Promise<HomepageSlide[]> {
  try {
    const rows = (await all(
      `SELECT * FROM homepage_slides
        WHERE is_active = 1
          AND (starts_at IS NULL OR starts_at <= now())
          AND (ends_at IS NULL OR ends_at > now())
        ORDER BY sort_order ASC, id ASC`
    )) as any[];
    return rows.map(toSlide);
  } catch {
    return [];
  }
}

export async function listAllSlides(): Promise<HomepageSlide[]> {
  const rows = (await all(
    `SELECT * FROM homepage_slides ORDER BY sort_order ASC, id ASC`
  )) as any[];
  return rows.map(toSlide);
}

export async function createSlide(data: SlideInput, createdBy: number): Promise<number> {
  const r = await run(
    `INSERT INTO homepage_slides (eyebrow, title, sub, image_url, cta_label, cta_href, tone, sort_order, is_active, starts_at, ends_at, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,
             (SELECT COALESCE(MAX(sort_order), 0) + 10 FROM homepage_slides),
             $8,$9,$10,$11) RETURNING id`,
    [
      data.eyebrow,
      data.title,
      data.sub,
      data.imageUrl,
      data.ctaLabel,
      data.ctaHref,
      data.tone,
      data.isActive ? 1 : 0,
      data.startsAt,
      data.endsAt,
      createdBy,
    ]
  );
  return Number(r.id ?? 0);
}

export async function updateSlide(
  id: number,
  data: SlideInput
): Promise<boolean> {
  const res = await run(
    `UPDATE homepage_slides
        SET eyebrow=$1, title=$2, sub=$3, image_url=$4, cta_label=$5, cta_href=$6,
            tone=$7, is_active=$8, starts_at=$9, ends_at=$10, updated_at=now()
      WHERE id=$11`,
    [
      data.eyebrow,
      data.title,
      data.sub,
      data.imageUrl,
      data.ctaLabel,
      data.ctaHref,
      data.tone,
      data.isActive ? 1 : 0,
      data.startsAt,
      data.endsAt,
      id,
    ]
  );
  return res.changes > 0;
}

export async function setSlideActive(id: number, active: boolean): Promise<boolean> {
  const res = await run("UPDATE homepage_slides SET is_active=$1, updated_at=now() WHERE id=$2", [
    active ? 1 : 0,
    id,
  ]);
  return res.changes > 0;
}

export async function deleteSlide(id: number): Promise<boolean> {
  const res = await run("DELETE FROM homepage_slides WHERE id=$1", [id]);
  return res.changes > 0;
}

/** Swap sort_order with the neighbour in the given direction (-1 up, +1 down). */
export async function moveSlide(id: number, dir: -1 | 1): Promise<boolean> {
  const rows = (await all(
    `SELECT id, sort_order FROM homepage_slides ORDER BY sort_order ASC, id ASC`
  )) as any[];
  const idx = rows.findIndex((r) => Number(r.id) === id);
  const swapIdx = idx + dir;
  if (idx < 0 || swapIdx < 0 || swapIdx >= rows.length) return false;
  const a = rows[idx];
  const b = rows[swapIdx];
  await run("UPDATE homepage_slides SET sort_order=$1, updated_at=now() WHERE id=$2", [
    Number(b.sort_order),
    Number(a.id),
  ]);
  await run("UPDATE homepage_slides SET sort_order=$1, updated_at=now() WHERE id=$2", [
    Number(a.sort_order),
    Number(b.id),
  ]);
  return true;
}
