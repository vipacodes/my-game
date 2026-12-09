"use client";

import { useEffect } from "react";
import Link from "next/link";

export default function GamesError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Games route render failed", error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center px-6 text-center">
      <span className="mb-4 grid h-12 w-12 place-items-center rounded-[8px] border border-amber-200/30 bg-amber-300/10 font-data text-2xl font-bold text-amber-200" aria-hidden="true">
        !
      </span>
      <h1 className="font-display text-[30px] leading-none text-[#F5F7FA]">The game lobby couldn’t load</h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-[#93A1B3]">
        Something interrupted the lobby request. Try again, or return to the dashboard while we recover.
      </p>
      {error.digest && <p className="mt-3 font-data text-xs text-[#93A1B3]">Reference: {error.digest}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button type="button" onClick={reset} className="club-solid px-4 py-2.5 text-sm">
          Try again
        </button>
        <Link href="/" className="club-ghost px-4 py-2.5 text-sm">
          Back to dashboard
        </Link>
      </div>
    </main>
  );
}
