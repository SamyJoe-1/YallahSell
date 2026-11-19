"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/** Copies `text` to the clipboard; falls back to a hidden textarea on non-secure origins. */
export function CopyButton({
  text,
  label,
  doneLabel,
  className,
}: {
  text: string;
  label: string;
  doneLabel: string;
  className?: string;
}) {
  const [done, setDone] = React.useState(false);

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setDone(true);
    window.setTimeout(() => setDone(false), 1600);
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={label}
      className={cn(
        "rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-card)] px-2 py-1 text-[11px] font-semibold text-[var(--text-muted)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]",
        className,
      )}
    >
      {done ? doneLabel : label}
    </button>
  );
}
