"use client";

import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { Icon, type IconName } from "@/components/shell/icons";

/**
 * Branded, self-contained error screen used for every HTTP failure surface
 * (400 / 403 / 404 / 500). Zero data fetching, zero context dependency, no
 * providers required — safe to render from a Server Component (`not-found`),
 * a segment error boundary (`error`), or the root boundary (`global-error`,
 * which lives outside every provider).
 *
 * Cost note (per project doctrine): these are cold, static paths — no query,
 * no cache, no DB. Even at 100k client errors/day this is just static markup
 * shipped from the edge; nothing here touches the backend.
 */
export type ErrorCode = 400 | 403 | 404 | 500;

interface CodeMeta {
  icon: IconName;
  title: string;
  description: string;
}

const META: Record<ErrorCode, CodeMeta> = {
  400: {
    icon: "alertOctagon",
    title: "Bad request",
    description:
      "The request couldn’t be understood. Please check the details and try again.",
  },
  403: {
    icon: "lock",
    title: "Access denied",
    description:
      "You don’t have permission to view this page. If you believe this is a mistake, contact your administrator.",
  },
  404: {
    icon: "compass",
    title: "Page not found",
    description: "The page you’re looking for doesn’t exist or may have moved.",
  },
  500: {
    icon: "alertTriangle",
    title: "Something went wrong",
    description:
      "An unexpected error occurred on our end. Please try again in a moment.",
  },
};

export function ErrorState({
  code,
  title,
  description,
  reset,
  showBack,
  homeHref = "/",
  children,
}: {
  code: ErrorCode;
  /** Overrides the default per-code heading. */
  title?: string;
  /** Overrides the default per-code body copy. */
  description?: string;
  /** Retry handler — renders a primary "Try again" action (used by boundaries). */
  reset?: () => void;
  /** Show a "Go back" action (defaults on for 4xx, off for 5xx). */
  showBack?: boolean;
  /** Destination for the home action. */
  homeHref?: string;
  /** Optional slot rendered under the actions (e.g. dev-only error detail). */
  children?: React.ReactNode;
}) {
  const meta = META[code];
  const back = showBack ?? code !== 500;

  return (
    <main className="cs-spotlight relative grid min-h-dvh place-items-center overflow-hidden px-6 py-16 text-[var(--text-body)]">
      {/* Oversized ghost status code — brand gradient, barely-there */}
      <span aria-hidden className="pointer-events-none absolute inset-0 grid select-none place-items-center">
        <span
          className="bg-clip-text font-[800] leading-none text-transparent"
          style={{
            backgroundImage: "var(--brand-grad)",
            fontSize: "min(48vw, 34rem)",
            opacity: 0.07,
          }}
        >
          {code}
        </span>
      </span>

      <div className="cs-pop relative z-10 w-full max-w-lg text-center">
        {/* Brand bolt badge */}
        <span
          className="mx-auto grid h-16 w-16 place-items-center rounded-[var(--radius-lg,18px)] shadow-[var(--shadow-brand)]"
          style={{ background: "var(--brand-grad)" }}
        >
          <svg width="30" height="30" viewBox="0 0 24 24" fill="#fff" aria-hidden>
            <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" />
          </svg>
        </span>

        {/* Code chip */}
        <span className="mt-6 inline-flex items-center gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-card)]/70 px-3 py-1 text-[12px] font-bold text-[var(--brand)]">
          <Icon name={meta.icon} size={14} strokeWidth={2} />
          Error {code}
        </span>

        <h1 className="mt-4 text-[clamp(1.6rem,4vw,2.25rem)] font-[800] tracking-tight text-[var(--text-heading)]">
          {title ?? meta.title}
        </h1>
        <p className="mx-auto mt-3 max-w-md text-[14.5px] leading-relaxed text-[var(--text-muted)]">
          {description ?? meta.description}
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          {reset && (
            <button type="button" onClick={reset} className={cn(btnBase, btnPrimary)}>
              <Icon name="refresh" size={15} strokeWidth={2} />
              Try again
            </button>
          )}
          <Link href={homeHref} className={cn(btnBase, reset ? btnGhost : btnPrimary)}>
            <Icon name="home" size={15} strokeWidth={2} />
            Go home
          </Link>
          {back && (
            <button
              type="button"
              onClick={() => window.history.back()}
              className={cn(btnBase, btnGhost)}
            >
              <span className="rtl:-scale-x-100">
                <Icon name="arrowLeft" size={15} strokeWidth={2} />
              </span>
              Go back
            </button>
          )}
        </div>

        {children}
      </div>
    </main>
  );
}

const btnBase =
  "inline-flex h-10 items-center gap-2 rounded-full px-5 text-[13.5px] font-bold outline-none transition-all focus-visible:ring-2 focus-visible:ring-[var(--ring)]";
const btnPrimary =
  "text-white shadow-[var(--shadow-brand)] [background:var(--brand-grad)] hover:brightness-105";
const btnGhost =
  "border border-[var(--border-default,var(--border))] bg-[var(--surface-card)]/70 text-[var(--text-body)] hover:text-[var(--brand)] hover:shadow-md";
