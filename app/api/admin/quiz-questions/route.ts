import { NextResponse } from "next/server";
import { all, get, run } from "@/lib/db";
import { currentUser } from "@/lib/session";
import { isPlatformOwner } from "@/lib/owner";
import { normalizeAnswer } from "@/lib/games/quiz";

export const dynamic = "force-dynamic";

function normalizePromptKey(s: string): string {
  return String(s ?? "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");
}

interface ValidatedQuestion {
  category: string;
  kind: "mcq" | "emoji";
  prompt: string;
  answer: string;
  options: [string, string, string, string];
  difficulty: 1 | 2 | 3;
  active: 0 | 1;
}

function validateQuestionInput(raw: any): { ok: true; data: ValidatedQuestion } | { ok: false; error: string } {
  const category = String(raw?.category ?? "").trim().slice(0, 48);
  if (!category) return { ok: false, error: "Category is required." };

  const kindRaw = String(raw?.kind ?? "mcq").trim().toLowerCase();
  if (kindRaw !== "mcq" && kindRaw !== "emoji") {
    return { ok: false, error: "Kind must be 'mcq' or 'emoji'." };
  }

  const prompt = String(raw?.prompt ?? "").trim().slice(0, 280);
  if (!prompt) return { ok: false, error: "Prompt is required." };

  if (!Array.isArray(raw?.options) || raw.options.length !== 4) {
    return { ok: false, error: "Exactly 4 answer options are required." };
  }
  const opts = raw.options.map((o: any) => String(o ?? "").trim().slice(0, 120));
  if (opts.some((o: string) => !o)) {
    return { ok: false, error: "All 4 options must be non-empty." };
  }
  if (new Set(opts.map(normalizeAnswer)).size !== 4) {
    return { ok: false, error: "All 4 options must be distinct." };
  }

  const answerRaw = String(raw?.answer ?? "").trim();
  const matched = opts.find((o: string) => normalizeAnswer(o) === normalizeAnswer(answerRaw));
  if (!matched) {
    return { ok: false, error: "Correct answer must match one of the 4 options." };
  }

  const diffNum = Math.round(Number(raw?.difficulty ?? 1));
  const difficulty: 1 | 2 | 3 = diffNum === 3 ? 3 : diffNum === 2 ? 2 : 1;
  const active: 0 | 1 = raw?.active === 0 || raw?.active === false ? 0 : 1;

  return {
    ok: true,
    data: {
      category,
      kind: kindRaw,
      prompt,
      answer: matched,
      options: opts as [string, string, string, string],
      difficulty,
      active,
    },
  };
}

async function requireAdmin() {
  const user = await currentUser();
  if (!isPlatformOwner(user)) return null;
  return user;
}

async function bankHealth() {
  const totals = (await get<any>(
    `SELECT
       COUNT(*)::int AS total,
       COUNT(*) FILTER (WHERE active = 1)::int AS active,
       COUNT(*) FILTER (WHERE active = 0)::int AS inactive,
       COUNT(*) FILTER (WHERE active = 1 AND options_json IS NOT NULL)::int AS playable
     FROM quiz_questions`
  )) ?? { total: 0, active: 0, inactive: 0, playable: 0 };

  const categories = await all<{ category: string; active: number; total: number }>(
    `SELECT category,
            COUNT(*) FILTER (WHERE active = 1)::int AS active,
            COUNT(*)::int AS total
       FROM quiz_questions
      GROUP BY category
      ORDER BY category ASC`
  );

  const seenTotals = (await get<any>(
    `SELECT COUNT(*)::int AS total_views,
            COUNT(DISTINCT user_id)::int AS tracked_players
       FROM quiz_seen_questions`
  )) ?? { total_views: 0, tracked_players: 0 };

  const topReaders = await all<{
    user_id: number;
    username: string;
    display_name: string | null;
    seen_count: number;
  }>(
    `SELECT s.user_id, u.username, u.display_name, COUNT(*)::int AS seen_count
       FROM quiz_seen_questions s
       JOIN users u ON u.id = s.user_id
       JOIN quiz_questions q ON q.id = s.question_id AND q.active = 1
      WHERE u.username <> 'practice_bot'
      GROUP BY s.user_id, u.username, u.display_name
      ORDER BY seen_count DESC
      LIMIT 5`
  );

  return {
    total: Number(totals.total ?? 0),
    active: Number(totals.active ?? 0),
    inactive: Number(totals.inactive ?? 0),
    playable: Number(totals.playable ?? 0),
    categories: categories.map((c) => ({
      category: c.category,
      active: Number(c.active ?? 0),
      total: Number(c.total ?? 0),
    })),
    totalViews: Number(seenTotals.total_views ?? 0),
    trackedPlayers: Number(seenTotals.tracked_players ?? 0),
    topReaders: topReaders.map((r) => ({
      userId: Number(r.user_id),
      username: r.username,
      name: r.display_name || r.username,
      seenCount: Number(r.seen_count ?? 0),
      pct: totals.playable > 0 ? Math.min(100, Math.round((Number(r.seen_count ?? 0) / Number(totals.playable)) * 100)) : 0,
    })),
  };
}

export async function GET(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const category = (url.searchParams.get("category") ?? "").trim();
  const status = (url.searchParams.get("status") ?? "all").trim();
  const limit = Math.min(100, Math.max(10, Math.floor(Number(url.searchParams.get("limit") ?? 25) || 25)));
  const offset = Math.max(0, Math.floor(Number(url.searchParams.get("offset") ?? 0) || 0));

  const where: string[] = [];
  const params: any[] = [];
  let idx = 1;

  if (status === "active") {
    where.push("qq.active = 1");
  } else if (status === "inactive") {
    where.push("qq.active = 0");
  }
  if (category) {
    where.push(`qq.category = $${idx++}`);
    params.push(category);
  }
  if (q) {
    where.push(`(qq.prompt ILIKE $${idx} OR qq.answer ILIKE $${idx} OR qq.category ILIKE $${idx})`);
    params.push(`%${q}%`);
    idx++;
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const countRow = await get<{ cnt: number }>(`SELECT COUNT(*)::int AS cnt FROM quiz_questions qq ${whereSql}`, params);

  const rows = await all<any>(
    `SELECT qq.id, qq.category, qq.kind, qq.prompt, qq.answer, qq.options_json, qq.difficulty, qq.active,
            COALESCE(s.seen_count, 0)::int AS seen_count
       FROM quiz_questions qq
       LEFT JOIN (
         SELECT question_id, COUNT(*)::int AS seen_count
           FROM quiz_seen_questions
          GROUP BY question_id
       ) s ON s.question_id = qq.id
       ${whereSql}
      ORDER BY qq.id DESC
      LIMIT $${idx++} OFFSET $${idx++}`,
    [...params, limit, offset]
  );

  const items = rows.map((r) => {
    let options: string[] = [];
    try {
      const parsed = r.options_json ? JSON.parse(r.options_json) : [];
      if (Array.isArray(parsed)) options = parsed.map(String);
    } catch {
      options = [];
    }
    return {
      id: Number(r.id),
      category: r.category,
      kind: r.kind,
      prompt: r.prompt,
      answer: r.answer,
      options,
      difficulty: Number(r.difficulty ?? 1),
      active: Number(r.active ?? 1) === 1,
      seenCount: Number(r.seen_count ?? 0),
    };
  });

  const health = await bankHealth();
  return NextResponse.json({
    items,
    filteredTotal: Number(countRow?.cnt ?? 0),
    limit,
    offset,
    health,
  });
}

export async function POST(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const op = String(body?.op ?? "create");

  if (op === "toggle") {
    const id = Math.floor(Number(body?.id));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Valid question id required." }, { status: 400 });
    }
    const nextActive = body?.active ? 1 : 0;
    const res = await run("UPDATE quiz_questions SET active=$1 WHERE id=$2", [nextActive, id]);
    if (res.changes === 0) return NextResponse.json({ error: "Question not found." }, { status: 404 });
    return NextResponse.json({ ok: true, id, active: nextActive === 1, health: await bankHealth() });
  }

  if (op === "delete") {
    const id = Math.floor(Number(body?.id));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Valid question id required." }, { status: 400 });
    }
    const res = await run("DELETE FROM quiz_questions WHERE id=$1", [id]);
    if (res.changes === 0) return NextResponse.json({ error: "Question not found." }, { status: 404 });
    return NextResponse.json({ ok: true, id, health: await bankHealth() });
  }

  if (op === "update") {
    const id = Math.floor(Number(body?.id));
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Valid question id required." }, { status: 400 });
    }
    const check = validateQuestionInput(body);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
    const d = check.data;

    // Duplicate prompt guard (excluding self).
    const existing = await all<{ id: number; prompt: string }>(
      "SELECT id, prompt FROM quiz_questions WHERE id <> $1",
      [id]
    );
    const key = normalizePromptKey(d.prompt);
    const dup = existing.find((e) => normalizePromptKey(e.prompt) === key);
    if (dup) {
      return NextResponse.json(
        { error: `Duplicate prompt already exists on question #${dup.id}.` },
        { status: 409 }
      );
    }

    const res = await run(
      `UPDATE quiz_questions
          SET category=$1, kind=$2, prompt=$3, answer=$4, options_json=$5, difficulty=$6, active=$7
        WHERE id=$8`,
      [d.category, d.kind, d.prompt, d.answer, JSON.stringify(d.options), d.difficulty, d.active, id]
    );
    if (res.changes === 0) return NextResponse.json({ error: "Question not found." }, { status: 404 });
    return NextResponse.json({ ok: true, id, health: await bankHealth() });
  }

  if (op === "bulk") {
    const rawItems = Array.isArray(body?.items) ? body.items : null;
    if (!rawItems || rawItems.length === 0) {
      return NextResponse.json({ error: "Provide a non-empty JSON array of questions." }, { status: 400 });
    }
    if (rawItems.length > 250) {
      return NextResponse.json({ error: "Import at most 250 questions per batch." }, { status: 400 });
    }

    const existing = await all<{ prompt: string }>("SELECT prompt FROM quiz_questions");
    const seenPrompts = new Set(existing.map((e) => normalizePromptKey(e.prompt)));

    let inserted = 0;
    const duplicates: string[] = [];
    const invalid: { index: number; error: string }[] = [];

    for (let i = 0; i < rawItems.length; i++) {
      const check = validateQuestionInput(rawItems[i]);
      if (!check.ok) {
        invalid.push({ index: i + 1, error: check.error });
        continue;
      }
      const d = check.data;
      const key = normalizePromptKey(d.prompt);
      if (seenPrompts.has(key)) {
        duplicates.push(d.prompt.slice(0, 60));
        continue;
      }
      seenPrompts.add(key);
      // eslint-disable-next-line no-await-in-loop
      await run(
        `INSERT INTO quiz_questions (category, kind, prompt, answer, options_json, difficulty, active)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [d.category, d.kind, d.prompt, d.answer, JSON.stringify(d.options), d.difficulty, d.active]
      );
      inserted++;
    }

    return NextResponse.json({
      ok: true,
      inserted,
      duplicateCount: duplicates.length,
      invalidCount: invalid.length,
      duplicates: duplicates.slice(0, 10),
      invalid: invalid.slice(0, 10),
      health: await bankHealth(),
    });
  }

  // Default: single create.
  const check = validateQuestionInput(body);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  const d = check.data;

  const existing = await all<{ id: number; prompt: string }>("SELECT id, prompt FROM quiz_questions");
  const key = normalizePromptKey(d.prompt);
  const dup = existing.find((e) => normalizePromptKey(e.prompt) === key);
  if (dup) {
    return NextResponse.json(
      { error: `Duplicate prompt already exists on question #${dup.id}.` },
      { status: 409 }
    );
  }

  const r = await run(
    `INSERT INTO quiz_questions (category, kind, prompt, answer, options_json, difficulty, active)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
    [d.category, d.kind, d.prompt, d.answer, JSON.stringify(d.options), d.difficulty, d.active]
  );

  return NextResponse.json({ ok: true, id: r.id, health: await bankHealth() }, { status: 201 });
}

export async function PATCH(req: Request) {
  return POST(req);
}

export async function DELETE(req: Request) {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const url = new URL(req.url);
  const id = Math.floor(Number(url.searchParams.get("id")));
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Valid ?id= required." }, { status: 400 });
  }
  const res = await run("DELETE FROM quiz_questions WHERE id=$1", [id]);
  if (res.changes === 0) return NextResponse.json({ error: "Question not found." }, { status: 404 });
  return NextResponse.json({ ok: true, id, health: await bankHealth() });
}
