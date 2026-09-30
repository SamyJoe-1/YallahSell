/**
 * Keeps filtered dashboard URLs out of Next's client page cache.
 *
 * Dashboard pages are prerendered, and Next 16 keys the client cache for a
 * prerendered route by path only. When a page is opened from the server with a
 * query (refresh, new tab, shared link: `/orders?merchantId=24`), Next seeds
 * that single `/orders` entry with the FILTERED URL. Every later navigation to
 * the route — Clear filters, another filter, the sidebar link — then got the
 * filtered URL written back, and the filter could not be removed.
 *
 * This inline script runs before Next boots: it parks the query and hands Next
 * the clean path, so the cache entry is always the clean one.
 * `DashboardShell` puts the query back on mount (history.replaceState, which Next
 * syncs into useSearchParams). No extra server request; nothing becomes dynamic.
 */
const PARK = `(function(){try{var q=location.search;if(q&&q.length>1){window.__csParkedQuery=q;history.replaceState(history.state,"",location.pathname+location.hash);}}catch(e){}})();`;

export function QueryParkScript(): React.ReactElement {
  return <script dangerouslySetInnerHTML={{ __html: PARK }} />;
}

/** Called once by DashboardShell on mount. */
export function restoreParkedQuery(): void {
  const w = window as unknown as { __csParkedQuery?: string };
  const q = w.__csParkedQuery;
  if (!q) return;
  delete w.__csParkedQuery;
  window.history.replaceState(null, "", window.location.pathname + q + window.location.hash);
}
