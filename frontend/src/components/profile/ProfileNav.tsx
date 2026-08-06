"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

/**
 * The two tabs of a profile: PREVIEW and INFORMATION.
 *
 * TWO, not the product hub's four, and there is no Products tab. A profile
 * belongs to a person — an admin, an operator, a merchant — and "what does this
 * account look like to other people" plus "what does it hold" is the whole of
 * it. Products belong to a catalogue, are listed by a table with its own
 * filters and permissions, and hanging them off an identity page would be a
 * second, worse products list that nobody maintains.
 *
 * Same visual contract as `ProductNav` (one segmented strip, `startsWith` for
 * the active state) so the two hubs are learned once. Deliberately NOT the same
 * component: `ProductNav` filters its parts by permission per tab, and both
 * tabs here are governed by the single grant that opened the page.
 */

export interface ProfileTab {
  key: string;
  label: string;
  href: string;
  hint: string;
}

/**
 * Build both tabs for a base path.
 *
 * `/users/42` and `/account` are the two callers, and the ONLY difference
 * between them is the prefix — which is why the tab list is derived rather than
 * written twice. Preview is the index route: opening a profile shows what the
 * person looks like, and editing is the deliberate second click.
 */
export function profileTabs(base: string): ProfileTab[] {
  return [
    {
      key: "preview",
      label: "Preview",
      href: base,
      hint: "The public-facing card — what other people see",
    },
    {
      key: "information",
      label: "Information",
      href: `${base}/information`,
      hint: "Name, contact details, avatar and social links",
    },
  ];
}

export function ProfileNav({ base }: { base: string }) {
  const pathname = usePathname() ?? "";
  const tabs = profileTabs(base);

  return (
    <div className="inline-flex flex-wrap items-stretch overflow-hidden rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-xs)]">
      {tabs.map((tab) => {
        // Exact match for the index tab, prefix match for the rest. Without the
        // split, `/users/42/information` would light BOTH tabs, because every
        // sub-route starts with the base.
        const active =
          tab.href === base
            ? pathname === base
            : pathname === tab.href || pathname.startsWith(`${tab.href}/`);
        return (
          <Link
            key={tab.key}
            href={tab.href}
            title={tab.hint}
            aria-current={active ? "page" : undefined}
            className={`border-e border-[var(--border)] px-4 py-2 text-sm font-semibold transition last:border-e-0 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--ring)] ${
              active
                ? "bg-[var(--color-primary)] text-white"
                : "text-[var(--text-body)] hover:bg-[var(--surface-2)] hover:text-[var(--text-strong)]"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </div>
  );
}
