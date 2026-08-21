"use client";

import { LocaleLink as Link } from "@/components/marketing/LocaleLink";
import { SITE, SOCIAL_LINKS } from "@/lib/marketing/content";
import { useMarketing } from "@/lib/marketing/content-context";
import { Logo } from "@/components/ui/Logo";
import { SOCIAL_ICONS, MailIcon, PinIcon, PhoneIcon, WhatsappIcon } from "@/components/marketing/icons";

// Catalog storefront is a separate deployment, not a page in this app —
// same override the navbar applies to its "Products" link.
const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

/**
 * Footer — same structure as the current yallasell.store footer (about +
 * socials / quick links / contact chips / copyright), rebuilt with Tailwind
 * classes and the project's tokens instead of Bootstrap.
 */
export function Footer() {
  const f = useMarketing().footer;
  const year = new Date().getFullYear();

  const half = Math.ceil(f.links.length / 2);
  const linkCols = [f.links.slice(0, half), f.links.slice(half)];

  return (
    <footer className="mk-footer">
      <div className="mk-container pb-8 pt-10">
        <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr]">
          {/* About + socials */}
          <section aria-label={SITE.name}>
            <div className="rounded-xl border border-white/10 bg-white/8 px-3 py-2 shadow-sm backdrop-blur-sm w-fit">
              <Logo tone="on-dark" />
            </div>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-white/80">{f.about}</p>
            <h3 className="mk-footer-heading mt-5">{f.followUs}</h3>
            <ul className="flex flex-wrap gap-2">
              {SOCIAL_LINKS.map((s) => {
                const Icon = SOCIAL_ICONS[s.id];
                return (
                  <li key={s.id}>
                    <a
                      href={s.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={s.label}
                      className="mk-footer-social"
                    >
                      <Icon className="h-4.5 w-4.5" />
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Quick links */}
          <nav aria-label={f.pagesTitle}>
            <h3 className="mk-footer-heading">{f.pagesTitle}</h3>
            <div className="grid grid-cols-2 gap-x-6">
              {linkCols.map((col, i) => (
                <ul key={i} className="flex flex-col gap-2.5">
                  {col.map((link) =>
                    link.href === "/products" ? (
                      <li key={link.href}>
                        <a
                          href={PRODUCTS_URL}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mk-footer-link text-sm"
                        >
                          {link.label}
                        </a>
                      </li>
                    ) : (
                      <li key={link.href}>
                        <Link href={link.href} className="mk-footer-link text-sm">
                          {link.label}
                        </Link>
                      </li>
                    ),
                  )}
                </ul>
              ))}
            </div>
          </nav>

          {/* Contact */}
          <section aria-label={f.contactTitle}>
            <h3 className="mk-footer-heading">{f.contactTitle}</h3>
            <ul className="flex max-w-xs flex-col gap-2">
              <li>
                <a href={`mailto:${SITE.email}`} className="mk-footer-chip text-sm text-white/90">
                  <span className="mk-footer-chip-icon">
                    <MailIcon className="h-4 w-4" />
                  </span>
                  {SITE.email}
                </a>
              </li>
              <li>
                <span className="mk-footer-chip text-sm text-white/90">
                  <span className="mk-footer-chip-icon">
                    <PinIcon className="h-4 w-4" />
                  </span>
                  {f.location}
                </span>
              </li>
              <li>
                <a href={`tel:${SITE.phone}`} className="mk-footer-chip text-sm text-white/90" dir="ltr">
                  <span className="mk-footer-chip-icon">
                    <PhoneIcon className="h-4 w-4" />
                  </span>
                  {SITE.phoneDisplay}
                </a>
              </li>
              <li>
                <a
                  href={SITE.whatsapp}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mk-footer-chip text-sm text-white/90"
                  dir="ltr"
                >
                  <span className="mk-footer-chip-icon">
                    <WhatsappIcon className="h-4 w-4" />
                  </span>
                  {SITE.whatsappDisplay}
                </a>
              </li>
            </ul>
          </section>
        </div>

      </div>

      {/* Copyright rule spans the full window, outside the container. */}
      <div className="mk-footer-baseline">
        © {year} {SITE.name}. {f.rights}
      </div>
    </footer>
  );
}
