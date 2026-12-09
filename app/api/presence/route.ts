import { NextResponse } from "next/server";
import { currentUserId } from "@/lib/session";
import { touchPresence } from "@/lib/presence";

export const dynamic = "force-dynamic";

/** Heartbeat: open tabs POST every 20s so hosted rooms stay listed only while the host is actually here. */
export async function POST() {
  const uid = await currentUserId();
  if (!uid) return NextResponse.json({ ok: false }, { status: 401 });
  try {
    await touchPresence(uid);
    return NextResponse.json({ ok: true, at: new Date().toISOString() });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
