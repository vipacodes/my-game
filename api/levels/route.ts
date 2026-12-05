import { NextRequest, NextResponse } from "next/server";
import { currentUserId } from "@/lib/session";
import {
  levelsOverview,
  startLevel,
  moveLevel,
  hammerLevel,
  extraMovesLevel,
  abandonLevel,
  levelScores,
} from "@/lib/levelRuntime";

export const dynamic = "force-dynamic";

/** GET: level catalogue + progress + economy (+ live attempt when signed in). */
export async function GET() {
  const uid = await currentUserId();
  const data = await levelsOverview(uid);
  return NextResponse.json({ ok: true, ...data });
}

/**
 * POST ops (signed-in only):
 *   start        { levelId }
 *   move         { from: [r,c], to: [r,c] }
 *   hammer       { r, c }
 *   extra-moves  {}
 *   abandon      {}
 *   scores       { levelId }   (read-only, but kept on POST for simplicity)
 */
export async function POST(req: NextRequest) {
  const uid = await currentUserId();
  if (!uid) return NextResponse.json({ ok: false, error: "Sign in to play adventure levels." }, { status: 401 });

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    /* empty body is fine for simple ops */
  }

  try {
    switch (body.op) {
      case "start": {
        const levelId = Number(body.levelId);
        if (!Number.isInteger(levelId)) throw new Error("Bad level.");
        return NextResponse.json({ ok: true, ...(await startLevel(uid, levelId)) });
      }
      case "move": {
        const from = body.from;
        const to = body.to;
        if (!Array.isArray(from) || !Array.isArray(to)) throw new Error("Malformed swap.");
        return NextResponse.json({ ok: true, ...(await moveLevel(uid, from as [number, number], to as [number, number])) });
      }
      case "hammer": {
        return NextResponse.json({ ok: true, ...(await hammerLevel(uid, Number(body.r), Number(body.c))) });
      }
      case "extra-moves": {
        return NextResponse.json({ ok: true, ...(await extraMovesLevel(uid)) });
      }
      case "abandon": {
        return NextResponse.json(await abandonLevel(uid));
      }
      case "scores": {
        const levelId = Number(body.levelId);
        if (!Number.isInteger(levelId)) throw new Error("Bad level.");
        return NextResponse.json({ ok: true, scores: await levelScores(levelId) });
      }
      default:
        throw new Error("Unknown operation");
    }
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message ?? "Something went wrong." }, { status: 400 });
  }
}