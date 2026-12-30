"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { BLOG_NAV_SECTIONS, NAV_SECTIONS, isBlogAdminPath, visibleSections, isGroup, type NavEntry, type NavGroup } from "@/lib/nav";
import { Icon } from "./icons";
import { NavSubToggler } from "./NavSubToggler";
import { SantaHat } from "@/components/festive/decor";
import { FESTIVE } from "@/lib/festive";
import { ContactWidget } from "./ContactWidget";
import { fetchFailedShippingCount, fetchOrderCountries } from "@/lib/api/orders";
import { fetchDialCodes, type DialCode } from "@/lib/api/geo";

/**
 * Brand logo. Icon-only mark when space is tight (collapsed sidebar, mobile
 * navbar); full horizontal lockup otherwise. Light/dark PNGs are toggled via
 * the `.dark` class on <html> (same convention as the rest of the theme) —
 * both variants render and CSS `dark:` picks the visible one, so there is no
 * client-side theme read and no hydration mismatch.
 */
export function BrandLogo({
  collapsed,
  className,
}: {
  collapsed: boolean;
  /** Overrides the horizontal lockup's default box (h-12 w-[190px]). */
  className?: string;
}) {
  if (collapsed) {
    return (
      <span className="relative block h-12 w-12 shrink-0">
        <Image
          src="/brand/logo-icon.png"
          alt="YallahSell"
          fill
          sizes="48px"
          priority
          className="object-contain dark:hidden"
        />
        <Image
          src="/brand/logo-icon-dark.png"
          alt="YallahSell"
          fill
          sizes="48px"
          priority
          className="hidden object-contain dark:block"
        />
        {FESTIVE && <SantaHat className="-left-1.5 -top-1 w-6" />}
      </span>
    );
  }
  return (
    <span className={cn("relative block min-w-0", className ?? "h-12 w-[190px]")}>
      <Image
        src="/brand/logo-horizontal.png"
        alt="YallahSell"
        fill
        sizes="190px"
        priority
        className="object-contain object-left dark:hidden"
      />
      <Image
        src="/brand/logo-horizontal-dark.png"
        alt="YallahSell"
        fill
        sizes="190px"
        priority
        className="hidden object-contain object-left dark:block"
      />
      {FESTIVE && <SantaHat className="-left-2 -top-1 w-7" />}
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

/**
 * The red number beside "Failed Shipping". Mounted only with that row (so only
 * for its permission); re-read on navigation, tab focus and every 90s. A failed
 * read keeps the last number.
 */
function FailedShippingCount() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const [count, setCount] = React.useState(0);

  React.useEffect(() => {
    let cancelled = false;
    const read = (): void => {
      if (document.hidden) return;
      fetchFailedShippingCount()
        .then((n) => !cancelled && setCount(n))
        .catch(() => undefined);
    };
    read();
    const timer = window.setInterval(read, 90_000);
    window.addEventListener("focus", read);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("focus", read);
    };
  }, [pathname, search]);

  return count > 0 ? <Badge count={count} active={false} /> : null;
}

const itemBase =
  "cs-side-item group relative flex w-full items-center gap-2.5 rounded-[var(--radius-md)] text-[13.5px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]";

function leafClasses(active: boolean, collapsed: boolean): string {
  return cn(
    itemBase,
    collapsed ? "justify-center px-0 py-[11px]" : "px-3 py-[9px]",
    // `cs-side-active` paints the amber notch inside the pill; the `--rail`
    // modifier switches it from a start-edge bar to a top-centre one.
    active
      ? cn("cs-side-active text-white shadow-[var(--shadow-brand)]", collapsed && "cs-side-active--rail")
      : "text-[var(--text-muted)] hover:bg-[color-mix(in_srgb,var(--surface-card)_55%,transparent)] hover:text-[var(--text-heading)]",
  );
}

const activeStyle: React.CSSProperties = { background: "var(--brand-grad)" };

/**
 * Matching a nav child against the current URL by pathname alone breaks the
 * moment two children share a route and differ only by query (e.g. `/users`
 * vs `/users?group=operations`): `pathname === "/users"` is true for BOTH,
 * so the first one always wins and "Operations" can never highlight.
 *
 * Fix: only the query keys that actually distinguish this group's children
 * (collected once, below) are compared — every other param already in the
 * URL (page, sort, filters…) is ignored, so paginating or sorting while on
 * "Operations" doesn't fall back to lighting up "All Users".
 */
function distinguishingKeys(children: Array<{ href: string }>): string[] {
  const keys = new Set<string>();
  for (const c of children) {
    const q = c.href.split("?")[1];
    if (!q) continue;
    for (const k of new URLSearchParams(q).keys()) keys.add(k);
  }
  return [...keys];
}

/**
 * A section's SUB-ROUTES belong to that section. `/users/create`,
 * `/users/12/edit` and `/users/12/information` have no sidebar row of their
 * own — and never will, they are detail screens — but they are unmistakably
 * inside "Users", so the sidebar must say so. Matching on `pathname === path`
 * meant the whole sidebar went dark the moment you opened any create/edit
 * page, which reads as "you have navigated out of the app".
 *
 * The prefix is compared on a SEGMENT boundary (`path + "/"`), never as a raw
 * string: without that, a future `/user-groups` route would light up `/users`.
 */
function pathMatches(pathname: string, path: string): boolean {
  if (!(pathname === path || pathname.startsWith(path + "/"))) return false;
  // A section mounted UNDER another's route (Cold Orders at /orders/cold) is its
  // own sidebar entry: the parent's prefix match must not claim it, or "Orders"
  // would light up (and win the accordion) while you are in Cold Orders.
  return !CARVED_OUT_ROUTES.some(
    (c) =>
      c.startsWith(path + "/") && (pathname === c || pathname.startsWith(c + "/")),
  );
}

/** Routes nested under another nav entry's path that have a row of their own. */
const CARVED_OUT_ROUTES = ["/orders/cold", "/orders/merchants"];

function hrefMatches(
  pathname: string,
  params: { get(key: string): string | null },
  href: string,
  keys: string[],
): boolean {
  const [path, query = ""] = href.split("?");
  if (!pathMatches(pathname, path)) return false;
  const hrefParams = new URLSearchParams(query);
  return keys.every((k) => (hrefParams.get(k) ?? "") === (params.get(k) ?? ""));
}

/**
 * The ONE child href of a group that owns the current route, or null.
 *
 * `hrefMatches` on its own is not enough when two siblings are NESTED:
 * `/integrations` and `/integrations/intake` both live under "Stores", and the
 * segment-prefix rule in `pathMatches` (there so `/integrations/9/edit` keeps
 * lighting up "Integrations") makes the shallower path match the deeper one's
 * URL too. When more than one sibling matches, the deepest path wins — on
 * `/integrations/intake` that is the intake row, not the integrations row.
 *
 * The query-only case (`/users` vs `/users?group=ops`) already yields exactly
 * one match via `keys`, so this only ever breaks pure path-prefix ties.
 */
function activeChildHref(
  pathname: string,
  params: { get(key: string): string | null },
  children: Array<{ href: string }>,
  keys: string[],
): string | null {
  let best: string | null = null;
  let bestLen = -1;
  for (const c of children) {
    if (!hrefMatches(pathname, params, c.href, keys)) continue;
    const len = c.href.split("?")[0].length;
    if (len > bestLen) {
      best = c.href;
      bestLen = len;
    }
  }
  return best;
}

/** Key of the group holding the current route, or null on a top-level page. */
function activeGroupKey(
  pathname: string,
  params: { get(key: string): string | null },
): string | null {
  for (const s of NAV_SECTIONS) {
    for (const e of s.entries) {
      if (!isGroup(e)) continue;
      const keys = distinguishingKeys(e.children);
      if (e.children.some((c) => hrefMatches(pathname, params, c.href, keys))) return e.key;
    }
  }
  return null;
}

/**
 * Accordion controller for the sidebar togglers.
 *
 * Each group used to own its own `open` boolean, so five expanded groups could
 * pile up and push everything below them off-screen. The rule now: **at most
 * two groups are open — the one holding the current route, and at most one the
 * user opened by hand.**
 *
 * Two pieces of state express that, and neither is a per-group map (a map is
 * how "only one open" quietly becomes "all of them open again"):
 *
 * - `openKey` — the single hand-opened group. Opening another replaces it,
 *   which is what closes the previous one.
 * - `closedActive` — the active group is expanded by default, so the only
 *   thing worth remembering about it is that the user collapsed it. Opening an
 *   unrelated group never touches this flag: the active group keeps its state,
 *   open or closed, because it shows where you ARE, not where you're browsing.
 *
 * Both reset on navigation (render-phase adjustment, not an effect), so the
 * newly active group expands and the stale hand-opened one lets go.
 */
type NavAccordion = {
  isOpen: (key: string, childActive: boolean) => boolean;
  toggle: (key: string, childActive: boolean) => void;
  open: (key: string, childActive: boolean) => void;
};

const AccordionContext = React.createContext<NavAccordion | null>(null);

function NavAccordionProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  // Reset is keyed on WHICH GROUP is active, not on the raw URL: paginating,
  // sorting or filtering inside a page changes the query on every click, and
  // resetting there would snap a hand-opened group shut mid-browse.
  const activeKey = activeGroupKey(pathname, searchParams);

  const [openKey, setOpenKey] = React.useState<string | null>(null);
  const [closedActive, setClosedActive] = React.useState(false);
  const [prevActiveKey, setPrevActiveKey] = React.useState(activeKey);
  if (activeKey !== prevActiveKey) {
    setPrevActiveKey(activeKey);
    // A group the user hand-opened and then navigated INTO is now the active
    // one; anything else they left open goes away with the page it belonged to.
    setClosedActive(false);
    setOpenKey(null);
  }

  const value = React.useMemo<NavAccordion>(
    () => ({
      isOpen: (key, childActive) => (childActive ? !closedActive : openKey === key),
      toggle: (key, childActive) => {
        if (childActive) setClosedActive((c) => !c);
        else setOpenKey((k) => (k === key ? null : key));
      },
      open: (key, childActive) => {
        if (childActive) setClosedActive(false);
        else setOpenKey(key);
      },
    }),
    [openKey, closedActive],
  );

  return <AccordionContext.Provider value={value}>{children}</AccordionContext.Provider>;
}

function useNavAccordion(): NavAccordion {
  const ctx = React.useContext(AccordionContext);
  if (!ctx) throw new Error("useNavAccordion must be used inside <NavAccordionProvider>");
  return ctx;
}

/**
 * Nested toggler under "All Orders": one row per country that has at least one
 * order, each linking to `/orders?countryId=<id>` (the page's own Country
 * filter — no new route). Behaves like the group toggler above it, one level
 * smaller: the row still navigates, the chevron alone folds the list.
 *
 * The country row lights up only on the unfiltered-by-view list with that
 * country selected; "All Orders" itself lights up only when NO country is
 * selected. The list opens by itself whenever a country is the active filter.
 * Data is the server's 30d-cached set (`fetchOrderCountries`); names/flags come
 * from the module-cached dial-code list the Orders page already uses. A failed
 * or empty load renders the plain "All Orders" link, never a dead toggler.
 */
function OrdersCountrySub({
  child,
  activeHref,
  onNavigate,
}: {
  child: NavGroup["children"][number];
  activeHref: string | null;
  onNavigate?: () => void;
}) {
  const { t, locale } = useI18n();
  const params = useSearchParams();
  const [ids, setIds] = React.useState<number[]>([]);
  const [dials, setDials] = React.useState<DialCode[]>([]);
  const [manual, setManual] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    Promise.all([fetchOrderCountries(), fetchDialCodes()])
      .then(([list, d]) => {
        if (cancelled) return;
        setIds(list);
        setDials(d);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const countries = React.useMemo(() => {
    const byId = new Map(dials.map((d) => [d.countryId, d]));
    return ids
      .map((id) => byId.get(id))
      .filter((d): d is DialCode => !!d)
      .map((d) => ({ id: d.countryId, name: locale === "ar" ? d.nameAr : d.nameEn, flag: d.flagSvg }))
      .sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [ids, dials, locale]);

  const onAllView = activeHref === child.href;
  const selected = onAllView ? params.get("countryId") : null;
  const open = manual ?? selected !== null;
  const allActive = onAllView && !selected;

  return (
    <div>
      <div
        className={cn(
          "cs-side-item flex items-center rounded-[var(--radius-sm)] text-[12.5px] font-semibold",
          allActive
            ? "bg-[var(--brand-soft)] text-[var(--brand)]"
            : "text-[var(--text-muted)] hover:bg-[color-mix(in_srgb,var(--surface-card)_55%,transparent)] hover:text-[var(--text-heading)]",
        )}
      >
        <Link href={child.href} onClick={onNavigate} className="min-w-0 px-2.5 py-[7px] pe-1">
          <span className="cs-sidebar-label">{t(child.labelKey)}</span>
        </Link>
        {countries.length > 0 && (
          <button
            type="button"
            aria-label={t(child.labelKey)}
            aria-expanded={open}
            onClick={() => setManual(!open)}
            className="grid h-4 w-4 shrink-0 place-items-center rounded transition-transform duration-200 hover:text-[var(--text-heading)]"
            style={{ transform: open ? "rotate(180deg)" : undefined }}
          >
            <Icon name="chevronDown" size={11} strokeWidth={2.5} />
          </button>
        )}
      </div>

      {countries.length > 0 && (
        <div className="cs-subpages" data-open={open}>
          <div>
            <div className="ms-2.5 mt-0.5 flex flex-col gap-px border-s border-dashed border-[var(--border-default,var(--border))] ps-2">
              {countries.map((c) => {
                const active = selected === String(c.id);
                return (
                  <Link
                    key={c.id}
                    href={`${child.href}?countryId=${c.id}`}
                    onClick={onNavigate}
                    className={cn(
                      "cs-side-item flex items-center gap-2 rounded-[var(--radius-sm)] px-2 py-[5px] text-[12px] font-medium",
                      active
                        ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                        : "text-[var(--text-faint)] hover:bg-[color-mix(in_srgb,var(--surface-card)_55%,transparent)] hover:text-[var(--text-heading)]",
                    )}
                  >
                    {c.flag ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={c.flag} alt="" width={14} height={10} className="shrink-0 rounded-[2px]" />
                    ) : (
                      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-50" />
                    )}
                    <span className="cs-sidebar-label min-w-0 truncate">{c.name}</span>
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
  const searchParams = useSearchParams();
  const { t } = useI18n();
  const accordion = useNavAccordion();
  const keys = React.useMemo(() => distinguishingKeys(entry.children), [entry.children]);
  const activeHref = activeChildHref(pathname, searchParams, entry.children, keys);
  const childActive = activeHref !== null;
  const open = accordion.isOpen(entry.key, childActive);
  // Plain boolean (not a truthiness test on `onNavigate` itself), so TS does
  // not narrow `onNavigate` to `never` in the desktop branch below.
  const inDrawerNav = typeof onNavigate === "function" ? true : false;

  // Collapsed: no chevron, no badge, no sub-list — so the wrapper <div> has
  // nothing left to hold, and having one actively hurt: it owned the row's
  // padding, leaving the <Link> inside it smaller than the pill the user
  // sees. Clicks on the padding strip hit the div and did nothing, while a
  // leaf entry (where the <Link> IS the row) navigated from anywhere. Render
  // the collapsed group as exactly that same single-anchor row.
  if (collapsed) {
    return (
      <Link
        data-tour={entry.key}
        href={entry.children[0].href}
        onClick={onNavigate}
        title={t(entry.labelKey)}
        className={leafClasses(childActive, true)}
        style={childActive ? activeStyle : undefined}
      >
        {/* `relative`, and the dot — a collapsed GROUP used to be the one nav
            row that could not show it was carrying news. There is no room for a
            number on a 48px rail, so the leaf rows below already degrade to a
            dot; a group doing nothing instead meant "12 new orders" was
            invisible to anybody working with the sidebar collapsed. */}
        <span className="relative flex w-[18px] shrink-0 justify-center">
          <Icon name={entry.icon} />
          {badge !== undefined && badge > 0 && (
            <span className="absolute -end-1.5 -top-1 h-2 w-2 rounded-full bg-danger shadow-[0_0_6px_rgba(224,68,68,.8)]" />
          )}
        </span>
      </Link>
    );
  }

  return (
    <div data-tour={entry.key}>
      {/* Header row: the chevron <button> must be a SIBLING of the <Link>,
          never nested inside it — a button inside an <a> is invalid HTML,
          and browsers repair that markup by splitting the anchor, which
          made clicks on the chevron sometimes hit a dangling half-anchor
          (long "loading" with no actual navigation) instead of the toggle. */}
      {/* The header carries the SAME active treatment as a standalone page —
          brand gradient, white text — whenever any child route is active. It
          used to light up only while collapsed, which meant an expanded group
          holding the current page looked no different from a group holding
          nothing: the eye had to find the small child pill to know where it
          was. Both now read as active, at the two levels they represent. */}
      <div
        className={leafClasses(childActive, false)}
        style={childActive ? activeStyle : undefined}
      >
        {/* `onNavigate` is only passed by the mobile drawer, so toggle-only
            groups keep their link behaviour on the desktop sidebar. */}
        {/* Every group header in the drawer only toggles; children navigate. */}
        {inDrawerNav ? (
          <button
            type="button"
            onClick={() => accordion.toggle(entry.key, childActive)}
            className="flex min-w-0 flex-1 items-center gap-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
          >
            <span className="flex w-[18px] shrink-0 justify-center">
              <Icon name={entry.icon} />
            </span>
            <span className="cs-sidebar-label min-w-0 flex-1 truncate text-start">
              {t(entry.labelKey)}
            </span>
          </button>
        ) : (
        <Link
          href={entry.children[0].href}
          onClick={() => {
            accordion.open(entry.key, childActive);
            onNavigate?.();
          }}
          className="flex min-w-0 flex-1 items-center gap-2.5 outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring)]"
        >
          <span className="flex w-[18px] shrink-0 justify-center">
            <Icon name={entry.icon} />
          </span>
          <span className="cs-sidebar-label min-w-0 flex-1 truncate text-start">
            {t(entry.labelKey)}
          </span>
        </Link>
        )}
        {badge !== undefined && badge > 0 && <Badge count={badge} active={childActive} />}
        <button
          type="button"
          aria-label={t(entry.labelKey)}
          aria-expanded={open}
          onClick={() => accordion.toggle(entry.key, childActive)}
          className={cn(
            "grid h-5 w-5 shrink-0 place-items-center rounded-md transition-transform duration-200",
            // On the gradient the faint grey chevron is barely visible, so
            // it inherits the row's white instead of stating its own colour.
            childActive
              ? "text-white/75 hover:text-white"
              : "text-[var(--text-faint)] hover:text-[var(--text-heading)]",
          )}
          style={{ transform: open ? "rotate(180deg)" : undefined }}
        >
          <Icon name="chevronDown" size={13} strokeWidth={2.5} />
        </button>
      </div>

      <div className="cs-subpages" data-open={open}>
        <div>
          <div className="ms-[26px] mt-0.5 flex flex-col gap-0.5 border-s border-[var(--border-default,var(--border))] ps-3 pb-1">
            {entry.children.map((c) => {
              if (c.expandsTo === "orderCountries") {
                return (
                  <OrdersCountrySub key={c.key} child={c} activeHref={activeHref} onNavigate={onNavigate} />
                );
              }
              if (c.sub) {
                return <NavSubToggler key={c.key} child={c} active={c.href === activeHref} onNavigate={onNavigate} />;
              }
              const active = c.href === activeHref;
              return (
                <Link
                  key={c.key}
                  href={c.href}
                  onClick={onNavigate}
                  className={cn(
                    "cs-side-item flex items-center justify-between gap-2 rounded-[var(--radius-sm)] px-2.5 py-[7px] text-[12.5px] font-semibold",
                    active
                      ? "bg-[var(--brand-soft)] text-[var(--brand)]"
                      : "text-[var(--text-muted)] hover:bg-[color-mix(in_srgb,var(--surface-card)_55%,transparent)] hover:text-[var(--text-heading)]",
                  )}
                >
                  <span className="cs-sidebar-label">{t(c.labelKey)}</span>
                  {c.key === "orders-failed-shipping" && <FailedShippingCount />}
                </Link>
              );
            })}
          </div>
        </div>
      </div>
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

  // Blog overview lives at /blog-admin, which every blog page starts with —
  // match it exactly so it isn't highlighted on /blog-admin/posts too.
  const exact = entry.href === "/dashboard" || entry.href === "/blog-admin";
  const active = exact ? pathname === entry.href : pathMatches(pathname, entry.href);
  return (
    <Link
      data-tour={entry.key}
      href={entry.href}
      onClick={onNavigate}
      {...(entry.external ? { target: "_blank", rel: "noopener" } : {})}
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
          {entry.external && (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden className="shrink-0 opacity-60">
              <path d="M14 3h7v7M10 14 21 3M21 14v7H3V3h7" />
            </svg>
          )}
          {badge !== undefined && badge > 0 && <Badge count={badge} active={active} />}
        </>
      )}
    </Link>
  );
}

export function Sidebar({
  permissions,
  roleKey,
  collapsed,
  onToggleCollapsed,
  badges,
  onNavigate,
  inDrawer = false,
}: {
  permissions: string[];
  /** The caller's role key — merchant gets a couple of collapsed nav entries. */
  roleKey?: string | null;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Red unread counters keyed by nav badgeKey. */
  badges: Record<string, number>;
  /** Called after any nav click (mobile drawer closes itself). */
  onNavigate?: () => void;
  inDrawer?: boolean;
}) {
  const { t } = useI18n();
  const asideRef = React.useRef<HTMLElement>(null);
  const pathname = usePathname();
  const inBlog = isBlogAdminPath(pathname);
  const sections = React.useMemo(
    () => visibleSections(permissions, roleKey, inBlog ? BLOG_NAV_SECTIONS : NAV_SECTIONS),
    [permissions, roleKey, inBlog],
  );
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
      {/* Collapsed: the scrollbar takes ~11px off ONE side, which pushed the
          whole icon rail off the sidebar's axis (icons no longer lined up with
          the logo or the contact button). `stable both-edges` reserves the
          gutter symmetrically so the rail stays centred, scrolling or not. */}
      <nav
        className={cn(
          "cs-scroll-thin min-h-0 flex-1 overflow-y-auto overflow-x-hidden px-3 pb-2",
          isCollapsed && "px-1 [scrollbar-gutter:stable_both-edges]",
        )}
      >
        {/* One provider per sidebar instance (desktop + mobile drawer keep
            their own accordion state — they are never visible at once). */}
        <NavAccordionProvider>
        {/* Section titles ("Platform", "Store", …) removed by request — every
            entry sits in ONE flat column so the gap between "Products" and
            "Users" is the same as between any two togglers. The collapsed rail
            keeps a thin per-section divider so the groups still read apart. */}
        <div className="flex flex-col gap-0.5">
          {sections.map((s) => (
            <React.Fragment key={s.key}>
              {isCollapsed && (
                <div className="mx-auto my-3 h-px w-6 bg-[var(--border-default,var(--border))]" />
              )}
              {s.entries.map((e) => (
                <Entry key={e.key} entry={e} collapsed={isCollapsed} badges={badges} onNavigate={onNavigate} />
              ))}
            </React.Fragment>
          ))}
        </div>
        </NavAccordionProvider>
      </nav>

      {/* Bottom: permanent contact widget (Logout now lives only in the navbar
          user menu; Settings / Performance logs moved into the nav sections). */}
      <div className={cn("border-t border-[var(--border-subtle)] px-3 py-3", isCollapsed && "px-2")}>
        <ContactWidget collapsed={isCollapsed} />
      </div>
    </aside>
  );
}
