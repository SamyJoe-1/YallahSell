"use client";

import * as React from "react";

/**
 * Copy the product's public catalog URL to the clipboard.
 *
 * The base is `NEXT_PUBLIC_PRODUCTS_URL` (the storefront app on the catalog
 * subdomain, e.g. https://catalog.yallahsell.com) — the same constant the "View"
 * row action already opens, so the two can never point at different hosts.
 */
export function CopyUrlButton({
  url,
  label = "Copy product URL",
}: {
  url: string;
  /** What the button copies, for the tooltip/aria — pass it when `url` isn't a URL. */
  label?: string;
}) {
  const [done, setDone] = React.useState(false);
  return (
    <button
      type="button"
      title={done ? "Copied" : url}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        void navigator.clipboard
          ?.writeText(url)
          .then(() => {
            setDone(true);
            window.setTimeout(() => setDone(false), 1200);
          })
          .catch(() => {});
      }}
      className="inline-flex shrink-0 items-center text-[var(--text-body)] transition-colors hover:text-[var(--text-strong)]"
    >
      {done ? (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden="true">
          <path d="m5 13 4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ) : (
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="9" y="9" width="12" height="12" rx="2" />
          <path d="M5 15V5a2 2 0 0 1 2-2h10" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </button>
  );
}
