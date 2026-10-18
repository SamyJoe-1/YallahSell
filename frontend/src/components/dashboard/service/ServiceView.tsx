"use client";

import * as React from "react";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { SITE, type ServiceSlug } from "@/lib/marketing/content";
import { MARKETING } from "@/lib/marketing/content-data";
import { services, serviceHref } from "@/lib/dashboard/get-started";
import { Icon } from "@/components/shell/icons";

/**
 * The body of every service page inside the dashboard.
 *
 * Each service owns a REAL ROUTE FOLDER (`/dashboard/drop-shipping`,
 * `/dashboard/yallaship`, `/dashboard/yallacare`) because that is the URL scheme the owner
 * specified. A `[service]` dynamic segment could not be used for it: a
 * single-segment dynamic route directly under `/dashboard` would shadow the
 * existing `[...slug]` catch-all for every other one-segment dashboard URL
 * (`/dashboard/orders`, `/dashboard/wallet`, …), turning their "coming soon"
 * placeholder into a service 404. So the routes are explicit, and this
 * component is the one implementation they all render.
 *
 * The content is shared with the public `/services/<slug>` page ON PURPOSE. A
 * logged-in seller reading a different description of Dropshipping than the one
 * that convinced them to sign up is a trust problem, not personalisation. What
 * differs is the frame: the public page sells, this one is reached from Get
 * Started and ends in "talk to our team", because the reader already has an
 * account.
 */
export function ServiceView({ slug }: { slug: ServiceSlug }) {
  const { locale, t } = useI18n();

  const content = MARKETING[locale].servicePages[slug];
  const others = services(locale).filter((s) => s.slug !== slug);

  return (
    <div className="mx-auto w-full max-w-[var(--gs-w,1360px)] space-y-8 pb-4">
      <Link
        href="/dashboard/get-started"
        className="inline-flex items-center gap-1.5 text-[12.5px] font-bold text-[var(--text-muted)] transition-colors hover:text-[var(--brand)]"
      >
        <span aria-hidden className="rtl:rotate-180">
          ←
        </span>
        {t("gs.serviceBack")}
      </Link>

      {/* Hero: gradient surface, because this page is a pitch and the first
          screen should feel like one. The body below returns to plain cards. */}
      <header
        className="relative overflow-hidden rounded-[var(--radius-xl,18px)] px-6 py-8 text-white shadow-[var(--shadow-brand)] sm:px-9 sm:py-11"
        style={{ background: "var(--brand-grad)" }}
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -end-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl"
        />
        <p className="text-[11px] font-bold uppercase tracking-[.09em] text-white/70">
          {MARKETING[locale].servicePage.kicker}
        </p>
        <h1 className="mt-2 max-w-3xl text-balance text-[24px] font-extrabold leading-tight tracking-tight sm:text-[32px]">
          {content.headline}
        </h1>
        <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-white/85">{content.intro}</p>
      </header>

      <section aria-label={content.name} className="grid gap-3 sm:grid-cols-2">
        {content.features.map((f) => (
          <div
            key={f.title}
            className="rounded-[var(--radius-lg,14px)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5 transition-colors hover:border-[var(--brand)]/45"
          >
            <h2 className="text-[15px] font-extrabold text-[var(--text-heading)]">{f.title}</h2>
            <p className="mt-1.5 text-[13px] leading-relaxed text-[var(--text-muted)]">{f.body}</p>
          </div>
        ))}
      </section>

      {/* The CTA is WhatsApp, not a form. Every one of these services starts
          with a conversation about volume and pricing, and a contact form that
          emails the same team is a slower path to the same place. */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-[var(--radius-lg,14px)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-5">
        <div className="min-w-0">
          <h2 className="text-[16px] font-extrabold text-[var(--text-heading)]">
            {t("gs.serviceCtaTitle")}
          </h2>
          <p className="mt-1 text-[13px] text-[var(--text-muted)]">{t("gs.serviceCtaBody")}</p>
        </div>
        <a
          href={SITE.whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-2 rounded-[var(--radius-md)] px-5 py-2.5 text-[13.5px] font-bold text-white shadow-[var(--shadow-brand)] outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          style={{ background: "var(--brand-grad)" }}
        >
          {t("gs.serviceCtaButton")}
        </a>
      </section>

      <section aria-labelledby="gs-other">
        <h2 id="gs-other" className="mb-3 text-[15px] font-extrabold text-[var(--text-heading)]">
          {t("gs.serviceOther")}
        </h2>
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {others.map((s) => (
            <Link
              key={s.slug}
              href={serviceHref(s.slug)}
              className="group flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3 outline-none transition-colors hover:border-[var(--brand)]/45 focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <span
                className="grid h-8 w-8 shrink-0 place-items-center rounded-[var(--radius-sm)] text-[var(--brand)]"
                style={{ background: "var(--brand-soft)" }}
              >
                <Icon name={s.icon} size={16} />
              </span>
              <span className="min-w-0 truncate text-[13px] font-bold text-[var(--text-heading)]">
                {s.name}
              </span>
              <span aria-hidden className="ms-auto text-[var(--text-faint)] rtl:rotate-180">
                →
              </span>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
