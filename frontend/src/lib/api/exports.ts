import { gql } from "../graphql";
import { excludeArg, excludeVar } from "./orders";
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
/**
 * Every extra field the shared `adminStartExport` mutation carries, beyond
 * the base list args — one flat list, kept in lockstep with
 * `backend/src/admin/admin.args.ts` `AdminExportArgs`. Each name is exactly
 * the `FilterDef.key` / `state.values` key that section's own filter panel
 * already uses, so sending them is a generic loop, never per-page code — a
 * page gains export-under-filters automatically the moment its filter's
 * `key` matches one of these names.
 */
const EXTRA_EXPORT_FIELDS = [
  "categoryIds",
  "availability",
  "inStock",
  "hasOrders",
  "merchantId",
  "saleType",
  "traderIds",
  "countryCode",
  "roleKeys",
  "verified",
  "active",
  "toCountryCode",
  "scope",
  "group",
  "status",
  "service",
  "hasAccount",
  // Wallet transactions (backend field names — see the alias note below)
  "txnStatus",
  "txnKind",
  "docType",
  "orderRef",
  "category",
  "currencyCode",
  "minAmount",
  "maxAmount",
  "orderIds",
  "countryIds",
  "productIds",
  "userId",
] as const;

const EXTRA_EXPORT_VARS = EXTRA_EXPORT_FIELDS.map((f) => {
  switch (f) {
    case "userId":
      // Backend declares `userId: ID` (AdminExportArgs); GraphQL rejects a
      // String variable in an ID position.
      return `$${f}: ID`;
    case "roleKeys":
    case "orderIds":
      return `$${f}: [String!]`;
    case "countryIds":
    case "traderIds":
    case "categoryIds":
    case "productIds":
      return `$${f}: [Int!]`;
    case "availability":
    case "inStock":
    case "hasOrders":
    case "verified":
    case "active":
    case "hasAccount":
      return `$${f}: Boolean`;
    default:
      return `$${f}: String`;
  }
}).join(", ");
const EXTRA_EXPORT_ARGS = EXTRA_EXPORT_FIELDS.map((f) => `${f}: $${f}`).join(", ");

const BOOL_FIELDS = new Set(["availability", "inStock", "hasOrders", "verified", "active", "hasAccount"]);

/**
 * The Wallet page's own filter panel uses `status` / `kind` as its
 * `FilterDef.key`s, same as every other page's own filter names — but on the
 * shared `AdminExportArgs` those two names are already taken (the mutation's
 * `kind` discriminator, and Users'/Service-Requests' shared `status`), so the
 * wire names are `txnStatus`/`txnKind`. This is the one place that alias has
 * to be spelled out, for exactly that reason — every other field name is
 * identical on both sides.
 */
const WALLET_TXN_ALIAS: Record<string, string> = { status: "txnStatus", kind: "txnKind" };

/**
 * Same coercion `fetchProducts`/etc. already do per field from a URL string —
 * reused here so export reads the identical `state.values` bag the on-screen
 * list query reads, not a re-typed copy of it.
 */
function coerceExtra(kind: string, state: TableState): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const alias =
    kind === "wallet-txn" || kind === "trader-wallet-txn" ? WALLET_TXN_ALIAS : undefined;
  for (const [stateKey, v] of Object.entries(state.values)) {
    if (v === undefined || v === "") continue;
    // The Products filter's URL/state keys are `traderId` / `categoryId` (kept
    // so old links still resolve); the wire fields are the plural lists.
    const key =
      stateKey === "traderId"
        ? "traderIds"
        : stateKey === "categoryId"
          ? "categoryIds"
          : (alias?.[stateKey] ?? stateKey);
    if (!(EXTRA_EXPORT_FIELDS as readonly string[]).includes(key)) continue;
    // Likewise the Orders "Trader" filter: `traderIds` belongs to Products and the trader wallet.
    if (key === "traderIds" && kind !== "products" && kind !== "trader-wallet-txn") continue;
    // Orders and Clients have a filter of the same name that their export does not take.
    if (key === "productIds" && kind !== "trader-wallet-txn") continue;
    if (BOOL_FIELDS.has(key)) out[key] = v === "true";
    else if (["countryIds", "traderIds", "categoryIds", "productIds"].includes(key)) {
      const ids = (Array.isArray(v) ? v : [v]).map(Number).filter(Number.isInteger);
      if (ids.length) out[key] = ids;
    } else if (key === "orderIds") {
      const ids = (Array.isArray(v) ? v : [v]).map(String).filter(Boolean);
      if (ids.length) out[key] = ids;
    } else out[key] = v;
  }
  return out;
}

export async function startExport(
  kind: string,
  state: TableState,
  /**
   * Rows the user ticked on the table. When non-empty the sheet is exactly
   * these; empty/undefined exports the whole filtered view.
   */
  ids?: string[],
  /** Export Center kinds only. */
  format?: "csv" | "xlsx" | "xls" | "pdf" | "xml" | "json" | "url",
): Promise<ExportJob> {
  const res = await gql<{ adminStartExport: ExportJob }>(
    `mutation StartExport($kind: String!, $page: Int, $perPage: Int, $search: String,
                          $sort: String, $dir: SortDir, $datePreset: DatePreset,
                          $dateFrom: String, $dateTo: String, $ids: [ID!], $format: String, ${EXTRA_EXPORT_VARS}) {
       adminStartExport(kind: $kind, page: $page, perPage: $perPage, search: $search,
                        sort: $sort, dir: $dir, datePreset: $datePreset,
                        dateFrom: $dateFrom, dateTo: $dateTo, ids: $ids, format: $format, ${EXTRA_EXPORT_ARGS}) { ${FIELDS} }
     }`,
    {
      kind,
      format,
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
      // The SAME filter values the on-screen list query is already reading
      // off `state.values` — never re-declared per page.
      ...coerceExtra(kind, state),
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
  "$status: OrderStatus, $statuses: [OrderStatus!], $finished: Boolean, $finishedOnly: Boolean, $type: OrderType, $types: [OrderType!], " +
  "$countryId: Int, $cityId: ID, $agentId: ID, $unassigned: Boolean, $merchantId: ID, $merchantIds: [ID!], $agencyId: ID, " +
  "$cancelReasonId: Int, $productIds: [Int!], $skuIds: [ID!], $traderId: Int, " +
  "$callCount: String, $payment: String, $dateField: OrderDateField, $cold: Boolean, $skipHidden: Boolean, $ids: [ID!], $columns: [String!]";
const ORDER_EXPORT_ARGS =
  "page: $page, perPage: $perPage, search: $search, sort: $sort, dir: $dir, " +
  "datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo, " +
  "status: $status, statuses: $statuses, finished: $finished, finishedOnly: $finishedOnly, type: $type, types: $types, countryId: $countryId, " +
  "cityId: $cityId, agentId: $agentId, unassigned: $unassigned, merchantId: $merchantId, merchantIds: $merchantIds, agencyId: $agencyId, " +
  "cancelReasonId: $cancelReasonId, productIds: $productIds, skuIds: $skuIds, traderId: $traderId, " +
  "callCount: $callCount, payment: $payment, dateField: $dateField, cold: $cold, skipHidden: $skipHidden, ids: $ids, columns: $columns";

export async function startOrdersExport(
  args: Record<string, unknown>,
): Promise<ExportJob> {
  // GraphQL silently ignores variables the operation does not declare, which
  // turns a forgotten filter into "export EVERYTHING". Refuse instead.
  const vars = ORDER_EXPORT_VARS + excludeVar(args.exclude);
  const declared = new Set([...vars.matchAll(/\$(\w+):/g)].map((m) => m[1]));
  const dropped = Object.entries(args)
    .filter(([k, v]) => v !== undefined && !declared.has(k))
    .map(([k]) => k);
  if (dropped.length) {
    throw new Error(`Export filter not supported: ${dropped.join(", ")}`);
  }
  const res = await gql<{ ordersStartExport: ExportJob }>(
    `mutation StartOrdersExport(${vars}) {
       ordersStartExport(${ORDER_EXPORT_ARGS}${excludeArg(args.exclude)}) { ${FIELDS} }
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
