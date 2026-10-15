import Link from "next/link";
import Image from "next/image";
import { type Locale, categoryPath, localePath, t } from "@/lib/i18n";
import type { Category } from "@/lib/api";
import { SITE } from "@/lib/site";
import { ThemeToggle } from "../islands/ThemeToggle";
import { LangSwitch } from "./LangSwitch";
import { SearchOverlay } from "../islands/SearchOverlay";

/**
 * Responsive header — three tiers, each one decided by what actually fits:
 *
 *   < sm   wordmark · search ⌕ · language · theme          (+ topic rail below)
 *   sm–lg  wordmark · search field · language · theme      (+ topic rail below)
 *   lg+    wordmark · topics inline · search · language · theme · CTA
 *   xl+    search field widens
 *
 * The topic rail is a scroll-snap strip with edge fades, so ten categories
 * can never push the header wider than the screen. Everything is a real
 * <a href> (crawlable) and works without JS; only the theme toggle is an
 * island. The language switch points at THIS page's translation when one
 * exists (`altHref`), else the other locale's home — never a 404.
 */
const pill = (active: boolean) =>
  `shrink-0 snap-start whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
    active ? "bg-[var(--ink)] text-[var(--bg)]" : "text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--ink)]"
  }`;

export function Header({
  locale,
  categories,
  activeCategory,
  altHref,
}: {
  locale: Locale;
  categories: Category[];
  activeCategory?: string | null;
  altHref?: string | null;
}) {
  const d = t(locale);

  return (
    <header className="sticky top-0 z-50 border-b border-[var(--line)] bg-[color-mix(in_oklab,var(--bg)_86%,transparent)] backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:h-16 sm:gap-4 sm:px-6">
        {/* The brand's own horizontal logo — links to the BLOG's home. */}
        <Link href={localePath(locale, "/")} className="flex shrink-0 items-center" aria-label={d.brand}>
          <Image src="/blog/brand/logo-horizontal.png" alt="YallahSell" width={330} height={100} priority className="h-9 w-auto sm:h-11 dark:hidden" />
          <Image src="/blog/brand/logo-horizontal-dark.png" alt="YallahSell" width={300} height={100} priority className="hidden h-9 w-auto sm:h-11 dark:block" />
        </Link>

        {/* Topics inline — only where there is room */}
        <nav aria-label={d.categories} className="no-scrollbar hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto lg:flex">
          <Link href={localePath(locale, "/")} className={pill(!activeCategory)}>{d.allPosts}</Link>
          {categories.map((c) => (
            <Link key={c.id} href={categoryPath(locale, c.slug)} className={pill(activeCategory === c.slug)}>
              {c.name}
            </Link>
          ))}
        </nav>

        <div className="ms-auto flex shrink-0 items-center gap-2 lg:ms-0">
          {/* Search opens a pop-up (SearchOverlay): field from sm up, icon on phones. */}
          <span className="hidden sm:block"><SearchOverlay locale={locale} variant="field" /></span>
          <span className="sm:hidden"><SearchOverlay locale={locale} variant="icon" /></span>

          <LangSwitch
            current={locale}
            label={d.languageLabel}
            hrefs={locale === "en" ? { en: localePath("en", "/"), ar: altHref ?? localePath("ar", "/") } : { ar: localePath("ar", "/"), en: altHref ?? localePath("en", "/") }}
          />
          <ThemeToggle label={d.theme} />
          <a
            href={`${SITE.mainUrl}${locale === "ar" ? "/ar" : ""}/register`}
            className="hidden h-10 items-center rounded-full bg-[var(--brand)] px-5 text-sm font-semibold text-[var(--brand-ink)] transition hover:opacity-90 lg:inline-flex"
          >
            {d.startSelling}
          </a>
        </div>
      </div>

      {/* Topic rail: phones and tablets. Scroll-snap + edge fades. */}
      <div className="relative lg:hidden">
        <nav aria-label={d.categories} className="no-scrollbar mx-auto flex max-w-7xl snap-x gap-1 overflow-x-auto px-4 pb-2.5 sm:px-6">
          <Link href={localePath(locale, "/")} className={pill(!activeCategory)}>{d.allPosts}</Link>
          {categories.map((c) => (
            <Link key={c.id} href={categoryPath(locale, c.slug)} className={pill(activeCategory === c.slug)}>
              {c.name}
            </Link>
          ))}
        </nav>
        <span aria-hidden className="pointer-events-none absolute inset-y-0 start-0 w-4 bg-gradient-to-r from-[var(--bg)] to-transparent rtl:bg-gradient-to-l" />
        <span aria-hidden className="pointer-events-none absolute inset-y-0 end-0 w-6 bg-gradient-to-l from-[var(--bg)] to-transparent rtl:bg-gradient-to-r" />
      </div>
    </header>
  );
}
