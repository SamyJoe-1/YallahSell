"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/shell/icons";

/**
 * The two non-fullscreen failure surfaces.
 *
 * `ErrorState` (the 400/403/404/500 screen) takes over the whole viewport, and
 * that is correct for a route that genuinely cannot render. It is the WRONG
 * answer for everything else, and using it everywhere is what makes an app
 * feel fragile: one failed notification query should not blank the screen the
 * user is working on.
 *
 *   InlineError  — an island failed (notifications panel, a KPI card, a
 *                  search box). Small, quiet, in place, with retry. The rest
 *                  of the page keeps working and the user often does not care.
 *   PanelError   — a page's main content failed. The dashboard shell, sidebar,
 *                  navbar and navigation all stay live; only the content slot
 *                  becomes a friendly boxed message with Retry and Contact.
 *
 * Neither ever shows an exception message, a stack, or a code path. The user
 * gets plain language and a reference id; the detail is on disk in the log
 * pipeline where an operator can read it (doctrine §7).
 */

/* ── Island-level ─────────────────────────────────────────────────────── */

export function InlineError({
  message = "Couldn’t load this",
  onRetry,
  className,
  compact,
}: {
  message?: string;
  onRetry?: () => void;
  className?: string;
  /** Single-line variant for very tight spots (a card header, a badge row). */
  compact?: boolean;
}) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-sunken)]/60 text-[var(--text-muted)]",
        compact ? "px-3 py-2" : "flex-col px-4 py-6 text-center",
        className,
      )}
    >
      <span
        className={cn(
          "grid place-items-center rounded-full",
          compact ? "h-5 w-5" : "h-9 w-9",
        )}
        style={{
          background: "color-mix(in srgb, var(--color-warning) 14%, transparent)",
          color: "var(--color-warning)",
        }}
      >
        <Icon name="alertTriangle" size={compact ? 12 : 17} strokeWidth={2.2} />
      </span>
      <p className={cn("text-[12.5px]", compact ? "" : "mt-0.5")}>{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[var(--brand)] underline-offset-2 hover:underline"
        >
          <Icon name="refresh" size={13} strokeWidth={2.2} />
          Retry
        </button>
      )}
    </div>
  );
}

/* ── Page-content level ───────────────────────────────────────────────── */

export function PanelError({
  title = "This page couldn’t load",
  description = "Something on our side didn’t respond. The rest of your dashboard is still working — try again in a moment.",
  onRetry,
  reference,
  contactHref = "/contact",
  className,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
  /** traceId / digest — the string support asks the user to quote. */
  reference?: string;
  contactHref?: string;
  className?: string;
}) {
  const [copied, setCopied] = React.useState(false);

  return (
    <div
      role="alert"
      className={cn(
        "grid min-h-[52vh] place-items-center px-4 py-10",
        className,
      )}
    >
      <div className="w-full max-w-md text-center">
        <span
          className="mx-auto grid h-14 w-14 place-items-center rounded-[var(--radius-lg)]"
          style={{
            background:
              "color-mix(in srgb, var(--color-warning) 14%, transparent)",
            color: "var(--color-warning)",
          }}
        >
          <Icon name="alertTriangle" size={26} strokeWidth={2} />
        </span>

        <h2 className="mt-5 text-[19px] font-[800] tracking-tight text-[var(--text-heading)]">
          {title}
        </h2>
        <p className="mx-auto mt-2 max-w-sm text-[13.5px] leading-relaxed text-[var(--text-muted)]">
          {description}
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13px] font-bold text-white shadow-[var(--shadow-brand)] transition-all hover:brightness-110"
              style={{ background: "var(--brand-grad)" }}
            >
              <Icon name="refresh" size={14} strokeWidth={2.2} />
              Try again
            </button>
          )}
          <a
            href={contactHref}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-card)]/70 px-5 text-[13px] font-bold text-[var(--text-body)] transition-colors hover:text-[var(--brand)]"
          >
            Contact support
          </a>
        </div>

        {reference && (
          // The reference is the whole point of the traceId living in the
          // request context: this string is literally searchable in the logs
          // dashboard, so a user quoting it lands an operator on the exact line.
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(reference).then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              });
            }}
            className="mx-auto mt-6 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-3 py-1.5 font-mono text-[11px] text-[var(--text-faint)] transition-colors hover:text-[var(--text-body)]"
            title="Copy this reference for support"
          >
            <Icon name={copied ? "check" : "copy"} size={11} strokeWidth={2.2} />
            {copied ? "Copied" : `ref ${reference}`}
          </button>
        )}
      </div>
    </div>
  );
}
