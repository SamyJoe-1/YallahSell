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
    case "shopify":
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <path
            fill="#95BF47"
            d="M31.2 9.6c-.2 0-.5.1-.9.2-.1-.4-.3-.9-.6-1.4-.8-1.6-2.1-2.4-3.6-2.4-.1 0-.2 0-.3.1-.1-.1-.1-.2-.2-.2-.6-.7-1.4-1-2.4-.9-1.9.1-3.8 1.4-5.3 3.9-1.1 1.7-1.9 3.9-2.1 5.6l-3.7 1.2c-1.1.3-1.1.4-1.3 1.4C10.7 18 7.8 40.4 7.8 40.4l23.5 4.1V9.6h-.1zm-6.2 1.9-2.8.9c.3-1.2.8-2.3 1.4-3.1.2-.3.6-.6.9-.8.4.7.5 1.8.5 3zm-2-3.9c.3 0 .6.1.8.2-.3.2-.7.5-1 .9-.9 1-1.6 2.5-1.9 4l-2.3.7c.5-2.3 2.4-5.7 4.4-5.8zm-2.8 15.2c.1 1.6 4.3 1.9 4.5 5.6.2 2.9-1.5 4.9-4 5.1-3 .2-4.7-1.6-4.7-1.6l.6-2.7s1.7 1.3 3 1.2c.9-.1 1.2-.8 1.1-1.3-.1-2.1-3.5-2-3.7-5.4-.2-2.8 1.6-5.7 5.8-6 1.6-.1 2.4.3 2.4.3l-.9 3.5s-1-.5-2.3-.4c-1.8.1-1.8 1.2-1.8 1.7zm7.7-11.9c0-1.1-.1-2.6-.6-3.9 1.6.3 2.4 2.1 2.7 3.2l-2.1.7z"
          />
          <path
            fill="#5E8E3E"
            d="M31.3 44.5 41 42.1s-4.2-28.3-4.2-28.5c0-.2-.2-.3-.4-.3s-2.9-.2-2.9-.2-1.8-1.7-2.2-2.1v33.5z"
          />
        </svg>
      );

    case "google_sheet":
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <path fill="#21A366" d="M29 4H13a3 3 0 0 0-3 3v34a3 3 0 0 0 3 3h22a3 3 0 0 0 3-3V13l-9-9z" />
          <path fill="#107C41" d="M29 4v6a3 3 0 0 0 3 3h6l-9-9z" />
          <path
            fill="#fff"
            d="M17 21h14v14H17V21zm2 2v3h4v-3h-4zm6 0v3h4v-3h-4zm-6 5v2h4v-2h-4zm6 0v2h4v-2h-4zm-6 4v2h4v-2h-4zm6 0v2h4v-2h-4z"
          />
        </svg>
      );

    case "easy_order":
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="8" y="12" width="32" height="28" rx="3" fill="#2563EB" />
          <path d="M8 19h32v3H8z" fill="#1D4ED8" />
          <path
            d="M17 12V9a7 7 0 0 1 14 0v3"
            fill="none"
            stroke="#1D4ED8"
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          <path
            d="m19 29 3.5 3.5L30 25"
            fill="none"
            stroke="#fff"
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case "custom":
      return (
        <svg viewBox="0 0 48 48" className={className} aria-hidden="true">
          <rect x="6" y="10" width="36" height="28" rx="3" fill="#7C3AED" />
          <path
            d="m17 20-5 4 5 4M31 20l5 4-5 4M27 18l-6 12"
            fill="none"
            stroke="#fff"
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
  }
}
