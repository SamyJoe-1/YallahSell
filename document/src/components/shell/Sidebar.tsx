"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import type { Locale } from "@/content/types";
import type { SearchEntry } from "@/content/registry";
import { ui } from "@/lib/ui-strings";
import { cn } from "@/lib/cn";

/**
 * Sidebar shapes, flattened on the server.
 *
 * The `Localized` objects never cross into the client: the server picks the
 * language once and sends strings. Sending both languages would double this
 * payload for every reader to save a re-render nobody asked for.
 */
export interface SideNode {
  key: string;
  title: string;
  slug?: string;
  /** False when the sidebar plans a page that has not been written yet. */
  exists: boolean;
  children?: SideNode[];
}

export interface SideSection {
  key: string;
  title: string;
  nodes: SideNode[];
}

function href(locale: Locale, slug: string): string {
  return slug ? `/${locale}/${slug}` : `/${locale}`;
}

/* ── Icons ───────────────────────────────────────────────────────────────── */

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={cn(
        "h-3.5 w-3.5 shrink-0 text-[var(--text-faint)] transition-transform duration-[var(--duration-fast)]",
        open && "rotate-90",
      )}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* Points along the reading direction, so it flips with the document. */}
      <path d="m9 18 6-6-6-6" className="rtl:hidden" />
      <path d="m15 18-6-6 6-6" className="hidden rtl:block" />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-4 w-4 shrink-0 text-[var(--text-faint)]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.2-3.2" />
    </svg>
  );
}

/* ── Rows ────────────────────────────────────────────────────────────────── */

function Leaf({
  node,
  locale,
  active,
  onNavigate,
}: {
  node: SideNode;
  locale: Locale;
  active: boolean;
  onNavigate?: () => void;
}) {
  const base =
    "block rounded-[var(--radius-sm)] px-3 py-[7px] text-[13px] leading-[1.45] transition-colors";

  // A planned-but-unwritten page renders as plain dimmed text, never as a
  // link. Linking it would hand the reader a 404, which is a worse answer than
  // "not yet".
  if (!node.exists) {
    return (
      <span className={cn(base, "cursor-default text-[var(--text-faint)] opacity-60")}>
        {node.title}
      </span>
    );
  }

  return (
    <Link
      href={href(locale, node.slug ?? "")}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        base,
        active
          ? "bg-[var(--brand-soft)] font-semibold text-[var(--brand)]"
          : "text-[var(--text-muted)] hover:bg-[var(--surface-sunken)] hover:text-[var(--text-heading)]",
      )}
    >
      {node.title}
    </Link>
  );
}

function Group({
  node,
  locale,
  currentSlug,
  onNavigate,
}: {
  node: SideNode;
  locale: Locale;
  currentSlug: string;
  onNavigate?: () => void;
}) {
  const holdsCurrent = (node.children ?? []).some((c) => c.slug === currentSlug);
  /*
    The group holding the current page starts open; every other group starts
    closed and remembers only what the reader did to it. Tracking `open` as a
    plain boolean seeded from `holdsCurrent` would freeze at the value it had
    on first render, so a group would stay shut after navigating into it —
    hence the explicit "user override, else follow the route" shape.
  */
  const [override, setOverride] = React.useState<boolean | null>(null);
  const lastRoute = React.useRef(currentSlug);
  if (lastRoute.current !== currentSlug) {
    lastRoute.current = currentSlug;
    // Render-phase reset, not an effect: an effect would paint the stale state
    // for one frame and the group would visibly snap open after navigation.
    if (override !== null) setOverride(null);
  }
  const open = override ?? holdsCurrent;

  return (
    <li>
      <button
        type="button"
        onClick={() => setOverride(!open)}
        aria-expanded={open}
        className={cn(
          "flex w-full items-center gap-2 rounded-[var(--radius-sm)] px-3 py-[7px] text-start text-[13px] font-semibold transition-colors",
          holdsCurrent
            ? "text-[var(--text-heading)]"
            : "text-[var(--text-muted)] hover:bg-[var(--surface-sunken)] hover:text-[var(--text-heading)]",
        )}
      >
        <Chevron open={open} />
        <span className="min-w-0 flex-1 truncate">{node.title}</span>
      </button>
      {open && (
        <ul className="ms-[13px] mt-0.5 space-y-0.5 border-s border-[var(--border-subtle)] ps-2.5">
          {(node.children ?? []).map((child) => (
            <li key={child.key}>
              <Leaf
                node={child}
                locale={locale}
                active={child.slug === currentSlug}
                onNavigate={onNavigate}
              />
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function sectionHoldsCurrent(section: SideSection, currentSlug: string): boolean {
  return section.nodes.some(
    (node) =>
      node.slug === currentSlug || (node.children ?? []).some((c) => c.slug === currentSlug),
  );
}

function Section({
  section,
  locale,
  currentSlug,
  onNavigate,
}: {
  section: SideSection;
  locale: Locale;
  currentSlug: string;
  onNavigate?: () => void;
}) {
  const holdsCurrent = sectionHoldsCurrent(section, currentSlug);
  /*
    Every section starts collapsed except the one holding the current page —
    same "user override, else follow the route" shape as `Group` below, so a
    reader who opens a section by hand doesn't have it snap shut on their next
    click inside it, and navigating away resets sections to the route's own
    answer rather than freezing whatever was last toggled.
  */
  const [override, setOverride] = React.useState<boolean | null>(null);
  const lastRoute = React.useRef(currentSlug);
  if (lastRoute.current !== currentSlug) {
    lastRoute.current = currentSlug;
    if (override !== null) setOverride(null);
  }
  const open = override ?? holdsCurrent;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOverride(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-1.5 rounded-[var(--radius-sm)] px-3 py-1.5 text-start transition-colors hover:bg-[var(--surface-sunken)]"
      >
        <Chevron open={open} />
        <span className="min-w-0 flex-1 truncate text-[10.5px] font-bold uppercase tracking-[0.09em] text-[var(--text-faint)]">
          {section.title}
        </span>
      </button>
      {open && (
        <ul className="mt-0.5 space-y-0.5">
          {section.nodes.map((node) =>
            node.children ? (
              <Group
                key={node.key}
                node={node}
                locale={locale}
                currentSlug={currentSlug}
                onNavigate={onNavigate}
              />
            ) : (
              <li key={node.key}>
                <Leaf
                  node={node}
                  locale={locale}
                  active={node.slug === currentSlug}
                  onNavigate={onNavigate}
                />
              </li>
            ),
          )}
        </ul>
      )}
    </div>
  );
}

/* ── Search results ──────────────────────────────────────────────────────── */

function Results({
  query,
  index,
  locale,
  onNavigate,
}: {
  query: string;
  index: SearchEntry[];
  locale: Locale;
  onNavigate?: () => void;
}) {
  const needle = query.trim().toLowerCase();
  const hits = React.useMemo(() => {
    if (!needle) return [];
    return index
      .map((entry) => {
        const at = entry.haystack.indexOf(needle);
        if (at === -1) return null;
        // A title match outranks a body match, and an earlier match outranks a
        // later one — enough ordering for thirty pages, and no index to build.
        const titleAt = entry.title.toLowerCase().indexOf(needle);
        return { entry, score: (titleAt === -1 ? 1000 : titleAt) + at / 1000 };
      })
      .filter((x): x is { entry: SearchEntry; score: number } => x !== null)
      .sort((a, b) => a.score - b.score)
      .slice(0, 12)
      .map((x) => x.entry);
  }, [needle, index]);

  if (!needle) return null;

  if (hits.length === 0) {
    return (
      <p className="px-3 py-6 text-center text-[13px] text-[var(--text-faint)]">
        {ui("searchEmpty", locale)}
      </p>
    );
  }

  return (
    <ul className="space-y-1">
      {hits.map((hit) => (
        <li key={hit.slug}>
          <Link
            href={href(locale, hit.slug)}
            onClick={onNavigate}
            className="block rounded-[var(--radius-sm)] px-3 py-2 transition-colors hover:bg-[var(--surface-sunken)]"
          >
            <span className="block text-[13px] font-semibold text-[var(--text-heading)]">
              {hit.title}
            </span>
            <span className="mt-0.5 block line-clamp-2 text-[12px] leading-[1.5] text-[var(--text-muted)]">
              {hit.summary}
            </span>
            {hit.section && (
              <span className="mt-1 block text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--text-faint)]">
                {hit.section}
              </span>
            )}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* ── Sidebar ─────────────────────────────────────────────────────────────── */

export function Sidebar({
  locale,
  sections,
  index,
  onNavigate,
}: {
  locale: Locale;
  sections: SideSection[];
  index: SearchEntry[];
  /** Called after a link click — closes the drawer on mobile. */
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const [query, setQuery] = React.useState("");
  const inputRef = React.useRef<HTMLInputElement>(null);

  // `/en/products/add` → `products/add`; `/en` → `""`.
  const currentSlug = React.useMemo(() => {
    const parts = pathname.split("/").filter(Boolean);
    return parts.slice(1).join("/");
  }, [pathname]);

  // "/" focuses the search box, the convention every doc site shares. Ignored
  // while the reader is already typing into a field.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const searching = query.trim().length > 0;

  return (
    <div className="flex h-full flex-col bg-[var(--surface-card)]">
      {/* Brand */}
      <div className="flex h-[var(--topbar-h)] shrink-0 items-center border-b border-[var(--border-subtle)] px-3">
        <Link href={href(locale, "")} className="flex min-w-0 items-center" onClick={onNavigate}>
          <span className="relative block h-9 w-[168px]">
            <Image
              src="/brand/logo-horizontal.png"
              alt="YallahSell"
              fill
              sizes="168px"
              priority
              className="object-contain object-start dark:hidden"
            />
            <Image
              src="/brand/logo-horizontal-dark.png"
              alt="YallahSell"
              fill
              sizes="168px"
              priority
              className="hidden object-contain object-start dark:block"
            />
          </span>
        </Link>
      </div>

      {/* Search */}
      <div className="shrink-0 px-3 pb-2 pt-3">
        <div className="flex items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[var(--surface-sunken)] px-2.5 py-2 focus-within:border-[var(--brand)] focus-within:ring-2 focus-within:ring-[color-mix(in_srgb,var(--ring)_28%,transparent)]">
          <SearchIcon />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={ui("search", locale)}
            aria-label={ui("search", locale)}
            className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--text-heading)] outline-none placeholder:text-[var(--text-faint)]"
          />
          {!searching && (
            <kbd className="hidden shrink-0 rounded border border-[var(--border)] px-1.5 font-mono text-[10px] text-[var(--text-faint)] sm:block">
              /
            </kbd>
          )}
        </div>
      </div>

      {/* Tree, or results while searching */}
      <nav
        className="doc-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4"
        aria-label={ui("docsTitle", locale)}
      >
        {searching ? (
          <Results query={query} index={index} locale={locale} onNavigate={onNavigate} />
        ) : (
          <div className="space-y-1">
            {sections.map((section) => (
              <Section
                key={section.key}
                section={section}
                locale={locale}
                currentSlug={currentSlug}
                onNavigate={onNavigate}
              />
            ))}
          </div>
        )}
      </nav>

      <PoweredBy locale={locale} />
    </div>
  );
}

/**
 * The footer the owner asked for in place of a marketing navbar: one line that
 * says who runs this and links back to the platform. External, so it opens in
 * a new tab — a reader who clicks it is going to work, not leaving.
 */
function PoweredBy({ locale }: { locale: Locale }) {
  const platform = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  return (
    <div className="shrink-0 border-t border-[var(--border-subtle)] px-4 py-3">
      <a
        href={platform}
        target="_blank"
        rel="noopener noreferrer"
        className="group flex items-center justify-between gap-2 text-[12px] text-[var(--text-faint)] transition-colors hover:text-[var(--brand)]"
      >
        <span>
          {ui("poweredBy", locale)}{" "}
          <span className="font-semibold text-[var(--text-muted)] group-hover:text-[var(--brand)]">
            YallahSell
          </span>
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          className="h-3.5 w-3.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M14 4h6v6" />
          <path d="M20 4 10 14" />
          <path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
        </svg>
      </a>
    </div>
  );
}
