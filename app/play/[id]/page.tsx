import { notFound } from "next/navigation";
import { roomView } from "@/lib/gameRuntime";
import { currentUser } from "@/lib/session";
import { GameClient } from "@/components/GameClient";

export const dynamic = "force-dynamic";

export default async function PlayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const roomId = Number(id);
  if (!Number.isInteger(roomId) || roomId <= 0) notFound();

  const user = await currentUser();
  const view = await roomView(roomId, user ? Number(user.id) : null);
  if (!view) notFound();

  return (
    <div className="mx-auto max-w-6xl rounded-[8px] border border-slate-800 bg-[#0D1017] p-4 text-slate-100 shadow-xl sm:p-6">
      <GameClient roomId={roomId} initial={view} signedIn={!!user} />
    </div>
  );
}
