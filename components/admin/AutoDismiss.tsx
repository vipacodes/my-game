"use client";

import { useEffect, useState, type ReactNode } from "react";

/**
 * Shows a transient alert briefly, fades it out, then removes it and strips
 * its URL flags (e.g. ?saved=settings) so a refresh does not resurrect it.
 */
export function AutoDismiss({
  children,
  ms = 3000,
  clearKeys = ["saved"],
}: {
  children: ReactNode;
  ms?: number;
  clearKeys?: string[];
}) {
  const [visible, setVisible] = useState(true);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeAt = Math.max(0, ms - 300);
    const fadeTimer = window.setTimeout(() => setFading(true), fadeAt);
    const hideTimer = window.setTimeout(() => {
      setVisible(false);
      if (clearKeys.length > 0 && window.location.search) {
        const url = new URL(window.location.href);
        let changed = false;
        for (const key of clearKeys) {
          if (url.searchParams.has(key)) {
            url.searchParams.delete(key);
            changed = true;
          }
        }
        if (changed) window.history.replaceState(null, "", url.toString());
      }
    }, ms);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
    // clearKeys is a static literal at every call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ms]);

  if (!visible) return null;

  return (
    <div className={`transition-opacity duration-300 ${fading ? "pointer-events-none opacity-0" : "opacity-100"}`} aria-live="polite">
      {children}
    </div>
  );
}
