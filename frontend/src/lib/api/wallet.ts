import { gql } from "../graphql";
import type { DatePreset, PageInfo, TablePage } from "@/components/table/types";
import type { ExportJob } from "./exports";

/**
 * Wallet (031).
 *
 * Its own file, matching `orders.ts` / `finance.ts` — one file per backend
 * module.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * EVERY MONEY FIELD IS A STRING AND MUST STAY ONE
 * ─────────────────────────────────────────────────────────────────────────────
 * The API returns DECIMAL as a string so it never passes through an IEEE
 * double. `Number(row.grossBase)` here would undo that. Format for display with
 * `formatUsd` / `formatMoney`; never coerce.
 *
 * The internal figure is USD (`*Base`). `*Src` fields are the same money in the
 * order's own currency — display only.
 */

export type WalletTxnKind =
  | "order"
  | "adjustment"
  | "payout"
  | "refund"
  | "commission"
  | "compensate"
  | "deduct";
export type WalletTxnStatus = "approved" | "pending" | "rejected";
/**
 * What the settled order produced. `payout` = we owe the merchant; `invoice` =
 * he owes us (fees exceeded profit — always the case for a call-center order,
 * and for any order whose fee profile leaves finance with the client).
 *
 * Derived server-side from the sign of `grossBase`, never re-derived here — the
 * grid, the drawer and the export must not each decide separately.
 */
export type WalletDocType = "payout" | "invoice";

export interface WalletOverview {
  /** Card 1 — Σ settled money parked by an accountant. USD. */
  pendingBase: string;
  /** Card 2 — Σ settled money approved by an accountant, minus the hold. USD. */
  withdrawnBase: string;
  /** Card 3 — Σ projected payout of the owner's OPEN finance orders. USD. */
  estimatedBase: string;
  /** 080 - delivered Payment-ON orders awaiting "Set as paid" (profit - fees). USD. */
  unpaidBase: string;
  /** Everything ever withdrawn (cash-outs only). USD. */
  totalWithdrawnBase: string;
  /** Every fee ever charged across all orders, net of resets. USD. */
  feesBase: string;
  baseCurrency: string;
  displayCurrencyCode: string | null;
  /** 046 — `withdrawnBase < 0`: the merchant owes the platform. */
  isInvoice: boolean;
  /** The debt as a POSITIVE figure in `invoiceCurrency`. '0.00' when not owed. */
  invoiceAmount: string;
  /** Single local currency of the debt, or 'USD' when it spans currencies. */
  invoiceCurrency: string;
  /**
   * Local-currency view of each card — display only. `*Currency` is a single
   * local code when every row behind the card shares it, else 'USD'. Null/absent
   * (older cached document) ⇒ show USD only.
   */
  pendingLocal?: string | null;
  pendingCurrency?: string | null;
  withdrawnLocal?: string | null;
  withdrawnCurrency?: string | null;
  /** 143 — the hold on this wallet, in `withdrawnCurrency`. Null = no hold. */
  holdLocal?: string | null;
  /** 144 — staff's comment on the hold. */
  holdNote?: string | null;
  /** 143 — the balance before the hold, in `withdrawnCurrency`. */
  balanceLocal?: string | null;
  estimatedLocal?: string | null;
  estimatedCurrency?: string | null;
  unpaidLocal?: string | null;
  unpaidCurrency?: string | null;
  totalWithdrawnLocal?: string | null;
  totalWithdrawnCurrency?: string | null;
  feesLocal?: string | null;
  feesCurrency?: string | null;
}

/** One line of the free details on a manual transaction (141). */
export interface TxnExtraDetail {
  key: string;
  value: string;
}

/** Money staff add (compensate) or take off (deduct) by hand (141). */
export interface ManualTxnInput {
  type: "compensate" | "deduct";
  amount: string;
  currencyCode: string;
  details: TxnExtraDetail[];
  proofPath: string | null;
  idemKey: string;
}

export function createManualWalletTxn(
  input: ManualTxnInput & { userId: string },
): Promise<unknown> {
  return gql(
    `mutation CreateManualWalletTxn($input: CreateManualWalletTxnInput!) {
       createManualWalletTxn(input: $input)
     }`,
    { input },
    { auth: true },
  );
}

/** 143 — hold part of a merchant's balance. Amount and comment replace the old ones; "0" removes both. */
export function setWalletHold(input: {
  userId: string;
  amount: string;
  currencyCode: string;
  note: string | null;
}): Promise<unknown> {
  return gql(
    `mutation SetWalletHold($input: SetWalletHoldInput!) {
       setWalletHold(input: $input)
     }`,
    { input },
    { auth: true },
  );
}

/** Currencies a manual transaction can be in, with today's rate (per USD). */
export function fetchWalletCurrencies(): Promise<Array<{ code: string; rate: string }>> {
  return gql<{ walletCurrencies: Array<{ code: string; rate: string }> }>(
    `query WalletCurrencies { walletCurrencies { code rate } }`,
    {},
    { auth: true },
  ).then((r) => r.walletCurrencies);
}

export interface WalletTxnRow {
  id: string;
  kind: WalletTxnKind;
  docType: WalletDocType;
  /** Server-built one-liner: "Payout of order #123" / "Invoice of order #123". */
  label: string;
  status: WalletTxnStatus;
  userId: string;
  /** "First Last" of the wallet owner. Only set by the admin feed (`/transactions`). */
  userLabel: string | null;
  orderId: string | null;
  epoch: number | null;
  /** USD, signed decimal string. */
  grossBase: string;
  /** Same money in the order's currency. */
  grossSrc: string | null;
  currencyCode: string | null;
  /** Order currency. Null for a row that is not an order settlement. */
  codAmount?: string | null;
  /** The order's status ("returned" → COD is struck through, row is a loss). */
  orderStatus?: string | null;
  /** Differs from `codAmount` when up-sell / cross-sell lines were added. */
  primaryTotal?: string | null;
  feesTotal?: string | null;
  /** Proof file (relative path) of a withdrawal / invoice payment row. */
  proofUrl?: string | null;
  details?: TxnExtraDetail[] | null;
  note: string | null;
  createdAt: string;
  decidedAt: string | null;
}

export interface WalletTxnFeeLine {
  feeKey: string;
  label: string;
  amount: string;
}
export interface WalletTxnCostLine {
  productId: number;
  kind: string;
  qty: number;
  unitCost: string;
  lineCost: string;
}
export interface WalletTxnLedgerLine {
  account: string;
  reason: string;
  amount: string;
  baseAmount: string;
}
export interface WalletTxnBreakdown {
  primaryTotal: string;
  primaryCostTotal: string;
  deliveryFee: string;
  callcenterFee: string;
  deliveryLegFee: string;
  rtoFee: string;
  primaryNet: string;
  liftTotal: string;
  liftCostTotal: string;
  liftProfit: string;
  marketerLiftNet: string;
  liftFeesTotal: string;
  liftNetAfterFees: string;
  companyLiftNet: string;
  freeGiftCost: string;
  feesTotal: string;
  payout: string;
  exchangeRate: string;
}
export interface WalletTxnDetail {
  row: WalletTxnRow;
  orderStatus: string | null;
  orderType: string | null;
  countryId: number | null;
  fees: WalletTxnFeeLine[];
  costLines: WalletTxnCostLine[];
  ledger: WalletTxnLedgerLine[];
  breakdown: WalletTxnBreakdown | null;
  /** Only on a row a withdrawal / invoice payment produced. */
  payment: WalletTxnPayment | null;
  /** Balance before / after this transaction — on EVERY row. */
  balance: WalletTxnBalance;
  /** 109 — 0 = never corrected. */
  revision: number;
  replacesTxnId: string | null;
  replacedByTxnId: string | null;
  /** Pre-fill for the admin Edit form; null when the row cannot be edited. */
  correctionDraft: WalletTxnCorrectionDraft | null;
}

export interface WalletCorrectionFee {
  feeKey: string;
  label: string;
  amount: string;
}
export interface WalletCorrectionCostLine {
  productId: number;
  kind: string;
  qty: number;
  unitCost: string;
}
/** Every editable number, order currency. Money = decimal strings. */
export interface WalletTxnCorrectionDraft {
  mode: "order" | "amount";
  amountSrc: string | null;
  primaryTotal: string | null;
  primaryCostTotal: string | null;
  deliveryLegFee: string | null;
  callcenterFee: string | null;
  rtoFee: string | null;
  primaryOther: string | null;
  liftTotal: string | null;
  liftCostTotal: string | null;
  freeGiftCost: string | null;
  liftOther: string | null;
  costLines: WalletCorrectionCostLine[];
  fees: WalletCorrectionFee[];
}
export interface WalletTxnCorrectionInput
  extends Partial<Omit<WalletTxnCorrectionDraft, "mode">> {
  txnId: string;
  /** Why the OLD transaction is rejected (confirm only). */
  note?: string;
}
export interface WalletTxnCorrectionPreview {
  breakdown: WalletTxnBreakdown | null;
  costLines: WalletTxnCostLine[];
  fees: WalletTxnFeeLine[];
  currencyCode: string | null;
  grossSrc: string | null;
  grossBase: string;
  deltaSrc: string | null;
  deltaBase: string;
  affects: "withdrawn" | "pending";
  balanceBeforeBase: string;
  balanceAfterBase: string;
}

export interface WalletTxnBalance {
  beforeBase: string;
  afterBase: string;
  /** What this transaction did to the balance ("0.00" if it never counted). */
  changeBase: string;
  /** Null for a USD-only row. */
  beforeSrc: string | null;
  afterSrc: string | null;
  changeSrc: string | null;
  currencyCode: string | null;
}

/**
 * Start a wallet statement PDF for EXACTLY the wallet table's current filters:
 * `q` is the same query the table's own list request is built from (date
 * window, order ids, type, kind, status, currency, amount, countries, userId).
 * A background job — poll it with `pollExportJob`, fetch `downloadUrl` when
 * ready.
 */
export async function startWalletStatement(q: URLSearchParams): Promise<ExportJob> {
  const r = await gql<{ walletStartStatement: ExportJob }>(
    `mutation WalletStartStatement(${LIST_VARS}) {
       walletStartStatement(${LIST_ARGS}) {
         id status percent rowsDone rowsTotal filename downloadUrl error windowLabel
       }
     }`,
    listVars(q),
    { auth: true },
  );
  return r.walletStartStatement;
}

export interface WalletTxnPayment {
  direction: "withdrawal" | "invoice";
  source: string;
  note: string | null;
  proofUrl: string | null;
  currencyCode: string;
  /** Positive magnitudes — what moved. */
  amountSrc: string;
  amountBase: string;
  requestedAt: string;
  decidedAt: string | null;
  decidedByLabel: string | null;
  /** The invoice-payment row behind this txn — what the edit mutation takes. */
  paymentId: string;
  bankAccountId: string | null;
  /** Bank name + first account detail, frozen at create. */
  bankLabel: string | null;
  /** Server-decided: approved, inside the 7-day window, caller may settle. */
  canEdit: boolean;
  editableUntil: string | null;
}

const ROW_FIELDS = `
  id kind docType label status userId userLabel orderId epoch
  grossBase grossSrc currencyCode codAmount orderStatus primaryTotal feesTotal proofUrl
  details { key value } note createdAt decidedAt
`;

// ── Overview ────────────────────────────────────────────────────────────────

export function fetchWalletOverview(
  userId?: string | null,
): Promise<WalletOverview> {
  return gql<{ walletOverview: WalletOverview }>(
    `query WalletOverview($userId: ID) {
       walletOverview(userId: $userId) {
         pendingBase withdrawnBase estimatedBase unpaidBase totalWithdrawnBase feesBase
         baseCurrency displayCurrencyCode
         isInvoice invoiceAmount invoiceCurrency
         pendingLocal pendingCurrency withdrawnLocal withdrawnCurrency
         holdLocal holdNote balanceLocal
         estimatedLocal estimatedCurrency
         unpaidLocal unpaidCurrency totalWithdrawnLocal totalWithdrawnCurrency
         feesLocal feesCurrency
       }
     }`,
    { userId: userId ?? null },
    { auth: true },
  ).then((r) => r.walletOverview);
}

// ── Transaction grid ────────────────────────────────────────────────────────

const LIST_VARS =
  "$page: Int, $perPage: Int, $search: String, $sort: String, $dir: SortDir, " +
  "$datePreset: DatePreset, $dateFrom: String, $dateTo: String, " +
  "$userId: ID, $status: WalletTxnStatus, $kind: WalletTxnKind, $docType: WalletDocType, " +
  "$category: WalletCategory, " +
  "$orderRef: String, $currencyCode: String, $minAmount: String, $maxAmount: String, " +
  "$orderIds: [String!], $countryIds: [Int!]";
const LIST_ARGS =
  "page: $page, perPage: $perPage, search: $search, sort: $sort, dir: $dir, " +
  "datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo, " +
  "userId: $userId, status: $status, kind: $kind, docType: $docType, category: $category, " +
  "orderRef: $orderRef, currencyCode: $currencyCode, minAmount: $minAmount, maxAmount: $maxAmount, " +
  "orderIds: $orderIds, countryIds: $countryIds";

function listVars(q: URLSearchParams): Record<string, unknown> {
  return {
    page: Number(q.get("page") ?? 1) || 1,
    perPage: Number(q.get("perPage") ?? 25) || 25,
    search: q.get("search") || undefined,
    sort: q.get("sort") || undefined,
    dir: q.get("dir") === "asc" ? "asc" : "desc",
    datePreset: q.get("date") || "all",
    dateFrom: q.get("from") || undefined,
    dateTo: q.get("to") || undefined,
    userId: q.get("userId") || undefined,
    status: q.get("status") || undefined,
    kind: q.get("kind") || undefined,
    docType: q.get("docType") || undefined,
    category: q.get("category") || undefined,
    orderRef: q.get("orderRef") || undefined,
    currencyCode: q.get("currencyCode") || undefined,
    minAmount: q.get("minAmount") || undefined,
    maxAmount: q.get("maxAmount") || undefined,
    orderIds: q.getAll("orderIds").length ? q.getAll("orderIds") : undefined,
    countryIds: q.getAll("countryIds").length
      ? q.getAll("countryIds").map(Number).filter((n) => Number.isInteger(n))
      : undefined,
  };
}

export interface WalletCountry {
  id: number;
  code: string;
  nameEn: string;
  nameAr: string;
}

/** Countries that actually have wallet rows — the "Source" filter's options. */
export function fetchWalletCountries(
  userId?: string | null,
): Promise<WalletCountry[]> {
  return gql<{ walletCountries: WalletCountry[] }>(
    `query WalletCountries($userId: ID) {
       walletCountries(userId: $userId) { id code nameEn nameAr }
     }`,
    { userId: userId ?? null },
    { auth: true },
  ).then((r) => r.walletCountries);
}

/** Footer totals over the WHOLE filtered set (approved rows), per currency. */
export interface WalletTotal {
  currencyCode: string;
  count: number;
  cod: string;
  fees: string;
  commission: string;
  commissionBase: string;
}

export function fetchWalletTotals(q: URLSearchParams): Promise<WalletTotal[]> {
  return gql<{ walletTotals: WalletTotal[] }>(
    `query WalletTotals(${LIST_VARS}) {
       walletTotals(${LIST_ARGS}) {
         currencyCode count cod fees commission commissionBase
       }
     }`,
    listVars(q),
    { auth: true },
  ).then((r) => r.walletTotals);
}

export interface WalletDispatchedRow {
  orderId: string;
  currencyCode: string;
  cod: string;
  fees: string;
}
export interface WalletDispatchedTotal {
  currencyCode: string;
  count: number;
  cod: string;
  fees: string;
}

export function fetchWalletDispatchedCount(userId?: string | null): Promise<number> {
  return gql<{ walletDispatchedCount: number }>(
    `query WalletDispatchedCount($userId: ID) { walletDispatchedCount(userId: $userId) }`,
    { userId: userId ?? null },
    { auth: true },
  ).then((r) => r.walletDispatchedCount);
}

/** Orders currently in DIP for one wallet (own, or `userId` for staff/agency). */
export function fetchWalletDispatched(
  userId?: string | null,
): Promise<{ rows: WalletDispatchedRow[]; totals: WalletDispatchedTotal[] }> {
  return gql<{
    walletDispatched: {
      rows: WalletDispatchedRow[];
      totals: WalletDispatchedTotal[];
    };
  }>(
    `query WalletDispatched($userId: ID) {
       walletDispatched(userId: $userId) {
         rows { orderId currencyCode cod fees }
         totals { currencyCode count cod fees }
       }
     }`,
    { userId: userId ?? null },
    { auth: true },
  ).then((r) => r.walletDispatched);
}

export function fetchWalletTransactions(
  q: URLSearchParams,
): Promise<TablePage<WalletTxnRow>> {
  return gql<{ walletTransactions: { rows: WalletTxnRow[]; pageInfo: PageInfo } }>(
    `query WalletTransactions(${LIST_VARS}) {
       walletTransactions(${LIST_ARGS}) {
         rows { ${ROW_FIELDS} }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    listVars(q),
    { auth: true },
  ).then((r) => r.walletTransactions);
}

/**
 * The admin Transactions feed — every user's rows, newest first. Same query
 * params as `fetchWalletTransactions`; `wallet.viewAll` on the server. `userId`
 * in the URL is a filter here, not a scope boundary.
 */
/** 127 — the agency's read-only feed (only its own merchants' transactions). */
export function fetchAgencyTransactions(
  q: URLSearchParams,
): Promise<TablePage<WalletTxnRow>> {
  return gql<{ agencyWalletTransactions: { rows: WalletTxnRow[]; pageInfo: PageInfo } }>(
    `query AgencyWalletTransactions(${LIST_VARS}) {
       agencyWalletTransactions(${LIST_ARGS}) {
         rows { ${ROW_FIELDS} }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    listVars(q),
    { auth: true },
  ).then((r) => r.agencyWalletTransactions);
}

export function fetchAdminTransactions(
  q: URLSearchParams,
): Promise<TablePage<WalletTxnRow>> {
  return gql<{ adminWalletTransactions: { rows: WalletTxnRow[]; pageInfo: PageInfo } }>(
    `query AdminWalletTransactions(${LIST_VARS}) {
       adminWalletTransactions(${LIST_ARGS}) {
         rows { ${ROW_FIELDS} }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    listVars(q),
    { auth: true },
  ).then((r) => r.adminWalletTransactions);
}

/** Hard-delete one transaction. Does NOT move any balance. `wallet.txn.delete`. */
export function deleteWalletTxn(id: string): Promise<boolean> {
  return gql<{ deleteWalletTxn: boolean }>(
    `mutation DeleteWalletTxn($id: ID!) { deleteWalletTxn(id: $id) }`,
    { id },
    { auth: true },
  ).then((r) => r.deleteWalletTxn);
}

export function fetchWalletTransaction(id: string): Promise<WalletTxnDetail> {
  return gql<{ walletTransaction: WalletTxnDetail }>(
    `query WalletTransaction($id: ID!) {
       walletTransaction(id: $id) {
         row { ${ROW_FIELDS} }
         orderStatus orderType countryId
         fees { feeKey label amount }
         costLines { productId kind qty unitCost lineCost }
         ledger { account reason amount baseAmount }
         breakdown {
           primaryTotal primaryCostTotal deliveryFee callcenterFee deliveryLegFee rtoFee primaryNet
           liftTotal liftCostTotal liftProfit marketerLiftNet liftFeesTotal liftNetAfterFees companyLiftNet
           freeGiftCost feesTotal payout exchangeRate
         }
         payment {
           direction source note proofUrl currencyCode amountSrc amountBase
           requestedAt decidedAt decidedByLabel paymentId bankAccountId bankLabel canEdit editableUntil
         }
         balance {
           beforeBase afterBase changeBase beforeSrc afterSrc changeSrc currencyCode
         }
         revision replacesTxnId replacedByTxnId
         correctionDraft {
           mode amountSrc primaryTotal primaryCostTotal deliveryLegFee callcenterFee rtoFee
           primaryOther liftTotal liftCostTotal freeGiftCost liftOther
           costLines { productId kind qty unitCost }
           fees { feeKey label amount }
         }
       }
     }`,
    { id },
    { auth: true },
  ).then((r) => r.walletTransaction);
}

export function setWalletTxnStatus(
  txnId: string,
  status: WalletTxnStatus,
  note?: string | null,
): Promise<boolean> {
  return gql<{ setWalletTxnStatus: boolean }>(
    `mutation SetWalletTxnStatus($input: SetWalletTxnStatusInput!) {
       setWalletTxnStatus(input: $input)
     }`,
    { input: { txnId, status, note: note ?? null } },
    { auth: true },
  ).then((r) => r.setWalletTxnStatus);
}

/** Drop the nulls the draft carries: the input type takes absent fields only. */
function cleanInput(i: WalletTxnCorrectionInput): Record<string, unknown> {
  return Object.fromEntries(Object.entries(i).filter(([, v]) => v != null));
}

/** Live preview of an admin correction (writes nothing). */
export function previewWalletCorrection(
  input: WalletTxnCorrectionInput,
): Promise<WalletTxnCorrectionPreview> {
  return gql<{ walletTxnCorrectionPreview: WalletTxnCorrectionPreview }>(
    `query WalletTxnCorrectionPreview($input: WalletTxnCorrectionInput!) {
       walletTxnCorrectionPreview(input: $input) {
         breakdown {
           primaryTotal primaryCostTotal deliveryFee callcenterFee deliveryLegFee rtoFee primaryNet
           liftTotal liftCostTotal liftProfit marketerLiftNet liftFeesTotal liftNetAfterFees companyLiftNet
           freeGiftCost feesTotal payout exchangeRate
         }
         costLines { productId kind qty unitCost lineCost }
         fees { feeKey label amount }
         currencyCode grossSrc grossBase deltaSrc deltaBase affects balanceBeforeBase balanceAfterBase
       }
     }`,
    { input: cleanInput(input) },
    { auth: true },
  ).then((r) => r.walletTxnCorrectionPreview);
}

/** Reject the wrong transaction (note required) and write the corrected one. */
export function correctWalletTxn(input: WalletTxnCorrectionInput): Promise<string> {
  return gql<{ correctWalletTxn: string }>(
    `mutation CorrectWalletTxn($input: WalletTxnCorrectionInput!) {
       correctWalletTxn(input: $input)
     }`,
    { input: cleanInput(input) },
    { auth: true },
  ).then((r) => r.correctWalletTxn);
}

// ── Formatting ──────────────────────────────────────────────────────────────

/** A decimal string → grouped, 2dp, with a sign. Never via Number(). */
export function formatUsd(value: string | null | undefined): string {
  if (value == null || value === "") return "—";
  const neg = value.trimStart().startsWith("-");
  const digits = value.replace("-", "");
  const [whole, frac = "00"] = digits.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${neg ? "-" : ""}$${grouped}.${(frac + "00").slice(0, 2)}`;
}

/** Same, in an arbitrary currency code (display of `*Src`). */
export function formatMoney(
  value: string | null | undefined,
  currency?: string | null,
): string {
  if (value == null || value === "") return "—";
  const neg = value.trimStart().startsWith("-");
  const digits = value.replace("-", "");
  const [whole, frac = "00"] = digits.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = `${neg ? "-" : ""}${grouped}.${(frac + "00").slice(0, 2)}`;
  return currency ? `${body} ${currency}` : body;
}

export const WALLET_STATUS_TONE: Record<
  WalletTxnStatus,
  "success" | "warning" | "danger"
> = {
  approved: "success",
  pending: "warning",
  rejected: "danger",
};
