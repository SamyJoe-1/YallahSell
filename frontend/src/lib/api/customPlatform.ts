import { gql } from "../graphql";

/** Website Integration → Custom Platform. Top-tier staff only on the server. */

export type CpLocale = "en" | "ar" | "ru";
export type CpMethod = "POST" | "PUT" | "PATCH";

export interface CustomPlatform {
  id: number;
  name: string;
  baseUrl: string;
  locale: CpLocale;
  marketerId: string | null;
  marketerName: string | null;
  productsEnabled: boolean;
  webhookEnabled: boolean;
  headers: { key: string; masked: string }[];
  createdAt: string;
}

export interface CustomPlatformInput {
  id?: number;
  name: string;
  baseUrl: string;
  locale: CpLocale;
  marketerId: string;
  /** Empty value on an existing key = keep the stored one. */
  headers: { key: string; value: string }[];
}

export const PRODUCT_FIELDS = ["id", "title", "price", "stock", "description", "properties", "images", "skus", "countries"] as const;
export const SKU_FIELDS = ["sku", "price", "stock", "country", "currency", "variants"] as const;
export type ProductField = (typeof PRODUCT_FIELDS)[number];
export type SkuField = (typeof SKU_FIELDS)[number];

export interface FieldMapping {
  wrapper: string;
  product: Record<ProductField, string>;
  sku: Record<SkuField, string>;
}

/** Which products the feed sends. The defaults = every drop-shipping product. */
export interface CpFilters {
  search: string;
  type: "dropshipping" | "services" | "all";
  countries: string[];
  categoryIds: number[];
  availability: "any" | "yes" | "no";
}
export const NO_FILTERS: CpFilters = { search: "", type: "dropshipping", countries: [], categoryIds: [], availability: "any" };

export interface CpFilterOptions {
  countries: { value: string; label: string }[];
  categories: { value: string; label: string }[];
}

export interface CpPreview {
  /** The first few products the filters send, in our own shape. */
  samples: unknown[];
  total: number;
}

export interface CpFeed {
  id: number;
  platformId: number;
  kind: string;
  method: CpMethod;
  path: string;
  url: string;
  mapping: FieldMapping;
  filters: CpFilters;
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
  hasPayload: boolean;
  error: string | null;
  createdAt: string;
}

const A = { auth: true } as const;
export const P = "id name baseUrl locale marketerId marketerName productsEnabled webhookEnabled createdAt headers { key masked }";
export const F = "id platformId kind method path url mappingJson filters { search type countries categoryIds availability } enabled tested testedAt lastRunAt lastRunOk";
export const R =
  "id trigger productCount skuCount payloadBytes attempts httpStatus ok durationMs responseExcerpt hasPayload error createdAt";

export type RawFeed = Omit<CpFeed, "mapping"> & { mappingJson: string };
export const feed = (f: RawFeed): CpFeed => {
  const { mappingJson, ...rest } = f;
  const raw = JSON.parse(mappingJson) as Partial<FieldMapping> & Pick<FieldMapping, "product" | "sku">;
  const product = { ...{ id: "", price: "", stock: "" }, ...raw.product } as FieldMapping["product"];
  return { ...rest, mapping: { wrapper: raw.wrapper ?? "", product, sku: raw.sku } };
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
  filters: CpFilters,
): Promise<CpFeed> {
  const r = await gql<{ customPlatformSaveProductsFeed: RawFeed }>(
    `mutation($input: CustomPlatformFeedInput!) { customPlatformSaveProductsFeed(input: $input) { ${F} } }`,
    { input: { platformId, method, path, mappingJson: JSON.stringify(mapping), filters } },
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

export type RawPreview = { total: number; samplesJson: string };
export const preview = (p: RawPreview): CpPreview => ({ total: p.total, samples: JSON.parse(p.samplesJson) as unknown[] });

export async function fetchProductsPreview(platformId: number, filters: CpFilters): Promise<CpPreview> {
  const r = await gql<{ customPlatformProductsPreview: RawPreview }>(
    `query($platformId: Int!, $filters: CustomPlatformFiltersInput) {
       customPlatformProductsPreview(platformId: $platformId, filters: $filters) { total samplesJson } }`,
    { platformId, filters },
    A,
  );
  return preview(r.customPlatformProductsPreview);
}

export async function fetchFilterOptions(): Promise<CpFilterOptions> {
  const r = await gql<{ customPlatformFilterOptions: CpFilterOptions }>(
    `query { customPlatformFilterOptions { countries { value label } categories { value label } } }`,
    {},
    A,
  );
  return r.customPlatformFilterOptions;
}

export async function testProducts(platformId: number): Promise<{ run: CpRun; feed: CpFeed }> {
  const r = await gql<{ customPlatformTestProducts: { run: CpRun; feed: RawFeed } }>(
    `mutation($platformId: Int!) { customPlatformTestProducts(platformId: $platformId) { run { ${R} } feed { ${F} } } }`,
    { platformId },
    A,
  );
  return { run: r.customPlatformTestProducts.run, feed: feed(r.customPlatformTestProducts.feed) };
}

export async function pushProductsNow(platformId: number): Promise<void> {
  await gql(`mutation($platformId: Int!) { customPlatformPushProductsNow(platformId: $platformId) }`, { platformId }, A);
}

export async function fetchProductsPushing(platformId: number): Promise<boolean> {
  const r = await gql<{ customPlatformProductsPushing: boolean }>(
    `query($platformId: Int!) { customPlatformProductsPushing(platformId: $platformId) }`,
    { platformId },
    A,
  );
  return r.customPlatformProductsPushing;
}

export async function fetchProductsRuns(platformId: number): Promise<CpRun[]> {
  const r = await gql<{ customPlatformProductsRuns: CpRun[] }>(
    `query($platformId: Int!) { customPlatformProductsRuns(platformId: $platformId, limit: 30) { ${R} } }`,
    { platformId },
    A,
  );
  return r.customPlatformProductsRuns;
}

// ── order-status webhook ─────────────────────────────────────────────────────

export interface CpHook {
  platformId: number;
  marketerId: string;
  method: CpMethod;
  path: string;
  url: string;
  enabled: boolean;
  /** The current settings are the ones that passed the last test request. */
  tested: boolean;
  testedAt: string | null;
  pending: number;
  dead: number;
  /** The fixed body every call sends: reference / ext_reference / status_from / status_to. */
  sample: Record<string, unknown>;
}

export interface CpHookTest {
  hook: CpHook;
  ok: boolean;
  httpStatus: number | null;
  durationMs: number;
  responseExcerpt: string | null;
  error: string | null;
}

export interface CpDelivery {
  id: number;
  orderId: string;
  statusFrom: string;
  status: string;
  state: "pending" | "done" | "dead";
  attempts: number;
  httpStatus: number | null;
  error: string | null;
  createdAt: string;
  payloadJson: string | null;
}

export const H = "platformId marketerId method path url enabled tested testedAt pending dead sampleJson";
export type RawHook = Omit<CpHook, "sample"> & { sampleJson: string };
export const hook = ({ sampleJson, ...rest }: RawHook): CpHook => ({ ...rest, sample: JSON.parse(sampleJson) });

export async function fetchHook(platformId: number): Promise<CpHook> {
  const r = await gql<{ customPlatformHook: RawHook }>(
    `query($platformId: Int!) { customPlatformHook(platformId: $platformId) { ${H} } }`,
    { platformId },
    A,
  );
  return hook(r.customPlatformHook);
}

export async function saveHook(platformId: number, method: CpMethod, path: string): Promise<CpHook> {
  const r = await gql<{ customPlatformSaveHook: RawHook }>(
    `mutation($input: CustomPlatformHookInput!) { customPlatformSaveHook(input: $input) { ${H} } }`,
    { input: { platformId, method, path } },
    A,
  );
  return hook(r.customPlatformSaveHook);
}

export async function testHook(platformId: number, body: string): Promise<CpHookTest> {
  const r = await gql<{
    customPlatformTestHook: Omit<CpHookTest, "hook"> & { hook: RawHook };
  }>(
    `mutation($platformId: Int!, $body: String) { customPlatformTestHook(platformId: $platformId, body: $body) {
       ok httpStatus durationMs responseExcerpt error hook { ${H} } } }`,
    { platformId, body },
    A,
  );
  const t = r.customPlatformTestHook;
  return { ...t, hook: hook(t.hook) };
}

export async function setHookEnabled(platformId: number, enabled: boolean): Promise<CpHook> {
  const r = await gql<{ customPlatformSetHookEnabled: RawHook }>(
    `mutation($platformId: Int!, $enabled: Boolean!) {
       customPlatformSetHookEnabled(platformId: $platformId, enabled: $enabled) { ${H} } }`,
    { platformId, enabled },
    A,
  );
  return hook(r.customPlatformSetHookEnabled);
}

export async function fetchHookDeliveries(platformId: number): Promise<CpDelivery[]> {
  const r = await gql<{ customPlatformHookDeliveries: CpDelivery[] }>(
    `query($platformId: Int!) { customPlatformHookDeliveries(platformId: $platformId, limit: 50) {
       id orderId statusFrom status state attempts httpStatus error payloadJson createdAt } }`,
    { platformId },
    A,
  );
  return r.customPlatformHookDeliveries;
}

export async function fetchCustomPlatform(platformId: number): Promise<CustomPlatform> {
  const r = await gql<{ customPlatform: CustomPlatform }>(
    `query($platformId: Int!) { customPlatform(platformId: $platformId) { ${P} } }`,
    { platformId },
    A,
  );
  return r.customPlatform;
}

/** The per-store secret receivers use to verify our signed requests (owner-only). */
export async function fetchSigningSecret(platformId: number): Promise<string> {
  const r = await gql<{ customPlatformSigningSecret: string }>(
    `query($platformId: Int!) { customPlatformSigningSecret(platformId: $platformId) }`,
    { platformId },
    A,
  );
  return r.customPlatformSigningSecret;
}
