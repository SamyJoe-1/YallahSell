/**
 * 090 — the store's base path, decided by HOW it was reached.
 *
 *   catalog host   /s/<slug>/p/x       param `<slug>`   base `/s/<slug>`
 *   store host     /p/x  (rewritten    param `~<slug>`  base ''
 *                  by src/proxy.ts to /s/~<slug>/p/x)
 *
 * The mark lives in the route param so both variants stay statically
 * cacheable (two cache entries) instead of every store page reading the Host
 * header and going dynamic.
 */
export const STORE_HOST_MARK = "~";

export function storeRoute(param: string): { slug: string; base: string } {
  const raw = decodeURIComponent(param);
  if (raw.startsWith(STORE_HOST_MARK)) {
    return { slug: raw.slice(STORE_HOST_MARK.length), base: "" };
  }
  return { slug: raw, base: `/s/${raw}` };
}

/**
 * A link saved in the store layout (`/s/<slug>/…`, see `assertLayout`) mapped
 * onto the current base. External https links pass through untouched.
 */
export function storeLink(href: string | null | undefined, slug: string, base: string): string {
  const h = href ?? "";
  const own = `/s/${slug}`;
  if (h === own || h.startsWith(`${own}/`) || h.startsWith(`${own}?`)) {
    return base + h.slice(own.length) || "/";
  }
  return h;
}
