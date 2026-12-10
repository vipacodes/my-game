"use client";

import { useEffect, useState, type ReactNode } from "react";
import { LoadingOverlay } from "./LoadingOverlay";

/**
 * Client wrapper for server-action forms: shows the progress overlay the
 * moment the user taps, and keeps it up through the redirect. Use for any
 * button that submits a server action (Host / Practice / etc).
 */
export function SubmitOverlay({
  action,
  name,
  value,
  children,
  className,
  label = "Preparing your match…",
  title,
  extra,
}: {
  action: (formData: FormData) => void | Promise<void>;
  name: string;
  value: string;
  children: ReactNode;
  className?: string;
  label?: string;
  title?: string;
  extra?: ReactNode;
}) {
  const [loading, setLoading] = useState(false);
  // Watchdog: a stalled server action must never leave a button locked forever.
  useEffect(() => {
    if (!loading) return;
    const t = window.setTimeout(() => setLoading(false), 25000);
    return () => window.clearTimeout(t);
  }, [loading]);
  return (
    <>
      {loading && <LoadingOverlay label={label} />}
      <form action={action} onSubmit={() => setLoading(true)} className="contents">
        <input type="hidden" name={name} value={value} />
        {extra}
        <button type="submit" className={className} title={title} disabled={loading}>
          {children}
        </button>
      </form>
    </>
  );
}

/** Submit button for a form that already exists (e.g. the host panel). */
export function SubmitButton({
  children,
  className,
  label = "Creating your match…",
  title,
}: {
  children: ReactNode;
  className?: string;
  label?: string;
  title?: string;
}) {
  const [loading, setLoading] = useState(false);
  // Watchdog: if the action stalls, release the button instead of spinning forever.
  useEffect(() => {
    if (!loading) return;
    const t = window.setTimeout(() => setLoading(false), 25000);
    return () => window.clearTimeout(t);
  }, [loading]);
  return (
    <>
      {loading && <LoadingOverlay label={label} />}
      <button
        type="submit"
        className={className}
        title={title}
        disabled={loading}
        onClick={(event) => {
          // Don't lock the form into a loading state when native validation
          // blocks submission (for example, before the host confirms an entry fee).
          if (!event.currentTarget.form || event.currentTarget.form.checkValidity()) setLoading(true);
        }}
      >
        {children}
      </button>
    </>
  );
}