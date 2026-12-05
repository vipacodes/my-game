import { notFound, redirect } from "next/navigation";
import { get } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Platform invitation link (spec §15.1): /join/<unguessable-code> -> tournament page. */
export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const t = await get<any>("SELECT id FROM tournaments WHERE share_code=$1", [code]);
  if (!t) notFound();
  redirect(`/tournaments/${t.id}`);
}
