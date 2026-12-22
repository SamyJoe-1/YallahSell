"use client";

/**
 * Catalog footer — deliberately a DIFFERENT composition from project 1's
 * (that one is a classic multi-column on a flat surface). This one is a single
 * elevated card floating over a brand-tinted band: logo + wordmark + tagline
 * on the start side, tight link columns on the end, thin legal rail underneath.
 * All destination pages live on project 1 — this property is catalog-only.
 */
import { LocaleLink as Link } from "@/components/LocaleLink";
import Image from "next/image";
import { useI18n } from "@/lib/i18n";
import { MAIN_LINKS, SITE } from "@/lib/site";
import { WinterScene } from "@/components/festive/decor";
import { FestiveMotionToggle } from "@/components/festive/YearCountdown";
import { FESTIVE } from "@/lib/festive";

export function Footer() {
  const { t, locale } = useI18n();
  const year = new Date().getFullYear();

  const columns: {
    title: string;
    links: { label: string; href: string; external?: boolean }[];
  }[] = [
    {
      title: t("footer.explore"),
      links: [
        { label: t("nav.allProducts"), href: "/all-products" },
        { label: t("nav.dropshipping"), href: MAIN_LINKS.dropshipping, external: true },
        { label: t("footer.services"), href: MAIN_LINKS.services, external: true },
      ],
    },
    {
      title: t("footer.company"),
      links: [
        { label: t("footer.about"), href: MAIN_LINKS.about, external: true },
        { label: t("footer.faq"), href: MAIN_LINKS.faq, external: true },
        { label: t("footer.contact"), href: MAIN_LINKS.contact, external: true },
      ],
    },
    {
      title: t("footer.legal"),
      links: [
        { label: t("footer.terms"), href: MAIN_LINKS.terms, external: true },
        { label: t("footer.privacy"), href: MAIN_LINKS.privacy, external: true },
      ],
    },
  ];

  return (
    <footer className="mt-16 bg-gradient-to-b from-transparent to-primary-50/60 pb-6 pt-2 dark:to-primary-950/30">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        {/* The town stands on the card's top edge. */}
        {FESTIVE && <WinterScene className="fx-scene-inset" />}
        <div className="rounded-[var(--radius-xl)] border border-[var(--border)] bg-[var(--surface)] p-8 shadow-[var(--shadow-md)] sm:p-10">
          <div className="flex flex-col gap-10 lg:flex-row lg:justify-between">
            {/* Brand block */}
            <div className="max-w-sm">
              <Link href="/" className="flex items-center gap-2.5">
                <Image
                  src="/brand/logo-horizontal.png"
                  alt="YallahSell"
                  width={330}
                  height={100}
                  className="h-11 w-auto dark:hidden"
                />
                <Image
                  src="/brand/logo-horizontal-dark.png"
                  alt="YallahSell"
                  width={300}
                  height={100}
                  className="hidden h-11 w-auto dark:block"
                />
                <span className="font-display text-lg font-bold tracking-tight text-primary-600 dark:text-primary-300">
                  Catalog
                </span>
              </Link>
              <p className="mt-4 text-sm leading-relaxed text-[var(--text-muted)]">
                {t("footer.tagline")}
              </p>
              <a
                href={MAIN_LINKS.register}
                className="mt-5 inline-flex items-center gap-2 rounded-full bg-[image:var(--brand-grad)] px-5 py-2.5 text-sm font-semibold text-white shadow-[var(--shadow-brand)] transition-transform hover:scale-[1.02]"
              >
                {t("footer.startSelling")}
                <span aria-hidden>→</span>
              </a>
            </div>

            {/* Link columns */}
            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:gap-14">
              {columns.map((col) => (
                <nav key={col.title} aria-label={col.title}>
                  <h3 className="text-xs font-bold uppercase tracking-widest text-[var(--text-faint)]">
                    {col.title}
                  </h3>
                  <ul className="mt-3 space-y-2">
                    {col.links.map((l) => (
                      <li key={l.label}>
                        {l.external ? (
                          <a
                            href={l.href}
                            className="text-sm text-[var(--text-muted)] transition-colors hover:text-primary-600 dark:hover:text-primary-300"
                          >
                            {l.label}
                          </a>
                        ) : (
                          <Link
                            href={l.href}
                            className="text-sm text-[var(--text-muted)] transition-colors hover:text-primary-600 dark:hover:text-primary-300"
                          >
                            {l.label}
                          </Link>
                        )}
                      </li>
                    ))}
                  </ul>
                </nav>
              ))}
            </div>
          </div>
        </div>

        {/* Legal rail */}
        <div className="mt-4 flex flex-col items-center justify-between gap-2 px-2 text-xs text-[var(--text-faint)] sm:flex-row">
          <p>
            © {year} {SITE.name}. {t("footer.rights")}
          </p>
          {FESTIVE && <FestiveMotionToggle locale={locale} />}
          <a
            href={MAIN_LINKS.home}
            className="transition-colors hover:text-primary-600 dark:hover:text-primary-300"
          >
            yallahsell.com
          </a>
        </div>
      </div>
    </footer>
  );
}
