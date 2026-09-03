"use client";

import * as React from "react";
import { authStore } from "@/lib/auth-store";
import {
  dismissSectionBadge,
  fetchSectionBadges,
  type SectionBadge,
  type SignalSection,
} from "@/lib/api/signals";

/**
 * The section "new arrivals" counters, shared by the sidebar and every list
 * page that shows one.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * WHY THIS IS ONE CONTEXT AND NOT A HOOK EACH PAGE CALLS
 * ─────────────────────────────────────────────────────────────────────────────
 * The same number is drawn in two places at once — the sidebar toggler and the
 * page heading — and dismissing it in one MUST clear it in the other in the
 * same frame. Two independent hooks would each hold their own copy, so the
 * pill would vanish from the header while the sidebar kept its 3 until the next
 * poll. That is the "did it work?" bug, and it is designed out here rather than
 * papered over with a shorter interval.
 *
 * It also means ONE request per dashboard, not one per component that happens
 * to render a badge.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * HOW IT STAYS FRESH — three triggers, no polling loop worth the name
 * ─────────────────────────────────────────────────────────────────────────────
 *   mount            once, with the shell.
 *   tab focus        the case that actually matters. Somebody comes back to a
 *                    dashboard left open since yesterday; the counter must not
 *                    still say what it said then.
 *   slow interval    90s, and ONLY while the tab is visible. A background tab
 *                    polling every 30s across a few hundred staff is real load
 *                    for a number nobody is looking at — `document.hidden`
 *                    gates it, and the focus handler covers the return.
 *
 * There is deliberately NO push here even though the notification SSE stream
 * exists: orders do not emit notifications (writing one row per order into a
 * human-readable inbox is exactly what the badge design avoids), so a
 * stream-driven refresh would keep two of the three counters live and quietly
 * leave the third on a timer. One rule for all three is easier to trust than
 * two rules that mostly agree.
 */

interface SectionBadgesValue {
  /** Section → count. Missing key = this viewer has no counter there. */
  counts: Partial<Record<SignalSection, SectionBadge>>;
  /** True until the first fetch settles — badges render nothing before then. */
  loading: boolean;
  dismiss: (section: SignalSection) => void;
  refresh: () => void;
}

const Ctx = React.createContext<SectionBadgesValue>({
  counts: {},
  loading: true,
  dismiss: () => undefined,
  refresh: () => undefined,
});

/** Read the counters. Safe outside the provider — returns an empty map. */
export function useSectionBadges(): SectionBadgesValue {
  return React.useContext(Ctx);
}

/** One section's counter, or null when the viewer has none there. */
export function useSectionBadge(section: SignalSection): SectionBadge | null {
  const { counts } = useSectionBadges();
  return counts[section] ?? null;
}

const POLL_MS = 90_000;

export function SectionBadgesProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [counts, setCounts] = React.useState<
    Partial<Record<SignalSection, SectionBadge>>
  >({});
  /**
   * Lazy init, so a signed-out visitor never sits in a "loading" state that
   * nothing will ever resolve. `refresh` below performs NO synchronous state
   * write for the same reason: everything it sets happens after an await, so
   * mounting this provider cannot cascade a render.
   */
  const [loading, setLoading] = React.useState(
    () => typeof window !== "undefined" && authStore.isAuthenticated,
  );

  // A ref, not state: it is read by the long-lived interval/focus closures
  // below, which are created once and would otherwise capture a stale value.
  const inFlight = React.useRef(false);
  /** A read was asked for while one was running; run it again when this ends. */
  const queued = React.useRef(false);

  /**
   * THE STALE-RESPONSE GUARD. This is a bug fix, not a precaution.
   * ───────────────────────────────────────────────────────────────────────────
   * Observed in the browser: click the pill, the badge clears everywhere — and
   * ~1s later the old number comes back in both places, while the database says
   * the dismiss landed correctly.
   *
   * The sequence:
   *
   *   t0  a refresh is already in flight (the tab just regained focus — which
   *       is EXACTLY when somebody clicks, because they just came back to it)
   *   t1  click → optimistic zero
   *   t2  the dismiss commits
   *   t3  the t0 response arrives carrying the PRE-dismiss count and overwrites
   *       the zero
   *
   * `inFlight` does not help: it serialises requests, and the problem is not two
   * requests, it is one ANSWER that was already obsolete when it was asked for.
   * A shorter poll interval does not help either — it makes the window smaller
   * and the bug rarer, which is worse than leaving it alone.
   *
   * So every dismiss bumps a generation, and a response tagged with an older
   * generation is DROPPED. The optimistic state is newer than any answer to a
   * question asked before the click, so keeping it is not a guess — it is the
   * more recent truth. The next poll re-confirms it from the server anyway.
   */
  const generation = React.useRef(0);

  const refresh = React.useCallback(async () => {
    // This provider wraps the auth guard (it has to — the page tree and the
    // sidebar both read it), so it also mounts on the frame where the shell is
    // about to redirect a signed-out visitor. Asking for counters with no token
    // is one guaranteed 401 per bounce off the dashboard.
    if (!authStore.isAuthenticated) return;

    // ONE request at a time. Without that, a focus event landing on top of an
    // interval tick fires two identical queries and the later response — which
    // is not necessarily the newer one — wins.
    //
    // COALESCED, not dropped. A plain `return` here loses the recovery read a
    // failed dismiss schedules: it would be swallowed by whatever poll happened
    // to be in flight, whose own answer is then discarded as stale by the
    // generation check below, and the badge would sit on a wrong value until
    // the next 90s tick. Marking it instead means "run once more when this one
    // finishes", which is what every caller actually meant.
    if (inFlight.current) {
      queued.current = true;
      return;
    }
    inFlight.current = true;
    try {
      // A LOOP, not recursion. Draining the queued flag here keeps the whole
      // in-flight protocol inside one function and one `finally`; calling
      // `refresh` from its own tail would need a ref, which React may not have
      // written during render.
      do {
        queued.current = false;
        const asked = generation.current;
        try {
          const list = await fetchSectionBadges();
          // A dismiss happened while this was in flight — see the `generation`
          // docblock. This answer predates the click; dropping it is what keeps
          // the cleared badge cleared.
          if (generation.current === asked) {
            const next: Partial<Record<SignalSection, SectionBadge>> = {};
            for (const b of list) next[b.section] = b;
            setCounts(next);
          }
        } catch {
          // A failed counter must never surface as an error. There is nothing
          // the user can do about it, nothing worth interrupting them for, and
          // the badge simply keeps its last value until the next tick — the
          // same posture the notification bell takes for its own count.
          //
          // `break`, not `continue`: retrying immediately inside this loop
          // against an API that just failed is a hot loop, not resilience.
          break;
        }
      } while (queued.current);
    } finally {
      inFlight.current = false;
      queued.current = false;
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    // The first read is wrapped in an inner async function rather than called
    // straight — same shape as `useNotifications`' initial count fetch, and for
    // the same two reasons: every state write inside `refresh` happens after an
    // await (so nothing cascades a render), and writing it this way is what
    // makes that legible to `react-hooks/set-state-in-effect` instead of
    // tripping a false positive on the `finally` block.
    const run = async () => {
      await refresh();
    };
    void run();

    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, POLL_MS);

    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [refresh]);

  const dismiss = React.useCallback(
    (section: SignalSection) => {
      // OPTIMISTIC, and it has to be. "I saw it" is the one interaction here
      // whose whole value is that the badge goes away the instant it is
      // clicked; waiting on a round trip to hide it makes the click feel
      // broken on a slow connection, which is when people click it twice.
      //
      // Zeroed rather than deleted: the KEY is what says "this viewer has a
      // counter here". Removing it would make the section look forbidden and
      // the badge could never come back without a full refetch.
      //
      // Bumped BEFORE the optimistic write, so a response already on the wire
      // is invalidated by the click itself rather than by the moment the
      // mutation happens to commit.
      generation.current += 1;
      setCounts((prev) => {
        const cur = prev[section];
        if (!cur) return prev;
        return { ...prev, [section]: { ...cur, count: 0, capped: false } };
      });
      void dismissSectionBadge(section)
        .then((okay) => {
          // The server refused — the UI drew a badge this viewer may not act
          // on. Re-read rather than guess, so the display matches the truth.
          if (!okay) void refresh();
        })
        .catch(() => {
          // The dismiss never landed. Put the real number back rather than
          // leaving a cleared badge that will reappear on the next poll and
          // look like a bug.
          void refresh();
        });
    },
    [refresh],
  );

  const value = React.useMemo<SectionBadgesValue>(
    () => ({ counts, loading, dismiss, refresh: () => void refresh() }),
    [counts, loading, dismiss, refresh],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
