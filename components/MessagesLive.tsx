"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Soft-refreshes chat views every 5s while the tab is visible. */
export function MessagesLive() {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 5000);
    return () => clearInterval(t);
  }, [router]);
  return null;
}
