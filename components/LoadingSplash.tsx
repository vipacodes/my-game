"use client";

import { useEffect, useState } from "react";
import { LogoMark, type LogoVariant } from "@/components/Logo";
import { hasVisited, markVisited } from "@/lib/preferencesClient";

/** NUZEK GAMES launch splash: logo + load bar for ~3s, once per 30 days (remembered via cookie). */
export function LoadingSplash({ variant = "player" }: { variant?: LogoVariant }) {
  const [show, setShow] = useState(true);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let seen = false;
    try {
      seen = window.sessionStorage.getItem("nuzek-splash") === "1" || hasVisited();
    } catch {
      seen = false;
    }
    if (seen) {
      setShow(false);
      return;
    }
    const t1 = setTimeout(() => setLeaving(true), 3000);
    const t2 = setTimeout(() => {
      setShow(false);
      markVisited();
      try {
        window.sessionStorage.setItem("nuzek-splash", "1");
      } catch {
        /* private mode — splash simply shows again next launch */
      }
    }, 3400);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (!show) return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-[100] flex flex-col items-center justify-center gap-5 bg-[#0B0F14] transition-opacity duration-300 ${
        leaving ? "opacity-0" : "opacity-100"
      }`}
    >
      <div className="animate-pulse">
        <LogoMark size={84} variant={variant} />
      </div>
      <div className="text-center leading-none">
        <p className="font-display text-[30px] font-extrabold italic tracking-tight text-[#F5F7FA]">
          NUZEK <span className={variant === "admin" ? "text-[#C084FC]" : "text-[#D7FF3F]"}>{variant === "admin" ? "ADMIN" : "GAMES"}</span>
        </p>
        <p className="mt-2 font-data text-[11px] font-semibold uppercase tracking-[0.3em] text-[#93A1B3]">
          {variant === "admin" ? "Loading control panel" : "Loading arena"}
        </p>
      </div>
      <div className="h-1 w-44 overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full animate-nz-load rounded-full ${variant === "admin" ? "bg-[#A855F7]" : "bg-[#2EC5FF]"}`}
          style={{ animationDuration: "2.8s" }}
        />
      </div>
    </div>
  );
}
