"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { Pill } from "@/components/table/cells";
import { STATUS_TONE, type OrderStatus } from "@/lib/api/orders";

/**
 * The Status cell: the status' own colour (STATUS_TONE) + its own icon + a
 * motion that matches what the status MEANS.
 *
 *   - "still in flight" statuses move forever (processing spins, dip drives,
 *     wfd bobs, pending flips, no_answer shakes, returned makes a U-turn).
 *   - "done" statuses hold still — a delivered or cancelled row does not need
 *     to keep moving to prove it isn't stuck. Confirmed gets a single pop on
 *     mount, then rests.
 *
 * Every animation is transform/opacity only and is switched off under
 * `prefers-reduced-motion` (see globals.css → `.cs-ost` block).
 *
 * The label is passed in already translated — this component never decides the
 * wording, only the paint and the motion.
 */

type IconProps = { className?: string };

function Hourglass({ className }: IconProps) {
  // ساعة رملية — real hourglass: two caps, two funnels meeting at a waist,
  // with the sand shown as a filled wedge in the lower bulb.
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M5 3h14M5 21h14" />
      <path d="M7 3v3.2a2 2 0 0 0 .6 1.45L12 12l4.4-4.35A2 2 0 0 0 17 6.2V3" />
      <path d="M7 21v-3.2a2 2 0 0 1 .6-1.45L12 12l4.4 4.35a2 2 0 0 1 .6 1.45V21" />
      <path d="M9.2 19.2 12 15l2.8 4.2Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

function Spinner({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true" className={className}>
      <path d="M21 12a9 9 0 1 1-6.2-8.6" />
    </svg>
  );
}

function PhoneOff({ className }: IconProps) {
  // "no answer" — a phone handset with an X over it (missed call).
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M13.5 15.2a1 1 0 0 0 1.2-.3l.35-.46A2 2 0 0 1 16.7 13.6H20a1.7 1.7 0 0 1 1.7 1.7v3a1.7 1.7 0 0 1-1.7 1.7A16 16 0 0 1 4 4 1.7 1.7 0 0 1 5.7 2.3h3A1.7 1.7 0 0 1 10.4 4v2.6a2 2 0 0 1-.8 1.6l-.47.35a1 1 0 0 0-.3 1.25 12 12 0 0 0 4.67 4.65" />
      <path d="M22 3 16 9M16 3l6 6" />
    </svg>
  );
}

function Stacked({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <rect x="8" y="8" width="12" height="12" rx="2" />
      <path d="M16 4H6a2 2 0 0 0-2 2v10" />
    </svg>
  );
}

function XMark({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true" className={className}>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function Check({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="m4 12 5 5L20 6" />
    </svg>
  );
}

function DoubleCheck({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 14" width="14" height="10" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="m1 7 4 4L13 3" />
      <path d="m8 7 4 4 8-8" />
    </svg>
  );
}

function Box({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M21 8 12 3 3 8l9 5 9-5Z" />
      <path d="M3 8v8l9 5 9-5V8M12 13v8" />
    </svg>
  );
}

function Truck({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width="14" height="12" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M1 6h11v10H1zM12 9h5l4 4v3h-9" />
      <circle cx="6" cy="18" r="2" />
      <circle cx="17.5" cy="18" r="2" />
    </svg>
  );
}

function UTurn({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M9 20V9a5 5 0 0 1 10 0v3" />
      <path d="m5 16 4 4 4-4" />
    </svg>
  );
}

function AlarmClock({ className }: IconProps) {
  // "delayed" — a clock with alarm bells, distinct from Hourglass (pending):
  // a callback parked for a SPECIFIC date, not an open-ended wait.
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <circle cx="12" cy="13.5" r="7.5" />
      <path d="M12 10v3.5l2.5 1.7" />
      <path d="M9 2.5h6M6.3 5 4.5 3.2M17.7 5l1.8-1.8" />
    </svg>
  );
}

/**
 * The per-status glyph, on its own so other surfaces can reuse the exact same
 * icon the queue's Status cell shows. The <StatusCard> chips on the order page
 * paint this in their unselected state, and swap to a plain check once picked.
 */
export const STATUS_ICON: Record<
  OrderStatus,
  (p: IconProps) => React.ReactNode
> = {
  pending: Hourglass,
  processing: Spinner,
  no_answer: PhoneOff,
  duplicated: Stacked,
  cancelled: XMark,
  confirmed: Check,
  wfd: Box,
  dip: Truck,
  delivered: DoubleCheck,
  returned: UTurn,
  delayed: AlarmClock,
};

const ANIM: Record<OrderStatus, string> = {
  pending: "cs-ost-flip",
  processing: "cs-ost-spin",
  no_answer: "cs-ost-shake",
  duplicated: "cs-ost-pulse",
  cancelled: "",
  confirmed: "cs-ost-pop",
  wfd: "cs-ost-bob",
  dip: "cs-ost-drive",
  delivered: "",
  returned: "cs-ost-uturn",
  // A delayed order is parked for a specific date — same shake as no_answer,
  // both are waiting for a callback.
  delayed: "cs-ost-shake",
};

export function OrderStatusBadge({
  status,
  label,
  title,
}: {
  status: OrderStatus;
  label: string;
  /** Hover text; defaults to the label. */
  title?: string;
}) {
  const Icon = STATUS_ICON[status];
  return (
    <Pill tone={STATUS_TONE[status]} title={title ?? label}>
      <Icon className={cn("cs-ost shrink-0", ANIM[status])} />
      <span>{label}</span>
    </Pill>
  );
}
