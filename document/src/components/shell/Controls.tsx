"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Locale } from "@/content/types";
import { writeClientPref } from "@/lib/client-prefs";
import { swapLocale } from "@/lib/locale";
import { ui } from "@/lib/ui-strings";
import { cn } from "@/lib/cn";

/** Same pill shape the dashboard's navbar uses for every icon control
 *  (`squareBtn` in frontend/src/components/shell/Navbar.tsx) — rounded-xl,
 *  a soft card surface, a shadow that lifts on hover. Matched here so a
 *  reader moving between the docs and the platform sees one chrome, not two. */
const CONTROL =
  "grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[var(--border)] bg-[var(--surface-card)]/70 text-[var(--text-muted)] shadow-sm transition-all hover:text-[var(--brand)] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color-mix(in_srgb,var(--ring)_40%,transparent)]";

function ChevronDown() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[11px] w-[11px]" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function FlagSA({ size = 16 }: { size?: number }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- tiny static SVG from /public
    <img
      src="/flags/sa.svg"
      alt=""
      width={size}
      height={size * 0.72}
      className="rounded-[3px] shadow-sm"
      style={{ objectFit: "cover" }}
      aria-hidden
    />
  );
}
function FlagUS({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.72} viewBox="0 0 25 18" className="rounded-[3px] shadow-sm" aria-hidden>
      <rect width="25" height="18" fill="#fff" />
      {[0, 2, 4, 6, 8, 10, 12].map((y) => (
        <rect key={y} y={y * 1.385} width="25" height="1.385" fill="#b22234" />
      ))}
      <rect width="10" height="7" fill="#3c3b6e" />
    </svg>
  );
}

const LANGS: Array<{ code: Locale; label: string; flag: React.ReactNode }> = [
  { code: "en", label: "English", flag: <FlagUS /> },
  { code: "ar", label: "العربية", flag: <FlagSA /> },
];

/** A tiny outside-click-closes dropdown — the docs app has no GlassDropdown of
 *  its own, so this reproduces just the behaviour that component provides. */
function useCloseOnOutside(open: boolean, onClose: () => void) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, onClose]);
  return ref;
}

/**
 * Dark / light toggle.
 *
 * Same segmented sun/moon pill as the dashboard's `ThemePill` (both icons
 * always visible, the active one lifted), not a single icon that flips —
 * matching the platform's control here means matching its shape, not just
 * its function.
 *
 * The preference is the SAME `cs-theme` cookie the dashboard and the catalog
 * write (see lib/client-prefs.ts), scoped to the parent domain in production.
 * A merchant who reads the docs in dark mode and then clicks through to the
 * platform arrives in dark mode — three properties, one switch.
 */
export function ThemeToggle({ locale }: { locale: Locale }) {
  // Rendered unset on the server, resolved after mount. The pre-paint script
  // in the root layout has already applied the class, so there is no flash;
  // this state only drives which icon the pill highlights.
  const [dark, setDark] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  const set = (next: boolean) => {
    document.documentElement.classList.toggle("dark", next);
    writeClientPref("cs-theme", next ? "dark" : "light");
    setDark(next);
  };

  return (
    <span className="inline-flex shrink-0 gap-0.5 rounded-full border border-[var(--border)] bg-[var(--surface-sunken)]/80 p-[3px]">
      {(
        [
          [false, ui("light", locale), SunIcon],
          [true, ui("dark", locale), MoonIcon],
        ] as const
      ).map(([val, label, Glyph]) => (
        <button
          key={label}
          type="button"
          title={label}
          aria-label={label}
          aria-pressed={dark === val}
          onClick={() => set(val)}
          className={cn(
            "grid h-[30px] w-[30px] place-items-center rounded-full transition-all duration-150",
            dark === val
              ? "bg-[var(--surface-card)] text-[var(--brand)] shadow-sm"
              : "text-[var(--text-faint)] hover:text-[var(--text-muted)]",
          )}
        >
          <Glyph />
        </button>
      ))}
    </span>
  );
}

function SunIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}
function MoonIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[15px] w-[15px]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
    </svg>
  );
}

/**
 * Language switch.
 *
 * Same pill-with-a-dropdown as the dashboard navbar's language control: a
 * flag, the language name, a chevron, opening two flagged options — not a
 * one-click flip-flop between two languages. The locale still lives in the
 * URL, not in storage (these pages are public and indexable, and a language
 * with no URL of its own cannot be indexed, linked or shared); the cookie is
 * written too, so the choice carries into the dashboard, which reads the
 * preference instead of a URL segment.
 */
export function LocaleSwitch({ locale }: { locale: Locale }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const ref = useCloseOnOutside(open, () => setOpen(false));
  const current = LANGS.find((l) => l.code === locale) ?? LANGS[0];

  const go = (next: Locale) => {
    setOpen(false);
    if (next === locale) return;
    writeClientPref("cs-locale", next);
    router.push(swapLocale(pathname, next));
  };

  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ui("language", locale)}
        className="flex h-9 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface-card)]/70 px-2.5 text-[12.5px] font-bold text-[var(--text-body)] shadow-sm transition-all hover:shadow-md sm:px-3"
      >
        {current.flag}
        <span className="hidden xl:inline">{current.label}</span>
        <span className="hidden text-[var(--text-faint)] xl:inline">
          <ChevronDown />
        </span>
      </button>
      {open && (
        <ul
          role="listbox"
          className="absolute end-0 top-[calc(100%+6px)] z-50 min-w-40 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface-card)] p-1 shadow-[var(--shadow-md)]"
        >
          {LANGS.map((l) => (
            <li key={l.code}>
              <button
                type="button"
                role="option"
                aria-selected={l.code === locale}
                onClick={() => go(l.code)}
                className={cn(
                  "flex w-full items-center gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-start text-[13px] font-semibold transition-colors",
                  l.code === locale
                    ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                    : "text-[var(--text-body)] hover:bg-[var(--surface-sunken)]",
                )}
              >
                {l.flag}
                {l.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Link out to the platform itself — new tab, because the reader is following
 *  along in the product while reading. */
export function OpenPlatform({ locale }: { locale: Locale }) {
  const platform = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return (
    <a
      href={platform}
      target="_blank"
      rel="noopener noreferrer"
      className="hidden h-9 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[12.5px] font-semibold text-[var(--text-on-brand)] shadow-sm transition-opacity hover:opacity-90 sm:flex"
      style={{ background: "var(--brand-grad)" }}
    >
      {ui("openPlatform", locale)}
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="h-3.5 w-3.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M14 4h6v6" />
        <path d="M20 4 10 14" />
        <path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
      </svg>
    </a>
  );
}

export { CONTROL };
