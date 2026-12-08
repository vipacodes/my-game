"use client";

import { type ReactNode } from "react";
import { SubmitOverlay } from "@/components/SubmitOverlay";
import { btn } from "@/components/ui";

/**
 * Per-card Practice button: starts a free practice room against the house bot.
 */
export function PracticeButton({
  game,
  action,
  label = "Practice",
  loadingLabel = "Starting practice…",
  className,
  children,
}: {
  game: string;
  action: (formData: FormData) => void | Promise<void>;
  label?: string;
  loadingLabel?: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <SubmitOverlay
      action={action}
      name="game"
      value={game}
      className={className ?? `${btn.amberSm} press w-full justify-center`}
      label={loadingLabel}
      title="Play instantly against the house practice bot"
    >
      {children ?? label}
    </SubmitOverlay>
  );
}
