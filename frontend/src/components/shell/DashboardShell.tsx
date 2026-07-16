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
import { FloatingBackground } from "./FloatingBackground";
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
  // "Loading…" until the auth check resolves on the client).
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

  if (!ready) {
    return (
      <div className="grid min-h-dvh place-items-center text-[var(--text-muted)]">Loading…</div>
    );
  }

  const permissions = user?.permissions ?? [];

  return (
    <DashboardUserContext.Provider value={user}>
      <div className="flex h-dvh overflow-hidden bg-[var(--surface-page)]">
        <FloatingBackground />

        {/* Desktop sidebar */}
        <div className="relative z-10 hidden lg:block">
          <Sidebar
            permissions={permissions}
            collapsed={collapsed}
            onToggleCollapsed={toggleCollapsed}
            badges={DEMO_BADGES}
            onLogout={() => void onLogout()}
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
          <div className="relative h-full shadow-2xl">
            <Sidebar
              permissions={permissions}
              collapsed={false}
              onToggleCollapsed={() => undefined}
              badges={DEMO_BADGES}
              onLogout={() => void onLogout()}
              onNavigate={() => setDrawerOpen(false)}
              inDrawer
            />
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              aria-label={t("shell.closeMenu")}
              className="absolute -end-11 top-4 grid h-9 w-9 place-items-center rounded-xl bg-[var(--surface-card)] text-[var(--text-muted)] shadow-lg"
            >
              <Icon name="x" size={16} strokeWidth={2.25} />
            </button>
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
          <main className="cs-scroll-thin min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-7 sm:py-6">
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
