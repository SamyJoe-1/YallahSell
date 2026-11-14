"use client";

import * as React from "react";
import { Button } from "@/components/ui/Button";

export const COOLDOWN_SEC = 60;

/**
 * "Send test request" button. For merchants the server allows one per minute (per
 * store per tab), so after each click the button counts down. Staff pass `limited={false}`.
 * The server is the real gate — this only keeps the UI honest and saves a doomed click.
 */
export function TestButton({
  limited,
  label,
  loading,
  disabled,
  onSend,
}: {
  limited: boolean;
  label: string;
  loading?: boolean;
  disabled?: boolean;
  /** Must resolve when finished; a thrown cooldown error also starts the countdown. */
  onSend: () => Promise<void>;
}) {
  const [left, setLeft] = React.useState(0);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (left <= 0) return;
    const id = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left]);

  const click = async (): Promise<void> => {
    setBusy(true);
    try {
      await onSend();
    } finally {
      if (limited) setLeft(COOLDOWN_SEC);
      setBusy(false);
    }
  };

  return (
    <Button
      size="sm"
      variant="accent"
      disabled={disabled || busy || left > 0}
      loading={loading || busy}
      onClick={() => void click()}
    >
      {left > 0 ? `${label} (${left}s)` : label}
    </Button>
  );
}

/** 60 s countdown for merchants (`limited`). The server is the real gate; this keeps the UI honest. */
export function useCooldown(limited: boolean): { left: number; start: () => void } {
  const [left, setLeft] = React.useState(0);
  React.useEffect(() => {
    if (left <= 0) return;
    const id = window.setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left]);
  return { left, start: () => limited && setLeft(COOLDOWN_SEC) };
}
