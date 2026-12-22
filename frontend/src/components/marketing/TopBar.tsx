"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { useI18n, type Locale } from "@/lib/i18n-core";
import { localizedHref, stripLocale } from "@/lib/marketing/routes";
import { SITE } from "@/lib/marketing/content";
import { useMarketing } from "@/lib/marketing/content-context";
import { GlassDropdown, DropdownItem } from "@/components/shell/GlassDropdown";
import { ChevronDownIcon, WhatsappIcon } from "@/components/marketing/icons";
import { GulfFlag } from "@/components/marketing/GulfFlag";
import { FestiveMotionToggle, YearCountdown } from "@/components/festive/YearCountdown";
import { FESTIVE } from "@/lib/festive";

/** Locale → label + the flag that reads as "this language" to visitors. */
const LOCALES: Record<Locale, { label: string; flag: string; flagLabel: string }> = {
  en: { label: "English", flag: "gb", flagLabel: "English" },
  ar: { label: "العربية", flag: "sa", flagLabel: "العربية" },
};

/**
 * Utility strip above the main navbar — WhatsApp on the start edge, language
 * switcher on the end edge. Scrolls away normally (only the main navbar is
 * sticky).
 */
export function TopBar() {
  const { locale, setLocale } = useI18n();
  const t = useMarketing().topbar;
  const [open, setOpen] = React.useState(false);
  const router = useRouter();
  const pathname = usePathname();

  /**
   * Switching language NAVIGATES, it does not just re-render.
   *
   * On the public site the locale lives in the URL, so flipping state without
   * moving would leave an Arabic page sitting at an English URL — unshareable,
   * unindexable, and wrong on the next refresh. `setLocale` is still called so
   * the preference carries into the dashboard, which has no locale URLs.
   *
   * `stripLocale` first, so the switch works from either side and a repeated
   * click can never produce `/ar/ar/about`.
   */
  const switchTo = React.useCallback(
    (next: Locale) => {
      setLocale(next);
      setOpen(false);
      if (next === locale) return;
      router.push(localizedHref(stripLocale(pathname), next));
    },
    [locale, pathname, router, setLocale],
  );

  return (
    <div className="border-b border-[var(--border-subtle)] bg-[var(--surface-sunken)]">
      <div className="mk-container flex h-10 items-center justify-between gap-3">
        <a
          href={SITE.whatsapp}
          target="_blank"
          rel="noopener noreferrer"
          className="mk-wa-btn focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <WhatsappIcon className="h-4 w-4" />
          <span>{t.whatsapp}</span>
        </a>

        {FESTIVE && (
          // One line high and wrapping: where the countdown does not fit beside
          // the switch (narrow phones) it wraps out of sight instead of truncating.
          <div className="flex h-7 min-w-0 flex-1 flex-wrap items-center justify-center gap-x-1 overflow-hidden">
            <FestiveMotionToggle locale={locale} />
            <YearCountdown locale={locale} />
          </div>
        )}

        <GlassDropdown
          open={open}
          onOpenChange={setOpen}
          align="end"
          panelClassName="min-w-36"
          trigger={({ toggle }) => (
            <button
              type="button"
              onClick={toggle}
              aria-haspopup="menu"
              aria-expanded={open}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold text-[var(--text-body)] transition-colors hover:bg-[var(--surface-card)] hover:text-[var(--text-heading)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
            >
              <GulfFlag code={LOCALES[locale].flag} label={LOCALES[locale].flagLabel} />
              <span>{LOCALES[locale].label}</span>
              <ChevronDownIcon className="h-3 w-3" />
            </button>
          )}
        >
          {(Object.keys(LOCALES) as Locale[]).map((l) => (
            <DropdownItem
              key={l}
              active={l === locale}
              icon={<GulfFlag code={LOCALES[l].flag} label={LOCALES[l].flagLabel} />}
              onClick={() => switchTo(l)}
            >
              {LOCALES[l].label}
            </DropdownItem>
          ))}
        </GlassDropdown>
      </div>
    </div>
  );
}
