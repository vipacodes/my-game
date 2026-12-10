"use client";

import { useFormStatus } from "react-dom";
import { LoadingOverlay } from "./LoadingOverlay";

/**
 * Client wrappers for server-action forms.
 *
 * Progress comes from `useFormStatus`, which React clears as soon as the
 * submission settles — including a failed request. A hand-rolled
 * onSubmit/loading flag stayed up forever when an action errored or the
 * connection dropped, which read as an infinite "Creating your match…".
 */

function PendingButton({
  children,
  className,
  title,
  label,
}: {
  children: React.ReactNode;
  className?: string;
  title?: string;
  label: string;
}) {
  const { pending } = useFormStatus();
  return (
    <>
      {pending && <LoadingOverlay label={label} />}
      <button type="submit" className={className} title={title} disabled={pending}>
        {children}
      </button>
    </>
  );
}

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
  children: React.ReactNode;
  className?: string;
  label?: string;
  title?: string;
  extra?: React.ReactNode;
}) {
  return (
    <form action={action} className="contents">
      <input type="hidden" name={name} value={value} />
      {extra}
      <PendingButton className={className} title={title} label={label}>
        {children}
      </PendingButton>
    </form>
  );
}

/** Submit button for a form that already exists (e.g. the host panel). */
export function SubmitButton({
  children,
  className,
  label = "Creating your match…",
  title,
}: {
  children: React.ReactNode;
  className?: string;
  label?: string;
  title?: string;
}) {
  return (
    <PendingButton className={className} title={title} label={label}>
      {children}
    </PendingButton>
  );
}
