/**
 * Public-origin helpers.
 *
 * The exports carry a product/user/country thumbnail as an `=IMAGE("<url>")`
 * formula and a product's public storefront link. Both must be absolute URLs
 * that the RECIPIENT can reach — Google Sheets fetches the image from its own
 * servers, and a person clicks the product link in their browser — so these
 * resolve against PUBLIC origins, never an internal container address.
 *
 * Read straight from the environment (like `admin.crud.service.ts` and
 * `order-sheet.service.ts` already do) rather than threaded through
 * `ConfigService`, so a resolver can call them without a constructor dependency
 * that ripples into every test module.
 */

/**
 * Public origin that serves uploaded media (`/uploads/...`) to the outside
 * world. In production nginx proxies `/uploads` on the app domain straight to
 * the API, so the app's own public origin is the right base. `PUBLIC_MEDIA_URL`
 * overrides it (e.g. a dedicated CDN host).
 */
export const PUBLIC_MEDIA_URL = (
  process.env.PUBLIC_MEDIA_URL ??
  (process.env.FRONTEND_ORIGIN ?? '').split(',')[0] ??
  `http://localhost:${process.env.PORT ?? '4000'}`
)
  .trim()
  .replace(/\/+$/, '');

/**
 * Storefront (catalog) origin — the base for public product links. Reuses
 * `PRODUCTS_ORIGIN` (already defined for CORS in `configuration.ts`), taking the
 * first entry when it is a comma-separated list.
 */
export const PUBLIC_CATALOG_URL = (
  (process.env.PRODUCTS_ORIGIN ?? 'http://localhost:3001').split(',')[0] ?? ''
)
  .trim()
  .replace(/\/+$/, '');

/**
 * Make a stored media reference absolute and publicly fetchable.
 *
 * Uploads are persisted as root-relative paths (`/uploads/products/x.jpg`, see
 * `MediaResolver`). A value that is already absolute — legacy rows migrated from
 * V1 carry full URLs — is returned untouched; anything falsy stays `undefined`.
 */
export function absoluteMediaUrl(ref?: string | null): string | undefined {
  if (!ref) return undefined;
  if (/^https?:\/\//i.test(ref)) return ref;
  if (!PUBLIC_MEDIA_URL) return undefined;
  return `${PUBLIC_MEDIA_URL}/${String(ref).replace(/^\/+/, '')}`;
}

/**
 * Like `absoluteMediaUrl`, but ONLY rewrites `/uploads/...` references.
 *
 * The storefront also stores root-relative paths for ITS OWN static assets
 * (`/banners/x.svg`) that must keep resolving against the storefront origin.
 * Prefixing those with the media host sends them to a 404 — which is how every
 * homepage banner disappeared. Anything not under `/uploads/` passes through.
 */
export function absoluteUploadUrl(ref?: string | null): string | undefined {
  if (!ref) return undefined;
  if (ref.startsWith('/uploads/')) return absoluteMediaUrl(ref);
  return ref;
}

/** `${catalog}/product/${slug}` — a product's public storefront URL. */
export function productPublicUrl(slug?: string | null): string | undefined {
  if (!slug || !PUBLIC_CATALOG_URL) return undefined;
  return `${PUBLIC_CATALOG_URL}/product/${slug}`;
}
