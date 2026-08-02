"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Collapse } from "./Collapse";

/**
 * The deal sheet — v2's one structural idea, and the reason this page stopped
 * looking like everyone else's.
 *
 * WHAT IT REPLACES. v1 laid the decision out as a stack of independent panels:
 * cost card, varieties block, logistics card, calculator card, tips card. Each
 * carried its own border, its own internal padding and a gap to the next one.
 * That geometry is both the most common e-commerce look there is (so it reads
 * as generic) and the most space-expensive way to present dense facts — five
 * panels cost ten borders, ten paddings and four gaps before a single number is
 * drawn.
 *
 * WHAT IT IS INSTEAD. One frame. Facts are ROWS inside it, separated by
 * hairlines, each with its label in a fixed leading gutter and its value in the
 * remaining width. That is a spec sheet, not a card wall: the eye runs down a
 * single label column instead of re-finding the heading of every new box, and
 * the same information lands in roughly two thirds of the height.
 *
 * THE SIGNATURE. A brand→accent gradient spine down the inline-start edge. It
 * is the page's one piece of pure identity, it appears on nothing else, and it
 * costs zero vertical space — which is the only kind of decoration this layout
 * can afford. `start-0` is logical, so it moves to the right edge in Arabic
 * without a second rule.
 *
 * THE SPINE STOPS AT THE TAB STRIP, and that is a fix, not a detail. Run down
 * the whole frame it collided with the top-inline-start corner: the frame is
 * rounded there, the spine is square, and the active tab sits on top of both —
 * three different edge treatments inside 14px, which read as a rendering bug.
 * The spine now belongs to the BODY (`SheetBody` owns it), so the corner is the
 * tab strip's alone and stays cleanly rounded, and the mark starts exactly
 * where the sheet's content starts. That is also more truthful: the tabs are
 * the sheet's index, the spine marks the page you are reading.
 *
 * THE GUTTER IS A CONTAINER QUERY, NOT A BREAKPOINT. The sheet lives inside the
 * page's right column, so what decides whether a label fits beside its value is
 * THIS SHEET's width — not the viewport's. Below 420px the two-column grid
 * would leave ~90px for a value like "578 units available", so rows stack and
 * the label becomes a caption. Nothing about the device is consulted.
 */
export function Sheet({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "@container/sheet relative overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--shadow-sm)]",
        className,
      )}
    >
      {children}
    </section>
  );
}

/**
 * Rows are siblings so the hairline between them is drawn once, by `divide-y`.
 * Extra props pass through because this element is also the tab panel — the
 * mode tabs above it need something to point `aria-controls` at.
 */
export function SheetBody({
  children,
  className,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={cn("relative", className)}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 start-0 z-10 w-[3px] bg-[linear-gradient(180deg,var(--brand)_0%,var(--color-primary-500)_45%,var(--color-accent-500)_100%)]"
      />
      <div className="ps-[3px] divide-y divide-[var(--border-subtle)]">
        {children}
      </div>
    </div>
  );
}

/**
 * One labelled row.
 *
 * `label` renders in the gutter as micro-caps. It is a `<p>` rather than a
 * heading because these are field labels in a sheet, not sections of a
 * document — an outline of nine h3s would be noise to a screen reader and to a
 * crawler alike. Where the label needs to name its control for assistive tech
 * the caller passes `labelledBy`/`aria-label` on the control itself.
 */
export function Row({
  label,
  hint,
  children,
  className,
  align = "center",
}: {
  label: React.ReactNode;
  /** Rendered beside the label — an InfoTip, usually. */
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  align?: "center" | "start";
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-[92px_minmax(0,1fr)] gap-x-3 gap-y-1 px-3.5 py-3",
        align === "center" ? "items-center" : "items-start",
        "@max-[420px]/sheet:grid-cols-1 @max-[420px]/sheet:gap-y-1.5",
        className,
      )}
    >
      <p
        className={cn(
          "flex items-center gap-1 text-[10px] font-bold uppercase leading-[1.3] tracking-[0.1em] text-[var(--text-faint)]",
          align === "start" && "pt-1 @max-[420px]/sheet:pt-0",
        )}
      >
        <span className="min-w-0">{label}</span>
        {hint}
      </p>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/**
 * A disclosure that is a ROW of the sheet rather than a card beside it.
 *
 * v1 gave the calculator and the tips a bordered container each, with a 36px
 * gradient icon tile in the header. Two panels, two frames, two gaps and 72px
 * of chrome for two lines of label. Here the trigger is one sheet row at the
 * same rhythm as the facts above it, and the body opens INSIDE the frame on the
 * sunken surface — so opening it reads as the sheet growing, not as a second
 * widget appearing.
 *
 * The idle sheen survives from v1 because it earns its keep: a calculator
 * nobody notices is dead weight. It stops the moment the row is open — motion
 * next to figures someone is reading is noise — and `cs-roi-sheen` is already
 * dropped entirely under prefers-reduced-motion.
 */
export function SheetDisclosure({
  id,
  icon,
  title,
  sub,
  tone = "brand",
  open,
  onToggle,
  children,
}: {
  id: string;
  icon: React.ReactNode;
  title: string;
  sub: string;
  tone?: "brand" | "accent";
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={id}
        className={cn(
          "relative flex w-full items-center gap-2.5 overflow-hidden px-3.5 py-3 text-start transition-colors",
          "hover:bg-[var(--surface-sunken)] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--ring)]",
          open && "bg-[var(--surface-sunken)]",
        )}
      >
        {!open && <span className="cs-roi-sheen" aria-hidden="true" />}
        <span
          aria-hidden="true"
          className={cn(
            "relative grid h-7 w-7 shrink-0 place-items-center rounded-[var(--radius-xs)]",
            tone === "accent"
              ? "bg-[color-mix(in_srgb,var(--color-accent-500)_16%,transparent)] text-[var(--color-accent-700)] dark:text-[var(--color-accent-300)]"
              : "bg-[color-mix(in_srgb,var(--brand)_13%,transparent)] text-[var(--brand)]",
          )}
        >
          {icon}
        </span>
        <span className="relative flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
          <span className="text-[13px] font-extrabold text-[var(--text-heading)]">
            {title}
          </span>
          <span className="min-w-0 truncate text-[11.5px] text-[var(--text-body)]/70">
            {sub}
          </span>
        </span>
        <span
          aria-hidden="true"
          className={cn(
            "relative shrink-0 text-[var(--text-faint)] transition-transform duration-300",
            open && "rotate-180 text-[var(--brand)]",
          )}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </span>
      </button>

      <Collapse open={open} id={id}>
        <div className="border-t border-[var(--border-subtle)] bg-[var(--surface-sunken)] px-3.5 py-3">
          {children}
        </div>
      </Collapse>
    </div>
  );
}
