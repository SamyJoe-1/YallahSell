"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

interface Props {
  title: string;
  description?: string;
  /** Right-hand slot: a segmented control, a legend, a link. */
  actions?: React.ReactNode;
  /** Footer strip — usually a legend or a "what this means" line. */
  footer?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

/**
 * The panel every chart and table on the report pages sits in.
 *
 * `break-inside: avoid` (via `cs-report-block`) is the reason this is a
 * component and not a div: without it the browser's print pipeline splits a
 * chart across a page boundary, and half a line chart on page 2 is what makes
 * people stop using the PDF export.
 */
export function ChartCard({
  title,
  description,
  actions,
  footer,
  className,
  bodyClassName,
  children,
}: Props) {
  return (
    <section
      className={cn(
        "cs-report-block rounded-[var(--radius-lg)] border border-[var(--border)]/70 bg-[var(--surface)]/60 backdrop-blur-2xl backdrop-saturate-150",
        "shadow-[0_8px_32px_rgba(15,40,60,0.10),inset_0_1px_0_0_rgba(255,255,255,0.40)]",
        "dark:shadow-[0_8px_32px_rgba(0,0,0,0.40),inset_0_1px_0_0_rgba(255,255,255,0.08)]",
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4 sm:px-5">
        <div className="min-w-0">
          <h2 className="font-display text-[15px] font-semibold tracking-tight text-[var(--text)]">{title}</h2>
          {description && (
            <p className="mt-0.5 max-w-prose text-[12px] leading-snug text-[var(--text-muted)]">{description}</p>
          )}
        </div>
        {actions && <div className="shrink-0 print:hidden">{actions}</div>}
      </header>

      <div className={cn("px-4 pb-4 pt-3 sm:px-5", bodyClassName)}>{children}</div>

      {footer && (
        <div className="border-t border-[var(--border)]/60 px-4 py-2.5 text-[11.5px] text-[var(--text-muted)] sm:px-5">
          {footer}
        </div>
      )}
    </section>
  );
}

/**
 * Small segmented control for the per-card options (metric switch, grain).
 * Deliberately not the shared `Select`: these are two or three mutually
 * exclusive views, and a dropdown hides the options you are choosing between.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string }>;
  ariaLabel?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className="inline-flex rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-muted)] p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-[calc(var(--radius-md)-3px)] px-2.5 py-1 text-[11.5px] font-semibold transition-colors",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]",
            value === o.value
              ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
              : "text-[var(--text-muted)] hover:text-[var(--text)]",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
