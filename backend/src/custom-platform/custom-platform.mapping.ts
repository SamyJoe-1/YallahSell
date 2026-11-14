import { assertPublicHttpsUrl } from '../common/net/outbound';
/**
 * Custom Platform (082) — the pure half: our canonical product shape, the
 * admin's field mapping, and the function that renames one into the other.
 * No I/O here, so it is unit-tested directly (custom-platform.mapping.spec.ts).
 */

/** One drop-shipping SKU exactly as WE describe it. */
export interface CanonicalSku {
  sku: string;
  price: number | null;
  stock: number;
  country: string;
  /** ISO-4217 code of the SKU's country (the currency `price` is in). */
  currency: string;
  /** Chosen options of this SKU, e.g. `{ color: 'black', size: 'm' }`; `{}` when none. */
  variants: Record<string, string>;
}

/** One drop-shipping product exactly as WE describe it — the left panel. */
export interface CanonicalProduct {
  /** Stable id of the product on our side (products.id), sent as text. */
  id: string;
  /** Lowest SKU trader price across countries; null when no SKU is priced. */
  price: number | null;
  /** Sum of SKU virtual stock across countries. */
  stock: number;
  title: string;
  description: string;
  properties: Record<string, string>;
  images: string[];
  skus: CanonicalSku[];
  /** Distinct ISO country codes the product is sold in (one or many), sorted. */
  countries: string[];
}

export const PRODUCT_FIELDS = [
  'id',
  'title',
  'price',
  'stock',
  'description',
  'properties',
  'images',
  'skus',
  'countries',
] as const;
export const SKU_FIELDS = ['sku', 'price', 'stock', 'country', 'currency', 'variants'] as const;

/** Fields added after the first release. Their keys never take part in the tested fingerprint. */
export const ADDED_PRODUCT_FIELDS: readonly string[] = ['countries'];
export const ADDED_SKU_FIELDS: readonly string[] = ['currency', 'variants'];

export type ProductField = (typeof PRODUCT_FIELDS)[number];
export type SkuField = (typeof SKU_FIELDS)[number];

/**
 * our field → THEIR key. A blank key = the field is not sent. Keys may be
 * dotted (`pricing.amount`) to nest. `wrapper` is the key the product array
 * sits under; blank = the body IS the array.
 */
export interface FieldMapping {
  wrapper: string;
  product: Record<ProductField, string>;
  sku: Record<SkuField, string>;
}

export const DEFAULT_MAPPING: FieldMapping = {
  wrapper: 'products',
  product: {
    id: '',
    price: '',
    stock: '',
    title: 'title',
    description: 'description',
    properties: 'properties',
    images: 'images',
    skus: 'skus',
    countries: 'countries',
  },
  sku: {
    sku: 'sku',
    price: 'price',
    stock: 'stock',
    country: 'country',
    currency: 'currency',
    variants: 'variants',
  },
};

const KEY_RE = /^[A-Za-z0-9_\-$]+(\.[A-Za-z0-9_\-$]+)*$/;
const FORBIDDEN = new Set(['__proto__', 'prototype', 'constructor']);

/** Validates + normalises admin input. Throws a plain message on bad input. */
export function normaliseMapping(raw: unknown): FieldMapping {
  const src = (raw ?? {}) as Partial<{
    wrapper: unknown;
    product: Record<string, unknown>;
    sku: Record<string, unknown>;
  }>;
  const key = (v: unknown, where: string): string => {
    const s = typeof v === 'string' ? v.trim() : '';
    if (s === '') return '';
    if (s.length > 120 || !KEY_RE.test(s))
      throw new Error(`"${where}" key "${s}" is invalid (letters, digits, _ - $ and dots).`);
    if (s.split('.').some((p) => FORBIDDEN.has(p)))
      throw new Error(`"${where}" key "${s}" is not allowed.`);
    return s;
  };
  const product = {} as Record<ProductField, string>;
  // A field ABSENT from a mapping saved before it existed gets its default key;
  // an explicit blank still means "not sent".
  for (const f of PRODUCT_FIELDS) {
    const raw = src.product?.[f];
    product[f] = key(raw === undefined && ADDED_PRODUCT_FIELDS.includes(f) ? DEFAULT_MAPPING.product[f] : raw, f);
  }
  const sku = {} as Record<SkuField, string>;
  for (const f of SKU_FIELDS) {
    const raw = src.sku?.[f];
    sku[f] = key(raw === undefined && ADDED_SKU_FIELDS.includes(f) ? DEFAULT_MAPPING.sku[f] : raw, `sku.${f}`);
  }

  const used = (o: Record<string, string>, label: string): void => {
    const seen = new Set<string>();
    for (const v of Object.values(o)) {
      if (!v) continue;
      if (seen.has(v)) throw new Error(`Two ${label} fields map to the same key "${v}".`);
      seen.add(v);
    }
  };
  used(product, 'product');
  used(sku, 'SKU');
  if (Object.values(product).every((v) => !v))
    throw new Error('Map at least one product field.');
  return { wrapper: key(src.wrapper, 'wrapper'), product, sku };
}

function setPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const parts = path.split('.');
  let cur = target;
  for (let i = 0; i < parts.length - 1; i++) {
    const p = parts[i];
    const next = cur[p];
    if (typeof next !== 'object' || next === null || Array.isArray(next)) cur[p] = {};
    cur = cur[p] as Record<string, unknown>;
  }
  cur[parts[parts.length - 1]] = value;
}

export function mapSku(s: CanonicalSku, m: FieldMapping): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of SKU_FIELDS) if (m.sku[f]) setPath(out, m.sku[f], s[f]);
  return out;
}

export function mapProduct(p: CanonicalProduct, m: FieldMapping): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of PRODUCT_FIELDS) {
    const k = m.product[f];
    if (!k) continue;
    setPath(out, k, f === 'skus' ? p.skus.map((s) => mapSku(s, m)) : p[f]);
  }
  return out;
}

/** The whole request body for a list of products . */
export function buildBody(products: CanonicalProduct[], m: FieldMapping): unknown {
  const list = products.map((p) => mapProduct(p, m));
  if (!m.wrapper) return list;
  const out: Record<string, unknown> = {};
  setPath(out, m.wrapper, list);
  return out;
}

/** Joins base URL + feed path and refuses anything that is not http(s). */
export function feedUrl(baseUrl: string, path: string): string {
  const base = baseUrl.trim().replace(/\/+$/, '');
  const p = path.trim();
  const full = p === '' ? base : `${base}/${p.replace(/^\/+/, '')}`;
  // https only, no credentials in the URL, no internal hosts (see common/net/outbound).
  return assertPublicHttpsUrl(full).toString();
}

/** The mapping as it was before the added fields: what the tested fingerprint is computed over. */
export function fingerprintMapping(m: FieldMapping): unknown {
  const pick = (o: Record<string, string>, skip: readonly string[]): Record<string, string> =>
    Object.fromEntries(Object.entries(o).filter(([k]) => !skip.includes(k)));
  return {
    wrapper: m.wrapper,
    product: pick(m.product, ADDED_PRODUCT_FIELDS),
    sku: pick(m.sku, ADDED_SKU_FIELDS),
  };
}
