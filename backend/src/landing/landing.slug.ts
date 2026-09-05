/**
 * The landing page's URL segment. Pure — no Prisma, no injection, no I/O.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * THIS STRING IS CONCATENATED INTO A PUBLIC URL
 * ═════════════════════════════════════════════════════════════════════════════
 * `/lp/<slug>` is the whole address. Everything a seller types here ends up in
 * an ad platform's destination field, in a QR code, and in a browser's address
 * bar — so the rules are narrow on purpose and the same rules run in three
 * places:
 *
 *   1. HERE, before any write, with a readable error.
 *   2. `ck_lp_slug` in MySQL, as the floor under a service bug (041). It cannot
 *      run the regex — CHECK refuses `REGEXP_LIKE` — so it enforces the
 *      component rules instead, which is why this file stays authoritative.
 *   3. `uq_lp_slug`, for uniqueness among LIVE rows only.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * WHY A RESERVED LIST
 * ═════════════════════════════════════════════════════════════════════════════
 * `/lp/api`, `/lp/_next` and friends are not currently routes, but a slug that
 * collides with one the day the storefront grows it is an outage on somebody's
 * running campaign — and the fix at that point is renaming a URL that is
 * already in an ad account and already indexed, which is not a fix.
 */

/** Anything a seller may type, after normalisation. */
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,158}[a-z0-9])?$/;

export const SLUG_MAX = 160;
/**
 * Three characters. Shorter is not a URL people can distinguish in an ad
 * account's destination column, and the whole namespace is global.
 */
export const SLUG_MIN = 3;

const RESERVED = new Set([
  'api',
  'admin',
  'assets',
  'static',
  '_next',
  'favicon',
  'robots',
  'sitemap',
  'lp',
  'new',
  'edit',
  'preview',
  'null',
  'undefined',
]);

export class SlugError extends Error {}

/**
 * Fold anything into slug shape. Used to SUGGEST a slug from a product title,
 * never to silently repair what a seller typed — a seller who types
 * `Summer Offer!` and gets `summer-offer` without being told has a URL he did
 * not choose in his ad account.
 *
 * Arabic and other non-Latin titles collapse to '' here, deliberately: a
 * percent-encoded Arabic URL is unreadable in an ad platform's UI and
 * unspeakable down a phone. The wizard falls back to the product's own English
 * slug in that case, which the catalogue already guarantees.
 */
export function slugify(input: string): string {
  return input
    .normalize('NFKD')
    // Strip combining marks so "Café" folds to "cafe" rather than losing the e.
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    // The slice can leave a trailing hyphen behind. Trim again.
    .replace(/-+$/g, '');
}

/**
 * Validate a slug the seller typed. Throws `SlugError` with a sentence he can
 * act on — never a regex, and never a silent correction.
 */
export function assertSlug(raw: string): string {
  const slug = raw.trim().toLowerCase();

  if (slug.length < SLUG_MIN) {
    throw new SlugError(
      `The link must be at least ${SLUG_MIN} characters long.`,
    );
  }
  if (slug.length > SLUG_MAX) {
    throw new SlugError(`The link is too long (${SLUG_MAX} characters maximum).`);
  }
  if (!SLUG_RE.test(slug)) {
    throw new SlugError(
      'The link may use only lowercase letters, numbers and hyphens, and must start and end with a letter or a number.',
    );
  }
  if (slug.includes('--')) {
    // Not a routing problem — a legibility one. Double hyphens are invisible in
    // most ad-platform inputs and produce two URLs that look identical.
    throw new SlugError('The link cannot contain two hyphens in a row.');
  }
  if (RESERVED.has(slug)) {
    throw new SlugError('That link is reserved. Please choose another.');
  }
  return slug;
}
