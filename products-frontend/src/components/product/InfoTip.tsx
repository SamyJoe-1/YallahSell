"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Tooltip, useTooltip } from "./Tooltip";

/**
 * A question-mark affordance with a real, styled tooltip.
 *
 * Deliberately NOT the native `title` attribute: that renders as an OS tooltip
 * with a browser-controlled delay and no styling, which is exactly the "basic
 * html" the brief rejected.
 *
 * The bubble itself is rendered through {@link Tooltip}, which portals it to
 * `document.body`. That is what stops the panels this lives in — all
 * `overflow-hidden` for their rounded corners — from slicing the text off at
 * their edge. See Tooltip.tsx for why no z-index could have fixed that.
 *
 * `placement` is now a PREFERENCE rather than a constraint: the bubble flips to
 * the other side on its own when the requested side would leave the viewport,
 * so a tip on a row flush against the top of the screen still renders whole.
 */
export function InfoTip({
  text,
  label,
  placement = "top",
  className,
}: {
  text: string;
  label?: string;
  placement?: "top" | "bottom";
  className?: string;
}) {
  const { ref, open, triggerProps } = useTooltip<HTMLButtonElement>();

  return (
    <span className={cn("relative inline-flex align-middle", className)}>
      <button
        type="button"
        aria-label={label ?? text}
        {...triggerProps}
        className="grid h-3.5 w-3.5 shrink-0 cursor-help place-items-center rounded-full border border-current opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--ring)]"
      >
        {/* A geometric "?" — the SVG is centred by its own viewBox, so it sits
            dead-centre regardless of font metrics (a text glyph never does). */}
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="h-3 w-3"
        >
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <path d="M12 17h.01" />
        </svg>
      </button>
      <Tooltip open={open} anchorRef={ref} text={text} placement={placement} />
    </span>
  );
}
