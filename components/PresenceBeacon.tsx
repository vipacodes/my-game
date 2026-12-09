"use client";

import { useEffect } from "react";

/**
 * Keeps the signed-in player's presence fresh while any tab is open:
 * ping now, then every 20s while visible (and on return to the tab).
 * Rooms you host stay visible in open matches only while this runs.
 */
export function PresenceBeacon({ signedIn }: { signedIn: boolean }) {
  useEffect(() => {
    if (!signedIn) return;
    let stopped = false;

    const ping = () => {
      if (stopped || document.hidden) return;
      fetch("/api/presence", { method: "POST", keepalive: true }).catch(() => {});
    };
    const onVisible = () => {
      if (!document.hidden) ping();
    };

    ping();
    const t = setInterval(ping, 20000);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pageshow", onVisible);
    return () => {
      stopped = true;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pageshow", onVisible);
    };
  }, [signedIn]);

  return null;
}
