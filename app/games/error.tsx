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
      <span className="mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-amber-100 text-2xl text-amber-800" aria-hidden="true">
        !
      </span>
      <h1 className="font-display text-2xl font-extrabold text-slate-900">The game lobby couldn’t load</h1>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
        Something interrupted the lobby request. Try again, or return to the dashboard while we recover.
      </p>
      {error.digest && <p className="mt-3 font-mono text-xs text-slate-400">Reference: {error.digest}</p>}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-xl bg-[#4B3BA8] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#382b89] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4B3BA8]"
        >
          Try again
        </button>
        <Link
          href="/"
          className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4B3BA8]"
        >
          Back to dashboard
        </Link>
      </div>
    </main>
  );
}
