"use client";

import type { IntegrationType } from "@/lib/api/integrations";

/**
 * Platform marks for the picker. Inline SVG — no network, works offline, scales.
 */
export function PlatformLogo({
  type,
  className = "h-12 w-12",
}: {
  type: IntegrationType;
  className?: string;
}) {
  switch (type) {
    // Shopify's official mark (SVG Repo): the shopping-bag glyph with the
    // script "S", in the two brand greens. No background plate — the picker
    // card already sits it on a surface, same as the other marks here.
    case "shopify":
      return (
        <svg
          viewBox="-18 0 292 292"
          className={className}
          preserveAspectRatio="xMidYMid"
          aria-hidden="true"
        >
          <path
            d="M223.774 57.34c-.201-1.46-1.48-2.268-2.537-2.357-1.055-.088-23.383-1.743-23.383-1.743s-15.507-15.395-17.209-17.099c-1.703-1.703-5.029-1.185-6.32-.805-.19.056-3.388 1.043-8.678 2.68-5.18-14.906-14.322-28.604-30.405-28.604-.444 0-.901.018-1.358.044C129.31 3.407 123.644.779 118.75.779c-37.465 0-55.364 46.835-60.976 70.635-14.558 4.511-24.9 7.718-26.221 8.133-8.126 2.549-8.383 2.805-9.45 10.462C21.3 95.806.038 260.235.038 260.235l165.678 31.042 89.77-19.42S223.973 58.8 223.775 57.34zM156.49 40.848l-14.019 4.339c.005-.988.01-1.96.01-3.023 0-9.264-1.286-16.723-3.349-22.636 8.287 1.04 13.806 10.469 17.358 21.32zm-27.638-19.483c2.304 5.773 3.802 14.058 3.802 25.238 0 .572-.005 1.095-.01 1.624-9.117 2.824-19.024 5.89-28.953 8.966 5.575-21.516 16.025-31.908 25.161-35.828zm-11.131-10.537c1.617 0 3.246.549 4.805 1.622-12.007 5.65-24.877 19.88-30.312 48.297l-22.886 7.088C75.694 46.16 90.81 10.828 117.72 10.828z"
            fill="#95BF46"
          />
          <path
            d="M221.237 54.983c-1.055-.088-23.383-1.743-23.383-1.743s-15.507-15.395-17.209-17.099c-.637-.634-1.496-.959-2.394-1.099l-12.527 256.233 89.762-19.418S223.972 58.8 223.774 57.34c-.201-1.46-1.48-2.268-2.537-2.357"
            fill="#5E8E3E"
          />
          <path
            d="M135.242 104.585l-11.069 32.926s-9.698-5.176-21.586-5.176c-17.428 0-18.305 10.937-18.305 13.693 0 15.038 39.2 20.8 39.2 56.024 0 27.713-17.577 45.558-41.277 45.558-28.44 0-42.984-17.7-42.984-17.7l7.615-25.16s14.95 12.835 27.565 12.835c8.243 0 11.596-6.49 11.596-11.232 0-19.616-32.16-20.491-32.16-52.724 0-27.129 19.472-53.382 58.778-53.382 15.145 0 22.627 4.338 22.627 4.338"
            fill="#FFF"
          />
        </svg>
      );

    // Google Sheets: white doc, folded corner, brand-green header band, grid.
    case "google_sheet":
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <path d="M28 4H14a3 3 0 0 0-3 3v34a3 3 0 0 0 3 3h20a3 3 0 0 0 3-3V13L28 4z" fill="#0F9D58" />
          <path d="M28 4v6a3 3 0 0 0 3 3h6L28 4z" fill="#0B7D45" />
          <rect x="15" y="20" width="18" height="14" rx="1" fill="#fff" />
          <path d="M15 24.7h18M15 29.3h18M21.5 20v14M27 20v14" stroke="#0F9D58" strokeWidth="1.3" />
        </svg>
      );

    // EasyOrder — our own catalogue-ingest connector, not a third-party brand.
    case "easy_order":
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="6" y="10" width="36" height="30" rx="6" fill="#2563EB" />
          <path d="M6 18h36" stroke="#1D4ED8" strokeWidth="2" />
          <circle cx="12" cy="14" r="1.6" fill="#93C5FD" />
          <circle cx="17" cy="14" r="1.6" fill="#93C5FD" />
          <path
            d="m16.5 27.5 3 3 8-8"
            fill="none"
            stroke="#fff"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    // Lightfunnels — a neutral funnel mark (installed from inside Lightfunnels; never offered in
    // the wizard picker, but a connected store still shows in the merchant's list).
    case "lightfunnels":
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="6" y="6" width="36" height="36" rx="8" fill="#F97316" />
          <path d="M13 15h22l-8 10v8l-6 2V25l-8-10z" fill="#fff" />
        </svg>
      );

    // Custom webhook — a generic "connect anything" mark.
    case "custom":
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="6" y="10" width="36" height="28" rx="6" fill="#7C3AED" />
          <circle cx="15" cy="24" r="4" fill="none" stroke="#fff" strokeWidth="2.4" />
          <circle cx="33" cy="24" r="4" fill="none" stroke="#fff" strokeWidth="2.4" />
          <path d="M19 24h10" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="1.2 3.6" />
        </svg>
      );
  }
}
