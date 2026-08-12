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
    // Shopify's actual mark: the white shopping-bag glyph with a script "S",
    // on the brand green rounded square — recognizable at a glance instead of
    // an abstract stand-in.
    case "shopify":
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="3" y="3" width="42" height="42" rx="9" fill="#95BF47" />
          <path
            d="M30.9 13.9c0-.1-.1-.2-.3-.2-.1 0-2.4-.2-2.4-.2s-1.6-1.6-1.8-1.7c-.2-.2-.5-.1-.6-.1l-.9.3c-.1-.3-.3-.8-.6-1.2-.7-1.2-1.7-1.8-2.9-1.8h-.3c-.4-.5-.9-.7-1.3-.7-3.2.1-4.7 4-5.2 6l-2.3.7c-.7.2-.7.2-.8.9-.1.5-2 15.6-2 15.6l16.6 3.1V13.9h-.1zM24.3 12l-1.8.6c0-.9-.1-2.1-.5-3.2 1.3.3 2 1.6 2.3 2.6zm-2.9-2.3c.4.9.6 2.3.6 3.4l-3.2 1c.6-2.3 1.8-3.5 2.6-4.4zm-1.2-1.2c.1 0 .3.1.4.2-1.1 1-2.3 2.6-2.8 5.8l-2.6.8c.7-2.5 2.5-6.6 5-6.8z"
            fill="#5E8E3E"
          />
          <path
            d="M30.6 13.7s-2.3-.2-2.4-.2c-.2-.2-1.8-1.7-1.8-1.7v25.7l6.6-1.6s-2.2-21.7-2.2-21.9c0-.2-.1-.3-.2-.3z"
            fill="#3E6624"
          />
          <path
            d="M23.9 18.1l-.8 3c-.9-.4-1.9-.5-2.9-.4-2.3.2-2.3 1.6-2.3 2 0 2.1 5.5 2.9 5.5 7.9 0 3.9-2.5 6.4-5.8 6.7-4 .3-6.2-2.1-6.2-2.1l.8-3.3s2.2 1.7 4 1.5c1.2-.1 1.6-1 1.6-1.7 0-2.8-4.5-3-4.5-7.5 0-3.8 2.7-7.5 8.2-7.9.8-.1 1.6 0 2.4.3v1.5z"
            fill="#fff"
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
