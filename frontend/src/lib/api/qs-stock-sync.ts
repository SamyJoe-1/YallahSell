import { gql } from "../graphql";
import { downloadUrl } from "../api-url";
import { authStore } from "../auth-store";

/**
 * Syncing — QS inventory → our stock (row button + bulk run).
 * The bulk run is client-driven in batches so the page can show a real
 * progress bar, exactly like the order importer.
 */

export type StockSyncStatus =
  | "updated"
  | "unchanged"
  | "not_found"
  | "no_account"
  | "qs_error"
  | "conflict"
  | "skipped";

export interface StockSyncOutcome {
  skuId: string;
  productId: string;
  skuCode: string;
  productTitle: string;
  countryCode: string;
  accountId: number | null;
  before: number | null;
  qsQuantity: number | null;
  after: number | null;
  status: StockSyncStatus;
  message: string;
}

const OUTCOME = `skuId productId skuCode productTitle countryCode accountId before qsQuantity after status message`;

export async function fetchStockSyncPlan(): Promise<{
  skuIds: string[];
  uniqueCodes: number;
  batchSize: number;
}> {
  const res = await gql<{
    qsStockSyncPlan: { skuIds: string[]; uniqueCodes: number; batchSize: number };
  }>(`query { qsStockSyncPlan { skuIds uniqueCodes batchSize } }`, {}, { auth: true });
  return res.qsStockSyncPlan;
}

export async function syncStockBatch(
  skuIds: string[],
  bulk: boolean,
): Promise<StockSyncOutcome[]> {
  const res = await gql<{ qsStockSyncBatch: StockSyncOutcome[] }>(
    `mutation Sync($skuIds: [ID!]!, $bulk: Boolean!) {
       qsStockSyncBatch(skuIds: $skuIds, bulk: $bulk) { ${OUTCOME} }
     }`,
    { skuIds, bulk },
    { auth: true },
  );
  return res.qsStockSyncBatch;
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
