"use client";

import { useEffect } from "react";

/**
 * Instant click feedback for slow server-round-trip buttons:
 * submit buttons lock + dim the moment a valid form is submitted, links
 * dim on click. Prevents blind double-clicks while the server responds.
 */
export function ClickFeedback() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement)?.closest?.("button, a");
      if (!el || el instanceof Element === false) return;
      const btn = el as HTMLButtonElement;
      const isSubmit = btn.tagName === "BUTTON" && (btn.type === "submit" || btn.closest("form") !== null);
      if (isSubmit) {
        const form = (btn as HTMLButtonElement).form;
        if (form && !form.checkValidity()) return;
        btn.classList.add("nz-busy");
        btn.setAttribute("aria-busy", "true");
        window.setTimeout(() => {
          btn.classList.remove("nz-busy");
          btn.removeAttribute("aria-busy");
        }, 5000);
        return;
      }
      if (el.tagName === "A") {
        el.classList.add("nz-busy");
        window.setTimeout(() => el.classList.remove("nz-busy"), 1200);
      }
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
