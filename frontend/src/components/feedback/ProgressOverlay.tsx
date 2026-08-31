"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

/**
 * The app's long-operation screen: a scrim, a card, a real percentage, and the
 * PHASES that percentage is made of.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ WHY THIS IS A SHARED COMPONENT AND NOT A SPINNER IN THE IMPORT WIZARD
 * ═════════════════════════════════════════════════════════════════════════════
 * A spinner says "something is happening". For an operation that takes eight
 * seconds and touches two thousand of the user's own records, that is not
 * enough information to stop them reloading the tab — and reloading the tab
 * halfway through an import is how you find out what partial success means.
 *
 * What actually calms someone down is knowing WHICH PART is running and how far
 * through it is. So the contract is a list of phases plus a fraction, and every
 * long operation in the dashboard can describe itself that way: an import, a
 * bulk assign, a report build, a cache flush.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ EVERY NUMBER ON SCREEN IS REAL
 * ═════════════════════════════════════════════════════════════════════════════
 * There is no fake creep, no `setInterval` nudging the bar towards 90% while
 * nothing happens. A bar that advances on a timer teaches users that the bar is
 * a lie, and after that they ignore the real one too. If a phase genuinely
 * cannot report progress, it says so by leaving `value` undefined and the bar
 * renders INDETERMINATE — an honest "working" is worth more than a dishonest
 * 60%.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ IT IS A PORTAL, AND IT TRAPS THE PAGE
 * ═════════════════════════════════════════════════════════════════════════════
 * Portalled to `<body>` for the same reason the toast host is: it must not
 * inherit the transform, overflow or stacking context of whatever panel
 * happened to launch it. Body scroll is frozen and, unless the caller supplies
 * `onCancel`, there is deliberately NO way out — a half-written import is not
 * something to let someone click away from by accident. Escape is swallowed for
 * the same reason.
 */

export interface ProgressPhase {
  key: string;
  label: string;
  /** Shown under the label while this phase is the active one. */
  detail?: string;
}

export interface ProgressOverlayProps {
  open: boolean;
  title: string;
  /** One line under the title. The what, not the how. */
  subtitle?: string;
  phases: ProgressPhase[];
  /** `key` of the phase currently running. Everything before it reads as done. */
  activeKey: string;
  /**
   * 0–1 within the WHOLE operation, not within the phase.
   *
   * Undefined = this operation cannot say, and the bar goes indeterminate
   * rather than inventing a number.
   */
  value?: number;
  /** e.g. "1,204 of 1,842 orders". Rendered beside the percentage. */
  counter?: string;
  /**
   * Supplying this renders a Cancel button. Omit it for operations that are
   * genuinely not safe to abandon halfway.
   */
  onCancel?: () => void;
  cancelLabel?: string;
  /** True once the caller has asked to stop and is waiting for it to take. */
  cancelling?: boolean;
}

export function ProgressOverlay({
  open,
  title,
  subtitle,
  phases,
  activeKey,
  value,
  counter,
  onCancel,
  cancelLabel = "Cancel",
  cancelling = false,
}: ProgressOverlayProps) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  React.useEffect(() => {
    if (!open) return;
    // Escape is deliberately swallowed rather than left to bubble: this overlay
    // sits over a form, and dismissing the form under a running import is the
    // exact accident the scrim exists to prevent.
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    document.addEventListener("keydown", onKey, true);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = previous;
    };
  }, [open]);

  if (!mounted || !open) return null;

  const activeIndex = Math.max(
    0,
    phases.findIndex((p) => p.key === activeKey),
  );
  const determinate = typeof value === "number" && Number.isFinite(value);
  const pct = determinate ? Math.max(0, Math.min(1, value)) * 100 : 0;

  return createPortal(
    <div
      className="cs-popup-scrim fixed inset-0 z-[140] grid place-items-center p-5"
      style={{ background: "var(--scrim)" }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="cs-popup cs-glass w-full max-w-md rounded-[var(--radius-xl)] p-6">
        <div className="flex items-start gap-3.5">
          <PulseMark />
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-[800] tracking-tight text-[var(--text-heading)]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-1 text-[13px] leading-relaxed text-[var(--text-muted)]">
                {subtitle}
              </p>
            )}
          </div>
        </div>

        {/* ── The bar ─────────────────────────────────────────────────── */}
        <div className="mt-5">
          <div className="mb-1.5 flex items-baseline justify-between gap-3">
            <span className="text-[12.5px] font-semibold text-[var(--text-body)]">
              {counter ?? phases[activeIndex]?.label}
            </span>
            {determinate && (
              // `tabular-nums` so the number does not jitter the layout as it
              // climbs from 9% to 10% to 100%.
              <span className="text-[12.5px] font-extrabold tabular-nums text-[var(--brand)]">
                {Math.round(pct)}%
              </span>
            )}
          </div>
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-sunken)]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={determinate ? Math.round(pct) : undefined}
            aria-valuetext={determinate ? undefined : "Working"}
          >
            {determinate ? (
              <div
                className="h-full rounded-full bg-[var(--brand)] transition-[width] duration-500 ease-out"
                style={{ width: `${pct}%` }}
              />
            ) : (
              <div className="cs-progress-sweep h-full w-1/3 rounded-full bg-[var(--brand)]" />
            )}
          </div>
        </div>

        {/* ── The phases ──────────────────────────────────────────────── */}
        <ol className="mt-5 space-y-2.5">
          {phases.map((phase, i) => {
            const done = i < activeIndex;
            const active = i === activeIndex;
            return (
              <li key={phase.key} className="flex items-start gap-2.5">
                <PhaseMark done={done} active={active} />
                <div className="min-w-0 flex-1">
                  <p
                    className={cn(
                      "text-[13px] leading-5",
                      active && "font-bold text-[var(--text-heading)]",
                      done && "text-[var(--text-muted)]",
                      !done && !active && "text-[var(--text-faint)]",
                    )}
                  >
                    {phase.label}
                  </p>
                  {active && phase.detail && (
                    <p className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                      {phase.detail}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        {onCancel && (
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={onCancel}
              disabled={cancelling}
              className="h-9 rounded-full border border-[var(--border)] bg-[var(--surface-card)]/70 px-5 text-[12.5px] font-bold text-[var(--text-body)] transition-colors hover:text-[var(--brand)] disabled:opacity-50"
            >
              {cancelling ? "Stopping…" : cancelLabel}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** The breathing mark at the top-left. Pure CSS — no timer, no re-render. */
function PulseMark() {
  return (
    <span className="relative mt-0.5 grid h-11 w-11 shrink-0 place-items-center">
      <span className="cs-progress-pulse absolute inset-0 rounded-full bg-[var(--brand)]/25" />
      <span className="relative grid h-9 w-9 place-items-center rounded-full bg-[var(--brand)] text-white">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
          <path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8" />
        </svg>
      </span>
    </span>
  );
}

function PhaseMark({ done, active }: { done: boolean; active: boolean }) {
  if (done) {
    return (
      <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full bg-[var(--success,#16a34a)] text-white">
        <svg width="9" height="9" viewBox="0 0 20 20" fill="currentColor">
          <path d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 10a1 1 0 1 1 1.4-1.4l3.1 3.1 6.8-6.8a1 1 0 0 1 1.4 0Z" />
        </svg>
      </span>
    );
  }
  if (active) {
    return (
      <span className="mt-0.5 grid h-4 w-4 shrink-0 place-items-center">
        <span className="cs-progress-spin h-3.5 w-3.5 rounded-full border-2 border-[var(--brand)] border-t-transparent" />
      </span>
    );
  }
  return (
    <span className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-sunken)]" />
  );
}
