import { gql } from "../graphql";
import type { PageInfo, TablePage } from "@/components/table/types";
import type { ExportJob } from "./exports";
import type { ManualTxnInput, TxnExtraDetail } from "./wallet";

/**
 * Trader wallet (140): its own API, separate from the merchant wallet
 * (`wallet.ts`). Every money field is a decimal string and stays one: `*Base`
 * is USD, `*Src` is the same money in `currencyCode`.
 */

export type TraderTxnKind = "order" | "refund" | "withdrawal" | "compensate" | "deduct";
export type TraderTxnStatus = "approved" | "pending" | "rejected";

export interface TraderWalletStage {
  orders: number;
  pieces: number;
  base: string;
  src: string;
  currencyCode: string;
}

export interface TraderWalletOverview {
  traderId: number;
  traderName: string;
  traderCode: string;
  currencyCode: string;
  dueSrc: string;
  dueBase: string;
  withdrawnSrc: string;
  withdrawnBase: string;
  availableSrc: string;
  availableBase: string;
  dispatching: TraderWalletStage;
  delivered: TraderWalletStage;
  returned: TraderWalletStage;
  /** Pieces in the Transit pop-up (orders still unpaid). */
  transitPieces: number;
}

export interface TraderTxnRow {
  id: string;
  kind: TraderTxnKind;
  label: string;
  status: TraderTxnStatus;
  traderId: number;
  orderId: string | null;
  orderStatus: string | null;
  countryCode: string | null;
  countryName: string | null;
  qty: number;
  grossBase: string;
  grossSrc: string;
  currencyCode: string;
  exchangeRate: string;
  note: string | null;
  proofUrl: string | null;
  details: TxnExtraDetail[] | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface TraderTxnDetail {
  row: TraderTxnRow;
  traderName: string;
  traderCode: string;
  lines: Array<{
    productId: number;
    skuId: string;
    title: string | null;
    skuCode: string | null;
    kind: string;
    qty: number;
    unit: string;
    total: string;
  }>;
  createdByLabel: string | null;
  decidedByLabel: string | null;
  balanceBeforeBase: string;
  balanceAfterBase: string;
  balanceBeforeSrc: string | null;
  balanceAfterSrc: string | null;
  balanceCurrency: string | null;
  replacesTxnId: string | null;
  replacedByTxnId: string | null;
  canReview: boolean;
  canCorrect: boolean;
}

export interface TraderWalletTotal {
  currencyCode: string;
  count: number;
  qty: number;
  amount: string;
  amountBase: string;
}

export interface TraderWalletCountry {
  id: number;
  code: string;
  nameEn: string;
  nameAr: string;
}

export interface TraderWalletProduct {
  id: number;
  titleEn: string;
  titleAr: string;
}

export interface TraderDispatched {
  rows: Array<{
    orderId: string;
    status: string;
    items: Array<{ sku: string; qty: number }>;
    amounts: Array<{ amount: string; currencyCode: string }>;
  }>;
  totals: Array<{
    currencyCode: string | null;
    count: number;
    qty: number;
    amount: string | null;
  }>;
}

const AUTH = { auth: true } as const;
const STAGE = `{ orders pieces base src currencyCode }`;
const ROW_FIELDS = `
  id kind label status traderId orderId orderStatus countryCode countryName qty
  grossBase grossSrc currencyCode exchangeRate note proofUrl details { key value } createdAt decidedAt
`;

/** The cards. With the table's query they follow its filters; without = the whole wallet. */
export function fetchTraderWallet(
  traderId: number,
  q = new URLSearchParams(),
): Promise<TraderWalletOverview> {
  return gql<{ traderWalletOverview: TraderWalletOverview }>(
    `query TraderWalletOverview(${LIST_VARS}) {
       traderWalletOverview(${LIST_ARGS}) {
         traderId traderName traderCode currencyCode
         dueSrc dueBase withdrawnSrc withdrawnBase availableSrc availableBase
         dispatching ${STAGE} delivered ${STAGE} returned ${STAGE} transitPieces
       }
     }`,
    { ...listVars(q), traderId },
    AUTH,
  ).then((r) => r.traderWalletOverview);
}

const LIST_VARS =
  "$page: Int, $perPage: Int, $search: String, $sort: String, $dir: SortDir, " +
  "$datePreset: DatePreset, $dateFrom: String, $dateTo: String, " +
  "$traderId: Int!, $status: TraderWalletTxnStatus, $kind: TraderWalletTxnKind, " +
  "$orderIds: [String!], $countryIds: [Int!], $productIds: [Int!]";
const LIST_ARGS =
  "page: $page, perPage: $perPage, search: $search, sort: $sort, dir: $dir, " +
  "datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo, " +
  "traderId: $traderId, status: $status, kind: $kind, " +
  "orderIds: $orderIds, countryIds: $countryIds, productIds: $productIds";

function listVars(q: URLSearchParams): Record<string, unknown> {
  const countryIds = q.getAll("countryIds").map(Number).filter(Number.isInteger);
  const productIds = q.getAll("productIds").map(Number).filter(Number.isInteger);
  return {
    page: Number(q.get("page") ?? 1) || 1,
    perPage: Number(q.get("perPage") ?? 25) || 25,
    search: q.get("search") || undefined,
    sort: q.get("sort") || undefined,
    dir: q.get("dir") === "asc" ? "asc" : "desc",
    datePreset: q.get("date") || "all",
    dateFrom: q.get("from") || undefined,
    dateTo: q.get("to") || undefined,
    traderId: Number(q.get("traderId")),
    status: q.get("status") || undefined,
    kind: q.get("kind") || undefined,
    orderIds: q.getAll("orderIds").length ? q.getAll("orderIds") : undefined,
    countryIds: countryIds.length ? countryIds : undefined,
    productIds: productIds.length ? productIds : undefined,
  };
}

export function fetchTraderTxns(q: URLSearchParams): Promise<TablePage<TraderTxnRow>> {
  return gql<{ traderWalletTransactions: { rows: TraderTxnRow[]; pageInfo: PageInfo } }>(
    `query TraderWalletTransactions(${LIST_VARS}) {
       traderWalletTransactions(${LIST_ARGS}) {
         rows { ${ROW_FIELDS} }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    listVars(q),
    AUTH,
  ).then((r) => r.traderWalletTransactions);
}

/** Approved rows over the WHOLE filtered set, one line per currency. */
export function fetchTraderTotals(q: URLSearchParams): Promise<TraderWalletTotal[]> {
  return gql<{ traderWalletTotals: TraderWalletTotal[] }>(
    `query TraderWalletTotals(${LIST_VARS}) {
       traderWalletTotals(${LIST_ARGS}) { currencyCode count qty amount amountBase }
     }`,
    listVars(q),
    AUTH,
  ).then((r) => r.traderWalletTotals);
}

export function fetchTraderWalletCountries(traderId: number): Promise<TraderWalletCountry[]> {
  return gql<{ traderWalletCountries: TraderWalletCountry[] }>(
    `query TraderWalletCountries($traderId: Int!) {
       traderWalletCountries(traderId: $traderId) { id code nameEn nameAr }
     }`,
    { traderId },
    AUTH,
  ).then((r) => r.traderWalletCountries);
}

/** The products linked to this trader. */
export function fetchTraderWalletProducts(traderId: number): Promise<TraderWalletProduct[]> {
  return gql<{ traderWalletProducts: TraderWalletProduct[] }>(
    `query TraderWalletProducts($traderId: Int!) {
       traderWalletProducts(traderId: $traderId) { id titleEn titleAr }
     }`,
    { traderId },
    AUTH,
  ).then((r) => r.traderWalletProducts);
}

export function fetchTraderDispatched(traderId: number): Promise<TraderDispatched> {
  return gql<{ traderWalletDispatched: TraderDispatched }>(
    `query TraderWalletDispatched($traderId: Int!) {
       traderWalletDispatched(traderId: $traderId) {
         rows { orderId status items { sku qty } amounts { amount currencyCode } }
         totals { currencyCode count qty amount }
       }
     }`,
    { traderId },
    AUTH,
  ).then((r) => r.traderWalletDispatched);
}

export interface TraderDeliveredPage {
  rows: Array<{
    orderId: string;
    items: Array<{ sku: string; qty: number }>;
    amounts: Array<{ amount: string; currencyCode: string }>;
    paid: boolean;
    createdAt: string;
    updatedAt: string;
  }>;
  pageInfo: PageInfo;
  /** Over every page. */
  totalPieces: number;
  totalAmounts: Array<{ amount: string; currencyCode: string }>;
}

/** Delivered orders under the same filters as the cards. */
export function fetchTraderDelivered(q: URLSearchParams): Promise<TraderDeliveredPage> {
  return gql<{ traderWalletDelivered: TraderDeliveredPage }>(
    `query TraderWalletDelivered(${LIST_VARS}) {
       traderWalletDelivered(${LIST_ARGS}) {
         rows {
           orderId items { sku qty } amounts { amount currencyCode } paid createdAt updatedAt
         }
         pageInfo { page perPage total totalPages from to clamped }
         totalPieces totalAmounts { amount currencyCode }
       }
     }`,
    listVars(q),
    AUTH,
  ).then((r) => r.traderWalletDelivered);
}

/** One line of /traders: the unfiltered wallet of that trader. */
export interface TraderListStat {
  traderId: number;
  currencyCode: string;
  availableSrc: string;
  availableBase: string;
  dispatching: { orders: number; pieces: number };
  delivered: { orders: number; pieces: number };
  returned: { orders: number; pieces: number };
}

export function fetchTraderListStats(ids: number[]): Promise<TraderListStat[]> {
  return gql<{ traderListStats: TraderListStat[] }>(
    `query TraderListStats($ids: [Int!]!) {
       traderListStats(ids: $ids) {
         traderId currencyCode availableSrc availableBase
         dispatching { orders pieces } delivered { orders pieces } returned { orders pieces }
       }
     }`,
    { ids },
    AUTH,
  ).then((r) => r.traderListStats);
}

export function fetchTraderTxn(id: string): Promise<TraderTxnDetail> {
  return gql<{ traderWalletTransaction: TraderTxnDetail }>(
    `query TraderWalletTransaction($id: ID!) {
       traderWalletTransaction(id: $id) {
         row { ${ROW_FIELDS} }
         traderName traderCode
         lines { productId skuId title skuCode kind qty unit total }
         createdByLabel decidedByLabel
         balanceBeforeBase balanceAfterBase balanceBeforeSrc balanceAfterSrc balanceCurrency
         replacesTxnId replacedByTxnId canReview canCorrect
       }
     }`,
    { id },
    AUTH,
  ).then((r) => r.traderWalletTransaction);
}

/** PDF of exactly what the table is filtered to. Poll with `pollExportJob`. */
export function startTraderStatement(q: URLSearchParams): Promise<ExportJob> {
  return gql<{ traderWalletStartStatement: ExportJob }>(
    `mutation TraderWalletStartStatement(${LIST_VARS}) {
       traderWalletStartStatement(${LIST_ARGS}) {
         id status percent rowsDone rowsTotal filename downloadUrl error windowLabel
       }
     }`,
    listVars(q),
    AUTH,
  ).then((r) => r.traderWalletStartStatement);
}

export async function setTraderTxnStatus(
  txnId: string,
  status: TraderTxnStatus,
  note: string | null = null,
): Promise<void> {
  await gql(
    `mutation SetTraderWalletTxnStatus($input: SetTraderWalletTxnStatusInput!) {
       setTraderWalletTxnStatus(input: $input)
     }`,
    { input: { txnId, status, note } },
    AUTH,
  );
}

export async function correctTraderTxn(
  txnId: string,
  amount: string,
  note: string,
): Promise<void> {
  await gql(
    `mutation CorrectTraderWalletTxn($input: CorrectTraderWalletTxnInput!) {
       correctTraderWalletTxn(input: $input)
     }`,
    { input: { txnId, amount, note } },
    AUTH,
  );
}

export async function traderWithdraw(input: {
  traderId: number;
  amount: string;
  currencyCode: string;
  note: string | null;
  proofPath: string | null;
  idemKey: string;
}): Promise<void> {
  await gql(
    `mutation TraderWithdraw($input: TraderWithdrawInput!) { traderWithdraw(input: $input) }`,
    { input },
    AUTH,
  );
}

export function createManualTraderTxn(
  input: ManualTxnInput & { traderId: string },
): Promise<unknown> {
  return gql(
    `mutation CreateManualTraderTxn($input: CreateManualTraderTxnInput!) {
       createManualTraderTxn(input: $input)
     }`,
    { input },
    AUTH,
  );
}

// ── Due Trader (the product dialog) ─────────────────────────────────────────

export interface ProductTraderDues {
  /** One row per country the product has SKUs in. */
  rows: Array<{
    countryId: number;
    countryCode: string;
    nameEn: string;
    nameAr: string;
    /** Null = not set, nothing is paid. */
    amount: string | null;
    currencyCode: string;
  }>;
  currencies: Array<{ code: string; rate: string }>;
  /** The linked traders; empty = nobody will be paid. */
  traders: Array<{ id: number; name: string }>;
  /** The one who is paid. Null = several are linked and none is chosen yet. */
  traderId: number | null;
}

export function fetchProductTraderDues(productId: number): Promise<ProductTraderDues> {
  return gql<{ productTraderDues: ProductTraderDues }>(
    `query ProductTraderDues($productId: Int!) {
       productTraderDues(productId: $productId) {
         rows { countryId countryCode nameEn nameAr amount currencyCode }
         currencies { code rate }
         traders { id name }
         traderId
       }
     }`,
    { productId },
    AUTH,
  ).then((r) => r.productTraderDues);
}

export async function saveProductTraderDues(
  productId: number,
  traderId: number | null,
  rows: Array<{ countryId: number; amount: string | null; currencyCode: string }>,
): Promise<void> {
  await gql(
    `mutation SaveProductTraderDues($input: SaveProductTraderDuesInput!) {
       saveProductTraderDues(input: $input)
     }`,
    { input: { productId, traderId, rows } },
    AUTH,
  );
}

export interface TraderStatus {
  traderId: number;
  status: "active" | "idle" | "inactive";
}

export async function fetchTraderStatuses(ids: number[]): Promise<TraderStatus[]> {
  const res = await gql<{ traderStatuses: TraderStatus[] }>(
    `query TraderStatuses($ids: [Int!]!) { traderStatuses(ids: $ids) { traderId status } }`,
    { ids },
    { auth: true },
  );
  return res.traderStatuses;
}
