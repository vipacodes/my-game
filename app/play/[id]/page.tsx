import { notFound, redirect } from "next/navigation";
import { roomView } from "@/lib/gameRuntime";
import { currentUser } from "@/lib/session";
import { GameClient } from "@/components/GameClient";

export const dynamic = "force-dynamic";

export default async function PlayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const roomId = Number(id);
  if (!Number.isInteger(roomId) || roomId <= 0) notFound();

  const user = await currentUser();
  if (!user) redirect("/login?error=Sign+in+to+join+a+match");
  const view = await roomView(roomId, Number(user.id));
  if (!view) notFound();

  // Word Frenzy plays edge-to-edge on phones (the arena fills the width).
  const bareWord = view.game === "wordfrenzy" && view.state !== "lobby";

  return (
    <div
      className={
        bareWord
          ? "-mx-4 text-slate-100 sm:mx-auto sm:max-w-6xl sm:rounded-[8px] sm:border sm:border-slate-800 sm:bg-[#0D1017] sm:p-6 sm:shadow-xl"
          : "mx-auto max-w-6xl rounded-[8px] border border-slate-800 bg-[#0D1017] p-4 text-slate-100 shadow-xl sm:p-6"
      }
    >
      <GameClient roomId={roomId} initial={view} signedIn={!!user} />
    </div>
  );
}
