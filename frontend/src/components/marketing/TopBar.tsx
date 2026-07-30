"use client";

import * as React from "react";
import { useI18n, type Locale } from "@/lib/i18n";
import { SITE } from "@/lib/marketing/content";
import { useMarketing } from "@/lib/marketing/content-context";
import { GlassDropdown, DropdownItem } from "@/components/shell/GlassDropdown";
import { ChevronDownIcon, WhatsappIcon } from "@/components/marketing/icons";
import { GulfFlag } from "@/components/marketing/GulfFlag";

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
              onClick={() => {
                setLocale(l);
                setOpen(false);
              }}
            >
              {LOCALES[l].label}
            </DropdownItem>
          ))}
        </GlassDropdown>
      </div>
    </div>
  );
}
