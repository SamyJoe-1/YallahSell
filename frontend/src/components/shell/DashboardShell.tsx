"use client";

import { SubscriptionBanner } from "@/components/shell/SubscriptionBanner";
import { restoreParkedQuery } from "./QueryParkScript";
import * as React from "react";
import { cn } from "@/lib/cn";
import { LocaleProvider, useI18n } from "@/lib/i18n";
import { me, logout, needsProfileCompletion, type AuthUser } from "@/lib/api/auth";
import { authStore } from "@/lib/auth-store";
import { pendingLightfunnelsGrant } from "@/lib/lightfunnelsGrant";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Sidebar } from "./Sidebar";
import { Navbar } from "./Navbar";
import { NotificationsPanel, useNotifications } from "./NotificationsPanel";
import { SectionBadgesProvider, useSectionBadges } from "./SectionBadges";
import { DashboardSkeleton } from "./DashboardSkeleton";
import { ErrorState } from "@/components/feedback/ErrorState";
import { GraphQLError } from "@/lib/graphql";
import { Icon } from "./icons";
import { FestiveSnow } from "@/components/festive/FestiveSnow";
import { YearPopup } from "@/components/year-popup/YearPopup";
import { markYearPopupSeen } from "@/components/year-popup/gate";
import { FESTIVE } from "@/lib/festive";
import dynamic from "next/dynamic";
import { shouldShowWelcome } from "@/components/onboarding/welcomeGate";

// Lazy: the scene + CSS ship only to the merchant who actually gets it.
const WelcomeModal = dynamic(
  () => import("@/components/onboarding/WelcomeModal").then((m) => m.WelcomeModal),
  { ssr: false },
);
const GuidedTour = dynamic(
  () => import("@/components/onboarding/GuidedTour").then((m) => m.GuidedTour),
  { ssr: false },
);

/* ── Session context: one me() call for the whole dashboard ─────────── */
const DashboardUserContext = React.createContext<AuthUser | null>(null);
const DashboardUserRefreshContext = React.createContext<() => void>(() => {});

/** Current signed-in user (guarded — the shell redirects before null leaks). */
export function useDashboardUser(): AuthUser | null {
  return React.useContext(DashboardUserContext);
}

/** Re-fetches me() and updates the navbar/shell user state. Call after profile save. */
export function useRefreshDashboardUser(): () => void {
  return React.useContext(DashboardUserRefreshContext);
}

const SIDEBAR_KEY = "cs-sidebar-collapsed";

/** Soft redirect not committed by then ⇒ hard navigation. */
const REDIRECT_FALLBACK_MS = 4_000;
/** No outcome at all by then ⇒ error state with retry instead of a skeleton. */
const GUARD_WATCHDOG_MS = 45_000;
/** Error codes that mean the session itself is gone (not a transient failure). */
const SESSION_DEAD_CODES = new Set([
  "UNAUTHENTICATED",
  "TOKEN_EXPIRED",
  "SESSION_INVALID",
  "ACCOUNT_DISABLED",
]);

/**
 * Sidebar counters, from the live section-signal API.
 *
 * Replaces a hardcoded `{ orders: 12, products: 3, customers: 5 }` that had
 * been sitting here since the shell was built. The numbers are per-section
 * "arrived from outside the staff in the last 48h, and you have not
 * acknowledged it" — see components/shell/SectionBadges.tsx.
 *
 * `counts` is keyed by SECTION and the sidebar asks by `badgeKey`, which is the
 * same vocabulary; a section this viewer has no audience grant for is ABSENT
 * (not zero), so the entry simply renders without a number.
 */
function useSidebarBadges(): Record<string, number> {
  const { counts } = useSectionBadges();
  return React.useMemo(() => {
    const out: Record<string, number> = {};
    for (const [section, badge] of Object.entries(counts)) {
      if (badge && badge.count > 0) out[section] = badge.count;
    }
    return out;
  }, [counts]);
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const router = useAppRouter();
  const { t, locale } = useI18n();
  const [user, setUser] = React.useState<AuthUser | null>(null);
  const [ready, setReady] = React.useState(false);
  // Lazy init (client-only value never reaches SSR output — the shell renders
  // the skeleton until the auth check resolves on the client).
  const [collapsed, setCollapsed] = React.useState(() => {
    try {
      return typeof window !== "undefined" && localStorage.getItem(SIDEBAR_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [drawerOpen, setDrawerOpen] = React.useState(false);
  // Escape closes the mobile drawer, like every other overlay in the shell.
  React.useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);
  const [notifOpen, setNotifOpen] = React.useState(false);
  // First-run welcome: decided once per mount from the me() result already in
  // memory + localStorage. No request. See onboarding/welcomeGate.ts.
  const [welcomeOpen, setWelcomeOpen] = React.useState(false);
  const [tourOpen, setTourOpen] = React.useState(false);
  const [yearPopup, setYearPopup] = React.useState(false);
  const notifications = useNotifications();
  const badges = useSidebarBadges();

  const fetchUser = React.useCallback(() => {
    me().then(setUser).catch(() => {});
  }, []);

  // Auth guard — single me() for every dashboard page.
  //
  // The skeleton has to END, always. It used to be able to sit there forever
  // with a clean network tab and console: the guard's only exits were
  // `router.replace(...)`, and a soft navigation Next drops (fired during
  // hydration, or superseded by another) left the shell waiting for a page
  // that never came. Now every exit is either a rendered state or a redirect
  // backed by a hard-navigation fallback, plus one overall watchdog.
  const [failed, setFailed] = React.useState(false);
  const [attempt, setAttempt] = React.useState(0);
  const routerRef = React.useRef(router);
  React.useEffect(() => {
    routerRef.current = router;
  }, [router]);

  React.useEffect(() => {
    let done = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const go = (href: string): void => {
      done = true;
      routerRef.current.replace(href);
      timers.push(
        setTimeout(() => {
          if (window.location.pathname !== href) window.location.replace(href);
        }, REDIRECT_FALLBACK_MS),
      );
    };
    // Last line of defence: me() is already capped at 20s (+ one refresh),
    // so anything still pending after this is a stall, not a slow request.
    timers.push(
      setTimeout(() => {
        if (!done) setFailed(true);
      }, GUARD_WATCHDOG_MS),
    );

    if (!authStore.isAuthenticated) {
      go("/login");
    } else {
      me()
        .then((u) => {
          if (done) return;
          // Missing phone/country (Google sign-in) → forced form, no dashboard.
          if (needsProfileCompletion(u)) {
            go("/complete-profile");
            return;
          }
          // A Lightfunnels install is waiting for its setup screen (136): the OAuth redirect
          // arrived before this person was logged in, and login keeps no return URL.
          if (
            pendingLightfunnelsGrant() &&
            window.location.pathname !== "/lightfunnels/setup"
          ) {
            go("/lightfunnels/setup");
            return;
          }
          done = true;
          setUser(u);
          setReady(true);
          if (shouldShowWelcome(u)) {
            setWelcomeOpen(true);
            // One pop-up at a time: the campaign waits its 3 hours.
            markYearPopupSeen();
          } else if (
            // Merchants on any page; staff only on the dashboard home, so it
            // never lands on an agent opening an order.
            u.roleKey === "merchant" ||
            window.location.pathname === "/dashboard/get-started"
          ) {
            setYearPopup(true);
          }
        })
        .catch((e: unknown) => {
          if (done) return;
          // Only a definitive verdict on the SESSION destroys it. A backend
          // restart or flaky connection used to clear the tokens here and log
          // the user out with a perfectly valid session; now it shows a retry.
          const code = e instanceof GraphQLError ? e.code : null;
          if (code && SESSION_DEAD_CODES.has(code)) {
            // Clear before leaving, or /login's own check (see
            // useRedirectIfAuthenticated) bounces straight back here.
            authStore.clear();
            go("/login");
            return;
          }
          done = true;
          setFailed(true);
        });
    }
    return () => {
      done = true;
      timers.forEach(clearTimeout);
    };
  }, [attempt]);

  // Keep --cs-shell-inset in sync with the real width the desktop sidebar
  // occupies right now: 0 below lg (sidebar is an off-canvas drawer), otherwise
  // the collapsed or expanded rail width. Portalled overlays (Modal) read this
  // so they center in the space beside the sidebar instead of under it.
  React.useEffect(() => {
    const root = document.documentElement;
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = (): void => {
      root.style.setProperty(
        "--cs-shell-inset",
        mq.matches
          ? `var(${collapsed ? "--sidebar-w-collapsed" : "--sidebar-w"})`
          : "0px",
      );
    };
    apply();
    mq.addEventListener("change", apply);
    return () => {
      mq.removeEventListener("change", apply);
      root.style.removeProperty("--cs-shell-inset");
    };
  }, [collapsed]);

  const toggleCollapsed = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem(SIDEBAR_KEY, c ? "0" : "1");
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  const onLogout = async () => {
    await logout();
    router.replace("/login");
  };

  // The auth round-trip is the only thing between here and a fully-drawn
  // dashboard, and the layout is already known — so we draw the layout. See
  // DashboardSkeleton for why this is a skeleton and not a spinner.
  if (failed && !ready) {
    return (
      <ErrorState
        code={500}
        reset={() => {
          setFailed(false);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  if (!ready) return <DashboardSkeleton />;

  const permissions = user?.permissions ?? [];

  return (
    <DashboardUserRefreshContext.Provider value={fetchUser}>
    <DashboardUserContext.Provider value={user}>
      {/* `cs-shell-*` markers exist for ONE reason: the print stylesheet. The
          shell is a fixed-height flex column wrapping a scroll container, and a
          scroll container prints only the slice that happens to be visible.
          Print CSS has to unwind that, and it needs a stable hook to do it. */}
      <div className="cs-shell-root flex h-dvh overflow-hidden bg-[var(--surface-page)]">
        {/* Desktop sidebar — above the navbar (z-60) so the edge-floating
            collapse toggler overhang is never clipped. */}
        <div className="relative z-[61] hidden lg:block">
          <Sidebar
            permissions={permissions}
            roleKey={user?.roleKey}
            collapsed={collapsed}
            onToggleCollapsed={toggleCollapsed}
            badges={badges}
          />
        </div>

        {/* Mobile drawer (same sidebar in an offcanvas) */}
        <div
          aria-hidden
          onClick={() => setDrawerOpen(false)}
          className={cn(
            "fixed inset-0 z-[80] bg-[var(--scrim)] transition-opacity duration-300 lg:hidden",
            drawerOpen ? "opacity-100" : "pointer-events-none opacity-0",
          )}
        />
        {/* `inert` while closed: the off-screen copy of the sidebar must not sit
            in the Tab order (keyboard users would walk ~50 invisible links). */}
        <div
          inert={!drawerOpen}
          className={cn(
            "fixed inset-y-0 start-0 z-[81] transition-transform duration-300 ease-[var(--ease-out)] lg:hidden",
            drawerOpen ? "translate-x-0" : "ltr:-translate-x-full rtl:translate-x-full",
          )}
        >
          {/* No external close button — tapping the scrim or any nav link
              closes the drawer (a floating X used to peek out at the screen
              edge while the drawer was closed). */}
          <div className="h-full shadow-2xl">
            <Sidebar
              permissions={permissions}
              roleKey={user?.roleKey}
              collapsed={false}
              onToggleCollapsed={() => undefined}
              badges={badges}
              onNavigate={() => setDrawerOpen(false)}
              inDrawer
            />
          </div>
        </div>

        {/* Main column */}
        <div className="relative z-10 flex min-w-0 flex-1 flex-col">
          <Navbar
            user={user}
            unreadCount={notifications.unread}
            onOpenNotifications={() => setNotifOpen(true)}
            onOpenDrawer={() => setDrawerOpen(true)}
            onLogout={() => void onLogout()}
          />
          <main className="cs-shell-main cs-scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-7 sm:py-6">
            <SubscriptionBanner roleKey={user?.roleKey} />
            {children}
          </main>
        </div>

        <NotificationsPanel
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          notifications={notifications}
        />
        {welcomeOpen && user && (
          <WelcomeModal
            user={user}
            onDone={() => setWelcomeOpen(false)}
            onStartTour={() => setTourOpen(true)}
          />
        )}
        {tourOpen && <GuidedTour onDone={() => setTourOpen(false)} />}
        {FESTIVE && <FestiveSnow className="z-[55]" entrance />}
        {FESTIVE && yearPopup && <YearPopup locale={locale} newTab />}
      </div>
    </DashboardUserContext.Provider>
    </DashboardUserRefreshContext.Provider>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  // Put back the query parked by QueryParkScript before Next booted. Deferred
  // one task: Next hooks history.replaceState in its own root effect, which
  // runs AFTER this component's effects — restoring earlier would change the
  // address bar without Next (and useSearchParams) ever noticing.
  React.useEffect(() => {
    const t = window.setTimeout(restoreParkedQuery, 0);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <LocaleProvider>
      {/* OUTSIDE ShellInner, not inside it: the same counters are drawn by the
          sidebar AND by each list page's heading, and both must read one shared
          value so a dismiss in either place clears both in the same frame. A
          provider nested deeper than the page tree could not do that. */}
      <SectionBadgesProvider>
        <ShellInner>{children}</ShellInner>
      </SectionBadgesProvider>
    </LocaleProvider>
  );
}
