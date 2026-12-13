import { NextResponse } from "next/server";
import { currentUser } from "@/lib/session";
import { isPlatformOwner } from "@/lib/owner";
import {
  createSlide,
  deleteSlide,
  listAllSlides,
  moveSlide,
  setSlideActive,
  updateSlide,
  validateSlideInput,
} from "@/lib/slides";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const user = await currentUser();
  if (!isPlatformOwner(user)) return null;
  return user;
}

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  const items = await listAllSlides();
  return NextResponse.json({ items });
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
  const id = Math.floor(Number(body?.id));

  if (op === "toggle") {
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Valid slide id required." }, { status: 400 });
    const ok = await setSlideActive(id, !!body?.active);
    if (!ok) return NextResponse.json({ error: "Slide not found." }, { status: 404 });
    return NextResponse.json({ ok: true, id, active: !!body?.active });
  }

  if (op === "delete") {
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Valid slide id required." }, { status: 400 });
    const ok = await deleteSlide(id);
    if (!ok) return NextResponse.json({ error: "Slide not found." }, { status: 404 });
    return NextResponse.json({ ok: true, id });
  }

  if (op === "move") {
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Valid slide id required." }, { status: 400 });
    const dir = Number(body?.dir) < 0 ? -1 : 1;
    const ok = await moveSlide(id, dir as -1 | 1);
    return NextResponse.json({ ok, id });
  }

  if (op === "update") {
    if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Valid slide id required." }, { status: 400 });
    const check = validateSlideInput(body);
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
    const ok = await updateSlide(id, check.data);
    if (!ok) return NextResponse.json({ error: "Slide not found." }, { status: 404 });
    return NextResponse.json({ ok: true, id });
  }

  // create
  const check = validateSlideInput(body);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  const newId = await createSlide(check.data, Number(admin.id));
  return NextResponse.json({ ok: true, id: newId }, { status: 201 });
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
  const ok = await deleteSlide(id);
  if (!ok) return NextResponse.json({ error: "Slide not found." }, { status: 404 });
  return NextResponse.json({ ok: true, id });
}
