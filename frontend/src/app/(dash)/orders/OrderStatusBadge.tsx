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
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M6 3h12M6 21h12M6 3c0 5 12 5 12 0M6 21c0-5 12-5 12 0" />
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
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d="M10.7 5.1 8.6 3H4a2 2 0 0 0-2 2c.3 4 1.9 7.7 4.5 10.5M22 19v-2.6a2 2 0 0 0-1.7-2l-3-.4a2 2 0 0 0-1.7.6l-1.2 1.2" />
      <path d="M2 2l20 20" />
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

const META: Record<
  OrderStatus,
  { Icon: (p: IconProps) => React.ReactNode; anim: string }
> = {
  pending: { Icon: Hourglass, anim: "cs-ost-flip" },
  processing: { Icon: Spinner, anim: "cs-ost-spin" },
  no_answer: { Icon: PhoneOff, anim: "cs-ost-shake" },
  duplicated: { Icon: Stacked, anim: "cs-ost-pulse" },
  cancelled: { Icon: XMark, anim: "" },
  confirmed: { Icon: Check, anim: "cs-ost-pop" },
  wfd: { Icon: Box, anim: "cs-ost-bob" },
  dip: { Icon: Truck, anim: "cs-ost-drive" },
  delivered: { Icon: DoubleCheck, anim: "" },
  returned: { Icon: UTurn, anim: "cs-ost-uturn" },
};

export function OrderStatusBadge({
  status,
  label,
}: {
  status: OrderStatus;
  label: string;
}) {
  const { Icon, anim } = META[status];
  return (
    <Pill tone={STATUS_TONE[status]} title={label}>
      <Icon className={cn("cs-ost shrink-0", anim)} />
      <span>{label}</span>
    </Pill>
  );
}
