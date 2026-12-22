"use client";

import * as React from "react";
import { LocaleLink as Link } from "@/components/marketing/LocaleLink";
import { SITE } from "@/lib/marketing/content";
import { useMarketing } from "@/lib/marketing/content-context";
import { Logo } from "@/components/ui/Logo";
import { Button } from "@/components/ui/Button";
import { GlassDropdown, DropdownItem } from "@/components/shell/GlassDropdown";
import {
  SERVICE_ICONS,
  ChevronDownIcon,
  TelegramIcon,
  MenuIcon,
  CloseIcon,
  StoreIcon,
  AffiliateIcon,
  AcademyIcon,
  InHouseIcon,
} from "@/components/marketing/icons";
import { SantaHat, StringLights } from "@/components/festive/decor";
import { FESTIVE } from "@/lib/festive";
import { cn } from "@/lib/cn";

// Catalog storefront — a separate deployment, not a page in this app. Same
// env var used by (dash)/products/page.tsx.
const PRODUCTS_URL = process.env.NEXT_PUBLIC_PRODUCTS_URL ?? "http://localhost:3001";

/**
 * Main marketing navbar — sticky. Transparent while the page is at the top
 * (the utility TopBar is still visible), turns into a glass bar once scrolled.
 */
export function MarketingNavbar() {
  const c = useMarketing();
  const [scrolled, setScrolled] = React.useState(false);
  const [servicesOpen, setServicesOpen] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [mobileServicesOpen, setMobileServicesOpen] = React.useState(false);

  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close the mobile drawer on navigation (any link click inside it).
  const closeMobile = React.useCallback(() => {
    setMobileOpen(false);
    setMobileServicesOpen(false);
  }, []);

  const centerLinkCls =
    "text-nowrap rounded-full px-3.5 py-2 text-sm font-semibold text-[var(--text-body)] transition-colors " +
    "hover:bg-[var(--brand-soft)] hover:text-[var(--brand)] focus-visible:outline-none " +
    "focus-visible:ring-2 focus-visible:ring-[var(--ring)]";

  return (
    <header
      className={cn(
        "sticky top-0 z-[60] transition-shadow duration-300",
        scrolled ? "cs-glass shadow-md" : "bg-[var(--surface-page)]",
      )}
    >
      {FESTIVE && <StringLights />}
      <nav aria-label="Main" className="mk-container flex h-[68px] items-center justify-between gap-4">
        <Link
          href="/"
          className="relative shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          aria-label={`${SITE.name} — home`}
        >
          <Logo priority />
          {FESTIVE && <SantaHat className="-left-3 -top-2 w-9" />}
        </Link>

        {/* Center links (desktop) */}
        <div className="hidden items-center gap-1 lg:flex">
          <GlassDropdown
            open={servicesOpen}
            onOpenChange={setServicesOpen}
            align="start"
            openOnHover
            panelClassName="min-w-72 p-2"
            trigger={({ toggle }) => (
              <button
                type="button"
                onClick={toggle}
                aria-haspopup="menu"
                aria-expanded={servicesOpen}
                className={cn(centerLinkCls, "inline-flex items-center gap-1")}
              >
                {c.nav.services}
                <ChevronDownIcon
                  className={cn("h-3.5 w-3.5 transition-transform", servicesOpen && "rotate-180")}
                />
              </button>
            )}
          >
            {/* The hub itself. The trigger is a button (it opens the menu), so
                without this entry `/services` had no link anywhere in the
                header — an orphan page that only the sitemap knew about. */}
            <Link href="/services" onClick={() => setServicesOpen(false)}>
              <DropdownItem icon={<InHouseIcon className="h-4 w-4" />}>
                {c.servicesPage.kicker}
              </DropdownItem>
            </Link>
            {c.services.cards.map((s) => {
              const Icon = SERVICE_ICONS[s.slug];
              return (
                <Link key={s.slug} href={`/services/${s.slug}`} onClick={() => setServicesOpen(false)}>
                  <DropdownItem icon={<Icon className="h-4 w-4" />}>{s.name}</DropdownItem>
                </Link>
              );
            })}
          </GlassDropdown>

          <a
            href={PRODUCTS_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(centerLinkCls, "inline-flex items-center gap-1.5")}
          >
            <StoreIcon className="h-4 w-4" />
            {c.nav.products}
          </a>

          {/*
            Affiliate gets a quiet spotlight — an amber underline that sweeps
            in on hover plus a soft tint. Deliberately not a filled button, so
            it reads as "notable" without competing with the Start now CTA.
          */}
          <Link
            href="/affiliate"
            className={cn(centerLinkCls, "mk-nav-featured inline-flex items-center gap-1.5")}
          >
            <AffiliateIcon className="h-4 w-4" />
            {c.nav.affiliate}
          </Link>

          <Link href="/academy" className={cn(centerLinkCls, "inline-flex items-center gap-1.5")}>
            <AcademyIcon className="h-4 w-4" />
            {c.nav.academy}
          </Link>
          <a
            href={SITE.telegram}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(centerLinkCls, "inline-flex items-center gap-1.5")}
          >
            <TelegramIcon className="h-4 w-4 text-[#2aabee]" />
            {c.nav.community}
          </a>
        </div>

        {/* Auth pair — fused into one pill; "Start now" is the active half. */}
        <div className="mk-auth-pill hidden lg:inline-flex">
          <Link href="/login" className="mk-auth-btn mk-auth-btn-quiet">
            {c.nav.signIn}
          </Link>
          <Link href="/register" className="mk-auth-btn mk-auth-btn-active">
            {c.nav.startNow}
          </Link>
        </div>

        {/* Mobile burger */}
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-expanded={mobileOpen}
          aria-controls="mk-mobile-menu"
          aria-label={mobileOpen ? c.nav.closeMenu : c.nav.openMenu}
          className="grid h-10 w-10 shrink-0 place-items-center rounded-[var(--radius-md)] text-[var(--text-heading)] transition-colors hover:bg-[var(--surface-sunken)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)] lg:hidden"
        >
          {mobileOpen ? <CloseIcon className="h-5 w-5" /> : <MenuIcon className="h-5 w-5" />}
        </button>
      </nav>

      {/*
        Mobile menu. Always mounted and overlaid under the header (see
        `.mk-mobile-menu`) so toggling it animates opacity/transform only and
        never reflows the page below.
      */}
      <div
        id="mk-mobile-menu"
        className="mk-mobile-menu cs-glass border-t border-[var(--border-subtle)] lg:hidden"
        data-open={mobileOpen}
        // Always in the DOM now, so the collapsed menu must be removed from
        // the tab order and hit-testing — otherwise its links stay focusable
        // behind a zero-height panel.
        inert={!mobileOpen}
      >
        <div>
          <div className="mk-container flex flex-col gap-1 py-4">
            <button
              type="button"
              onClick={() => setMobileServicesOpen((v) => !v)}
              aria-expanded={mobileServicesOpen}
              className="flex items-center justify-between rounded-xl px-3 py-2.5 text-start text-sm font-semibold text-[var(--text-heading)] hover:bg-[var(--surface-sunken)]"
            >
              {c.nav.services}
              <ChevronDownIcon
                className={cn("h-4 w-4 transition-transform", mobileServicesOpen && "rotate-180")}
              />
            </button>
            <div className="cs-subpages" data-open={mobileServicesOpen}>
              <div>
                <ul className="ms-3 flex flex-col gap-0.5 border-s border-[var(--border-subtle)] ps-3">
                  <li>
                    <Link
                      href="/services"
                      onClick={closeMobile}
                      className="block rounded-lg px-3 py-2 text-sm font-semibold text-[var(--text-heading)] hover:bg-[var(--brand-soft)] hover:text-[var(--brand)]"
                    >
                      {c.servicesPage.kicker}
                    </Link>
                  </li>
                  {c.services.cards.map((s) => (
                    <li key={s.slug}>
                      <Link
                        href={`/services/${s.slug}`}
                        onClick={closeMobile}
                        className="block rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-body)] hover:bg-[var(--brand-soft)] hover:text-[var(--brand)]"
                      >
                        {s.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <a
              href={PRODUCTS_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={closeMobile}
              className="inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[var(--text-heading)] hover:bg-[var(--surface-sunken)]"
            >
              <StoreIcon className="h-4 w-4" />
              {c.nav.products}
            </a>
            {(
              [
                { href: "/affiliate", label: c.nav.affiliate, Icon: AffiliateIcon, featured: true },
                { href: "/academy", label: c.nav.academy, Icon: AcademyIcon, featured: false },
              ] as const
            ).map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={closeMobile}
                className={cn(
                  "inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[var(--text-heading)] hover:bg-[var(--surface-sunken)]",
                  item.featured && "mk-nav-featured",
                )}
              >
                <item.Icon className="h-4 w-4" />
                {item.label}
              </Link>
            ))}
            <a
              href={SITE.telegram}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-[var(--text-heading)] hover:bg-[var(--surface-sunken)]"
            >
              <TelegramIcon className="h-4 w-4 shrink-0 text-[#2aabee]" />
              {c.nav.community}
            </a>

            <div className="mt-3 flex gap-2 border-t border-[var(--border-subtle)] pt-4">
              <Link href="/login" onClick={closeMobile} className="flex-1">
                <Button variant="outline" size="md" fullWidth>
                  {c.nav.signIn}
                </Button>
              </Link>
              <Link href="/register" onClick={closeMobile} className="flex-1">
                <Button variant="accent" size="md" fullWidth className="font-bold">
                  {c.nav.startNow}
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
