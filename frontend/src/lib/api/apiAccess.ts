import { gql } from "../graphql";
import type { PageInfo, TablePage } from "@/components/table/types";

/** Website Integration → API Access. Top-tier staff only on the server. */

export interface ApiKeyRow {
  id: string;
  merchantId: string;
  merchantName: string;
  keyLast4: string;
  enabled: boolean;
  canMarketplace: boolean;
  canBulkOrders: boolean;
  hourlyLimit: number;
  usedThisHour: number;
  blocked: boolean;
  lastUsedAt: string | null;
  createdAt: string;
  rotatedAt: string | null;
}

export interface ApiLogRow {
  id: string;
  endpoint: string;
  status: number;
  latencyMs: number;
  ip: string;
  query: string | null;
  createdAt: string;
}

const A = { auth: true } as const;
const PAGE_INFO = `pageInfo { page perPage total totalPages from to clamped }`;
const KEY =
  "id merchantId merchantName keyLast4 enabled canMarketplace canBulkOrders hourlyLimit usedThisHour blocked lastUsedAt createdAt rotatedAt";

const tri = (v: string | null): boolean | undefined =>
  v === "true" ? true : v === "false" ? false : undefined;

export async function fetchApiKeys(q: URLSearchParams): Promise<TablePage<ApiKeyRow>> {
  const res = await gql<{ apiAccessKeys: { rows: ApiKeyRow[]; pageInfo: PageInfo } }>(
    `query ApiAccessKeys($page: Int, $perPage: Int, $search: String, $sort: String, $dir: SortDir,
                         $enabled: Boolean, $marketplace: Boolean) {
       apiAccessKeys(page: $page, perPage: $perPage, search: $search, sort: $sort, dir: $dir,
                     enabled: $enabled, marketplace: $marketplace) {
         rows { ${KEY} }
         ${PAGE_INFO}
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      search: q.get("search") || undefined,
      sort: q.get("sort") || undefined,
      dir: q.get("dir") === "asc" ? "asc" : "desc",
      enabled: tri(q.get("enabled")),
      marketplace: tri(q.get("marketplace")),
    },
    A,
  );
  return res.apiAccessKeys;
}

export async function fetchApiLogs(
  id: string,
  page: number,
  status?: number,
): Promise<{ rows: ApiLogRow[]; pageInfo: PageInfo }> {
  const res = await gql<{ apiAccessLogs: { rows: ApiLogRow[]; pageInfo: PageInfo } }>(
    `query ApiAccessLogs($id: ID!, $page: Int, $status: Int) {
       apiAccessLogs(id: $id, page: $page, perPage: 25, status: $status) {
         rows { id endpoint status latencyMs ip query createdAt }
         ${PAGE_INFO}
       }
     }`,
    { id, page, status },
    A,
  );
  return res.apiAccessLogs;
}

/** The plaintext key — returned ONCE; the server cannot show it again. */
export async function generateApiKey(merchantId: string): Promise<string> {
  const r = await gql<{ apiAccessGenerate: { key: string } }>(
    `mutation($merchantId: ID!) { apiAccessGenerate(merchantId: $merchantId) { id key } }`,
    { merchantId },
    A,
  );
  return r.apiAccessGenerate.key;
}

export async function regenerateApiKey(id: string): Promise<string> {
  const r = await gql<{ apiAccessRegenerate: { key: string } }>(
    `mutation($id: ID!) { apiAccessRegenerate(id: $id) { id key } }`,
    { id },
    A,
  );
  return r.apiAccessRegenerate.key;
}

const flag = (m: string) => async (id: string, enabled: boolean): Promise<void> => {
  await gql(`mutation($id: ID!, $enabled: Boolean!) { ${m}(id: $id, enabled: $enabled) }`, { id, enabled }, A);
};
export const setApiKeyEnabled = flag("apiAccessSetEnabled");
export const setApiKeyMarketplace = flag("apiAccessSetMarketplace");
export const setApiKeyBulkOrders = flag("apiAccessSetBulkOrders");

export async function setApiKeyLimit(id: string, limit: number): Promise<void> {
  await gql(`mutation($id: ID!, $limit: Int!) { apiAccessSetLimit(id: $id, limit: $limit) }`, { id, limit }, A);
}

export async function deleteApiKey(id: string): Promise<void> {
  await gql(`mutation($id: ID!) { apiAccessDelete(id: $id) }`, { id }, A);
}

export async function unblockApiKey(id: string): Promise<void> {
  await gql(`mutation($id: ID!) { apiAccessUnblock(id: $id) }`, { id }, A);
}

export async function unblockApiIp(ip: string): Promise<void> {
  await gql(`mutation($ip: String!) { apiAccessUnblockIp(ip: $ip) }`, { ip }, A);
}
