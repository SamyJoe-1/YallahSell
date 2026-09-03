import { gql } from "../graphql";
import type { TableState } from "@/components/table/types";

/** Mirrors backend/src/admin/admin.models.ts ExportJobModel. */
export interface ExportJob {
  id: string;
  status: "queued" | "running" | "ready" | "failed";
  percent: number;
  rowsDone: number;
  rowsTotal: number;
  filename?: string | null;
  downloadUrl?: string | null;
  error?: string | null;
  windowLabel?: string | null;
}

const FIELDS = `id status percent rowsDone rowsTotal filename downloadUrl error windowLabel`;

/**
 * Start an export of the CURRENT view.
 *
 * The filters go up, the columns do not: the server owns the column set per
 * kind, so the sheet is the same projection the screen is and no client can ask
 * for a field it is not allowed to read.
 */
export async function startExport(
  kind: string,
  state: TableState,
  /**
   * Rows the user ticked on the table. When non-empty the sheet is exactly
   * these; empty/undefined exports the whole filtered view.
   */
  ids?: string[],
): Promise<ExportJob> {
  const res = await gql<{ adminStartExport: ExportJob }>(
    `mutation StartExport($kind: String!, $page: Int, $perPage: Int, $search: String,
                          $sort: String, $dir: SortDir, $datePreset: DatePreset,
                          $dateFrom: String, $dateTo: String, $ids: [ID!]) {
       adminStartExport(kind: $kind, page: $page, perPage: $perPage, search: $search,
                        sort: $sort, dir: $dir, datePreset: $datePreset,
                        dateFrom: $dateFrom, dateTo: $dateTo, ids: $ids) { ${FIELDS} }
     }`,
    {
      kind,
      // Page/perPage are ignored by the job (it drains every page) but are sent
      // so the mutation takes the identical argument block as the list query —
      // one shape, no per-call special casing.
      page: 1,
      perPage: state.perPage,
      search: (state.values.search as string) || undefined,
      sort: state.sort,
      dir: state.dir,
      datePreset: state.datePreset,
      dateFrom: state.dateFrom,
      dateTo: state.dateTo,
      ids: ids && ids.length ? ids : undefined,
    },
    { auth: true },
  );
  return res.adminStartExport;
}

export async function pollExportJob(id: string): Promise<ExportJob> {
  const res = await gql<{ adminExportJob: ExportJob }>(
    `query ExportJob($id: ID!) { adminExportJob(id: $id) { ${FIELDS} } }`,
    { id },
    { auth: true },
  );
  return res.adminExportJob;
}

// ─────────────────────────────────────────────────────────────────────────────
// Orders export — its own mutation, its own `orders.export` grant.
//
// The Orders queue has ~12 filters and six sidebar views that the shared
// `AdminExportArgs` does not carry, so it cannot ride `adminStartExport`
// without the sheet silently ignoring every filter. Same job engine underneath
// (register → poll → download-once); the download URL is still `/admin/
// exports/:id`, authorised by the per-job owner check, so `download()` in
// ExportDialog is unchanged.
// ─────────────────────────────────────────────────────────────────────────────

const ORDER_EXPORT_VARS =
  "$page: Int, $perPage: Int, $search: String, $sort: String, $dir: SortDir, " +
  "$datePreset: DatePreset, $dateFrom: String, $dateTo: String, " +
  "$status: OrderStatus, $statuses: [OrderStatus!], $type: OrderType, " +
  "$countryId: Int, $cityId: ID, $agentId: ID, $unassigned: Boolean, $merchantId: ID, " +
  "$cancelReasonId: Int, $productIds: [Int!], $skuIds: [ID!], " +
  "$callCount: String, $dateField: OrderDateField, $ids: [ID!]";
const ORDER_EXPORT_ARGS =
  "page: $page, perPage: $perPage, search: $search, sort: $sort, dir: $dir, " +
  "datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo, " +
  "status: $status, statuses: $statuses, type: $type, countryId: $countryId, " +
  "cityId: $cityId, agentId: $agentId, unassigned: $unassigned, merchantId: $merchantId, " +
  "cancelReasonId: $cancelReasonId, productIds: $productIds, skuIds: $skuIds, " +
  "callCount: $callCount, dateField: $dateField, ids: $ids";

export async function startOrdersExport(
  args: Record<string, unknown>,
): Promise<ExportJob> {
  const res = await gql<{ ordersStartExport: ExportJob }>(
    `mutation StartOrdersExport(${ORDER_EXPORT_VARS}) {
       ordersStartExport(${ORDER_EXPORT_ARGS}) { ${FIELDS} }
     }`,
    { page: 1, ...args },
    { auth: true },
  );
  return res.ordersStartExport;
}

export async function pollOrdersExportJob(id: string): Promise<ExportJob> {
  const res = await gql<{ ordersExportJob: ExportJob }>(
    `query OrdersExportJob($id: ID!) { ordersExportJob(id: $id) { ${FIELDS} } }`,
    { id },
    { auth: true },
  );
  return res.ordersExportJob;
}
