"use client";

import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Cell primitives shared by every list page.
 *
 * These exist for the same reason DataTable does: a status pill written once
 * per page is six status pills that drift in colour, padding and casing until
 * the dashboard looks assembled rather than designed.
 */

export type Tone = "neutral" | "success" | "danger" | "warning" | "info" | "orange";

/**
 * The pill palette, exported so anything that needs to read as "the same chip"
 * (e.g. the order-view header's Stock/Finance indicators) uses these exact
 * classes instead of a second, drifting copy.
 */
export const TONE_CLASS: Record<Tone, string> = {
  neutral: "bg-[var(--surface-muted)] text-[var(--text-body)]",
  success: "bg-success/10 text-success",
  danger: "bg-danger/10 text-danger",
  warning: "bg-warning/10 text-warning",
  orange: "bg-orange-500/10 text-orange-600 dark:text-orange-300",
  info: "bg-primary-500/10 text-primary-600 dark:text-primary-300",
};

const TONES = TONE_CLASS;

export function Pill({
  children,
  tone = "neutral",
  title,
  outline = false,
  outlineClass,
}: {
  children: React.ReactNode;
  tone?: Tone;
  title?: string;
  /** Dashed hollow chip — "not final yet" (e.g. an estimate). */
  outline?: boolean;
  /** Border colour of the outline; defaults to the text colour. */
  outlineClass?: string;
}) {
  return (
    <span
      title={title}
      style={outline ? { background: "transparent" } : undefined}
      className={cn(
        "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold",
        TONES[tone],
        outline && ["border border-dashed", outlineClass ?? "border-current"],
      )}
    >
      {children}
    </span>
  );
}

/**
 * Status → colour + icon + motion, in ONE place. Six pages guessing is six
 * palettes.
 *
 * Every status gets its own colour AND its own icon — "active" and
 * "delivered" are both green, but a solid pulsing dot vs. a fixed double
 * check is how the eye tells "still happening" from "already finished"
 * without reading the word. Motion is reserved for the two states that are
 * actually still in flight (active, pending); a banned/suspended/delivered
 * row does not need to keep moving to prove it isn't broken.
 */
type StatusKind =
  | "active"
  | "inactive"
  | "pending"
  | "delivered"
  | "banned"
  | "suspended"
  | "cancelled";

const STATUS_META: Record<
  StatusKind,
  { tone: Tone; icon: (props: { className?: string }) => React.ReactNode; anim?: "fade" }
> = {
  active: { tone: "success", icon: StatusDotIcon, anim: "fade" },
  pending: { tone: "warning", icon: StatusDotIcon, anim: "fade" },
  delivered: { tone: "success", icon: DoubleCheckIcon },
  banned: { tone: "danger", icon: StatusSlashIcon },
  suspended: { tone: "warning", icon: StatusPauseIcon },
  cancelled: { tone: "danger", icon: XIconSmall },
  inactive: { tone: "neutral", icon: StatusDotIcon },
};

function resolveStatusKind(status: string): StatusKind {
  const s = status.toLowerCase();
  return (Object.keys(STATUS_META) as StatusKind[]).includes(s as StatusKind)
    ? (s as StatusKind)
    : "inactive";
}

export function StatusPill({ status }: { status: string }) {
  const kind = resolveStatusKind(status);
  const meta = STATUS_META[kind];
  const Icon = meta.icon;
  return (
    <Pill tone={meta.tone}>
      <Icon
        className={cn("shrink-0", meta.anim === "fade" && "cs-status-dot--fade")}
      />
      <span className="capitalize">{status}</span>
    </Pill>
  );
}

/** Solid dot — the "alive" mark, coloured by the tone it sits in. */
function StatusDotIcon({ className }: { className?: string }) {
  return (
    <svg width="7" height="7" viewBox="0 0 8 8" fill="currentColor" aria-hidden="true" className={className}>
      <circle cx="4" cy="4" r="4" />
    </svg>
  );
}

/** Delivered: a fixed double-check, never animated — it already happened. */
function DoubleCheckIcon({ className }: { className?: string }) {
  return (
    <svg width="13" height="10" viewBox="0 0 20 14" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true" className={className}>
      <path d="m1 7 4 4L13 3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m7 7 4 4 8-8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Banned: a slashed circle. */
function StatusSlashIcon({ className }: { className?: string }) {
  return (
    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="9" />
      <path d="m5.5 5.5 13 13" strokeLinecap="round" />
    </svg>
  );
}

/** Suspended: a pause glyph. */
function StatusPauseIcon({ className }: { className?: string }) {
  return (
    <svg width="8" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      <rect x="4" y="2" width="6" height="20" rx="1.5" />
      <rect x="14" y="2" width="6" height="20" rx="1.5" />
    </svg>
  );
}

/** Cancelled: a small X. */
function XIconSmall({ className }: { className?: string }) {
  return (
    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true" className={className}>
      <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
    </svg>
  );
}

export function BoolCell({ value }: { value: boolean }) {
  return (
    <span
      className={cn(
        "inline-block h-2 w-2 rounded-full",
        value ? "bg-success" : "bg-[var(--border)]",
      )}
      role="img"
      aria-label={String(value)}
    />
  );
}

/**
 * An ISO timestamp, rendered short with the full value on hover.
 *
 * `suppressHydrationWarning` because the server and the browser are in
 * different time zones during SSR; the alternative is rendering UTC to
 * everyone, which is worse for every reader.
 */
export function DateCell({ iso }: { iso: string }) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return <span className="text-xs">—</span>;
  return (
    <time
      dateTime={iso}
      title={d.toLocaleString()}
      suppressHydrationWarning
      className="whitespace-nowrap text-xs text-[var(--text-body)]"
    >
      {d.toLocaleDateString()}
    </time>
  );
}

/** A country flag with its code — the compact identity used across lists. */
export function FlagCell({
  code,
  src,
  name,
  showCode = true,
}: {
  code: string;
  src?: string | null;
  name?: string;
  // Some tables already carry the country in an adjacent column, so the code
  // label next to the flag is pure noise there — `showCode={false}` drops it
  // and leaves just the mark.
  showCode?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5" title={name ?? code}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- flags are tiny
        // static SVGs from /public; next/image adds a loader round trip and a
        // layout wrapper for a 16px mark.
        <img src={src} alt={showCode ? "" : name ?? code} width={16} height={12} className="rounded-[2px]" />
      ) : null}
      {showCode ? <span className="text-xs font-semibold">{code}</span> : null}
    </span>
  );
}

/**
 * A capped row of items with a "+N" remainder.
 *
 * A product offered in six countries must not make its row three lines tall;
 * the overflow keeps its detail in the tooltip instead of in the layout.
 */
export function ChipRow({
  items,
  max = 3,
}: {
  items: Array<{ key: string; node: React.ReactNode; title?: string }>;
  max?: number;
}) {
  const shown = items.slice(0, max);
  const rest = items.slice(max);
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      {shown.map((i) => (
        <React.Fragment key={i.key}>{i.node}</React.Fragment>
      ))}
      {rest.length > 0 && (
        <Pill title={rest.map((r) => r.title ?? r.key).join(", ")}>
          +{rest.length}
        </Pill>
      )}
    </span>
  );
}

/** Primary line + muted second line, the identity column on most lists. */
export function TwoLine({
  primary,
  secondary,
}: {
  primary: React.ReactNode;
  secondary?: React.ReactNode;
}) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="truncate font-medium">{primary}</span>
      {secondary ? (
        <span className="truncate text-xs text-[var(--text-body)]">{secondary}</span>
      ) : null}
    </span>
  );
}

/** Monospace numeric, right-aligned by the column's `align: "end"`. */
export function Num({ children }: { children: React.ReactNode }) {
  return <span className="font-mono text-xs tabular-nums">{children}</span>;
}

export function EditIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function TrashIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6m5 4v6m4-6v6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PrinterIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M6 9V2h12v7" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <path d="M6 14h12v8H6z" />
    </svg>
  );
}

/** Open one wallet transaction's A4 print slip in a new tab. */
export function openWalletTxnPrint(id: string): void {
  window.open(`/print/wallet-txn/${encodeURIComponent(id)}`, "_blank", "noopener");
}

export function EyeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
