"use client";

import * as React from "react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { onNavigationCommit } from "@/lib/perf";

/*
  NavigationLoader — global page-transition overlay for the App Router.

  Next.js App Router has no `router.events`, so navigation is detected from
  three start signals and one end signal:

  Start:
    1. Capture-phase click on any internal <a> (covers every <Link>), after
       filtering out clicks that do NOT cause an SPA navigation (new tab,
       modifier keys, downloads, external URLs, hash jumps, same-URL clicks).
    2. `popstate` — browser back / forward arrows.
    3. `useAppRouter()` — wrapped `push` / `replace` for programmatic redirects.

  End:
    `usePathname` + `useSearchParams` change (the documented replacement for
    router events) — fires once the destination page has actually rendered.
    An 8s failsafe guarantees the overlay can never get stuck.

  While pending, scrolling is frozen (overflow hidden + scrollbar-width
  compensation so the layout doesn't shift) and the overlay swallows all
  pointer input. The overlay only fades in after 150ms, so instant
  (prefetched) navigations never flash it.
*/

// Visual fade-in delay (anti-flash) is 150ms, defined on `.cs-nav-overlay`
// in globals.css.
const FAILSAFE_MS = 8000; // hard auto-hide if a navigation never commits

type NavigationLoaderContextValue = {
  /** Show the loader (no-op if the target URL equals the current one). */
  begin: (href?: string) => void;
  /** Hide the loader immediately. */
  end: () => void;
};

const NavigationLoaderContext =
  React.createContext<NavigationLoaderContextValue | null>(null);

export function useNavigationLoader(): NavigationLoaderContextValue {
  const ctx = React.useContext(NavigationLoaderContext);
  if (!ctx) {
    throw new Error(
      "useNavigationLoader must be used inside <NavigationLoaderProvider>",
    );
  }
  return ctx;
}

/**
 * Drop-in replacement for `useRouter()` that shows the navigation loader on
 * `push` / `replace`. Use this for programmatic redirects (e.g. after login).
 * `back` / `forward` need no wrapping — they fire `popstate`, which the
 * provider already listens to.
 */
export function useAppRouter(): ReturnType<typeof useRouter> {
  const router = useRouter();
  const { begin } = useNavigationLoader();

  return React.useMemo(
    () => ({
      ...router,
      push: (href, options) => {
        begin(href);
        router.push(href, options);
      },
      replace: (href, options) => {
        begin(href);
        router.replace(href, options);
      },
    }),
    [router, begin],
  );
}

/** Current path+search (hash excluded — hash jumps are not page navigations). */
function currentUrlKey(): string {
  return window.location.pathname + window.location.search;
}

/** Resolve an href and return its path+search key, or null if not navigable. */
function hrefUrlKey(href: string): string | null {
  try {
    const url = new URL(href, window.location.href);
    if (url.origin !== window.location.origin) return null; // external
    return url.pathname + url.search;
  } catch {
    return null;
  }
}

export function NavigationLoaderProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [pending, setPending] = React.useState(false);
  const failsafeRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  // Last committed URL — lets popstate distinguish real traversal from
  // hash-only history entries.
  const committedUrlRef = React.useRef<string | null>(null);
  // When the in-flight navigation started — SPA nav duration for perf logs.
  const startedAtRef = React.useRef<number | null>(null);

  const end = React.useCallback(() => {
    if (failsafeRef.current) {
      clearTimeout(failsafeRef.current);
      failsafeRef.current = null;
    }
    setPending(false);
  }, []);

  const begin = React.useCallback(
    (href?: string) => {
      // Navigating to the exact page we're on renders nothing new — the
      // pathname watcher would never fire and the overlay would hang.
      if (href !== undefined) {
        const target = hrefUrlKey(href);
        if (target === null || target === currentUrlKey()) return;
      }
      if (failsafeRef.current) clearTimeout(failsafeRef.current);
      failsafeRef.current = setTimeout(end, FAILSAFE_MS);
      if (startedAtRef.current === null) startedAtRef.current = performance.now();
      setPending(true);
    },
    [end],
  );

  // Hydration reached — the page is interactive, hide the boot splash that
  // covered this full document load (refresh / first visit). Hidden via a
  // class on <html> (like the theme script), NEVER by removing the node —
  // it's React-managed DOM and manual removal corrupts React's bookkeeping.
  React.useEffect(() => {
    document.documentElement.classList.add("cs-booted");
  }, []);

  // Start signal 1 — any internal link click (covers every <Link> and <a>).
  React.useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0) return; // left click only
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // new tab/window
      const anchor = (e.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return; // opens elsewhere
      if (anchor.hasAttribute("download")) return; // file download
      begin(anchor.href); // begin() drops external / same-URL / hash-only hrefs
    };
    document.addEventListener("click", onClick, { capture: true });
    return () =>
      document.removeEventListener("click", onClick, { capture: true });
  }, [begin]);

  // Start signal 2 — browser back / forward. By the time popstate fires the
  // URL has already changed, so compare against the last committed URL.
  React.useEffect(() => {
    const onPopState = () => {
      const from = committedUrlRef.current;
      if (from !== null && from === currentUrlKey()) return; // hash-only move
      begin();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [begin]);

  // Freeze scrolling while pending — without the layout shift the vanishing
  // scrollbar would otherwise cause.
  React.useEffect(() => {
    if (!pending) return;
    const root = document.documentElement;
    const scrollbar = window.innerWidth - root.clientWidth;
    const prevOverflow = root.style.overflow;
    const prevPadding = document.body.style.paddingRight;
    root.style.overflow = "hidden";
    if (scrollbar > 0) document.body.style.paddingRight = `${scrollbar}px`;
    return () => {
      root.style.overflow = prevOverflow;
      document.body.style.paddingRight = prevPadding;
    };
  }, [pending]);

  const ctx = React.useMemo(() => ({ begin, end }), [begin, end]);

  return (
    <NavigationLoaderContext.Provider value={ctx}>
      {children}
      {/* useSearchParams requires a Suspense boundary */}
      <React.Suspense fallback={null}>
        <NavigationCommitWatcher
          onCommit={(url) => {
            committedUrlRef.current = url;
            // Perf telemetry: measured SPA navigation, or route bookkeeping
            // only (ms=null) when this commit is the initial hydration.
            const started = startedAtRef.current;
            startedAtRef.current = null;
            onNavigationCommit(url, started !== null ? performance.now() - started : null);
            end();
          }}
        />
      </React.Suspense>
      {pending && <NavigationOverlay />}
    </NavigationLoaderContext.Provider>
  );
}

/** End signal — fires when the destination page has actually rendered. */
function NavigationCommitWatcher({
  onCommit,
}: {
  onCommit: (url: string) => void;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const search = searchParams.toString();

  React.useEffect(() => {
    onCommit(search ? `${pathname}?${search}` : pathname);
    // onCommit is stable for the provider's lifetime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, search]);

  return null;
}

function NavigationOverlay() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="cs-nav-overlay fixed inset-0 z-[100] flex touch-none items-center justify-center bg-black/40"
    >
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-[var(--surface)]/85 shadow-lg backdrop-blur-sm">
        <svg
          className="h-9 w-9 animate-spin text-primary-500 motion-reduce:animate-[spin_2.5s_linear_infinite] dark:text-primary-400"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle
            className="opacity-20"
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            strokeWidth="3"
          />
          <path
            d="M12 2a10 10 0 0 1 10 10"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
          />
        </svg>
      </div>
      <span className="sr-only">Loading page…</span>
    </div>
  );
}
