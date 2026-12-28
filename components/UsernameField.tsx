"use client";

import { useEffect, useRef, useState } from "react";

type Status = "idle" | "invalid" | "checking" | "available" | "taken" | "error";

const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

/**
 * Sign-up username input with live availability checking.
 *
 * As the player types (debounced, and only once the name passes the same
 * 3–20 letters/numbers/underscores rule the server enforces), it asks
 * /api/username — which checks the database without revealing any account
 * details — and shows "Checking…", "Available" or "Already taken" under the
 * field immediately, instead of waiting for the Register click. The server
 * still re-checks on submit (including the race where two people grab the
 * same name at once), so this is purely an early, friendly signal.
 */
export function UsernameField({ className }: { className?: string }) {
  const [value, setValue] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const requestId = useRef(0);

  useEffect(() => {
    const candidate = value.trim().toLowerCase();
    const id = ++requestId.current;

    if (!candidate) {
      setStatus("idle");
      setMessage("");
      return;
    }
    if (!USERNAME_RE.test(candidate)) {
      setStatus("invalid");
      setMessage("Use 3–20 characters: letters, numbers or underscores.");
      return;
    }
    if (candidate.startsWith("guest_") || candidate === "practice_bot") {
      setStatus("taken");
      setMessage("That username is reserved.");
      return;
    }

    setStatus("checking");
    setMessage("Checking availability…");
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/username?u=${encodeURIComponent(candidate)}`, {
          method: "GET",
          cache: "no-store",
        });
        if (id !== requestId.current) return; // a newer keystroke superseded us
        const data = (await res.json().catch(() => null)) as { available?: boolean; error?: string } | null;
        if (id !== requestId.current) return;
        if (!res.ok || !data || typeof data.available !== "boolean") {
          setStatus("error");
          setMessage(data?.error || "Couldn’t check that name right now — it will be checked again when you register.");
          return;
        }
        if (data.available) {
          setStatus("available");
          setMessage(`@${candidate} is available.`);
        } else {
          setStatus("taken");
          setMessage(`@${candidate} is already taken — try another.`);
        }
      } catch {
        if (id !== requestId.current) return;
        setStatus("error");
        setMessage("Couldn’t check that name right now — it will be checked again when you register.");
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [value]);

  const tone =
    status === "available"
      ? "text-emerald-300"
      : status === "taken" || status === "invalid"
        ? "text-rose-300"
        : "text-[#93A1B3]";

  return (
    <div>
      <input
        name="username"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Choose a username"
        required
        minLength={3}
        maxLength={20}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        aria-invalid={status === "taken" || status === "invalid" ? true : undefined}
        aria-describedby="username-hint username-status"
        className={className}
      />
      <p id="username-hint" className="mt-1.5 text-[11px] leading-relaxed text-[#93A1B3]">
        3–20 characters: letters, numbers or underscores. Every username is unique — no two players can share one.
      </p>
      <p id="username-status" role="status" aria-live="polite" className={`mt-1 min-h-4 text-[12px] font-semibold leading-snug ${tone}`}>
        {status === "checking" ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-white/25 border-t-[#2EC5FF]" aria-hidden />
            {message}
          </span>
        ) : (
          message
        )}
      </p>
    </div>
  );
}
