"use client";

import * as React from "react";
import { trackLandingView } from "@/lib/landing";

/**
 * 083 — the page's two small client-side extras: the view beacon that feeds
 * the seller's conversion rate, and the floating WhatsApp button.
 *
 * The beacon runs in an effect, never on the server: a server-side count would
 * include every crawler and link-preview bot that has ever fetched the URL, and
 * the seller's conversion rate would be a fiction. Once per mount — a React
 * strict-mode double effect in dev is guarded by the ref.
 */
export function LandingExtras({
  pageId,
  whatsapp,
  label,
  message,
}: {
  pageId: string;
  whatsapp?: string | null;
  label: string;
  /** Pre-filled chat text — the product name, so the seller knows what about. */
  message: string;
}) {
  const sent = React.useRef(false);
  React.useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    trackLandingView(pageId);
  }, [pageId]);

  if (!whatsapp) return null;
  return (
    <a
      className="lp-wa"
      href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(message)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      title={label}
    >
      <WhatsAppIcon />
    </a>
  );
}

export function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="currentColor">
      <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.62-.92-2.22-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.69.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35M12.05 21.5h-.01a9.4 9.4 0 0 1-4.8-1.32l-.34-.2-3.57.94.95-3.48-.22-.36a9.43 9.43 0 0 1-1.45-5.03c0-5.2 4.24-9.44 9.45-9.44 2.52 0 4.89.99 6.67 2.77a9.38 9.38 0 0 1 2.76 6.68c0 5.21-4.24 9.44-9.44 9.44m8.04-17.48A11.3 11.3 0 0 0 12.05.5C5.78.5.68 5.6.68 11.86c0 2 .52 3.96 1.52 5.68L.5 23.5l6.1-1.6a11.33 11.33 0 0 0 5.44 1.39h.01c6.26 0 11.36-5.1 11.36-11.37 0-3.04-1.18-5.89-3.32-8.04" />
    </svg>
  );
}
