/**
 * The editable content of a landing page: what a new one starts as, and what is
 * allowed to be stored in the JSON columns. Pure — no Prisma, no injection.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ NOTHING IN HERE INVENTS A FACT
 * ═════════════════════════════════════════════════════════════════════════════
 * A seeded landing page is the seller's first draft, and every default below is
 * either (a) true of this platform by construction, or (b) derived from the
 * product, the country and the shipping lane the page is actually built on.
 *
 * That rules out the two things a landing-page seeder normally ships with, and
 * they are ruled out on purpose:
 *
 *   REVIEWS   seeded as NULL, with `flags.reviews` OFF. A default star rating
 *             is a fabricated endorsement on a page a stranger will buy from.
 *             The seller may write real ones; we do not hand him invented ones
 *             and hope he replaces them.
 *   COUNTDOWN `offerEndsAt` is NULL and stays null until the seller sets a
 *             date. A countdown seeded to "24 hours from whenever this renders"
 *             is a page that lies to every visitor forever.
 *
 * The trust strip IS seeded, because each line is a fact we can state: the
 * platform is cash-on-delivery, the lane's dispatch and delivery windows are
 * rows in `shipping_lanes`, and free shipping is whatever the seller's own
 * `freeShipping` flag says. When the lane is unknown the line is OMITTED rather
 * than filled with a plausible number.
 */

import { sanitizeDescription } from '../admin/admin.product.service';

export type LandingLocaleValue = 'ar' | 'en';
export type LandingTemplateValue = 'card' | 'flyer' | 'editorial' | 'minimal';

/**
 * The icon vocabulary the storefront's `icons.tsx` actually renders. A value
 * outside this set draws nothing — a silently empty box on a live page — so it
 * is refused at the boundary instead.
 */
export const LANDING_ICONS = [
  'truck',
  'return',
  'cash',
  'shield',
  'bolt',
  'leaf',
  'list',
  'bag',
  'star',
  'help',
] as const;
export type LandingIcon = (typeof LANDING_ICONS)[number];

export function isLandingIcon(v: string): v is LandingIcon {
  return (LANDING_ICONS as readonly string[]).includes(v);
}

export interface LandingTheme {
  brand: string;
  brandDeep: string;
  brandTint: string;
  cta: string;
  ctaHover: string;
  brandDark: string;
  brandDeepDark: string;
  brandTintDark: string;
  ctaDark: string;
  ctaHoverDark: string;
}

/**
 * The starting palette.
 *
 * Ten values and not one brand hue, because the page renders in the VISITOR's
 * colour scheme: a hue chosen against white is routinely unreadable on a dark
 * ground, so both resolutions are stored rather than guessed at paint time.
 *
 * These specific values are the teal/orange pair already used by the storefront
 * demo, deepened until the light `brand` passes AA against white text — a
 * landing page is read outdoors, on a phone, at whatever brightness the sun
 * allows, and a CTA nobody can read is a CTA nobody taps.
 */
export const DEFAULT_THEME: LandingTheme = {
  brand: '#00697f',
  brandDeep: '#004e5f',
  brandTint: '#e2f0f4',
  cta: '#e05e00',
  ctaHover: '#f57209',
  brandDark: '#54c4dd',
  brandDeepDark: '#8adcef',
  brandTintDark: '#0f2f38',
  ctaDark: '#f5760d',
  ctaHoverDark: '#ff8d2e',
};

export interface LandingFlags {
  rail: boolean;
  trust: boolean;
  urgency: boolean;
  reviews: boolean;
  details: boolean;
  stickyBar: boolean;
  tapToForm: boolean;
  formFirst: boolean;
}

/**
 * Which blocks a NEW page of each template starts with.
 *
 * Not one shared default, because the three templates are different trees and a
 * flag that means something in one is dead weight in another. `flyer` has no
 * gallery to rail and no sticky bar in its layout at all; `editorial` deletes
 * its own urgency treatment (a countdown on a high-ticket page destroys the
 * price it is trying to hold).
 *
 * `reviews` and `urgency` start OFF everywhere: both need content the seller
 * has to supply truthfully, and a flag that is on with nothing behind it
 * renders an empty section on a page that is being paid for.
 */
export function defaultFlags(template: LandingTemplateValue): LandingFlags {
  const base: LandingFlags = {
    rail: true,
    trust: true,
    urgency: false,
    reviews: false,
    details: true,
    stickyBar: true,
    tapToForm: true,
    formFirst: false,
  };
  if (template === 'flyer') {
    return { ...base, rail: false, stickyBar: false, tapToForm: true };
  }
  if (template === 'editorial') {
    return { ...base, urgency: false, stickyBar: true, tapToForm: false };
  }
  return base;
}

export interface LandingTrustItem {
  icon: LandingIcon;
  title: string;
  sub: string;
}

export interface LandingPayment {
  value: string;
  title: string;
  sub: string;
  tag?: string | null;
}

/**
 * Chrome the seller does not write. Two languages, no i18n framework on the
 * backend — this is six strings, and pulling a translation runtime into the API
 * for six strings would cost more than it saves.
 */
const COPY = {
  ar: {
    cod: 'الدفع عند الاستلام',
    codSub: 'تدفع نقداً عند وصول الطلب',
    freeShip: 'شحن مجاني',
    paidShip: 'الشحن يُحسب عند الطلب',
    deliveryIn: (d: string) => `التوصيل خلال ${d} أيام`,
    dispatchIn: (d: string) => `الشحن خلال ${d} أيام`,
    replace: 'استبدال عند وجود عيب',
    replaceSub: 'نتواصل معك قبل الشحن للتأكيد',
    detailsTitle: 'تفاصيل المنتج',
    specsTitle: 'المواصفات',
  },
  en: {
    cod: 'Cash on delivery',
    codSub: 'Pay in cash when your order arrives',
    freeShip: 'Free shipping',
    paidShip: 'Shipping calculated on order',
    deliveryIn: (d: string) => `Delivered in ${d} days`,
    dispatchIn: (d: string) => `Dispatched in ${d} days`,
    replace: 'Replaced if faulty',
    replaceSub: 'We call to confirm before we ship',
    detailsTitle: 'Product details',
    specsTitle: 'Specifications',
  },
} as const;

export interface LaneWindows {
  /** e.g. "2–4". Null when no `shipping_lanes` row covers this route. */
  dispatchDays?: string | null;
  deliveryDays?: string | null;
}

/**
 * The trust strip a new page starts with.
 *
 * Every line is a claim, so every line has to be true. The delivery line is
 * emitted ONLY when a lane row supplies the window; a page whose route we have
 * not configured gets three lines instead of four, which is the honest outcome
 * and a visible prompt to the seller that something is missing.
 */
export function defaultTrust(
  locale: LandingLocaleValue,
  lane: LaneWindows,
  freeShipping: boolean,
): LandingTrustItem[] {
  const t = COPY[locale];
  const out: LandingTrustItem[] = [
    { icon: 'cash', title: t.cod, sub: t.codSub },
  ];

  if (lane.deliveryDays) {
    out.push({
      icon: 'truck',
      title: t.deliveryIn(lane.deliveryDays),
      sub: freeShipping ? t.freeShip : t.paidShip,
    });
  } else if (freeShipping) {
    out.push({ icon: 'truck', title: t.freeShip, sub: t.codSub });
  }

  if (lane.dispatchDays) {
    out.push({ icon: 'bolt', title: t.dispatchIn(lane.dispatchDays), sub: '' });
  }

  out.push({ icon: 'shield', title: t.replace, sub: t.replaceSub });
  return out.slice(0, 4);
}

/**
 * The payment strip.
 *
 * ONE entry, and it is not a placeholder for a longer list: this platform
 * settles COD and nothing else, everywhere it operates. A second, greyed-out
 * "card" row would advertise a method that cannot complete.
 */
export function defaultPayments(locale: LandingLocaleValue): LandingPayment[] {
  const t = COPY[locale];
  return [{ value: 'cod', title: t.cod, sub: t.codSub, tag: null }];
}

export interface LandingDetailBlock {
  icon: LandingIcon;
  title: string;
  html: string;
}

/**
 * The description panel, seeded from what the catalogue already holds about the
 * product: its own description as prose, and its `details` rows as a list.
 *
 * The HTML is re-sanitised HERE even though it came out of our own database.
 * The product description passed the sanitizer on its way in, but it is about
 * to be rendered on a page served to strangers under a URL a seller controls —
 * and "it was already clean when we stored it" is the assumption every stored
 * XSS is built on.
 */
export function defaultDetails(
  locale: LandingLocaleValue,
  description: string | null,
  specs: Array<{ key: string; value: string }>,
): LandingDetailBlock[] {
  const t = COPY[locale];
  const out: LandingDetailBlock[] = [];

  const prose = sanitizeDescription((description ?? '').trim());
  if (prose) {
    out.push({ icon: 'list', title: t.detailsTitle, html: prose });
  }

  if (specs.length) {
    const rows = specs
      .slice(0, 30)
      .map(
        (s) =>
          `<li><strong>${escapeHtml(s.key)}</strong>: ${escapeHtml(s.value)}</li>`,
      )
      .join('');
    out.push({ icon: 'bag', title: t.specsTitle, html: `<ul>${rows}</ul>` });
  }

  return out;
}

/**
 * Spec keys and values are PLAIN TEXT in the catalogue, and they are being
 * assembled into markup here. Escaping them is not optional — running them
 * through the HTML sanitizer instead would treat `<b>` in a spec value as
 * formatting rather than as the literal text it is.
 */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * The one- or two-character mark beside the brand name.
 *
 * Derived, not asked for: it is the seller's own initial, he has already typed
 * the name, and one more required field in a wizard that is trying not to shock
 * him buys nothing. He can still override it.
 *
 * `Array.from` and not `[0]`: a JavaScript string index splits an emoji or a
 * surrogate pair in half and renders a replacement glyph, and shop names in
 * this market do carry emoji.
 */
export function markFrom(name: string): string {
  const chars = Array.from(name.trim());
  return chars.length ? chars[0] : '•';
}
