import { createHash } from 'node:crypto';

/**
 * Which products one store's Products Feed sends (156). Pure half, unit-tested in
 * custom-platform.filters.spec.ts; the SQL side lives in CustomPlatformSource.
 */
export const FEED_TYPES = ['dropshipping', 'services', 'all'] as const;
export const FEED_AVAILABILITY = ['any', 'yes', 'no'] as const;

export interface FeedFilters {
  /** Words that must all appear in the title or a SKU, or one product id. */
  search: string;
  /** WHICH SKUS go out: ours, the store merchant's own Services ones, or both. */
  type: (typeof FEED_TYPES)[number];
  /** ISO country codes; empty = every country. Only these countries' SKUs go out. */
  countries: string[];
  categoryIds: number[];
  /** `yes` = has stock, `no` = sold out. */
  availability: (typeof FEED_AVAILABILITY)[number];
}

/** What every store sent before filters existed: all drop-shipping products. */
export const NO_FILTERS: FeedFilters = {
  search: '',
  type: 'dropshipping',
  countries: [],
  categoryIds: [],
  availability: 'any',
};

/** One canonical form, so the same choice always gives the same tag. */
export function normaliseFilters(raw: unknown): FeedFilters {
  const src = (raw ?? {}) as Partial<Record<keyof FeedFilters, unknown>>;
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  return {
    search: typeof src.search === 'string' ? src.search.trim().replace(/\s+/g, ' ') : '',
    type: FEED_TYPES.find((t) => t === src.type) ?? NO_FILTERS.type,
    countries: [...new Set(list(src.countries).map((c) => String(c).toUpperCase()))].sort(),
    categoryIds: [...new Set(list(src.categoryIds).map(Number))].sort((a, b) => a - b),
    availability: FEED_AVAILABILITY.find((a) => a === src.availability) ?? NO_FILTERS.availability,
  };
}

/**
 * 8 characters naming a filter choice, '' for no filter. It leads every pushed hash, so
 * changing the filters makes each matching product look new (it is sent again), while a
 * store with no filter keeps its hashes byte for byte and is sent nothing extra.
 */
export function filterTag(f: FeedFilters): string {
  const json = JSON.stringify(normaliseFilters(f));
  if (json === JSON.stringify(NO_FILTERS)) return '';
  return createHash('sha256').update(json).digest('hex').slice(0, 8);
}

/** Puts the tag at the front of a sha256, keeping its 64 characters. */
export const tagHash = (tag: string, sha: string): string => tag + sha.slice(tag.length);

/**
 * May this product go out now? A product already sent under the SAME filters keeps
 * getting its updates when its stock crosses the line: with "yes", dropping it the moment
 * it sells out would leave the other store selling it at the old stock forever.
 */
export function passesAvailability(stock: number, f: FeedFilters, pushed: string | undefined): boolean {
  if (f.availability === 'any' || (f.availability === 'yes') === stock > 0) return true;
  return pushed !== undefined && pushed.startsWith(filterTag(f));
}
