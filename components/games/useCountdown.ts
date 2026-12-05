"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Smoothly interpolates a server-provided countdown between polls, so timers
 * tick every frame instead of jumping once per fetch. The server remains the
 * only source of truth - this is purely visual.
 *
 * IMPORTANT: re-basing happens ONLY when `token` changes (a structural event
 * like "new round" / "new kick"). Poll responses carry a fresh msLeft but the
 * SAME token, so the bar glides monotonically instead of jumping back and
 * forth on every fetch. Pass a stable structural id as the token, never the
 * whole view object.
 */
export function useCountdown(msLeft: number | null | undefined, token: unknown): number {
  const [remaining, setRemaining] = useState<number>(msLeft ?? 0);
  const base = useRef({ left: msLeft ?? 0, at: Date.now(), token });

  useEffect(() => {
    if (base.current.token === token) return;
    base.current = { left: msLeft ?? 0, at: Date.now(), token };
    setRemaining(msLeft ?? 0);
  }, [token, msLeft]);

  useEffect(() => {
    const t = setInterval(() => {
      setRemaining(Math.max(0, base.current.left - (Date.now() - base.current.at)));
    }, 80);
    return () => clearInterval(t);
  }, []);

  return remaining;
}