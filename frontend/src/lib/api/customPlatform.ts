import { gql } from "../graphql";

/** Website Integration → Custom Platform. Top-tier staff only on the server. */

export type CpLocale = "en" | "ar" | "ru";
export type CpMethod = "POST" | "PUT" | "PATCH";

export interface CustomPlatform {
  id: number;
  name: string;
  baseUrl: string;
  locale: CpLocale;
  headers: { key: string; masked: string }[];
  createdAt: string;
}

export interface CustomPlatformInput {
  id?: number;
  name: string;
  baseUrl: string;
  locale: CpLocale;
  /** Empty value on an existing key = keep the stored one. */
  headers: { key: string; value: string }[];
}

export const PRODUCT_FIELDS = ["title", "description", "properties", "images", "skus"] as const;
export const SKU_FIELDS = ["sku", "price", "stock", "country"] as const;
export type ProductField = (typeof PRODUCT_FIELDS)[number];
export type SkuField = (typeof SKU_FIELDS)[number];

export interface FieldMapping {
  wrapper: string;
  product: Record<ProductField, string>;
  sku: Record<SkuField, string>;
}

export interface CpFeed {
  id: number;
  platformId: number;
  kind: string;
  method: CpMethod;
  path: string;
  url: string;
  mapping: FieldMapping;
  enabled: boolean;
  tested: boolean;
  testedAt: string | null;
  lastRunAt: string | null;
  lastRunOk: boolean | null;
}

export interface CpRun {
  id: number;
  trigger: "cron" | "test";
  productCount: number;
  skuCount: number;
  payloadBytes: number;
  attempts: number;
  httpStatus: number | null;
  ok: boolean;
  durationMs: number;
  responseExcerpt: string | null;
  error: string | null;
  createdAt: string;
}

const A = { auth: true } as const;
const P = "id name baseUrl locale createdAt headers { key masked }";
const F = "id platformId kind method path url mappingJson enabled tested testedAt lastRunAt lastRunOk";
const R =
  "id trigger productCount skuCount payloadBytes attempts httpStatus ok durationMs responseExcerpt error createdAt";

type RawFeed = Omit<CpFeed, "mapping"> & { mappingJson: string };
const feed = (f: RawFeed): CpFeed => {
  const { mappingJson, ...rest } = f;
  return { ...rest, mapping: JSON.parse(mappingJson) as FieldMapping };
};

export async function fetchCustomPlatforms(): Promise<CustomPlatform[]> {
  const r = await gql<{ customPlatforms: CustomPlatform[] }>(`query { customPlatforms { ${P} } }`, {}, A);
  return r.customPlatforms;
}

export async function saveCustomPlatform(input: CustomPlatformInput): Promise<CustomPlatform> {
  const r = await gql<{ customPlatformSave: CustomPlatform }>(
    `mutation($input: CustomPlatformInput!) { customPlatformSave(input: $input) { ${P} } }`,
    { input },
    A,
  );
  return r.customPlatformSave;
}

export async function deleteCustomPlatform(platformId: number): Promise<void> {
  await gql(`mutation($platformId: Int!) { customPlatformDelete(platformId: $platformId) }`, { platformId }, A);
}

export async function fetchProductsFeed(platformId: number): Promise<CpFeed> {
  const r = await gql<{ customPlatformProductsFeed: RawFeed }>(
    `query($platformId: Int!) { customPlatformProductsFeed(platformId: $platformId) { ${F} } }`,
    { platformId },
    A,
  );
  return feed(r.customPlatformProductsFeed);
}

export async function saveProductsFeed(
  platformId: number,
  method: CpMethod,
  path: string,
  mapping: FieldMapping,
): Promise<CpFeed> {
  const r = await gql<{ customPlatformSaveProductsFeed: RawFeed }>(
    `mutation($input: CustomPlatformFeedInput!) { customPlatformSaveProductsFeed(input: $input) { ${F} } }`,
    { input: { platformId, method, path, mappingJson: JSON.stringify(mapping) } },
    A,
  );
  return feed(r.customPlatformSaveProductsFeed);
}

export async function setProductsEnabled(platformId: number, enabled: boolean): Promise<CpFeed> {
  const r = await gql<{ customPlatformSetProductsEnabled: RawFeed }>(
    `mutation($platformId: Int!, $enabled: Boolean!) {
       customPlatformSetProductsEnabled(platformId: $platformId, enabled: $enabled) { ${F} } }`,
    { platformId, enabled },
    A,
  );
  return feed(r.customPlatformSetProductsEnabled);
}

export async function fetchProductsPreview(
  platformId: number,
): Promise<{ product: unknown | null; body: unknown | null }> {
  const r = await gql<{ customPlatformProductsPreview: { productJson: string | null; bodyJson: string | null } }>(
    `query($platformId: Int!) { customPlatformProductsPreview(platformId: $platformId) { productJson bodyJson } }`,
    { platformId },
    A,
  );
  const p = r.customPlatformProductsPreview;
  return {
    product: p.productJson ? JSON.parse(p.productJson) : null,
    body: p.bodyJson ? JSON.parse(p.bodyJson) : null,
  };
}

export async function testProducts(platformId: number): Promise<{ run: CpRun; feed: CpFeed }> {
  const r = await gql<{ customPlatformTestProducts: { run: CpRun; feed: RawFeed } }>(
    `mutation($platformId: Int!) { customPlatformTestProducts(platformId: $platformId) { run { ${R} } feed { ${F} } } }`,
    { platformId },
    A,
  );
  return { run: r.customPlatformTestProducts.run, feed: feed(r.customPlatformTestProducts.feed) };
}

export async function fetchProductsRuns(platformId: number): Promise<CpRun[]> {
  const r = await gql<{ customPlatformProductsRuns: CpRun[] }>(
    `query($platformId: Int!) { customPlatformProductsRuns(platformId: $platformId, limit: 30) { ${R} } }`,
    { platformId },
    A,
  );
  return r.customPlatformProductsRuns;
}
