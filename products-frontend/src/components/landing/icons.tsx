import type { LandingIcon } from "@/lib/landing";

/**
 * The landing page's icon set — inline paths, no icon library.
 *
 * A COD landing page is reached from a paid ad on a phone that may be on 3G.
 * Pulling a font or an icon package to draw eleven 17px glyphs would cost more
 * than the rest of the page's JavaScript combined, so the whole set ships as
 * markup and costs nothing beyond the bytes you can see.
 *
 * `LandingIcon` is a closed union, so a merchant cannot inject arbitrary SVG
 * through the icon field — the config names an icon, it never supplies one.
 */
const PATHS: Record<LandingIcon, React.ReactNode> = {
  truck: (
    <>
      <path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z" />
      <circle cx="7" cy="18" r="2" />
      <circle cx="17" cy="18" r="2" />
    </>
  ),
  return: (
    <>
      <path d="M3 12a9 9 0 1 0 3-6.7" />
      <path d="M3 4v5h5" />
    </>
  ),
  cash: (
    <>
      <rect x="2" y="6" width="20" height="12" rx="2" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  shield: <path d="M12 3l8 3v6c0 5-3.4 8.3-8 9-4.6-.7-8-4-8-9V6z" />,
  bolt: <path d="M13 2L4 14h6l-1 8 9-12h-6z" />,
  leaf: (
    <>
      <path d="M4 20c0-8 6-14 16-15 1 10-5 16-13 16H4z" />
      <path d="M9 15c2-3 5-5 8-6" />
    </>
  ),
  list: <path d="M4 6h16M4 12h16M4 18h10" />,
  bag: (
    <>
      <path d="M6 3h12l-1 7H7z" />
      <path d="M7 10v9a2 2 0 002 2h6a2 2 0 002-2v-9" />
    </>
  ),
  star: <path d="M12 3l2.6 5.4 5.9.8-4.3 4.1 1.1 5.8L12 16.4 6.7 19.1l1.1-5.8L3.5 9.2l5.9-.8z" />,
  help: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.5 9.5a2.5 2.5 0 115 .5c0 1.5-2.5 2-2.5 3.5M12 17h.01" />
    </>
  ),
};

export function Icon({ name, className }: { name: LandingIcon; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}

export function ClockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

export function ChevronIcon({ dir }: { dir: "prev" | "next" }) {
  return (
    <svg viewBox="0 0 24 24" className="lp-icon" aria-hidden="true">
      <path d={dir === "next" ? "M15 6l-6 6 6 6" : "M9 6l6 6-6 6"} />
    </svg>
  );
}

export function CartIcon() {
  return (
    <svg viewBox="0 0 24 24" className="lp-icon" aria-hidden="true">
      <path d="M6 6h15l-1.5 9h-12z" />
      <path d="M6 6L5 3H2" />
      <circle cx="9" cy="20" r="1.4" />
      <circle cx="18" cy="20" r="1.4" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" className="lp-icon" aria-hidden="true">
      <path d="M20 6L9 17l-5-5" />
    </svg>
  );
}

export function TapIcon() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 11V6a2 2 0 114 0v6" />
      <path d="M13 12V5a2 2 0 114 0v9a6 6 0 01-6 6H9l-4-5" />
    </svg>
  );
}

export function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="4" y="10" width="16" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 018 0v3" />
    </svg>
  );
}
