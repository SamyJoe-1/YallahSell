"use client";

import { useI18n } from "@/lib/i18n";
import { MARKETING, SITE, SOCIAL_LINKS } from "@/lib/marketing/content";
import { Reveal } from "@/components/marketing/Reveal";
import {
  SOCIAL_ICONS,
  MailIcon,
  PinIcon,
  PhoneIcon,
  WhatsappIcon,
  HeadsetChipIcon,
} from "@/components/marketing/icons";

export function ContactBody() {
  const { locale } = useI18n();
  const c = MARKETING[locale];
  const p = c.contactPage;

  /**
   * `dir="ltr"` on the phone/WhatsApp values keeps the +966 prefix on the left
   * even in the RTL layout — a bidi-neutral "+" otherwise flips to the end.
   */
  const channels = [
    {
      label: p.emailLabel,
      value: SITE.email,
      href: `mailto:${SITE.email}`,
      Icon: MailIcon,
      ltr: false,
      external: false,
    },
    {
      label: p.whatsappLabel,
      value: SITE.whatsappDisplay,
      href: SITE.whatsapp,
      Icon: WhatsappIcon,
      ltr: true,
      external: true,
    },
    {
      label: p.phoneLabel,
      value: SITE.phoneDisplay,
      href: `tel:${SITE.phone}`,
      Icon: PhoneIcon,
      ltr: true,
      external: false,
    },
    {
      label: p.addressLabel,
      value: c.footer.location,
      href: null,
      Icon: PinIcon,
      ltr: false,
      external: false,
    },
  ];

  return (
    <>
      <section aria-labelledby="contact-title" className="cs-spotlight">
        <div className="mk-container flex flex-col items-start gap-5 py-12 lg:py-16">
          <Reveal>
            <p className="mk-kicker">{p.kicker}</p>
          </Reveal>
          <Reveal delay={80}>
            <h1 id="contact-title" className="mk-title max-w-3xl">
              {p.title}
            </h1>
          </Reveal>
          <Reveal delay={160}>
            <p className="mk-sub max-w-2xl">{p.intro}</p>
          </Reveal>
        </div>
      </section>

      <section aria-label={p.kicker} className="mk-section">
        <div className="mk-container">
          <ul className="grid gap-5 sm:grid-cols-2">
            {channels.map((ch, i) => {
              const inner = (
                <>
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)]">
                    <ch.Icon className="h-5 w-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-xs font-bold uppercase tracking-wide text-[var(--text-faint)]">
                      {ch.label}
                    </span>
                    <span
                      className="mt-0.5 block truncate font-display text-base font-bold text-[var(--text-heading)]"
                      dir={ch.ltr ? "ltr" : undefined}
                    >
                      {ch.value}
                    </span>
                  </span>
                </>
              );

              return (
                <li key={ch.label}>
                  <Reveal delay={i * 60}>
                    {ch.href ? (
                      <a
                        href={ch.href}
                        {...(ch.external
                          ? { target: "_blank", rel: "noopener noreferrer" }
                          : {})}
                        className="mk-glass flex h-full items-center gap-4 rounded-[var(--radius-lg)] p-5 transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                      >
                        {inner}
                      </a>
                    ) : (
                      <div className="mk-glass flex h-full items-center gap-4 rounded-[var(--radius-lg)] p-5">
                        {inner}
                      </div>
                    )}
                  </Reveal>
                </li>
              );
            })}
          </ul>

          {/* Support hours + response expectation */}
          <Reveal delay={260}>
            <div className="mk-glass mt-5 flex flex-col gap-3 rounded-[var(--radius-lg)] p-6 sm:flex-row sm:items-start sm:gap-4">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-success/15 text-success">
                <HeadsetChipIcon className="h-5 w-5" />
              </span>
              <div>
                <h2 className="font-display text-base font-bold text-[var(--text-heading)]">
                  {p.hoursLabel}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-[var(--text-body)]">
                  {p.hoursValue}
                </p>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-faint)]">
                  {p.responseNote}
                </p>
              </div>
            </div>
          </Reveal>

          {/* Socials */}
          <Reveal delay={320}>
            <div className="mt-8 flex flex-col items-center gap-3">
              <h2 className="font-display text-sm font-bold text-[var(--text-body)]">
                {c.footer.followUs}
              </h2>
              <ul className="flex flex-wrap justify-center gap-2">
                {SOCIAL_LINKS.map((s) => {
                  const Icon = SOCIAL_ICONS[s.id];
                  return (
                    <li key={s.id}>
                      <a
                        href={s.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={s.label}
                        className="mk-glass grid h-10 w-10 place-items-center rounded-full text-[var(--brand)] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
                      >
                        <Icon className="h-4.5 w-4.5" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
