import type { TablePage } from "@/components/table/types";
import { fetchApiKeys, type ApiKeyRow } from "./apiAccess";
import { fetchCustomPlatforms, type CustomPlatform } from "./customPlatform";

/**
 * API Access hub = the public-API key (one per merchant) joined with the
 * Custom Platform stores of that merchant. Pure frontend join of two existing
 * queries — no backend behaviour changes. Cold admin path: both lists are small
 * (one key per merchant, a few dozen stores), so they are fetched whole and
 * filtered / sorted / paged here in the usual TablePage shape.
 */
export interface HubRow {
  /** Route key: `m<merchantId>` or, for a store not linked to a merchant, `s<storeId>`. */
  key: string;
  merchantId: string | null;
  merchantName: string | null;
  apiKey: ApiKeyRow | null;
  stores: CustomPlatform[];
  createdAt: string;
  lastUsedAt: string | null;
}

export type HubStatus = "active" | "disabled" | "blocked" | "nokey";

export const hubStatus = (r: HubRow): HubStatus =>
  !r.apiKey ? "nokey" : r.apiKey.blocked ? "blocked" : r.apiKey.enabled ? "active" : "disabled";

async function allKeys(): Promise<ApiKeyRow[]> {
  const out: ApiKeyRow[] = [];
  for (let page = 1; page <= 50; page++) {
    const q = new URLSearchParams({ page: String(page), perPage: "100" });
    const res = await fetchApiKeys(q);
    out.push(...res.rows);
    if (page >= res.pageInfo.totalPages) break;
  }
  return out;
}

export async function loadHubRows(): Promise<HubRow[]> {
  const [keys, stores] = await Promise.all([allKeys(), fetchCustomPlatforms().catch(() => [] as CustomPlatform[])]);
  const keyOf = new Map(keys.map((k) => [k.merchantId, k]));
  const rows: HubRow[] = [];
  const withStore = new Set<string>();
  // ONE integration = one store (+ the merchant's key). A key with no store yet is its own row.
  for (const s of stores) {
    const k = s.marketerId ? (keyOf.get(s.marketerId) ?? null) : null;
    if (s.marketerId) withStore.add(s.marketerId);
    rows.push({
      key: `s${s.id}`,
      merchantId: s.marketerId,
      merchantName: s.marketerName ?? k?.merchantName ?? null,
      apiKey: k,
      stores: [s],
      createdAt: s.createdAt,
      lastUsedAt: k?.lastUsedAt ?? null,
    });
  }
  for (const k of keys) {
    if (withStore.has(k.merchantId)) continue;
    rows.push({
      key: `m${k.merchantId}`,
      merchantId: k.merchantId,
      merchantName: k.merchantName,
      apiKey: k,
      stores: [],
      createdAt: k.createdAt,
      lastUsedAt: k.lastUsedAt,
    });
  }
  return rows;
}

const nameOf = (r: HubRow): string => r.stores.map((s) => s.name).join(", ") || r.merchantName || "";

export async function loadHub(q: URLSearchParams): Promise<TablePage<HubRow>> {
  const search = (q.get("search") ?? "").trim().toLowerCase();
  const status = q.get("status");
  const store = q.get("store");
  const all = await loadHubRows();
  const rows = all.filter(
    (r) =>
      (!search ||
        nameOf(r).toLowerCase().includes(search) ||
        (r.merchantName ?? "").toLowerCase().includes(search) ||
        (r.merchantId ?? "") === search ||
        r.stores.some((s) => s.baseUrl.toLowerCase().includes(search)) ||
        (r.apiKey?.keyLast4 ?? "").toLowerCase() === search) &&
      (!status || hubStatus(r) === status) &&
      (store !== "1" || r.stores.length > 0) &&
      (store !== "0" || r.stores.length === 0),
  );
  const sort = q.get("sort");
  const dir = q.get("dir") === "asc" ? 1 : -1;
  const val = (r: HubRow): string =>
    sort === "name" ? nameOf(r).toLowerCase() : sort === "lastUsedAt" ? r.lastUsedAt ?? "" : r.createdAt;
  rows.sort((a, b) => (val(a) < val(b) ? -dir : val(a) > val(b) ? dir : 0));

  const perPage = Number(q.get("perPage") ?? 25) || 25;
  const totalPages = Math.max(1, Math.ceil(rows.length / perPage));
  const page = Math.min(Math.max(Number(q.get("page") ?? 1) || 1, 1), totalPages);
  const start = (page - 1) * perPage;
  const slice = rows.slice(start, start + perPage);
  return {
    rows: slice,
    pageInfo: { page, perPage, total: rows.length, totalPages, from: slice.length ? start + 1 : 0, to: start + slice.length, clamped: false },
  };
}
