"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Username with copy-on-tap. Tapping the name copies it, and the small button
 * beside it does the same. Used anywhere a username is shown on its own
 * (never inside a link, so there is no nested interactive element).
 */
export function CopyUsername({
  username,
  className = "",
  textClassName = "",
  iconSize = 13,
  label = "username",
  showAt = true,
  buttonTitle,
}: {
  username: string;
  /** Wrapper classes. */
  className?: string;
  /** Classes for the tappable username text. */
  textClassName?: string;
  iconSize?: number;
  /** Used in the accessible label, e.g. "username" or "player username". */
  label?: string;
  showAt?: boolean;
  buttonTitle?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    []
  );

  const copy = async () => {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(username);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      try {
        const box = document.createElement("textarea");
        box.value = username;
        box.setAttribute("readonly", "");
        box.style.position = "fixed";
        box.style.top = "-1000px";
        box.style.opacity = "0";
        document.body.appendChild(box);
        box.select();
        box.setSelectionRange(0, username.length);
        ok = document.execCommand("copy");
        document.body.removeChild(box);
      } catch {
        ok = false;
      }
    }
    if (!ok) return;
    setCopied(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2000);
  };

  const tip = copied ? "Copied" : (buttonTitle ?? "Copy username");

  return (
    <span className={`inline-flex items-center gap-1.5 align-baseline ${className}`}>
      <button
        type="button"
        onClick={() => void copy()}
        title={tip}
        aria-label={`Copy ${label} @${username}`}
        className={`cursor-pointer rounded-[4px] text-left underline-offset-2 transition-colors hover:text-[#2EC5FF] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${textClassName}`}
      >
        {showAt ? `@${username}` : username}
      </button>
      <button
        type="button"
        onClick={() => void copy()}
        title={tip}
        aria-label={copied ? `${label} copied` : `Copy ${label}`}
        className={`grid h-6 w-6 shrink-0 place-items-center rounded-[5px] border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2EC5FF] ${
          copied
            ? "border-emerald-400/60 bg-emerald-400/15 text-emerald-300"
            : "border-white/15 bg-white/[0.05] text-[#93A1B3] hover:border-[#2EC5FF]/60 hover:text-[#2EC5FF]"
        }`}
      >
        {copied ? (
          <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="m5 12.5 4.5 4.5L19 7" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" width={iconSize} height={iconSize} fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <rect x="9" y="9" width="11" height="11" rx="2" />
            <path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3" />
          </svg>
        )}
      </button>
      <span role="status" aria-live="polite" className="sr-only">
        {copied ? "Username copied" : ""}
      </span>
    </span>
  );
}
