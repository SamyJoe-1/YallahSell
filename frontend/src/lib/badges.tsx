"use client";

/**
 * Badge presentation layer — ported from `products-frontend/src/lib/badges.tsx`
 * verbatim (registry, icons, gradients, animation classes), not redesigned.
 *
 * `products.badge` is the same raw content column on both sides of this
 * platform. The catalogue already solved "how does a badge value become
 * something a person sees" — designed treatment for known values, humanized
 * fallback for anything an admin invents tomorrow — and a second, different
 * answer to that question here would mean a merchant's badge looks like one
 * thing on the marketplace and another thing in his own dashboard.
 *
 * Two differences from the source, both because this app is not that app:
 *   - `Locale` here is `"en" | "ar"` (no `ru`) — this dashboard's own type.
 *   - The animation keyframes (`cs-badge-*`) are appended to THIS app's
 *     `globals.css` rather than imported, because the two are separate Next
 *     builds with separate stylesheets.
 *
 * Keep this file and the storefront's in step by hand: a new badge value added
 * to one and not the other is a merchant seeing his badge rendered two ways
 * depending on which screen he's looking at.
 */
import * as React from "react";
import type { Locale } from "./i18n";

export interface BadgeSpec {
  label: Record<Locale, string>;
  pill: string;
  Icon: React.FC<{ className?: string }>;
}

const Flame: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path
      className="cs-badge-flame"
      fill="currentColor"
      d="M12 2c.6 3.2-1.3 4.6-2.7 6C7.7 9.6 6 11.2 6 14a6 6 0 0 0 12 0c0-2.5-1.2-4.1-2.4-5.6-.7 1-1.5 1.6-2.2 1.8.6-2.2.3-5.2-1.4-8.2Z"
    />
    <path
      className="cs-badge-flame-core"
      fill="#fff"
      fillOpacity=".55"
      d="M12 13c.3 1.5-.6 2.2-1.2 2.9-.5.6-.8 1.2-.8 2a2 2 0 0 0 4 0c0-1-.5-1.7-1-2.4-.3.4-.7.7-1 .8.3-1 .2-2.2-.6-3.3Z"
    />
  </svg>
);

const Bolt: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path className="cs-badge-bolt" fill="currentColor" d="M13.5 2 5 13h5l-1.5 9L19 10h-5.5l1-8Z" />
  </svg>
);

const Sparkle: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path
      className="cs-badge-sparkle"
      fill="currentColor"
      d="M12 2.5 13.9 9l6.6 1.9-6.6 1.9L12 19.5 10.1 12.8 3.5 10.9 10.1 9 12 2.5Z"
    />
    <circle className="cs-badge-sparkle-sm" cx="19" cy="5" r="1.6" fill="currentColor" />
    <circle className="cs-badge-sparkle-sm cs-badge-delay" cx="5" cy="18" r="1.2" fill="currentColor" />
  </svg>
);

const Crown: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path
      className="cs-badge-crown"
      fill="currentColor"
      d="M3 8.5 6.5 12 12 4.5 17.5 12 21 8.5 19.4 19H4.6L3 8.5Z"
    />
  </svg>
);

const Tag: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden>
    <path
      className="cs-badge-tag"
      fill="currentColor"
      d="M11 2H4a2 2 0 0 0-2 2v7l11 11 9-9L11 2Zm-4 6a1.6 1.6 0 1 1 0-3.2A1.6 1.6 0 0 1 7 8Z"
    />
  </svg>
);

const SPECS: Record<string, BadgeSpec> = {
  top_selling: {
    label: { en: "Top Selling", ar: "الأكثر مبيعاً" },
    pill: "bg-gradient-to-r from-[#ff8a3d] to-[#f2530f] text-white shadow-[0_2px_10px_rgba(242,83,15,.45)]",
    Icon: Flame,
  },
  local_market_offers: {
    label: { en: "Local Market Offers", ar: "عروض السوق المحلي" },
    pill: "bg-gradient-to-r from-[#ffce6b] to-[#fa9c1b] text-[#4a2c00] shadow-[0_2px_10px_rgba(250,156,27,.45)]",
    Icon: Crown,
  },
  limited: {
    label: { en: "Limited", ar: "كمية محدودة" },
    // Violet, not red — red is this UI's destructive/error colour, and a whole
    // grid of it reads as a warning banner. Preserved verbatim from the source.
    pill: "bg-gradient-to-r from-[#a855f7] to-[#6d28d9] text-white shadow-[0_2px_10px_rgba(124,58,237,.45)]",
    Icon: Bolt,
  },
  sale: {
    label: { en: "Sale", ar: "تخفيض" },
    pill: "bg-gradient-to-r from-[#e11d48] to-[#be123c] text-white shadow-[0_2px_10px_rgba(225,29,72,.4)]",
    Icon: Tag,
  },
  new: {
    label: { en: "New", ar: "جديد" },
    pill: "bg-gradient-to-r from-primary-500 to-primary-700 text-white shadow-[0_2px_10px_color-mix(in_srgb,var(--color-primary-600)_45%,transparent)]",
    Icon: Sparkle,
  },
};

/** `flash_deal` / `flash-deal` → `Flash Deal`. Never show raw snake_case. */
function humanize(raw: string): string {
  return raw
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b\p{Ll}/gu, (c) => c.toUpperCase());
}

const FALLBACK: Omit<BadgeSpec, "label"> = {
  pill: "bg-gradient-to-r from-primary-500 to-primary-800 text-white shadow-[0_2px_10px_color-mix(in_srgb,var(--color-primary-800)_40%,transparent)]",
  Icon: Sparkle,
};

export interface ResolvedBadge {
  label: string;
  pill: string;
  Icon: React.FC<{ className?: string }>;
  known: boolean;
}

export function resolveBadge(raw: string, locale: Locale): ResolvedBadge {
  const spec = SPECS[raw.trim().toLowerCase()];
  if (spec) return { label: spec.label[locale], pill: spec.pill, Icon: spec.Icon, known: true };
  return { label: humanize(raw), ...FALLBACK, known: false };
}

/**
 * The pill itself. Same markup, same `cs-badge-pill` sweep class, as every
 * card template on the storefront — see `globals.css` for the animations this
 * class name hooks into.
 */
export function ProductBadge({
  badge,
  locale,
  className = "",
}: {
  badge: string;
  locale: Locale;
  className?: string;
}) {
  const { label, pill, Icon } = resolveBadge(badge, locale);
  return (
    <span
      className={`cs-badge-pill inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold leading-none tracking-wide backdrop-blur-[2px] ${pill} ${className}`}
    >
      <Icon className="h-3 w-3 shrink-0" />
      {label}
    </span>
  );
}
