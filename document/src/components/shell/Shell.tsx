"use client";

import * as React from "react";
import type { Locale } from "@/content/types";
import type { SearchEntry } from "@/content/registry";
import { Sidebar, type SideSection } from "./Sidebar";
import { ThemeToggle, LocaleSwitch, OpenPlatform, CONTROL } from "./Controls";
import { ui } from "@/lib/ui-strings";
import { cn } from "@/lib/cn";

/**
 * The shell: a fixed sidebar, a slim top bar, and the page.
 *
 * There is deliberately no marketing navbar. The only two things a reader
 * needs from the chrome are "switch how this looks" and "take me to the
 * product", and both live in the top bar; everything else is navigation, and
 * navigation belongs in the sidebar.
 */
export function Shell({
  locale,
  sections,
  index,
  title,
  children,
}: {
  locale: Locale;
  sections: SideSection[];
  index: SearchEntry[];
  /** Current page title, shown in the top bar on small screens. */
  title: string;
  children: React.ReactNode;
}) {
  const [drawer, setDrawer] = React.useState(false);

  // Escape closes the mobile drawer — a drawer with no keyboard exit is a trap
  // for anyone not using a pointer.
  React.useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer]);

  return (
    <div className="min-h-dvh">
      {/* ── Desktop sidebar ─────────────────────────────────────────────── */}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-[var(--sidebar-w)] border-e border-[var(--border)] lg:block">
        <Sidebar locale={locale} sections={sections} index={index} />
      </aside>

      {/* ── Mobile drawer ───────────────────────────────────────────────── */}
      {drawer && (
        <>
          <button
            type="button"
            aria-label={ui("close", locale)}
            onClick={() => setDrawer(false)}
            className="fixed inset-0 z-40 bg-[rgba(10,16,22,0.55)] lg:hidden"
          />
          <aside className="fixed inset-y-0 start-0 z-50 w-[min(88vw,var(--sidebar-w))] border-e border-[var(--border)] shadow-[var(--shadow-lg)] lg:hidden">
            <Sidebar
              locale={locale}
              sections={sections}
              index={index}
              onNavigate={() => setDrawer(false)}
            />
          </aside>
        </>
      )}

      {/* ── Content column ──────────────────────────────────────────────── */}
      <div className="lg:ps-[var(--sidebar-w)]">
        <header className="sticky top-0 z-20 flex h-[var(--topbar-h)] items-center gap-2 border-b border-[var(--border)] bg-[color-mix(in_srgb,var(--surface-page)_88%,transparent)] px-4 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setDrawer(true)}
            className={cn(CONTROL, "lg:hidden")}
            aria-label={ui("menu", locale)}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-[18px] w-[18px]"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          </button>

          <span className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[var(--text-heading)]">
            {title}
          </span>

          <OpenPlatform locale={locale} />
          <LocaleSwitch locale={locale} />
          <ThemeToggle locale={locale} />
        </header>

        {/*
          Wide on purpose. Every article sets a full dashboard screenshot beside
          its explanation, and at the usual 1100px reading width each of those
          two columns lands near 450px — narrow enough that an 11px table label
          in the screenshot is a grey smudge. The prose does not get wider, the
          picture does.
        */}
        <main className="mx-auto w-full max-w-[1520px] px-5 pb-24 pt-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}
