"use client";

/**
 * Products navbar.
 *
 * Desktop layout per spec, in order from the start edge: compact logo, the
 * search trigger, the language switcher, then "Dropshipping" and "Home" (both →
 * project 1). ALL remaining width goes to the search trigger, so it renders
 * optically centred with the nav cluster pinned to the end edge — search is the
 * primary action on a catalog and now reads as the subject of the bar rather
 * than an afterthought tacked on after the links.
 *
 * The trigger looks like an input but is a button — clicking anywhere on it
 * opens the SearchOverlay, which owns the real input, the image drop zone and
 * the live suggestions.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * MOBILE
 *
 * The previous version put the cross-property links behind `hidden md:flex`
 * and shipped no mobile menu at all, so on a phone Home and Dropshipping did
 * not exist — the entire cross-sell path between the two properties, which is
 * the commercial reason this subdomain has a navbar, was invisible to the
 * majority of traffic.
 *
 * Now: below md the links move into a disclosure sheet under the bar, together
 * with the language picker and an All Products shortcut. Nothing is ever only
 * reachable on desktop. Search keeps its place in the bar at every width,
 * because it is the primary action, not a nav item.
 * ─────────────────────────────────────────────────────────────────────────────
 */
import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { LocaleLink as Link } from "@/components/LocaleLink";
import Image from "next/image";
import { useI18n, LOCALES, type Locale } from "@/lib/i18n";
import { MAIN_LINKS } from "@/lib/site";
import { cn } from "@/lib/cn";
import { SantaHat, StringLights } from "@/components/festive/decor";
import { FESTIVE } from "@/lib/festive";
import { isUrlLocale, localizedHref, stripLocale } from "@/lib/routes";
import { SearchOverlay } from "./SearchOverlay";
import { LocaleFlag, type FlagCode } from "./LocaleFlag";

const LOCALE_META: Record<Locale, { label: string; short: string; flag: FlagCode }> = {
  en: { label: "English", short: "EN", flag: "gb" },
  ar: { label: "العربية", short: "ع", flag: "sa" },
  ru: { label: "Русский", short: "RU", flag: "ru" },
};

/**
 * Locales offered in the switcher UI. `ru` stays a first-class locale
 * everywhere else — full dictionary in `i18n.tsx`, honoured by the pre-paint
 * script, rendered for anyone whose `cs-locale` is already `ru` or who deep
 * links into it — it is only hidden from this menu so new visitors are not
 * offered it. Re-add `"ru"` here to bring the option back.
 */
const SWITCHABLE_LOCALES = LOCALES.filter((l) => l !== "ru");

export function Navbar() {
  const { t, locale, setLocale } = useI18n();
  const router = useRouter();
  const pathname = usePathname();
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [langOpen, setLangOpen] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const langRef = React.useRef<HTMLDivElement>(null);

  // "/" opens search from anywhere — the shortcut every catalog user expects.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === "/" &&
        !searchOpen &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === "Escape") {
        setLangOpen(false);
        setMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchOpen]);

  React.useEffect(() => {
    if (!langOpen) return;
    const onDown = (e: MouseEvent) => {
      if (!langRef.current?.contains(e.target as Node)) setLangOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [langOpen]);

  /**
   * Switching language NAVIGATES when the target locale has URLs of its own.
   *
   * Flipping state alone would leave an Arabic page sitting at an English URL —
   * unshareable, and wrong again on the next refresh once the URL wins. Russian
   * has no URLs yet (see `routes.ts`), so it stays a pure state switch, which is
   * exactly what `isUrlLocale` is guarding.
   *
   * `stripLocale` first, so switching works from either side and a repeated
   * click can never produce `/ar/ar/product/x`.
   */
  const pickLocale = (l: Locale) => {
    setLocale(l);
    setLangOpen(false);
    setMenuOpen(false);
    if (l === locale) return;
    const target = isUrlLocale(l) ? l : "en";
    router.push(localizedHref(stripLocale(pathname), target));
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--glass-bg-strong)] shadow-[var(--shadow-xs)] backdrop-blur-xl">
        {FESTIVE && <StringLights />}
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2 px-3 sm:gap-4 sm:px-6">
          {/* Logo — wordmark collapses to the monogram on narrow screens so the
              search field keeps its width where width is scarcest. */}
          <Link
            href="/"
            className="relative flex shrink-0 items-center gap-2"
            aria-label="YallahSell Catalog — home"
          >
            {FESTIVE && <SantaHat className="-left-2.5 -top-1 w-5 lg:top-0 lg:w-8" />}
            {/* Icon-only mark — narrow screens, where width is scarcest. */}
            <span className="grid h-11 w-11 shrink-0 place-items-center lg:hidden">
              <Image
                src="/brand/logo-icon.png"
                alt="YallahSell"
                width={160}
                height={130}
                priority
                className="h-11 w-auto dark:hidden"
              />
              <Image
                src="/brand/logo-icon-dark.png"
                alt="YallahSell"
                width={95}
                height={100}
                priority
                className="hidden h-11 w-auto dark:block"
              />
            </span>
            {/* Horizontal lockup — desktop, where the bar has room. No trailing
                "Products" label: the wordmark carries the brand on its own and
                gets the full width instead of sharing it with text. */}
            <span className="hidden shrink-0 items-center lg:flex">
              <Image
                src="/brand/logo-horizontal.png"
                alt="YallahSell"
                width={330}
                height={100}
                priority
                className="h-14 w-auto dark:hidden"
              />
              <Image
                src="/brand/logo-horizontal-dark.png"
                alt="YallahSell"
                width={300}
                height={100}
                priority
                className="hidden h-14 w-auto dark:block"
              />
            </span>
          </Link>

          {/* Search trigger — sits directly after the logo and absorbs every
              remaining pixel, which lands it optically centred in the bar with
              the nav cluster pushed to the far end. Looks like an input, is a
              button: the real input lives in the overlay. */}
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="group flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 text-start transition-all hover:border-primary-300 hover:shadow-[var(--shadow-sm)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] sm:gap-2.5 sm:px-4"
            aria-label={t("nav.searchPlaceholder")}
          >
            <SearchIcon className="h-4 w-4 shrink-0 text-[var(--text-faint)] transition-colors group-hover:text-primary-500" />
            <span className="cs-clamp-1 flex-1 text-sm text-[var(--text-faint)]">
              {t("nav.searchPlaceholder")}
            </span>
            <kbd className="hidden shrink-0 rounded border border-[var(--border)] bg-[var(--surface-muted)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-faint)] lg:block">
              /
            </kbd>
          </button>

          {/* Catalog link first, then the cross-property Home link into project 1. */}
          <nav className="hidden shrink-0 items-center gap-1 md:flex">
            <NavLink href="/all-products">{t("nav.allProducts")}</NavLink>
            <NavLink href={MAIN_LINKS.home}>{t("nav.home")}</NavLink>
          </nav>

          {/* Language — desktop only; on mobile it lives in the menu sheet */}
          <div className="relative hidden shrink-0 md:block" ref={langRef}>
            <button
              type="button"
              onClick={() => setLangOpen((v) => !v)}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-semibold text-[var(--text-muted)] transition-colors hover:border-primary-300 hover:text-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
              aria-haspopup="listbox"
              aria-expanded={langOpen}
              aria-label={t("nav.language")}
            >
              <LocaleFlag code={LOCALE_META[locale].flag} label={LOCALE_META[locale].label} />
              <span className="hidden lg:inline">{LOCALE_META[locale].label}</span>
              <span className="lg:hidden">{LOCALE_META[locale].short}</span>
              <ChevronDown className="h-3 w-3 opacity-60" />
            </button>
            {langOpen && (
              <ul
                role="listbox"
                aria-label={t("nav.language")}
                /* Anchored to the trigger's END edge so the 160px panel never
                   hangs past the viewport on a narrow desktop. */
                className="absolute end-0 top-11 z-50 w-40 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] py-1 shadow-[var(--shadow-lg)]"
              >
                {SWITCHABLE_LOCALES.map((l) => (
                  <li key={l}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={l === locale}
                      onClick={() => pickLocale(l)}
                      className={cn(
                        "flex w-full items-center gap-2.5 px-3 py-2 text-sm transition-colors hover:bg-[var(--surface-muted)]",
                        l === locale && "font-bold text-primary-600 dark:text-primary-300",
                      )}
                    >
                      <LocaleFlag code={LOCALE_META[l].flag} label={LOCALE_META[l].label} />
                      <span className="flex-1 text-start">{LOCALE_META[l].label}</span>
                      {l === locale && <CheckIcon className="h-3.5 w-3.5" />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Mobile menu trigger */}
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            aria-label={menuOpen ? t("nav.close") : t("nav.menu")}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] transition-colors hover:border-primary-300 hover:text-primary-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] md:hidden"
          >
            {menuOpen ? <CloseIcon className="h-4 w-4" /> : <MenuIcon className="h-4 w-4" />}
          </button>
        </div>

        {/* ── Mobile sheet ─────────────────────────────────────────────────── */}
        {menuOpen && (
          <div
            id="mobile-nav"
            className="border-t border-[var(--border)] bg-[var(--surface)] px-3 py-3 md:hidden"
          >
            <nav className="flex flex-col gap-0.5">
              <SheetLink href={MAIN_LINKS.home} onClick={() => setMenuOpen(false)} external>
                {t("nav.home")}
              </SheetLink>
              <SheetLink href={MAIN_LINKS.dropshipping} onClick={() => setMenuOpen(false)} external>
                {t("nav.dropshipping")}
              </SheetLink>
              <SheetLink href="/all-products" onClick={() => setMenuOpen(false)}>
                {t("nav.allProducts")}
              </SheetLink>
            </nav>

            <div className="mt-3 border-t border-[var(--border)] pt-3">
              <p className="mb-2 px-2 text-[11px] font-bold uppercase tracking-widest text-[var(--text-faint)]">
                {t("nav.language")}
              </p>
              <div className="flex flex-wrap gap-2">
                {SWITCHABLE_LOCALES.map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => pickLocale(l)}
                    aria-pressed={l === locale}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors",
                      l === locale
                        ? "border-primary-300 bg-primary-50 font-bold text-primary-700 dark:bg-primary-950/50 dark:text-primary-300"
                        : "border-[var(--border)] text-[var(--text-muted)] hover:border-primary-300",
                    )}
                  >
                    <LocaleFlag code={LOCALE_META[l].flag} label={LOCALE_META[l].label} />
                    {LOCALE_META[l].label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </header>

      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const className =
    "rounded-[var(--radius-sm)] px-3 py-1.5 text-sm font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text)]";
  // Same-app paths go through LocaleLink so Arabic pages stay under /ar/.
  // Cross-property links stay plain anchors (see SheetLink).
  return href.startsWith("/") ? (
    <Link href={href} className={className}>
      {children}
    </Link>
  ) : (
    <a href={href} className={className}>
      {children}
    </a>
  );
}

function SheetLink({
  href,
  children,
  onClick,
  external,
}: {
  href: string;
  children: React.ReactNode;
  onClick: () => void;
  external?: boolean;
}) {
  const className =
    "flex items-center justify-between rounded-[var(--radius-md)] px-3 py-2.5 text-sm font-semibold text-[var(--text)] transition-colors hover:bg-[var(--surface-muted)]";
  const content = (
    <>
      {children}
      <span aria-hidden className="text-[var(--text-faint)] rtl:rotate-180">
        →
      </span>
    </>
  );
  // Links into project 1 are a different deployment — a plain anchor, never
  // next/link, which would try to client-navigate to a route that isn't here.
  return external ? (
    <a href={href} onClick={onClick} className={className}>
      {content}
    </a>
  ) : (
    <Link href={href} onClick={onClick} className={className}>
      {content}
    </Link>
  );
}

// ── Icons ────────────────────────────────────────────────────────────────────

export function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.35-4.35" />
    </svg>
  );
}

function MenuIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden>
      <path d="M3 6h18M3 12h18M3 18h18" />
    </svg>
  );
}

function CloseIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className={className} aria-hidden>
      <path d="M6 6l12 12M18 6 6 18" />
    </svg>
  );
}

function ChevronDown({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}
