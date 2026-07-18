"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import {
  visibleSections,
  visibleBottom,
  isGroup,
  type NavEntry,
  type NavGroup,
} from "@/lib/nav";
import { Icon } from "./icons";

/**
 * Brand logo, rendered as a full-width image-style lockup (inline SVG so it
 * stays theme-aware; drop-in replaceable by /public/logo.svg later).
 */
export function BrandLogo({ collapsed }: { collapsed: boolean }) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--radius-md)] shadow-[var(--shadow-brand)]" style={{ background: "var(--brand-grad)" }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="#fff" aria-hidden>
          <path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z" />
        </svg>
      </span>
      {!collapsed && (
        <svg viewBox="0 0 128 22" className="h-[20px] w-auto min-w-0" aria-label="Clickshare">
          <text
            x="0"
            y="17"
            fontFamily="var(--font-sora), sans-serif"
            fontWeight="800"
            fontSize="19"
            letterSpacing="-0.4"
          >
            <tspan fill="var(--brand)">click</tspan>
            <tspan fill="var(--text-heading)">share</tspan>
            <tspan fill="var(--color-accent-400)">.</tspan>
          </text>
        </svg>
      )}
    </span>
  );
}

function Badge({ count, active }: { count: number; active: boolean }) {
  return (
    <span
      className={cn(
        "min-w-[18px] rounded-full px-1.5 py-px text-center font-mono text-[10.5px] font-bold leading-[16px]",
        active ? "bg-white/25 text-white" : "bg-danger text-white shadow-[0_2px_6px_rgba(224,68,68,.45)]",
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

const itemBase =
  "cs-side-item group relative flex w-full items-center gap-2.5 rounded-[var(--radius-md)] text-[13.5px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]";

function leafClasses(active: boolean, collapsed: boolean): string {
  return cn(
    itemBase,
    collapsed ? "justify-center px-0 py-[11px]" : "px-3 py-[9px]",
    active
      ? "text-white shadow-[var(--shadow-brand)]"
      : "text-[var(--text-muted)] hover:bg-[color-mix(in_srgb,var(--surface-card)_55%,transparent)] hover:text-[var(--text-heading)]",
  );
}

const activeStyle: React.CSSProperties = { background: "var(--brand-grad)" };

function GroupEntry({
  entry,
  collapsed,
  badge,
  onNavigate,
}: {
  entry: NavGroup;
  collapsed: boolean;
  badge?: number;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { t } = useI18n();
  const childActive = entry.children.some(
    (c) => pathname === c.href || pathname.startsWith(c.href + "/"),
  );
  // Auto-expanded whenever a child route is active; user can still toggle.
  // State-adjustment-during-render pattern (not an effect) per React docs.
  const [open, setOpen] = React.useState(childActive);
  const [prevChildActive, setPrevChildActive] = React.useState(childActive);
  if (childActive !== prevChildActive) {
    setPrevChildActive(childActive);
    if (childActive) setOpen(true);
  }

  return (
    <div>
      {/* Header row: the chevron <button> must be a SIBLING of the <Link>,
          never nested inside it — a button inside an <a> is invalid HTML,
          and browsers repair that markup by splitting the anchor, which
          made clicks on the chevron sometimes hit a dangling half-anchor
          (long "loading" with no actual navigation) instead of the toggle. */}
      <div
        className={leafClasses(childActive && collapsed, collapsed)}
        style={childActive && collapsed ? activeStyle : undefined}
      >
        <Link
          href={entry.children[0].href}
          onClick={() => {
            setOpen(true);
            onNavigate?.();
          }}
          title={collapsed ? t(entry.labelKey) : undefined}
          className="flex min-w-0 flex-1 items-center gap-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <span className="flex w-[18px] shrink-0 justify-center">
            <Icon name={entry.icon} />
          </span>
          {!collapsed && (
            <span className="cs-sidebar-label min-w-0 flex-1 truncate text-start">
              {t(entry.labelKey)}
            </span>
          )}
        </Link>
        {!collapsed && (
          <>
            {badge !== undefined && badge > 0 && <Badge count={badge} active={false} />}
            <button
              type="button"
              aria-label={t(entry.labelKey)}
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className="grid h-5 w-5 shrink-0 place-items-center rounded-md text-[var(--text-faint)] transition-transform duration-200 hover:text-[var(--text-heading)]"
              style={{ transform: open ? "rotate(180deg)" : undefined }}
            >
              <Icon name="chevronDown" size={13} strokeWidth={2.5} />
            </button>
          </>
        )}
      </div>

      {!collapsed && (
        <div className="cs-subpages" data-open={open}>
          <div>
            <div className="ms-[26px] mt-0.5 flex flex-col gap-0.5 border-s border-[var(--border-default,var(--border))] ps-3 pb-1">
              {entry.children.map((c) => {
                const active = pathname === c.href;
                return (
                  <Link
                    key={c.key}
                    href={c.href}
                    onClick={onNavigate}
                    className={cn(
                      "cs-side-item rounded-[var(--radius-sm)] px-2.5 py-[7px] text-[12.5px] font-semibold",
                      active
                        ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                        : "text-[var(--text-muted)] hover:bg-[color-mix(in_srgb,var(--surface-card)_55%,transparent)] hover:text-[var(--text-heading)]",
                    )}
                  >
                    <span className="cs-sidebar-label">{t(c.labelKey)}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Entry({
  entry,
  collapsed,
  badges,
  onNavigate,
}: {
  entry: NavEntry;
  collapsed: boolean;
  badges: Record<string, number>;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { t } = useI18n();
  const badge = entry.badgeKey ? badges[entry.badgeKey] : undefined;

  if (isGroup(entry)) {
    return <GroupEntry entry={entry} collapsed={collapsed} badge={badge} onNavigate={onNavigate} />;
  }

  const active = pathname === entry.href || (entry.href !== "/dashboard" && pathname.startsWith(entry.href + "/"));
  return (
    <Link
      href={entry.href}
      onClick={onNavigate}
      title={collapsed ? t(entry.labelKey) : undefined}
      className={leafClasses(active, collapsed)}
      style={active ? activeStyle : undefined}
    >
      <span className="relative flex w-[18px] shrink-0 justify-center">
        <Icon name={entry.icon} />
        {collapsed && badge !== undefined && badge > 0 && (
          <span className="absolute -end-1.5 -top-1 h-2 w-2 rounded-full bg-danger shadow-[0_0_6px_rgba(224,68,68,.8)]" />
        )}
      </span>
      {!collapsed && (
        <>
          <span className="cs-sidebar-label min-w-0 flex-1 truncate text-start">
            {t(entry.labelKey)}
          </span>
          {badge !== undefined && badge > 0 && <Badge count={badge} active={active} />}
        </>
      )}
    </Link>
  );
}

export function Sidebar({
  permissions,
  collapsed,
  onToggleCollapsed,
  badges,
  onLogout,
  onNavigate,
  inDrawer = false,
}: {
  permissions: string[];
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Red unread counters keyed by nav badgeKey. */
  badges: Record<string, number>;
  onLogout: () => void;
  /** Called after any nav click (mobile drawer closes itself). */
  onNavigate?: () => void;
  inDrawer?: boolean;
}) {
  const { t } = useI18n();
  const asideRef = React.useRef<HTMLElement>(null);
  const sections = React.useMemo(() => visibleSections(permissions), [permissions]);
  const bottom = React.useMemo(() => visibleBottom(permissions), [permissions]);
  const isCollapsed = collapsed && !inDrawer;

  // Cursor-following light: writes CSS vars consumed by .cs-sidebar::after.
  const onMouseMove = (e: React.MouseEvent) => {
    const el = asideRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - r.left}px`);
    el.style.setProperty("--my", `${e.clientY - r.top}px`);
    el.style.setProperty("--spot", "1");
  };
  const onMouseLeave = () => asideRef.current?.style.setProperty("--spot", "0");

  return (
    <aside
      ref={asideRef}
      onMouseMove={onMouseMove}
      onMouseLeave={onMouseLeave}
      className={cn(
        "cs-sidebar flex h-full flex-col border-e border-[var(--border-subtle)]",
        "transition-[width] duration-300 ease-[var(--ease-in-out)]",
      )}
      style={{ width: isCollapsed ? "var(--sidebar-w-collapsed)" : "var(--sidebar-w)" }}
    >
      {/* Collapse toggler — floats ON the sidebar's edge (never inside the
          row, so it can't be cropped by the collapsed width). The shell keeps
          the sidebar column above the navbar so the overhang stays visible. */}
      {!inDrawer && (
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={isCollapsed ? t("shell.expand") : t("shell.collapse")}
          className="absolute -end-3.5 top-6 z-20 grid h-7 w-7 place-items-center rounded-full border border-[var(--border-default,var(--border))] bg-[var(--surface-card)] text-[var(--text-muted)] shadow-md transition-all hover:scale-110 hover:text-[var(--brand)]"
        >
          <span
            className="grid transition-transform duration-300"
            style={{ transform: isCollapsed ? "none" : "rotate(180deg)" }}
          >
            {/* chevron points toward the expand direction; flips in RTL */}
            <span className="rtl:-scale-x-100">
              <Icon name="chevronEnd" size={13} strokeWidth={2.5} />
            </span>
          </span>
        </button>
      )}

      {/* Logo row */}
      <div className={cn("flex items-center py-4", isCollapsed ? "justify-center px-2" : "px-4")}>
        <Link href="/dashboard" onClick={onNavigate} className="min-w-0 flex-1">
          <BrandLogo collapsed={isCollapsed} />
        </Link>
      </div>

      {/* Top: scrollable pages */}
      <nav className={cn("cs-scroll-thin min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-2", isCollapsed && "px-2")}>
        {sections.map((s) => (
          <div key={s.key}>
            {!isCollapsed ? (
              <p className="px-3 pb-1 pt-4 text-[10.5px] font-bold uppercase tracking-[.07em] text-[var(--text-faint)]">
                {t(s.labelKey)}
              </p>
            ) : (
              <div className="mx-auto my-3 h-px w-6 bg-[var(--border-default,var(--border))]" />
            )}
            <div className="flex flex-col gap-0.5">
              {s.entries.map((e) => (
                <Entry key={e.key} entry={e} collapsed={isCollapsed} badges={badges} onNavigate={onNavigate} />
              ))}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom: always visible + Logout */}
      <div className={cn("border-t border-[var(--border-subtle)] px-3 py-3", isCollapsed && "px-2")}>
        <div className="flex flex-col gap-0.5">
          {bottom.map((e) => (
            <Entry key={e.key} entry={e} collapsed={isCollapsed} badges={badges} onNavigate={onNavigate} />
          ))}
          <button
            type="button"
            onClick={onLogout}
            title={isCollapsed ? t("shell.logout") : undefined}
            className={cn(
              itemBase,
              isCollapsed ? "justify-center px-0 py-[11px]" : "px-3 py-[9px]",
              "text-danger hover:bg-danger/10",
            )}
          >
            <span className="flex w-[18px] shrink-0 justify-center rtl:-scale-x-100">
              <Icon name="logout" />
            </span>
            {!isCollapsed && <span className="cs-sidebar-label flex-1 text-start">{t("shell.logout")}</span>}
          </button>
        </div>
      </div>
    </aside>
  );
}
