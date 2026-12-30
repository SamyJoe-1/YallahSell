"use client";

import * as React from "react";
import { useOptionalI18n } from "@/lib/i18n";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";

/**
 * The dialog shell — and the contract behind "a button click opens instantly".
 *
 * THE RULE: `open` is the ONLY thing that decides whether this is on screen.
 * It is never gated on a fetch, a promise, or a `loading` flag. A caller that
 * writes `if (data) setOpen(true)` has already broken the guarantee, because
 * the user pressed a button and nothing happened for as long as the request
 * took. Open first, then load INSIDE — `loading` swaps the body for a spinner
 * while the frame, the title and the Cancel button are already there.
 *
 * For edit dialogs the loading state should usually not appear at all: the row
 * is already in memory from the table, so the form can render populated on the
 * same frame as the click. `loading` is for the case where the form genuinely
 * needs fields the list did not fetch.
 *
 * PORTAL, because a dialog rendered inside a table cell inherits that cell's
 * stacking context, `overflow: hidden` and transforms — which is how a modal
 * ends up clipped to a 200px column.
 */

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** Swap the body for a spinner. The shell stays up regardless. */
  loading?: boolean;
  /** Block dismissal while a mutation is in flight. */
  busy?: boolean;
  /** With `busy`: dims the panel under a spinner + this text until it clears. */
  busyLabel?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  /** Red accent + danger framing, for destructive confirmations. */
  tone?: "default" | "danger";
  /** Middle of the screen instead of near the top. */
  centered?: boolean;
  /** Thin header, body and footer, so a dense view fits a phone unscrolled. */
  compact?: boolean;
}

const SIZES = {
  sm: "max-w-sm",
  md: "max-w-lg",
  lg: "max-w-2xl",
  xl: "max-w-5xl",
} as const;

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  loading = false,
  busy = false,
  busyLabel,
  size = "md",
  tone = "default",
  centered = false,
  compact = false,
}: ModalProps) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);

  const panelRef = React.useRef<HTMLDivElement | null>(null);

  // Every modal that sets `busy` gets the working overlay for free, shown in
  // the SAME render that disables the buttons (no delay: a delayed overlay
  // appears only after the page stalls, which is exactly when it is needed).
  // Optional: Modal also renders on public pages (register Terms/Policy)
  // that have no LocaleProvider — throwing there crashed the whole page.
  const i18n = useOptionalI18n();
  const showBusy = busy;

  // Escape closes; the page behind stops scrolling. Both are undone on close,
  // including when the component unmounts while still open.
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && !busy) onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, busy, onClose]);

  // Focus moves into the dialog so the keyboard follows the eye, and so a
  // screen reader announces the dialog rather than continuing behind it.
  React.useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      const el = panelRef.current;
      if (!el) return;
      const target = el.querySelector<HTMLElement>(
        "[data-autofocus], input:not([type=hidden]), textarea, select, button",
      );
      (target ?? el).focus();
    });
    return () => cancelAnimationFrame(id);
  }, [open, loading]);

  if (!mounted || !open) return null;

  return createPortal(
    <div
      className={cn("fixed inset-0 z-[90] flex items-start justify-center overflow-y-auto sm:p-6", compact ? "p-2" : "p-4")}
      // Center the panel in the space BESIDE the desktop sidebar, never under
      // it. --cs-shell-inset is the live sidebar width (0 off the dashboard or
      // below lg); the scrim below still covers the whole viewport.
      style={{ paddingInlineStart: `max(${compact ? "0.5rem" : "1rem"}, var(--cs-shell-inset, 0px))` }}
    >
      <div
        // Overscan: `inset-0` stops exactly at the layout viewport, so at
        // fractional display scaling / dvh rounding the last pixel rows of the
        // page stay un-dimmed and un-blurred (a bright strip along the bottom).
        // Bleeding past every edge is clipped by the viewport and costs nothing.
        className="fixed -inset-4 bg-black/40 backdrop-blur-[2px] cs-tbl-scrim"
        onClick={busy ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-busy={loading || busy}
        tabIndex={-1}
        className={cn(
          // `min-w-0`: the panel is a flex item (`justify-center` parent). Without
          // it the flex default `min-width:auto` lets wide content (the order
          // quick-view's cards) stretch the panel past `w-full`, and it spills
          // off the viewport on a phone instead of the body reflowing.
          "relative w-full min-w-0 overflow-hidden rounded-[var(--radius-lg)] border bg-[var(--surface)] shadow-2xl outline-none cs-tbl-panel",
          tone === "danger" ? "border-danger/40" : "border-[var(--border)]",
          compact ? "sm:mt-4" : "mt-10",
          SIZES[size],
          // Auto margins, not items-center: a tall panel stays scrollable.
          centered && "my-auto",
        )}
      >
        <header className={cn("flex items-center justify-between gap-4 border-b border-[var(--border)]", compact ? "px-4 py-1.5" : "px-5 py-3.5")}>
          <div className="min-w-0">
            <h2
              className={cn(
                "text-sm font-semibold",
                tone === "danger" && "text-danger",
              )}
            >
              {title}
            </h2>
            {description ? (
              <p className="mt-0.5 text-xs text-[var(--text-body)]">{description}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="-my-2 -me-1 shrink-0 rounded p-1 text-[var(--text-body)] hover:bg-[var(--surface-muted)] disabled:opacity-40"
            aria-label="Close"
          >
            ✕
          </button>
        </header>

        <div className={compact ? "p-2" : "px-5 py-4"}>
          {loading ? <ModalSkeleton /> : children}
        </div>

        {footer ? (
          <footer className={cn("flex items-center justify-end gap-2 border-t border-[var(--border)]", compact ? "px-2 py-1.5" : "px-5 py-3")}>
            {footer}
          </footer>
        ) : null}
        {busy && showBusy ? (
          <div
            role="status"
            aria-live="polite"
            className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-[var(--surface)]/85 backdrop-blur-[1px]"
          >
            <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-[var(--border)] border-t-[var(--color-primary,#2563eb)]" />
            <span className="text-sm font-medium text-[var(--text-body)]">
              {busyLabel ?? (i18n ? i18n.t("common.working") : "Working… please wait")}
            </span>
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}

/**
 * The in-dialog loading state.
 *
 * Field-shaped bars rather than a centred spinner: the shape tells the reader a
 * FORM is arriving, and the panel does not jump in height when the real fields
 * replace it. A spinner in an empty box does neither.
 */
function ModalSkeleton() {
  return (
    <div className="flex flex-col gap-4 py-1" role="status" aria-live="polite">
      <span className="sr-only">Loading…</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex flex-col gap-1.5">
          <div className="h-2.5 w-24 animate-pulse rounded bg-[var(--surface-muted)]" />
          <div className="h-10 animate-pulse rounded-[var(--radius-md)] bg-[var(--surface-muted)]" />
        </div>
      ))}
    </div>
  );
}

/** Inline spinner for buttons mid-mutation. */
export function Spinner({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent",
        className,
      )}
    />
  );
}
