import { gql } from "../graphql";
import {
  parseSheet,
  type ImportColumn,
  type ParsedSheet,
} from "./order-intake";

/**
 * Products ▸ Bulk actions. Mirrors `backend/src/bulk-actions/*`.
 * The sheet upload reuses the order importer's XHR (real upload progress).
 */

export type BulkAction = "price" | "stock" | "status";
export type BulkMarket = "dropshipping" | "services";

/** Rows per mutation. Mirrors BULK_CHUNK_MAX on the server. */
export const BULK_CHUNK_ROWS = 200;

export function fetchBulkColumns(action: BulkAction): Promise<ImportColumn[]> {
  return gql<{ bulkActionColumns: ImportColumn[] }>(
    `query BulkActionColumns($action: String!) {
       bulkActionColumns(action: $action) { key label required hint aliases }
     }`,
    { action },
    { auth: true },
  ).then((r) => r.bulkActionColumns);
}

export function fetchBulkMerchants(
  action: BulkAction,
  search: string,
): Promise<Array<{ id: string; label: string }>> {
  return gql<{ bulkActionMerchants: Array<{ id: string; label: string }> }>(
    `query BulkActionMerchants($action: String!, $search: String) {
       bulkActionMerchants(action: $action, search: $search) { id label }
     }`,
    { action, search: search || null },
    { auth: true },
  ).then((r) => r.bulkActionMerchants);
}

export function parseBulkSheet(
  action: BulkAction,
  file: File,
  onProgress?: (fraction: number) => void,
): Promise<ParsedSheet> {
  return parseSheet(file, onProgress, {
    path: "/products/bulk/parse",
    query: `action=${action}`,
  });
}

export interface BulkRow {
  row: number;
  sku?: string;
  productId?: string;
  productPrice?: string;
  sellingPrice?: string;
  upsellPrice?: string;
  stock?: string;
  showPrice?: string;
  showStock?: string;
  visibility?: string;
  status?: string;
  /** Stock action, perishable products: expiry (ISO) of the units this row adds. */
  expiresAt?: string;
}

export interface BulkOutcome {
  row: number;
  status: "updated" | "unchanged" | "failed";
  changed: number;
  same: number;
  message: string | null;
}

export interface BulkChunkResult {
  updated: number;
  unchanged: number;
  failed: number;
  outcomes: BulkOutcome[];
}

export function runBulkChunk(input: {
  action: BulkAction;
  markets: BulkMarket[];
  merchantId: string | null;
  rows: BulkRow[];
}): Promise<BulkChunkResult> {
  return gql<{ bulkActionRun: BulkChunkResult }>(
    `mutation BulkActionRun($input: BulkActionRunInput!) {
       bulkActionRun(input: $input) {
         updated unchanged failed
         outcomes { row status changed same message }
       }
     }`,
    { input },
    { auth: true },
  ).then((r) => r.bulkActionRun);
}
