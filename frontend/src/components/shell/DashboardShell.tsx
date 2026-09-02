"use client";

import * as React from "react";
import { cn } from "@/lib/cn";
import { LocaleProvider, useI18n } from "@/lib/i18n";
import { me, logout, type AuthUser } from "@/lib/api/auth";
import { authStore } from "@/lib/auth-store";
import { useAppRouter } from "@/components/navigation/NavigationLoader";
import { Sidebar } from "./Sidebar";
import { Navbar } from "./Navbar";
import { NotificationsPanel, useNotifications } from "./NotificationsPanel";
import { DashboardSkeleton } from "./DashboardSkeleton";
import { Icon } from "./icons";

/* ── Session context: one me() call for the whole dashboard ─────────── */
const DashboardUserContext = React.createContext<AuthUser | null>(null);

/** Current signed-in user (guarded — the shell redirects before null leaks). */
export function useDashboardUser(): AuthUser | null {
  return React.useContext(DashboardUserContext);
}

const SIDEBAR_KEY = "cs-sidebar-collapsed";

/** TODO(realtime): wire to live unread counters (orders/products/customers). */
const DEMO_BADGES: Record<string, number> = { orders: 12, products: 3, customers: 5 };

function ShellInner({ children }: { children: React.ReactNode }) {
  const router = useAppRouter();
  const { t } = useI18n();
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
  const [notifOpen, setNotifOpen] = React.useState(false);
  const notifications = useNotifications();

  // Auth guard — single me() for every dashboard page.
  React.useEffect(() => {
    if (!authStore.isAuthenticated) {
      router.replace("/login");
      return;
    }
    me()
      .then((u) => {
        setUser(u);
        setReady(true);
      })
      .catch(() => router.replace("/login"));
  }, [router]);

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
  if (!ready) return <DashboardSkeleton />;

  const permissions = user?.permissions ?? [];

  return (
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
            badges={DEMO_BADGES}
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
        <div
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
              badges={DEMO_BADGES}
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
            {children}
          </main>
        </div>

        <NotificationsPanel
          open={notifOpen}
          onClose={() => setNotifOpen(false)}
          notifications={notifications}
        />
      </div>
    </DashboardUserContext.Provider>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <LocaleProvider>
      <ShellInner>{children}</ShellInner>
    </LocaleProvider>
  );
}
