import type { SocialId, ServiceSlug } from "@/lib/marketing/content";

/**
 * Marketing icon set — inline SVGs (no icon dependency, doctrine §2.4).
 * All icons inherit `currentColor` and size via className.
 */

interface IconProps {
  className?: string;
}

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

/* ── Generic ─────────────────────────────────────────────────────────── */

/**
 * Disclosure chevron. Both arms must rise to the SAME height (`6-6`) — an
 * uneven second arm draws a check mark, which reads as "confirmed" rather
 * than "expandable".
 */
export function ChevronDownIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

export function ArrowEndIcon({ className }: IconProps) {
  // Points toward the inline-end edge; flipped automatically in RTL via CSS.
  return (
    <svg viewBox="0 0 24 24" className={`${className ?? ""} rtl:-scale-x-100`} aria-hidden {...stroke}>
      <path d="M4 12h16m-6-6 6 6-6 6" />
    </svg>
  );
}

export function PlayIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M8 5.5v13a1 1 0 0 0 1.53.85l10.2-6.5a1 1 0 0 0 0-1.7L9.53 4.65A1 1 0 0 0 8 5.5Z" />
    </svg>
  );
}

export function CheckIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke} strokeWidth={2.4}>
      <path d="m5 13 4 4L19 7" />
    </svg>
  );
}

/** Verified/certified seal — precedes the credibility badge. */
export function VerifiedIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="m12 1.5 2.6 1.9 3.2-.3 1 3.1 2.7 1.8-1.2 3 1.2 3-2.7 1.8-1 3.1-3.2-.3L12 20.5l-2.6-1.9-3.2.3-1-3.1L2.5 14l1.2-3-1.2-3 2.7-1.8 1-3.1 3.2.3L12 1.5Zm-1.1 13.4 5.3-5.3-1.5-1.5-3.8 3.8-1.9-1.9-1.5 1.5 3.4 3.4Z" />
    </svg>
  );
}

/** Headset — customer-support proof chip. */
export function HeadsetChipIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M4 13v-2a8 8 0 1 1 16 0v2" />
      <path d="M4 13a2 2 0 0 0-2 2v1.5a2 2 0 0 0 2 2h1V13H4Zm16 0a2 2 0 0 1 2 2v1.5a2 2 0 0 1-2 2h-1V13h1Zm-1 5.5a3.5 3.5 0 0 1-3.5 3.5H13" />
    </svg>
  );
}

/** Group of people — active-sellers proof chip. */
export function UsersIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M2.8 19.5a6.2 6.2 0 0 1 12.4 0" />
      <path d="M16.2 5.3a3.2 3.2 0 0 1 0 5.9m1.3 2.6a6.2 6.2 0 0 1 3.7 5.7" />
    </svg>
  );
}

/** Warehouse — warehouse-count stat. */
export function WarehouseStatIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M3 9.5 12 4l9 5.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5Z" />
      <path d="M7 21v-7h10v7M7 17.5h10" />
    </svg>
  );
}

/** Box/cube — product-catalog stat. */
export function BoxIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
      <path d="m3 8 9 5 9-5M12 13v8" />
    </svg>
  );
}

/* ── Why-us bento icons ──────────────────────────────────────────────── */

/** Crossed-out price tag — "no upfront costs". */
export function NoCostIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M20.5 12.7 12.8 20.4a1.6 1.6 0 0 1-2.3 0l-6.9-6.9a1.6 1.6 0 0 1-.5-1.1V4.9a1.6 1.6 0 0 1 1.6-1.6h7.4c.4 0 .8.2 1.1.5l7.3 7.3a1.6 1.6 0 0 1 0 2.3Z" />
      <circle cx="8" cy="8" r="1.3" />
      <path d="M3 21 21 3" strokeWidth={2.2} />
    </svg>
  );
}

/** Trending chart — "high-demand products, high margins". */
export function TrendingIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M3 17.5 9 11l4 4 7.5-7.5" />
      <path d="M15.5 7.5h5v5" />
    </svg>
  );
}

/** Building with a shield — "everything in-house". */
export function InHouseIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M3 21V7.5L10 4v17" />
      <path d="M10 10h4.5a1 1 0 0 1 1 1v10H3" />
      <path d="M18.5 11.2c1.4.5 2.5 1 2.5 1v3.1c0 2.3-2.5 3.6-2.5 3.6s-2.5-1.3-2.5-3.6v-3.1s1.1-.5 2.5-1Z" />
      <path d="M6 8.2v.01M6 12v.01M6 15.8v.01" />
    </svg>
  );
}

/** Wallet with an arrow out — "get paid your way". */
export function PayoutIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M20 8V6.5a1.5 1.5 0 0 0-1.5-1.5H5a2 2 0 0 0 0 4h13.5A1.5 1.5 0 0 1 20 10.5V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7" />
      <circle cx="16.5" cy="14" r="1.3" />
    </svg>
  );
}

/* ── Navbar item icons ───────────────────────────────────────────────── */

/** Storefront — the products / marketplace page. */
export function StoreIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M3.5 9.5V19a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1V9.5" />
      <path d="M2.5 9.5 4.2 4.6A1 1 0 0 1 5.1 4h13.8a1 1 0 0 1 .9.6l1.7 4.9a2.8 2.8 0 0 1-4.75 2 2.8 2.8 0 0 1-4.75 0 2.8 2.8 0 0 1-4.75 0 2.8 2.8 0 0 1-4.75-2Z" />
      <path d="M9.5 20v-5.5h5V20" />
    </svg>
  );
}

/** Share/network node — the affiliate program. */
export function AffiliateIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <circle cx="18" cy="5.5" r="2.5" />
      <circle cx="6" cy="12" r="2.5" />
      <circle cx="18" cy="18.5" r="2.5" />
      <path d="m8.2 10.8 7.6-4.1m0 10.6-7.6-4.1" />
    </svg>
  );
}

/** Graduation cap — the academy. */
export function AcademyIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M12 4 2.5 8.5 12 13l9.5-4.5L12 4Z" />
      <path d="M6.5 10.8V16c0 1.4 2.5 2.8 5.5 2.8s5.5-1.4 5.5-2.8v-5.2M21.5 8.5V14" />
    </svg>
  );
}

/** Share arrows — the floating social deck trigger. */
export function ShareIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <circle cx="18" cy="5" r="3" />
      <circle cx="6" cy="12" r="3" />
      <circle cx="18" cy="19" r="3" />
      <path d="m8.6 10.7 6.8-4m0 10.6-6.8-4" />
    </svg>
  );
}

export function GlobeIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3a14.5 14.5 0 0 1 0 18M12 3a14.5 14.5 0 0 0 0 18" />
    </svg>
  );
}

export function MenuIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </svg>
  );
}

export function CloseIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  );
}

export function TelegramIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M21.9 4.6 18.8 19c-.2 1-.8 1.3-1.7.8l-4.6-3.4-2.2 2.1c-.3.3-.5.5-.9.5l.3-4.6L18.2 6c.4-.3-.1-.5-.6-.2L7.3 12.3l-4.4-1.4c-1-.3-1-1 .2-1.4L20.6 3.2c.8-.3 1.5.2 1.3 1.4Z" />
    </svg>
  );
}

export function WhatsappIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.6 0-3.1-.4-4.4-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.6-6.1c-.3-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1-.2.3-.6.8-.8 1-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.4-3c-.3-.4 0-.5.1-.7l.4-.5c.1-.2.2-.3.3-.5v-.5c0-.1-.5-1.4-.7-1.9-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2s1 2.5 1.1 2.7c.1.2 1.9 3 4.6 4.2l1.6.6c.6.2 1.2.2 1.7.1.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2l-.3-.4Z" />
    </svg>
  );
}

/* ── Social ──────────────────────────────────────────────────────────── */

function FacebookIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.2c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.5 2.9h-2.3v7A10 10 0 0 0 22 12Z" />
    </svg>
  );
}

function TiktokIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M19.6 7.3a5.4 5.4 0 0 1-3.2-2.6 5.4 5.4 0 0 1-.6-2.4h-3.4v13.5a2.9 2.9 0 1 1-2-2.7V9.6a6.3 6.3 0 1 0 5.4 6.2v-6a8.7 8.7 0 0 0 4.5 1.2V7.6l-.7-.3Z" />
    </svg>
  );
}

function LinkedinIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M20.4 3H3.6A.7.7 0 0 0 3 3.7v16.7c0 .3.3.6.6.6h16.8a.7.7 0 0 0 .6-.6V3.7a.7.7 0 0 0-.6-.7ZM8.3 18.3H5.7V9.7h2.6v8.6ZM7 8.6a1.6 1.6 0 1 1 0-3.1 1.6 1.6 0 0 1 0 3.1Zm11.3 9.7h-2.6v-4.2c0-1 0-2.3-1.4-2.3s-1.6 1.1-1.6 2.2v4.3h-2.6V9.7h2.5v1.2c.3-.7 1.2-1.4 2.5-1.4 2.7 0 3.2 1.8 3.2 4v4.8Z" />
    </svg>
  );
}

function XIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M17.8 3h3l-6.7 7.7L22 21h-6.2l-4.8-6.3L5.4 21h-3l7.2-8.2L2 3h6.4l4.4 5.8L17.8 3Zm-1.1 16.2h1.7L7.5 4.7H5.7l11 14.5Z" />
    </svg>
  );
}

function SnapchatIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M12 2.5c3 0 5.4 2.3 5.4 5.5v2c.5.2 1-.2 1.5-.2.6 0 1.1.4 1.1.9 0 .7-.8 1-1.5 1.3-.4.2-.8.3-1 .6-.1.2 0 .5.2.9.7 1.4 2 2.7 3.6 3 .4.1.6.3.6.6 0 .7-1.2 1.2-2.6 1.4-.1.3-.2.9-.4 1.1-.2.2-.6.1-1.2.1-.7-.1-1.5-.2-2.4.1-.9.3-1.5 1.7-3.3 1.7s-2.4-1.4-3.3-1.7c-.9-.3-1.7-.2-2.4-.1-.6 0-1 .1-1.2-.1-.2-.2-.3-.8-.4-1.1-1.4-.2-2.6-.7-2.6-1.4 0-.3.2-.5.6-.6 1.6-.3 2.9-1.6 3.6-3 .2-.4.3-.7.2-.9-.2-.3-.6-.4-1-.6-.7-.3-1.5-.6-1.5-1.3 0-.5.5-.9 1.1-.9.5 0 1 .4 1.5.2v-2c0-3.2 2.4-5.5 5.4-5.5Z" />
    </svg>
  );
}

function InstagramIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M12 4.3c2.5 0 2.8 0 3.8.1 2.5.1 3.7 1.3 3.8 3.8v7.6c-.1 2.5-1.3 3.7-3.8 3.8-1 .1-1.3.1-3.8.1s-2.8 0-3.8-.1c-2.5-.1-3.7-1.3-3.8-3.8-.1-1-.1-1.3-.1-3.8s0-2.8.1-3.8c.1-2.5 1.3-3.7 3.8-3.8 1-.1 1.3-.1 3.8-.1ZM12 2.2c-2.6 0-2.9 0-3.9.1-3.4.1-5.3 2-5.4 5.4-.1 1-.1 1.3-.1 3.9s0 3 .1 4c.1 3.4 2 5.3 5.4 5.4h7.8c3.4-.1 5.3-2 5.4-5.4.1-1 .1-1.4.1-4s0-2.9-.1-3.9c-.1-3.4-2-5.3-5.4-5.4-1-.1-1.3-.1-3.9-.1Zm0 4.7a5 5 0 1 0 0 10.1 5 5 0 0 0 0-10Zm0 8.3a3.3 3.3 0 1 1 0-6.6 3.3 3.3 0 0 1 0 6.6Zm5.2-9.7a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4Z" />
    </svg>
  );
}

function PinterestIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M12 2a10 10 0 0 0-3.7 19.3c-.1-.8-.2-2 0-2.9l1.2-5s-.3-.6-.3-1.5c0-1.4.8-2.4 1.8-2.4.9 0 1.3.6 1.3 1.4 0 .9-.5 2.1-.8 3.3-.2 1 .5 1.8 1.5 1.8 1.7 0 3.1-1.9 3.1-4.5 0-2.4-1.7-4-4.1-4a4.3 4.3 0 0 0-4.5 4.3c0 .9.3 1.8.7 2.3l.1.4-.3 1.1c0 .2-.1.2-.3.1-1.2-.6-2-2.4-2-3.9 0-3.2 2.3-6.1 6.6-6.1 3.5 0 6.2 2.5 6.2 5.8 0 3.5-2.2 6.3-5.2 6.3-1 0-2-.6-2.3-1.2l-.6 2.4c-.2.9-.8 1.9-1.2 2.6A10 10 0 1 0 12 2Z" />
    </svg>
  );
}

function YoutubeIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      <path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4a2.5 2.5 0 0 0-1.8 1.8C2 8.8 2 12 2 12s0 3.2.4 4.8c.2.9.9 1.6 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8ZM10 15.2V8.8L15.5 12 10 15.2Z" />
    </svg>
  );
}

export const SOCIAL_ICONS: Record<SocialId, (props: IconProps) => React.ReactNode> = {
  facebook: FacebookIcon,
  tiktok: TiktokIcon,
  linkedin: LinkedinIcon,
  x: XIcon,
  snapchat: SnapchatIcon,
  instagram: InstagramIcon,
  pinterest: PinterestIcon,
  youtube: YoutubeIcon,
  whatsapp: WhatsappIcon,
};

/* ── Services ────────────────────────────────────────────────────────── */

function DropshippingIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M21 8 12 3 3 8v8l9 5 9-5V8Z" />
      <path d="m3 8 9 5 9-5M12 13v8" />
    </svg>
  );
}

function SourcingIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
    </svg>
  );
}

function WarehouseIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M3 9.5 12 4l9 5.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5Z" />
      <path d="M7 21v-7h10v7M7 17.5h10" />
    </svg>
  );
}

function TruckIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M1.5 6h13v11h-13zM14.5 10h4l3 3.5V17h-7" />
      <circle cx="6" cy="18.5" r="1.8" />
      <circle cx="18" cy="18.5" r="1.8" />
    </svg>
  );
}

function HeadsetIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M4 13v-2a8 8 0 1 1 16 0v2" />
      <path d="M4 13a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h1v-6H4Zm16 0a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-1v-6h1Zm-1 6a4 4 0 0 1-4 4h-2" />
    </svg>
  );
}

function BriefcaseIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <rect x="3" y="7.5" width="18" height="13" rx="2" />
      <path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5M3 13h18" />
    </svg>
  );
}

export const SERVICE_ICONS: Record<ServiceSlug, (props: IconProps) => React.ReactNode> = {
  dropshipping: DropshippingIcon,
  sourcing: SourcingIcon,
  warehousing: WarehouseIcon,
  logistics: TruckIcon,
  "call-center": HeadsetIcon,
  "b2b-sales": BriefcaseIcon,
};

/**
 * Home-page teaser only: three grouped cards (Dropshipping stays 1:1, the
 * other five real services roll up into YallahShip / YallahCare for display).
 * These ids are NOT `ServiceSlug` — there is no dedicated detail page behind
 * the grouped two, so they link to the `/services` hub instead.
 */
export const HOME_SERVICE_ICONS: Record<
  "dropshipping" | "yallaship" | "yallacare",
  (props: IconProps) => React.ReactNode
> = {
  dropshipping: DropshippingIcon,
  yallaship: TruckIcon,
  yallacare: HeadsetIcon,
};

/* ── Contact (footer) ────────────────────────────────────────────────── */

export function MailIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  );
}

export function PinIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

export function PhoneIcon({ className }: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M5 4h4l1.5 4L8 9.5a12 12 0 0 0 6.5 6.5l1.5-2.5 4 1.5v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z" />
    </svg>
  );
}
