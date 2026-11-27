"use client";

import * as React from "react";
import Link from "next/link";
import { fetchMySubscription, type AgencySubscription } from "@/lib/api/subscriptions";

/**
 * Agency-only warning (131): the subscription expires within 7 days or already
 * has. A WARNING only — nothing in the product is blocked by it. Renders nothing
 * for everyone else, and nothing when the lookup fails.
 */
export function SubscriptionBanner({ roleKey }: { roleKey?: string | null }) {
  const [sub, setSub] = React.useState<AgencySubscription | null>(null);
  React.useEffect(() => {
    if (roleKey !== "agency") return;
    let live = true;
    fetchMySubscription()
      .then((s) => live && setSub(s))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [roleKey]);

  if (roleKey !== "agency" || !sub || sub.status !== "active" || (!sub.expired && sub.daysLeft > 7)) return null;
  const text = sub.expired
    ? `Your subscription expired ${-sub.daysLeft} day(s) ago.`
    : sub.daysLeft === 0
      ? "Your subscription expires today."
      : `Your subscription expires in ${sub.daysLeft} day(s).`;
  return (
    <div
      role="status"
      className={`mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border px-4 py-2 text-sm ${
        sub.expired ? "border-danger/40 bg-danger/10 text-danger" : "border-warning/40 bg-warning/10"
      }`}
    >
      <span>{text}</span>
      <Link href="/subscriptions" className="font-semibold underline">
        {sub.openCharge?.status === "submitted" ? "Payment under review" : "Pay now"}
      </Link>
    </div>
  );
}
