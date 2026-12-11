import { gql } from "../graphql";

/**
 * Perishable stock (migration 138). Mirrors `backend/src/perishable/*`.
 * Batches are served OPEN only today; the closed fields are nullable so a
 * history can be added without a breaking change.
 */

export interface PerishableBatch {
  id: string;
  skuId: string;
  skuCode: string;
  qty: number;
  remaining: number;
  /** ISO date-time. */
  expiresAt: string;
  closedAt: string | null;
  closedReason: "expired" | "reset" | string | null;
  expiredQty: number | null;
  source: "manual" | "split" | string;
}

const BATCH_FIELDS = `id skuId skuCode qty remaining expiresAt closedAt closedReason expiredQty source`;

export async function fetchPerishableBatches(productId: number): Promise<PerishableBatch[]> {
  const res = await gql<{ perishableBatches: PerishableBatch[] }>(
    `query PerishableBatches($productId: Int!) { perishableBatches(productId: $productId) { ${BATCH_FIELDS} } }`,
    { productId },
    { auth: true },
  );
  return res.perishableBatches;
}

/** Bulk toggle from the Products list. Returns how many products changed. */
export async function setProductsPerishable(ids: number[], on: boolean): Promise<number> {
  const res = await gql<{ productsSetPerishable: number }>(
    `mutation SetPerishable($input: PerishableSetInput!) { productsSetPerishable(input: $input) }`,
    { input: { ids, on } },
    { auth: true },
  );
  return res.productsSetPerishable;
}

export async function resetPerishable(productId: number, skuId: string): Promise<PerishableBatch[]> {
  const res = await gql<{ perishableReset: PerishableBatch[] }>(
    `mutation PerishableReset($productId: Int!, $skuId: ID!) { perishableReset(productId: $productId, skuId: $skuId) { ${BATCH_FIELDS} } }`,
    { productId, skuId },
    { auth: true },
  );
  return res.perishableReset;
}

export async function splitPerishable(input: {
  productId: number;
  skuId: string;
  parts: Array<{ qty: number; expiresAt: string }>;
}): Promise<PerishableBatch[]> {
  const res = await gql<{ perishableSplit: PerishableBatch[] }>(
    `mutation PerishableSplit($input: PerishableSplitInput!) { perishableSplit(input: $input) { ${BATCH_FIELDS} } }`,
    { input },
    { auth: true },
  );
  return res.perishableSplit;
}

/** Compare-and-swap: refused when `expectedValue` is no longer what the row holds. */
export async function setSkuExpiredStock(input: {
  skuId: string;
  value: number;
  expectedValue: number;
}): Promise<{ skuId: string; expiredStock: number }> {
  const res = await gql<{ skuSetExpiredStock: { skuId: string; expiredStock: number } }>(
    `mutation SkuExpired($input: SkuExpiredStockInput!) { skuSetExpiredStock(input: $input) { skuId expiredStock } }`,
    { input },
    { auth: true },
  );
  return res.skuSetExpiredStock;
}

/** Days a batch counts as "expiring soon" (amber) / "recently expired" (red). */
export const AMBER_DAYS = 30;
export const RED_DAYS = 7;

export type PerishableTone = "fine" | "soon" | "expired";


export interface PerishableStatus {
  productId: number;
  perishable: boolean;
  /** ISO; soonest open batch expiry. */
  nextExpiryAt: string | null;
  /** ISO; most recent batch that expired. */
  lastExpiredAt: string | null;
  skus: Array<{ skuId: string; expiredStock: number }>;
}

/** Server cap on `productIds` per call. */
export const STATUS_MAX_IDS = 100;

/** One call per page of rows (chunked at the server cap). Empty input = no request. */
export async function fetchPerishableStatus(productIds: number[]): Promise<PerishableStatus[]> {
  const ids = [...new Set(productIds)].filter((n) => Number.isInteger(n) && n > 0);
  if (ids.length === 0) return [];
  const chunks: number[][] = [];
  for (let i = 0; i < ids.length; i += STATUS_MAX_IDS) chunks.push(ids.slice(i, i + STATUS_MAX_IDS));
  const pages = await Promise.all(
    chunks.map((c) =>
      gql<{ perishableStatus: PerishableStatus[] }>(
        `query PerishableStatus($ids: [Int!]!) {
           perishableStatus(productIds: $ids) {
             productId perishable nextExpiryAt lastExpiredAt skus { skuId expiredStock }
           }
         }`,
        { ids: c },
        { auth: true },
      ).then((r) => r.perishableStatus),
    ),
  );
  return pages.flat();
}

/** Icon tone from the status dates: red = expired within 7d, amber = next expiry within 30d. */
export function statusTone(
  s: Pick<PerishableStatus, "nextExpiryAt" | "lastExpiredAt"> | null | undefined,
  now: number = Date.now(),
): PerishableTone {
  if (!s) return "fine";
  const day = 86_400_000;
  if (s.lastExpiredAt) {
    const at = new Date(s.lastExpiredAt).getTime();
    if (at <= now && now - at <= RED_DAYS * day) return "expired";
  }
  if (s.nextExpiryAt) {
    const at = new Date(s.nextExpiryAt).getTime();
    if (at > now && at - now <= AMBER_DAYS * day) return "soon";
  }
  return "fine";
}
