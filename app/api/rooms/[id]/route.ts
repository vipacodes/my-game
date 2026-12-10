import { NextRequest, NextResponse } from "next/server";
import { fastUserId } from "@/lib/session";
import {
  roomView,
  getRoom,
  submitAction,
  joinRoom,
  startRoom,
  leaveRoom,
  sendChat,
  rematchRoom,
  setPracticeDifficulty,
  setPracticeColor,
  undoRoom,
} from "@/lib/gameRuntime";
import { botStep } from "@/lib/practiceBot";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Poll endpoint. Timed games advance their clocks on read, so the server -
 *  never the client - owns time. */
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const roomId = Number(id);
  if (!Number.isInteger(roomId)) return NextResponse.json({ error: "Bad room id" }, { status: 400 });
  const uid = await fastUserId();
  try {
    // Read the room once: pass it to the practice bot and (when the bot did
    // not move) reuse it for the view instead of re-reading per poll.
    const hint = await getRoom(roomId).catch(() => null);
    let stepped = false;
    if (hint && Number(hint.is_practice) === 1 && hint.state === "playing") {
      stepped = await botStep(roomId, false, hint).catch(() => false);
    }
    const view = await roomView(roomId, uid, stepped ? undefined : hint ?? undefined);
    if (!view) return NextResponse.json({ error: "Match not found" }, { status: 404 });
    return NextResponse.json(view);
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || "Could not load match" }, { status: 400 });
  }
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const roomId = Number(id);
  const uid = await fastUserId();
  if (!uid) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  let body: any = {};
  try {
    body = await req.json();
  } catch {
    /* empty body is fine for simple ops */
  }

  try {
    switch (body.op) {
      case "action":
        await submitAction(roomId, uid, body.payload);
        break;
      case "join": {
        const room = await getRoom(roomId);
        if (!room) throw new Error("Match not found.");
        if (Number(room.entry_fee) > 0 && Number(body.confirmedFee) !== Number(room.entry_fee)) {
          throw new Error(`Confirm the host-set entry fee of ${room.entry_fee} credits before joining.`);
        }
        await joinRoom(roomId, uid);
        break;
      }
      case "start":
        await startRoom(roomId, uid);
        break;
      case "leave":
        await leaveRoom(roomId, uid);
        break;
      case "rematch":
        await rematchRoom(roomId, uid);
        break;
      case "set-difficulty":
        await setPracticeDifficulty(roomId, uid, String(body.difficulty ?? ""));
        break;
      case "set-color":
        await setPracticeColor(roomId, uid, String(body.color ?? ""));
        break;
      case "undo":
        await undoRoom(roomId, uid);
        break;
      case "chat":
        await sendChat(roomId, uid, String(body.body ?? ""));
        break;
      default:
        throw new Error("Unknown operation");
    }
    return NextResponse.json({ ok: true, view: await roomView(roomId, uid) });
  } catch (e: any) {
    // Always return the authoritative view so the client resynchronises after a rejected move.
    let view = null;
    try {
      view = await roomView(roomId, uid);
    } catch {
      /* ignore */
    }
    return NextResponse.json({ ok: false, error: e?.message || "Action rejected", view }, { status:400 });
  }
}
