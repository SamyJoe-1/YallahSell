/**
 * 087 — the storefront themes a seller can pick. Code, not data: each key is
 * a set of components + a stylesheet in `products-frontend`
 * (`lib/store.themes.ts`, `public/store-themes/<key>.css`). Keep the two
 * lists in step; the storefront treats an unknown key as `classic`.
 */
export const STORE_THEMES = [
  'classic',
  'moonlight',
  'heritage',
  'blossom',
  'coral',
  'emerald',
  'petal',
  'blush',
  'velvet',
  'deals',
] as const;
export type StoreTheme = (typeof STORE_THEMES)[number];

export function readTheme(v: string | null | undefined): StoreTheme {
  return (STORE_THEMES as readonly string[]).includes(v ?? '')
    ? (v as StoreTheme)
    : 'classic';
}
