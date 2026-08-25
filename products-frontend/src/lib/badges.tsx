"use client";

/**
 * Badge presentation layer.
 *
 * `products.badge` is a raw, freely-editable content column — it holds values
 * like `top_selling`, and the card was printing it verbatim. Snake_case leaking
 * onto a storefront is a tell that nobody looked at the page.
 *
 * This module is the ONLY place that turns a badge value into something a
 * shopper sees. It is a lookup with a graceful fallback, not a switch buried in
 * a component:
 *
 *   - Known badges get a designed treatment — localized label, gradient, and an
 *     ANIMATED mark (the flame licks, the bolt strikes, the timer ticks).
 *   - Unknown badges — anything an admin invents tomorrow — get humanized
 *     (`flash_deal` → `Flash Deal`) and a neutral brand pill. A new badge value
 *     can therefore never render as raw snake_case, and never needs a deploy.
 *
 * Animations live in globals.css under `cs-badge-*` and every one of them is
 * disabled by `prefers-reduced-motion` there — a storefront full of perpetual
 * motion is a genuine accessibility problem, not just taste.
 */
import * as React from "react";
import type { Locale } from "./i18n";

export interface BadgeSpec {
  /** Per-locale label. */
  label: Record<Locale, string>;
  /** Tailwind classes for the pill surface. */
  pill: string;
  /**
   * Filter-chip surfaces. The listing sidebar shows the same badges as
   * *choices*, not as decoration, so they need two states rather than one
   * surface: a soft tint that carries the badge's identity without turning the
   * sidebar into a wall of saturated gradients, and a full-strength state that
   * is unmistakably "selected" at a glance. Selected reuses the pill's colour
   * ramp so the chip and the badge on the resulting cards read as one thing.
   */
  chip: string;
  chipOn: string;
  /** Animated icon. */
  Icon: React.FC<{ className?: string }>;
}

// ── Animated marks ───────────────────────────────────────────────────────────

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
    <path
      className="cs-badge-bolt"
      fill="currentColor"
      d="M13.5 2 5 13h5l-1.5 9L19 10h-5.5l1-8Z"
    />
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

// ── Registry ─────────────────────────────────────────────────────────────────

const SPECS: Record<string, BadgeSpec> = {
  top_selling: {
    label: { en: "Top Selling", ar: "الأكثر مبيعاً", ru: "Хит продаж" },
    pill: "bg-gradient-to-r from-[#ff8a3d] to-[#f2530f] text-white shadow-[0_2px_10px_rgba(242,83,15,.45)]",
    chip: "border-[#f2530f]/25 bg-gradient-to-r from-[#fff4ec] to-[#ffe6d8] text-[#a83409] hover:border-[#f2530f]/45 hover:shadow-[0_3px_12px_rgba(242,83,15,.18)] dark:border-[#ff8a3d]/25 dark:from-[#f2530f]/15 dark:to-[#f2530f]/[.07] dark:text-[#ffb389]",
    chipOn:
      "border-transparent bg-gradient-to-r from-[#ff8a3d] to-[#f2530f] text-white shadow-[0_4px_16px_rgba(242,83,15,.45)]",
    Icon: Flame,
  },
  local_market_offers: {
    label: { en: "Local Market Offers", ar: "عروض السوق المحلي", ru: "Предложения местного рынка" },
    pill: "bg-gradient-to-r from-[#ffce6b] to-[#fa9c1b] text-[#4a2c00] shadow-[0_2px_10px_rgba(250,156,27,.45)]",
    chip: "border-[#fa9c1b]/30 bg-gradient-to-r from-[#fff8e6] to-[#ffedc4] text-[#8a5a00] hover:border-[#fa9c1b]/55 hover:shadow-[0_3px_12px_rgba(250,156,27,.22)] dark:border-[#ffce6b]/25 dark:from-[#fa9c1b]/16 dark:to-[#fa9c1b]/[.07] dark:text-[#ffd77e]",
    chipOn:
      "border-transparent bg-gradient-to-r from-[#ffce6b] to-[#fa9c1b] text-[#4a2c00] shadow-[0_4px_16px_rgba(250,156,27,.5)]",
    Icon: Crown,
  },
  limited: {
    label: { en: "Limited", ar: "كمية محدودة", ru: "Лимит" },
    // Violet, not red. Red is this UI's destructive/error colour, and a whole
    // grid of red badges made the Limited section read as a warning banner —
    // the owner's words were that it felt frightening to click. Violet reads
    // as exclusive/premium, keeps the urgency, and stays clearly distinct from
    // the orange-red Top Selling flame in the rail directly above it.
    pill: "bg-gradient-to-r from-[#a855f7] to-[#6d28d9] text-white shadow-[0_2px_10px_rgba(124,58,237,.45)]",
    chip: "border-[#7c3aed]/25 bg-gradient-to-r from-[#f6f0ff] to-[#ebe0ff] text-[#5b21b6] hover:border-[#7c3aed]/45 hover:shadow-[0_3px_12px_rgba(124,58,237,.2)] dark:border-[#a855f7]/25 dark:from-[#7c3aed]/18 dark:to-[#7c3aed]/[.08] dark:text-[#d3b4fe]",
    chipOn:
      "border-transparent bg-gradient-to-r from-[#a855f7] to-[#6d28d9] text-white shadow-[0_4px_16px_rgba(124,58,237,.45)]",
    Icon: Bolt,
  },
  sale: {
    label: { en: "Sale", ar: "تخفيض", ru: "Скидка" },
    pill: "bg-gradient-to-r from-[#e11d48] to-[#be123c] text-white shadow-[0_2px_10px_rgba(225,29,72,.4)]",
    chip: "border-[#e11d48]/25 bg-gradient-to-r from-[#fff1f4] to-[#ffe0e7] text-[#9f1239] hover:border-[#e11d48]/45 hover:shadow-[0_3px_12px_rgba(225,29,72,.2)] dark:border-[#fb7185]/25 dark:from-[#e11d48]/16 dark:to-[#e11d48]/[.07] dark:text-[#fda4b4]",
    chipOn:
      "border-transparent bg-gradient-to-r from-[#e11d48] to-[#be123c] text-white shadow-[0_4px_16px_rgba(225,29,72,.42)]",
    Icon: Tag,
  },
  new: {
    label: { en: "New", ar: "جديد", ru: "Новинка" },
    pill: "bg-gradient-to-r from-primary-500 to-primary-700 text-white shadow-[0_2px_10px_color-mix(in_srgb,var(--color-primary-600)_45%,transparent)]",
    chip: "border-primary-500/25 bg-gradient-to-r from-primary-50 to-primary-100 text-primary-800 hover:border-primary-500/45 hover:shadow-[0_3px_12px_color-mix(in_srgb,var(--color-primary-600)_20%,transparent)] dark:border-primary-300/25 dark:from-primary-600/18 dark:to-primary-600/[.08] dark:text-primary-200",
    chipOn:
      "border-transparent bg-gradient-to-r from-primary-500 to-primary-700 text-white shadow-[0_4px_16px_color-mix(in_srgb,var(--color-primary-600)_45%,transparent)]",
    Icon: Sparkle,
  },
};

/** `flash_deal` / `flash-deal` → `Flash Deal`. Never show a shopper an ORM value. */
function humanize(raw: string): string {
  return raw
    .replace(/[_-]+/g, " ")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/\b\p{Ll}/gu, (c) => c.toUpperCase());
}

const FALLBACK: Omit<BadgeSpec, "label"> = {
  pill: "bg-gradient-to-r from-primary-500 to-primary-800 text-white shadow-[0_2px_10px_color-mix(in_srgb,var(--color-primary-800)_40%,transparent)]",
  chip: "border-[var(--border)] bg-[var(--surface-2,transparent)] text-[var(--text)] hover:border-primary-500/45 hover:shadow-[0_3px_12px_color-mix(in_srgb,var(--color-primary-800)_15%,transparent)]",
  chipOn:
    "border-transparent bg-gradient-to-r from-primary-500 to-primary-800 text-white shadow-[0_4px_16px_color-mix(in_srgb,var(--color-primary-800)_40%,transparent)]",
  Icon: Sparkle,
};

export interface ResolvedBadge {
  label: string;
  pill: string;
  chip: string;
  chipOn: string;
  Icon: React.FC<{ className?: string }>;
  /**
   * True when this badge has a designed treatment here. Callers that also hold
   * a server-configured title (the filter facets do) use this to decide which
   * label wins: the registry's, which is localized and icon-matched, or the
   * admin's, which is the only source for a badge invented after this deploy.
   */
  known: boolean;
}

export function resolveBadge(raw: string, locale: Locale): ResolvedBadge {
  const spec = SPECS[raw.trim().toLowerCase()];
  if (spec) {
    return {
      label: spec.label[locale],
      pill: spec.pill,
      chip: spec.chip,
      chipOn: spec.chipOn,
      Icon: spec.Icon,
      known: true,
    };
  }
  return { label: humanize(raw), ...FALLBACK, known: false };
}

/** The pill itself — used by every card template. */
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
