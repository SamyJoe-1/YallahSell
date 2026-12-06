"use client";

import type { IntegrationType } from "@/lib/api/integrations";
import { PlatformLogo } from "./PlatformLogo";

/**
 * Brand colour per platform, used to tint the table chip. Chosen to stay
 * distinguishable from each other at a glance: Shopify's lime green and Google
 * Sheets' teal-green are close in the wild, so the sheet chip leans teal.
 */
const BRAND: Record<IntegrationType, string> = {
  shopify: "#5E8E3E",
  easy_order: "#2563EB",
  custom: "#7C3AED",
  google_sheet: "#0D9488",
  lightfunnels: "#F97316",
};

/** Logo + name on a chip tinted with the platform's own colour. */
export function PlatformChip({
  type,
  label,
}: {
  type: IntegrationType;
  label: string;
}) {
  const c = BRAND[type] ?? "#64748B";
  return (
    <span
      className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full py-0.5 pl-1.5 pr-2.5 text-[11px] font-semibold"
      style={{
        color: c,
        background: `color-mix(in srgb, ${c} 12%, transparent)`,
        boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${c} 28%, transparent)`,
      }}
    >
      <PlatformLogo type={type} className="h-4 w-4 shrink-0" />
      {label}
    </span>
  );
}
