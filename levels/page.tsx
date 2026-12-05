import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// Adventure mode was pulled for a from-scratch rebuild; the map route now
// points at practice.
export default function LevelsPage() {
  redirect("/practice");
}
