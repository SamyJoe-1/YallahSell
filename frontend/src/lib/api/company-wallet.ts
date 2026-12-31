import { gql } from "../graphql";
import type { PageInfo, TablePage, TableState } from "@/components/table/types";
import type { ExportJob } from "./exports";
import type { WalletDispatchedRow, WalletDispatchedTotal, WalletTxnRow } from "./wallet";

/**
 * Yallahsell Wallet: every merchant's wallet transactions, with the fees as the
 * company's profit. Read-only. Money stays a string, as in `wallet.ts`.
 */
export interface CompanyWalletCard {
  /** USD. */
  base: string;
  /** Local money when everything behind the card is one currency, else USD. */
  amount: string;
  currency: string;
}

export interface CompanyWalletSummary {
  orders: CompanyWalletCard;
  fees: CompanyWalletCard;
  withdrawn: CompanyWalletCard;
  totals: { currencyCode: string; cod: string; fees: string }[];
}

export interface CompanyWalletFeeOption {
  key: string;
  label: string;
  labelKey: string | null;
}

const FILTER_VARS =
  "$search: String, $datePreset: DatePreset, $dateFrom: String, $dateTo: String, " +
  "$status: WalletTxnStatus, $docType: WalletDocType, $category: WalletCategory, " +
  "$orderIds: [String!], $countryIds: [Int!], $merchantIds: [ID!], $feeKeys: [String!], $showIn: String";
const FILTER_ARGS =
  "search: $search, datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo, " +
  "status: $status, docType: $docType, category: $category, " +
  "orderIds: $orderIds, countryIds: $countryIds, merchantIds: $merchantIds, feeKeys: $feeKeys, showIn: $showIn";

function filterVars(q: URLSearchParams): Record<string, unknown> {
  const many = (k: string) => (q.getAll(k).length ? q.getAll(k) : undefined);
  return {
    search: q.get("search") || undefined,
    datePreset: q.get("date") || "all",
    dateFrom: q.get("from") || undefined,
    dateTo: q.get("to") || undefined,
    status: q.get("status") || undefined,
    docType: q.get("docType") || undefined,
    category: q.get("category") || undefined,
    orderIds: many("orderIds"),
    countryIds: many("countryIds")?.map(Number).filter(Number.isInteger),
    merchantIds: many("merchantIds"),
    feeKeys: many("feeKeys"),
    showIn: q.get("showIn") || undefined,
  };
}

export function fetchCompanyWalletTransactions(
  q: URLSearchParams,
): Promise<TablePage<WalletTxnRow>> {
  return gql<{ companyWalletTransactions: { rows: WalletTxnRow[]; pageInfo: PageInfo } }>(
    `query CompanyWalletTransactions($page: Int, $perPage: Int, $sort: String, $dir: SortDir, ${FILTER_VARS}) {
       companyWalletTransactions(page: $page, perPage: $perPage, sort: $sort, dir: $dir, ${FILTER_ARGS}) {
         rows {
           id kind docType label status userId userLabel orderId epoch
           grossBase grossSrc currencyCode codAmount orderStatus primaryTotal feesTotal proofUrl
           details { key value } note createdAt decidedAt
         }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      sort: q.get("sort") || undefined,
      dir: q.get("dir") === "asc" ? "asc" : "desc",
      ...filterVars(q),
    },
    { auth: true },
  ).then((r) => r.companyWalletTransactions);
}

export function fetchCompanyWalletSummary(q: URLSearchParams): Promise<CompanyWalletSummary> {
  return gql<{ companyWalletSummary: CompanyWalletSummary }>(
    `query CompanyWalletSummary(${FILTER_VARS}) {
       companyWalletSummary(${FILTER_ARGS}) {
         orders { base amount currency }
         fees { base amount currency }
         withdrawn { base amount currency }
         totals { currencyCode cod fees }
       }
     }`,
    filterVars(q),
    { auth: true },
  ).then((r) => r.companyWalletSummary);
}

export function fetchCompanyWalletFeeOptions(): Promise<CompanyWalletFeeOption[]> {
  return gql<{ companyWalletFeeOptions: CompanyWalletFeeOption[] }>(
    `query CompanyWalletFeeOptions { companyWalletFeeOptions { key label labelKey } }`,
    {},
    { auth: true },
  ).then((r) => r.companyWalletFeeOptions);
}

const JOB = "id status percent rowsDone rowsTotal filename downloadUrl error windowLabel";

/** The table's state as this page's own export filters. */
export function companyWalletExportArgs(state: TableState): Record<string, unknown> {
  const one = (k: string) => (state.values[k] as string | undefined) || undefined;
  const many = (k: string) => {
    const v = state.values[k];
    const list = Array.isArray(v) ? v : v ? [v] : [];
    return list.length ? list : undefined;
  };
  return {
    sort: state.sort,
    dir: state.dir,
    search: one("search"),
    status: one("status"),
    docType: one("docType"),
    category: one("category"),
    orderIds: many("orderIds"),
    countryIds: many("countryIds")?.map(Number).filter(Number.isInteger),
    merchantIds: many("merchantIds"),
    feeKeys: many("feeKeys"),
  };
}

/** Excel of the current view, or of the ticked rows (`ids`). */
export function startCompanyWalletExport(args: Record<string, unknown>): Promise<ExportJob> {
  return gql<{ companyWalletStartExport: ExportJob }>(
    `mutation CompanyWalletStartExport($perPage: Int, $sort: String, $dir: SortDir, $ids: [ID!], ${FILTER_VARS}) {
       companyWalletStartExport(perPage: $perPage, sort: $sort, dir: $dir, ids: $ids, ${FILTER_ARGS}) { ${JOB} }
     }`,
    args,
    { auth: true },
  ).then((r) => r.companyWalletStartExport);
}

/** PDF of the current view. */
export function startCompanyWalletStatement(q: URLSearchParams): Promise<ExportJob> {
  return gql<{ companyWalletStartStatement: ExportJob }>(
    `mutation CompanyWalletStartStatement($sort: String, $dir: SortDir, ${FILTER_VARS}) {
       companyWalletStartStatement(sort: $sort, dir: $dir, ${FILTER_ARGS}) { ${JOB} }
     }`,
    {
      sort: q.get("sort") || undefined,
      dir: q.get("dir") === "asc" ? "asc" : "desc",
      ...filterVars(q),
    },
    { auth: true },
  ).then((r) => r.companyWalletStartStatement);
}

export interface CompanyWalletDispatched {
  /** The newest ones only; `count` and `totals` cover all of them. */
  rows: (WalletDispatchedRow & { merchantLabel: string })[];
  totals: WalletDispatchedTotal[];
  count: number;
}

export function fetchCompanyWalletDispatchedCount(merchantIds: string[]): Promise<number> {
  return gql<{ companyWalletDispatchedCount: number }>(
    `query CompanyWalletDispatchedCount($merchantIds: [ID!]) {
       companyWalletDispatchedCount(merchantIds: $merchantIds)
     }`,
    { merchantIds },
    { auth: true },
  ).then((r) => r.companyWalletDispatchedCount);
}

export function fetchCompanyWalletDispatched(
  merchantIds: string[],
  showIn?: string,
): Promise<CompanyWalletDispatched> {
  return gql<{ companyWalletDispatched: CompanyWalletDispatched }>(
    `query CompanyWalletDispatched($merchantIds: [ID!], $showIn: String) {
       companyWalletDispatched(merchantIds: $merchantIds, showIn: $showIn) {
         count
         rows { orderId merchantLabel currencyCode cod fees }
         totals { currencyCode count cod fees }
       }
     }`,
    { merchantIds, showIn: showIn || undefined },
    { auth: true },
  ).then((r) => r.companyWalletDispatched);
}

export function fetchCompanyWalletCurrencies(): Promise<string[]> {
  return gql<{ companyWalletCurrencies: { code: string }[] }>(
    `query CompanyWalletCurrencies { companyWalletCurrencies { code } }`,
    {},
    { auth: true },
  ).then((r) => r.companyWalletCurrencies.map((c) => c.code));
}
