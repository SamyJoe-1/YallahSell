import { gql } from "../graphql";
import { downloadUrl } from "../api-url";
import { authStore } from "../auth-store";

/**
 * Syncing — QS inventory → our stock (row button + bulk run).
 * The bulk run is client-driven in batches so the page can show a real
 * progress bar, exactly like the order importer.
 */

export type StockSyncStatus =
  /** SCAN: one owner — its row and the total would become QS's quantity. */
  | "will_update"
  /** SCAN: several owners — only the total would change; the difference needs allocating. */
  | "will_allocate"
  /** APPLIED: row and total were set. */
  | "updated"
  /** APPLIED: several owners — the total moved, the rest waits to be allocated. */
  | "unallocated"
  | "unchanged"
  | "not_found"
  /** Single-row Syncing only. */
  | "no_account"
  | "qs_error"
  | "conflict"
  | "skipped";

export interface StockSyncOutcome {
  /** Physical SKU (073). */
  skuListId: string;
  /** The sole owner row; "" when several owners share it. */
  skuId: string;
  productId: string;
  skuCode: string;
  productTitle: string;
  countryCode: string;
  accountId: number | null;
  before: number | null;
  qsQuantity: number | null;
  after: number | null;
  owners: number;
  unallocated: number | null;
  status: StockSyncStatus;
  message: string;
}

const OUTCOME = `skuListId skuId productId skuCode productTitle countryCode accountId before qsQuantity after owners unallocated status message`;

/** Every SKU the bulk scan covers, plus a fresh scan id. */
export async function fetchStockSyncPlan(): Promise<{
  skuListIds: string[];
  scanId: string;
  batchSize: number;
}> {
  const res = await gql<{
    qsStockSyncPlan: { skuListIds: string[]; scanId: string; batchSize: number };
  }>(`query { qsStockSyncPlan { skuListIds scanId batchSize } }`, {}, { auth: true });
  return res.qsStockSyncPlan;
}

/** SCAN one batch against QS. Writes NOTHING to stock. */
export async function scanStockBatch(
  scanId: string,
  chunk: number,
  skuListIds: string[],
): Promise<StockSyncOutcome[]> {
  const res = await gql<{ qsStockScan: StockSyncOutcome[] }>(
    `mutation Scan($scanId: ID!, $chunk: Int!, $skuListIds: [ID!]!) {
       qsStockScan(scanId: $scanId, chunk: $chunk, skuListIds: $skuListIds) { ${OUTCOME} }
     }`,
    { scanId, chunk, skuListIds },
    { auth: true },
  );
  return res.qsStockScan;
}

/** APPLY chunk `chunk` of a scan — writes exactly what that scan found. Needs `stock.sync-apply`. */
export async function applyStockChunk(scanId: string, chunk: number): Promise<StockSyncOutcome[]> {
  const res = await gql<{ qsStockApply: StockSyncOutcome[] }>(
    `mutation Apply($scanId: ID!, $chunk: Int!) {
       qsStockApply(scanId: $scanId, chunk: $chunk) { ${OUTCOME} }
     }`,
    { scanId, chunk },
    { auth: true },
  );
  return res.qsStockApply;
}

/** The row button: scan + apply of ONE SKU (the owner row that was clicked). */
export async function syncStockRow(skuId: string): Promise<StockSyncOutcome | null> {
  const res = await gql<{ qsStockSyncRow: StockSyncOutcome[] }>(
    `mutation SyncRow($skuId: ID!) {
       qsStockSyncRow(skuId: $skuId) { ${OUTCOME} }
     }`,
    { skuId },
    { auth: true },
  );
  return res.qsStockSyncRow[0] ?? null;
}

/** Authenticated download — a plain link would go out without the bearer token. */
export async function downloadStockSyncReport(rows: StockSyncOutcome[]): Promise<void> {
  const res = await fetch(downloadUrl("/qs-stock-sync/report"), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${authStore.access ?? ""}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ rows }),
  });
  if (!res.ok) {
    const d = (await res.json().catch(() => null)) as { message?: string } | null;
    throw new Error(d?.message ?? "The report could not be built.");
  }
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download =
    /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ??
    "qs-stock-sync.xlsx";
  a.click();
  URL.revokeObjectURL(url);
}
