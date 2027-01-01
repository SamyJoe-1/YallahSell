import { gql } from "../graphql";
import type { PageInfo } from "@/components/table/types";
import type { ApiKeyRow, ApiLogRow } from "./apiAccess";
import {
  F,
  H,
  P,
  R,
  feed,
  hook,
  preview,
  type CpDelivery,
  type CpFeed,
  type CpFilterOptions,
  type CpFilters,
  type CpHook,
  type CpHookTest,
  type CpMethod,
  type CpPreview,
  type CpRun,
  type FieldMapping,
  type CustomPlatform,
  type RawFeed,
  type RawHook,
  type RawPreview,
} from "./customPlatform";

/**
 * Merchant API Manager (permission `api-manager.view`). Every call is scoped to the
 * logged-in merchant on the server; nothing here takes a merchant id. Staff use the
 * admin modules instead (`apiAccess.ts`, `customPlatform.ts`).
 */
const A = { auth: true } as const;
const KEY =
  "id merchantId merchantName keyLast4 enabled canMarketplace canBulkOrders hourlyLimit usedThisHour blocked lastUsedAt createdAt rotatedAt";

export interface ApiManagerOverview {
  key: ApiKeyRow | null;
  store: CustomPlatform | null;
}

export async function fetchApiManagerOverview(): Promise<ApiManagerOverview> {
  const r = await gql<{ apiManagerOverview: ApiManagerOverview }>(
    `query { apiManagerOverview { key { ${KEY} } store { ${P} } } }`,
    {},
    A,
  );
  return r.apiManagerOverview;
}

export async function regenerateMyApiKey(): Promise<string> {
  const r = await gql<{ apiManagerRegenerateKey: { key: string } }>(
    `mutation { apiManagerRegenerateKey { id key } }`,
    {},
    A,
  );
  return r.apiManagerRegenerateKey.key;
}

export async function deleteMyApiKey(): Promise<void> {
  await gql(`mutation { apiManagerDeleteKey }`, {}, A);
}

export async function saveMyStore(input: {
  name: string;
  baseUrl: string;
  headers: { key: string; value: string }[];
}): Promise<CustomPlatform> {
  const r = await gql<{ apiManagerSaveStore: CustomPlatform }>(
    `mutation($input: ApiManagerStoreInput!) { apiManagerSaveStore(input: $input) { ${P} } }`,
    { input },
    A,
  );
  return r.apiManagerSaveStore;
}

export async function deleteMyStore(platformId: number): Promise<void> {
  await gql(`mutation($platformId: Int!) { apiManagerDeleteStore(platformId: $platformId) }`, { platformId }, A);
}

export async function fetchMySigningSecret(platformId: number): Promise<string> {
  const r = await gql<{ apiManagerSigningSecret: string }>(
    `query($platformId: Int!) { apiManagerSigningSecret(platformId: $platformId) }`,
    { platformId },
    A,
  );
  return r.apiManagerSigningSecret;
}

export async function fetchMyProductsFeed(platformId: number): Promise<CpFeed> {
  const r = await gql<{ apiManagerProductsFeed: RawFeed }>(
    `query($platformId: Int!) { apiManagerProductsFeed(platformId: $platformId) { ${F} } }`,
    { platformId },
    A,
  );
  return feed(r.apiManagerProductsFeed);
}

export async function testMyProducts(platformId: number): Promise<{ run: CpRun; feed: CpFeed }> {
  const r = await gql<{ apiManagerTestProducts: { run: CpRun; feed: RawFeed } }>(
    `mutation($platformId: Int!) { apiManagerTestProducts(platformId: $platformId) { run { ${R} } feed { ${F} } } }`,
    { platformId },
    A,
  );
  return { run: r.apiManagerTestProducts.run, feed: feed(r.apiManagerTestProducts.feed) };
}

export async function fetchMyHook(platformId: number): Promise<CpHook> {
  const r = await gql<{ apiManagerHook: RawHook }>(
    `query($platformId: Int!) { apiManagerHook(platformId: $platformId) { ${H} } }`,
    { platformId },
    A,
  );
  return hook(r.apiManagerHook);
}

export async function testMyHook(platformId: number, body: string): Promise<CpHookTest> {
  const r = await gql<{ apiManagerTestHook: Omit<CpHookTest, "hook"> & { hook: RawHook } }>(
    `mutation($platformId: Int!, $body: String) { apiManagerTestHook(platformId: $platformId, body: $body) {
       ok httpStatus durationMs responseExcerpt error hook { ${H} } } }`,
    { platformId, body },
    A,
  );
  const t = r.apiManagerTestHook;
  return { ...t, hook: hook(t.hook) };
}

export async function fetchMyHookDeliveries(platformId: number): Promise<CpDelivery[]> {
  const r = await gql<{ apiManagerHookDeliveries: CpDelivery[] }>(
    `query($platformId: Int!) { apiManagerHookDeliveries(platformId: $platformId, limit: 50) {
       id orderId statusFrom status state attempts httpStatus error payloadJson createdAt } }`,
    { platformId },
    A,
  );
  return r.apiManagerHookDeliveries;
}

export interface TestOrderResult {
  ok: boolean;
  httpStatus: number | null;
  response: string | null;
  error: string | null;
}

/** Sends the payload through the real custom door with the token/secret the user typed. Works for staff too. */
export async function sendTestOrder(input: {
  integrationId: string;
  token: string;
  signingSecret?: string;
  bodyJson: string;
}): Promise<TestOrderResult> {
  const r = await gql<{ apiManagerSendTestOrder: TestOrderResult }>(
    `mutation($integrationId: String!, $token: String!, $signingSecret: String, $bodyJson: String!) {
       apiManagerSendTestOrder(integrationId: $integrationId, token: $token, signingSecret: $signingSecret, bodyJson: $bodyJson) {
         ok httpStatus response error } }`,
    { ...input, signingSecret: input.signingSecret || undefined },
    A,
  );
  return r.apiManagerSendTestOrder;
}

export async function fetchMyApiLogs(page: number): Promise<{ rows: ApiLogRow[]; pageInfo: PageInfo }> {
  const r = await gql<{ apiManagerLogs: { rows: ApiLogRow[]; pageInfo: PageInfo } }>(
    `query($page: Int) { apiManagerLogs(page: $page, perPage: 25) {
       rows { id endpoint status latencyMs ip query createdAt }
       pageInfo { page perPage total totalPages from to clamped } } }`,
    { page },
    A,
  );
  return r.apiManagerLogs;
}

export async function fetchMyProductsPreview(platformId: number, filters: CpFilters): Promise<CpPreview> {
  const r = await gql<{ apiManagerProductsPreview: RawPreview }>(
    `query($platformId: Int!, $filters: CustomPlatformFiltersInput) {
       apiManagerProductsPreview(platformId: $platformId, filters: $filters) { total samplesJson } }`,
    { platformId, filters },
    A,
  );
  return preview(r.apiManagerProductsPreview);
}

export async function fetchMyFilterOptions(): Promise<CpFilterOptions> {
  const r = await gql<{ apiManagerFilterOptions: CpFilterOptions }>(
    `query { apiManagerFilterOptions { countries { value label } categories { value label } } }`,
    {},
    A,
  );
  return r.apiManagerFilterOptions;
}

export async function fetchMyProductsRuns(platformId: number): Promise<CpRun[]> {
  const r = await gql<{ apiManagerProductsRuns: CpRun[] }>(
    `query($platformId: Int!) { apiManagerProductsRuns(platformId: $platformId, limit: 50) { ${R} } }`,
    { platformId },
    A,
  );
  return r.apiManagerProductsRuns;
}

export async function saveMyProductsFeed(
  platformId: number,
  method: CpMethod,
  path: string,
  mapping: FieldMapping,
  filters: CpFilters,
): Promise<CpFeed> {
  const r = await gql<{ apiManagerSaveProductsFeed: RawFeed }>(
    `mutation($input: CustomPlatformFeedInput!) { apiManagerSaveProductsFeed(input: $input) { ${F} } }`,
    { input: { platformId, method, path, mappingJson: JSON.stringify(mapping), filters } },
    A,
  );
  return feed(r.apiManagerSaveProductsFeed);
}

export async function saveMyHook(platformId: number, method: CpMethod, path: string): Promise<CpHook> {
  const r = await gql<{ apiManagerSaveHook: RawHook }>(
    `mutation($input: CustomPlatformHookInput!) { apiManagerSaveHook(input: $input) { ${H} } }`,
    { input: { platformId, method, path } },
    A,
  );
  return hook(r.apiManagerSaveHook);
}
