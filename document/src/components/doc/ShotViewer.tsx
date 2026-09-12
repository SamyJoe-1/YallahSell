"use client";

import * as React from "react";

/**
 * Click-to-enlarge for a screenshot.
 *
 * A dashboard screen is dense: forty column labels at 11px. Set beside its
 * explanation it is legible as a MAP — you can see where the thing being
 * described sits — but not as a document. Rather than solve that by making the
 * images bigger (which pushes the explanation off the page, and the point of
 * this site is the explanation), the small image stays a map and one click
 * gives the reader the full-resolution original.
 *
 * The overlay is deliberately plain: no zoom controls, no pan, no gallery. It
 * is a bigger copy of one picture, and it closes on Escape, on a click, and on
 * the close button — three exits, because an overlay that traps you is worse
 * than no overlay.
 */
export function ShotViewer({
  src,
  alt,
  children,
}: {
  src: string;
  alt: string;
  /** The inline <Image>, rendered as the trigger. */
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const closeRef = React.useRef<HTMLButtonElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    // The page behind must not scroll while the overlay is up — otherwise a
    // scroll gesture moves the article the reader cannot see.
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={alt}
        className="group block w-full cursor-zoom-in overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-sunken)] transition-colors hover:border-[var(--brand)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--ring)_45%,transparent)]"
      >
        {children}
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={alt}
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[rgba(8,13,18,0.88)] p-4 sm:p-8"
        >
          <button
            ref={closeRef}
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="absolute end-4 top-4 grid h-10 w-10 place-items-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
          {/*
            A plain <img>, not next/image: this is the full-resolution original
            and scaling it down again would defeat the only reason the overlay
            exists. `onClick` stops here so a click ON the picture does not
            close what the reader just opened.
          */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={alt}
            onClick={(e) => e.stopPropagation()}
            className="max-h-full max-w-full cursor-default rounded-[var(--radius-sm)] object-contain shadow-[0_24px_80px_rgba(0,0,0,.5)]"
          />
        </div>
      )}
    </>
  );
}
