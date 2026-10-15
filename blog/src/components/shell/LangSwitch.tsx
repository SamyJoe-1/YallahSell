"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { LocaleFlag, type FlagCode } from "./LocaleFlag";

type Loc = "en" | "ar";

const META: Record<Loc, { label: string; short: string; flag: FlagCode }> = {
  en: { label: "English", short: "EN", flag: "gb" },
  ar: { label: "العربية", short: "ع", flag: "sa" },
};

/**
 * Language switcher — the catalog's pattern: a pill with the current flag +
 * name + chevron, opening a small menu with a flag per language and a check on
 * the active one.
 *
 * Every option is a real <a hreflang> (rendered into the DOM even while
 * closed), so each language's URL is crawlable and the switch works without
 * JS. `hrefs` already point at THIS page's translation when it exists, else
 * that language's home — never a 404.
 */
export function LangSwitch({
  current,
  hrefs,
  label,
}: {
  current: Loc;
  hrefs: Record<Loc, string>;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--line)] bg-[var(--bg)] px-3 text-xs font-semibold text-[var(--muted)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
      >
        <LocaleFlag code={META[current].flag} label={META[current].label} />
        <span className="hidden lg:inline">{META[current].label}</span>
        <span className="lg:hidden">{META[current].short}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden className={`opacity-60 transition-transform ${open ? "rotate-180" : ""}`}>
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      <ul
        role="listbox"
        aria-label={label}
        className={`absolute end-0 top-12 z-50 w-40 overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--bg)] py-1 shadow-xl ${open ? "block" : "hidden"}`}
      >
        {(["en", "ar"] as const).map((l) => (
          <li key={l} role="option" aria-selected={l === current}>
            {l === current ? (
              // The active language is a label, not a link: it must never
              // navigate away from the page you are reading.
              <span className="flex w-full items-center gap-2.5 px-3 py-2 text-sm font-bold text-[var(--brand-text)]" lang={l}>
                <LocaleFlag code={META[l].flag} label={META[l].label} />
                <span className="flex-1 text-start">{META[l].label}</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="m5 12 5 5L20 7" />
                </svg>
              </span>
            ) : (
              <Link
                href={hrefs[l]}
                hrefLang={l}
                lang={l}
                onClick={() => setOpen(false)}
                className="flex w-full items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:bg-[var(--surface)]"
              >
                <LocaleFlag code={META[l].flag} label={META[l].label} />
                <span className="flex-1 text-start">{META[l].label}</span>
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
