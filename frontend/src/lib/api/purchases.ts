import { gql } from "../graphql";
import type { PageInfo, TablePage } from "@/components/table/types";
import type { ExportJob } from "./exports";

/**
 * Order Purchases (145): buying stock from suppliers. Money is decimal text in
 * `currencyCode` and stays text. A money field is null when the viewer may not
 * read it; a hidden phone or email arrives as `******`.
 */

/** The API sends this instead of a phone, a buying price or a margin the viewer may not see. */
export const HIDDEN = "******";

export type PurchaseStatus =
  | "pending"
  | "payment_approval"
  | "processing"
  | "finished"
  | "cancelled";
export type PurchasePaymentState = "unset" | "credit" | "paid";
export type PurchaseKind = "dropshipping" | "service" | "cold";
export type PurchaseTransport = "air" | "sea" | "land";
export type PurchaseFormat = "pdf" | "xlsx";
export type PurchaseResetType = "supplier_payment" | "received_goods" | "products" | "full";

export interface PurchaseCountry {
  id: number;
  code: string;
  nameEn: string;
  nameAr: string;
}

export interface PurchaseBank {
  bankName: string | null;
  accountName: string | null;
  accountNumber: string | null;
  swift: string | null;
  iban: string | null;
}

export interface PurchaseSupplier {
  id: number;
  name: string;
  logo: string | null;
  phone: string | null;
  email: string | null;
  currencyCode: string;
  bank: PurchaseBank;
  countries: PurchaseCountry[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseSupplierRow extends PurchaseSupplier {
  productsTotal: number;
  productsProcessing: number;
  productsFinished: number;
  ordersCount: number;
  balanceCurrency: string;
  total: string | null;
  credit: string | null;
  paid: string | null;
}

export interface PurchaseFormOptions {
  suppliers: Array<{ id: number; name: string; logo: string | null; currencyCode: string }>;
  countries: PurchaseCountry[];
  currencies: string[];
  /** Today's rates: units per 1 USD. */
  rates: Array<{ currency: string; perUsd: string }>;
}

export interface PurchasePrice {
  id: number;
  productId: number;
  supplierId: number | null;
  supplierName: string | null;
  /** 1 = the normal price, more = a buying offer from that many pieces up. */
  minQty: number;
  buying: string | null;
  buyingCurrency: string;
  selling: string | null;
  sellingCurrency: string;
}

/** From `minQty` pieces up, one piece sells for `selling`. */
export interface PurchaseOffer {
  id: number;
  minQty: number;
  selling: string;
  sellingCurrency: string;
}

export interface PurchaseProductRow {
  id: number;
  slug: string;
  title: string;
  titleAr: string | null;
  thumbnail: string | null;
  categoryName: string | null;
  availability: boolean;
  markets: PurchaseCountry[];
  skuCode: string | null;
  skuStock: number;
  /** Every type the product has a SKU of. */
  kinds: PurchaseKind[];
  price: PurchasePrice | null;
  pricesCount: number;
}

export interface PurchaseSupplierProduct {
  productId: number;
  title: string;
  thumbnail: string | null;
  prices: PurchasePrice[];
}

export interface PurchaseSkuChoice {
  skuId: string;
  code: string;
  variant: string | null;
  countryCode: string;
  kind: PurchaseKind;
  owner: string | null;
  stock: number;
}

export interface PurchaseOrderRow {
  id: string;
  ref: string;
  supplierId: number | null;
  supplierName: string | null;
  supplierLogo: string | null;
  status: PurchaseStatus;
  statusAt: string;
  statusBy: string | null;
  paymentState: PurchasePaymentState;
  /** Its money and pieces are in the totals and the wallets. */
  counted: boolean;
  /** Deleted, but its money was kept in the wallets. */
  deleted: boolean;
  currencyCode: string;
  exchangeRate: string;
  deadline: string | null;
  fromCountryId: number | null;
  fromCity: string | null;
  toCountryId: number | null;
  transport: PurchaseTransport | null;
  codes: string[];
  note: string | null;
  complaint: string | null;
  sellingTotal: string;
  sellingTyped: boolean;
  buyingTotal: string | null;
  buyingTyped: boolean;
  taxTyped: boolean;
  taxTotal: string | null;
  deliveryFees: string | null;
  margin: string | null;
  owed: string | null;
  /** Null until the payment is settled. */
  paid: string | null;
  remaining: string | null;
  orderedQty: number;
  receivedQty: number;
  unhandledQty: number;
  receivedAt: string | null;
  finishedAt: string | null;
  productsCount: number;
  firstProduct: string | null;
  firstImage: string | null;
  firstSku: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseItem {
  id: string;
  productId: number;
  productName: string;
  productImage: string | null;
  skuId: string;
  skuCode: string;
  skuVariant: string | null;
  skuCountry: string;
  skuKind: PurchaseKind;
  skuOwner: string | null;
  qty: number;
  buying: string | null;
  buyingCurrency: string;
  /** Frozen: the order's currency per 1 of the line's. */
  buyingRate: string;
  taxPercent: string | null;
  selling: string;
  sellingCurrency: string;
  sellingRate: string;
  buyingTotal: string | null;
  taxTotal: string | null;
  sellingTotal: string;
  margin: string | null;
  receivedQty: number;
  handledQty: number;
  addedQty: number;
}

export interface PurchasePayment {
  id: string;
  orderId: string;
  orderRef: string;
  supplierName: string | null;
  kind: "credit" | "paid";
  amount: string;
  currencyCode: string;
  paidAt: string;
  reference: string | null;
  note: string | null;
  by: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
  voidReason: string | null;
  files: Array<{ url: string; name: string }>;
}

export interface PurchaseDelivery {
  id: string;
  receivedAt: string;
  note: string | null;
  by: string | null;
  lines: Array<{ productName: string; skuCode: string; qty: number }>;
}

export interface PurchaseStockMove {
  id: string;
  skuCode: string;
  kind: "add" | "take_back";
  qty: number;
  received: number;
  stockBefore: number;
  stockAfter: number;
  by: string | null;
  createdAt: string;
}

export interface PurchaseLog {
  id: string;
  action: string;
  data: string | null;
  by: string | null;
  createdAt: string;
}

export interface PurchaseOrderDetail {
  order: PurchaseOrderRow;
  supplier: PurchaseSupplier | null;
  items: PurchaseItem[];
  deliveries: PurchaseDelivery[];
  payments: PurchasePayment[];
  stockMoves: PurchaseStockMove[];
  logs: PurchaseLog[];
  nextStatuses: PurchaseStatus[];
}

export interface PurchaseSkip {
  id: string;
  ref: string;
  reason: string;
}
export interface PurchaseBulkResult {
  done: string[];
  skipped: PurchaseSkip[];
}

export interface PurchaseStockRow {
  orderId: string;
  orderRef: string;
  itemId: string;
  productName: string;
  productImage: string | null;
  skuId: string;
  skuCode: string;
  skuVariant: string | null;
  skuCountry: string;
  skuKind: PurchaseKind;
  skuOwner: string | null;
  qty: number;
  receivedQty: number;
  pending: number;
  currentStock: number;
}

export interface PurchaseWallet {
  currencyCode: string;
  converted: boolean;
  total: string;
  credit: string;
  paid: string;
  ordersCount: number;
}

export interface PurchaseAnalytics {
  currencyCode: string;
  converted: boolean;
  ordersCount: number;
  total: string | null;
  buying: string | null;
  paid: string | null;
  credit: string | null;
  selling: string | null;
  margin: string | null;
  unitsOrdered: number;
  unitsReceiving: number;
  unitsReceived: number;
  receivedNone: number;
  receivedPartly: number;
  receivedFully: number;
  byStatus: Array<{ status: PurchaseStatus; orders: number }>;
  byMonth: Array<{ month: string; orders: number; buying: string | null; paid: string | null }>;
  topSuppliers: Array<{ supplierId: number; name: string; orders: number; products: number; total: string | null; credit: string | null; paid: string | null; margin: string | null; marginPercent: string | null }>;
  topProducts: Array<{ productId: number; name: string; image: string | null; orders: number; units: number; currencyCode: string; converted: boolean; selling: string; buying: string | null; margin: string | null }>;
}

/** Prices are one unit's, on average. */
export interface PurchaseProductHealth {
  productId: number;
  name: string;
  image: string | null;
  categoryEn: string | null;
  categoryAr: string | null;
  orders: number;
  suppliers: string[];
  currencyCode: string;
  buying: string;
  selling: string;
  margin: string;
  marginPercent: string;
}

export interface PurchaseProductBreakdown {
  orders: Array<{ orderId: string; ref: string; status: PurchaseStatus; currencyCode: string; buying: string; selling: string; marginPercent: string }>;
  suppliers: Array<{ supplier: string; currencyCode: string; buying: string; selling: string }>;
}

// ── Field lists ─────────────────────────────────────────────────────────────

const AUTH = { auth: true } as const;
const PAGE = `pageInfo { page perPage total totalPages from to clamped }`;
const COUNTRY = `{ id code nameEn nameAr }`;
const SUPPLIER = `id name logo phone email currencyCode bank { bankName accountName accountNumber swift iban } countries ${COUNTRY} archived createdAt updatedAt`;
const PRICE = `id productId supplierId supplierName minQty buying buyingCurrency selling sellingCurrency`;
const ORDER = `id ref supplierId supplierName supplierLogo status statusAt statusBy paymentState counted deleted currencyCode exchangeRate
  deadline fromCountryId fromCity toCountryId transport codes note complaint
  sellingTotal sellingTyped buyingTotal buyingTyped taxTotal taxTyped deliveryFees margin owed paid remaining
  orderedQty receivedQty unhandledQty receivedAt finishedAt productsCount firstProduct firstImage firstSku
  createdBy createdAt updatedAt`;
const PAYMENT = `id orderId orderRef supplierName kind amount currencyCode paidAt reference note by voidedAt voidedBy voidReason files { url name }`;
const DETAIL = `{
  order { ${ORDER} } supplier { ${SUPPLIER} } nextStatuses
  items { id productId productName productImage skuId skuCode skuVariant skuCountry skuKind skuOwner qty
    buying buyingCurrency buyingRate taxPercent selling sellingCurrency sellingRate buyingTotal taxTotal sellingTotal margin
    receivedQty handledQty addedQty }
  deliveries { id receivedAt note by lines { productName skuCode qty } }
  payments { ${PAYMENT} }
  stockMoves { id skuCode kind qty received stockBefore stockAfter by createdAt }
  logs { id action data by createdAt }
}`;
const JOB = `{ id status percent rowsDone rowsTotal filename downloadUrl error windowLabel }`;

// ── List arguments ──────────────────────────────────────────────────────────

/** name → GraphQL type. One table per list, read by its query AND its export. */
type Args = Record<string, string>;
const BASE: Args = {
  page: "Int",
  perPage: "Int",
  search: "String",
  sort: "String",
  dir: "SortDir",
  datePreset: "DatePreset",
  dateFrom: "String",
  dateTo: "String",
};
const SUPPLIER_ARGS: Args = { ...BASE, countryId: "Int", currency: "String", owed: "Boolean", archived: "Boolean" };
const PRODUCT_ARGS: Args = {
  ...BASE,
  type: "PurchaseSkuKind",
  categoryIds: "[Int!]",
  countryCode: "String",
  priced: "Boolean",
  inStock: "Boolean",
  supplierId: "Int",
  priceFor: "Int",
};
const ORDER_ARGS: Args = {
  ...BASE,
  ids: "[ID!]",
  statuses: "[PurchaseOrderStatus!]",
  payments: "[PurchasePaymentState!]",
  supplierIds: "[Int!]",
  productIds: "[Int!]",
  type: "PurchaseSkuKind",
  fromCountryId: "Int",
  toCountryId: "Int",
  transport: "PurchaseTransport",
  currency: "String",
  deadline: "String",
  receiving: "String",
  notInStock: "Boolean",
  dateField: "String",
  wallet: "Boolean",
};
/** Both read the orders list's own filters. */
const PAYMENT_ARGS: Args = { ...ORDER_ARGS, kind: "PurchasePaymentKind", voided: "Boolean" };
const WALLET_ARGS: Args = { ...ORDER_ARGS, supplierId: "Int", showIn: "String" };
const MONEY_ARGS: Args = {
  search: "String",
  statuses: "[PurchaseOrderStatus!]",
  toCountryId: "Int",
  supplierIds: "[Int!]",
  dateField: "String",
  datePreset: "DatePreset",
  dateFrom: "String",
  dateTo: "String",
  supplierId: "Int",
  countryId: "Int",
  productId: "Int",
  currency: "String",
};
const HEALTH_ARGS: Args = { ...MONEY_ARGS, page: "Int", perPage: "Int", dir: "SortDir", productSearch: "String", categoryId: "Int", maxMargin: "Float" };

const declare = (a: Args): string => Object.entries(a).map(([k, t]) => `$${k}: ${t}`).join(", ");
const pass = (a: Args): string => Object.keys(a).map((k) => `${k}: $${k}`).join(", ");

/** The table's URL keys → typed variables. `date/from/to` are its date window. */
function vars(a: Args, q: URLSearchParams): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const url: Record<string, string> = { datePreset: "date", dateFrom: "from", dateTo: "to" };
  for (const [k, t] of Object.entries(a)) {
    const all = q.getAll(url[k] ?? k).filter((v) => v !== "");
    if (all.length === 0) continue;
    if (t.startsWith("[")) out[k] = t === "[Int!]" ? all.map(Number) : all;
    else if (t === "Int" || t === "Float") out[k] = Number(all[0]);
    else if (t === "Boolean") out[k] = all[0] === "true" || all[0] === "1";
    else out[k] = all[0];
  }
  return out;
}

async function list<Row>(field: string, a: Args, q: URLSearchParams, row: string): Promise<TablePage<Row>> {
  const res = await gql<Record<string, { rows: Row[]; pageInfo: PageInfo }>>(
    `query ${field}(${declare(a)}) { ${field}(${pass(a)}) { rows { ${row} } ${PAGE} } }`,
    vars(a, q),
    AUTH,
  );
  return res[field];
}

async function one<T>(kind: "query" | "mutation", field: string, args: Args, v: Record<string, unknown>, out = ""): Promise<T> {
  const head = Object.keys(args).length ? `(${declare(args)})` : "";
  const call = Object.keys(args).length ? `(${pass(args)})` : "";
  const res = await gql<Record<string, T>>(`${kind} ${field}${head} { ${field}${call} ${out} }`, v, AUTH);
  return res[field];
}

// ── Reads ───────────────────────────────────────────────────────────────────

export const fetchPurchaseOptions = (): Promise<PurchaseFormOptions> =>
  one("query", "purchaseFormOptions", {}, {}, `{ suppliers { id name logo currencyCode } countries ${COUNTRY} currencies rates { currency perUsd } }`);

export const fetchPurchaseSuppliers = (q: URLSearchParams): Promise<TablePage<PurchaseSupplierRow>> =>
  list("purchaseSuppliers", SUPPLIER_ARGS, q,
    `${SUPPLIER} productsTotal productsProcessing productsFinished ordersCount balanceCurrency total credit paid`);

export const fetchPurchaseSupplier = (id: number): Promise<PurchaseSupplier> =>
  one("query", "purchaseSupplier", { id: "Int!" }, { id }, `{ ${SUPPLIER} }`);

export const fetchSupplierProducts = (supplierId: number, search: string): Promise<PurchaseSupplierProduct[]> =>
  one("query", "purchaseSupplierProducts", { supplierId: "Int!", search: "String" }, { supplierId, search: search || null },
    `{ productId title thumbnail prices { ${PRICE} } }`);

export const fetchPurchaseProducts = (q: URLSearchParams): Promise<TablePage<PurchaseProductRow>> =>
  list("purchaseProducts", PRODUCT_ARGS, q,
    `id slug title titleAr thumbnail categoryName availability markets ${COUNTRY} skuCode skuStock kinds price { ${PRICE} } pricesCount`);

export const fetchPurchasePrices = (productId: number, supplierId: number | null = null): Promise<PurchasePrice[]> =>
  one("query", "purchasePrices", { productId: "Int!", supplierId: "Int" }, { productId, supplierId }, `{ ${PRICE} }`);

export const fetchSkuChoices = (productId: number): Promise<PurchaseSkuChoice[]> =>
  one("query", "purchaseSkuChoices", { productId: "Int!" }, { productId }, `{ skuId code variant countryCode kind owner stock }`);

export const fetchPurchaseOrders = (q: URLSearchParams): Promise<TablePage<PurchaseOrderRow>> =>
  list("purchaseOrders", ORDER_ARGS, q, ORDER);

export interface PurchaseOrdersSummary {
  byStatus: Array<{ status: PurchaseStatus; orders: number }>;
  receiving: number;
  currencyCode: string;
  total: string | null;
  paid: string | null;
  credit: string | null;
  buying: string | null;
  selling: string;
  margin: string | null;
  totalOrders: number;
  pieces: number;
  piecesReceiving: number;
  piecesReceived: number;
}

/** The cards above the list: the same filters as the rows. */
export const fetchPurchaseOrderSummary = (q: URLSearchParams): Promise<PurchaseOrdersSummary> =>
  one("query", "purchaseOrderSummary", ORDER_ARGS, vars(ORDER_ARGS, q), "{ byStatus { status orders } receiving currencyCode total paid credit buying selling margin totalOrders pieces piecesReceiving piecesReceived }");

export const fetchPurchaseOrder = (id: string): Promise<PurchaseOrderDetail> =>
  one("query", "purchaseOrder", { id: "ID!" }, { id }, DETAIL);

export const fetchPurchasePayments = (q: URLSearchParams): Promise<TablePage<PurchasePayment>> =>
  list("purchasePayments", PAYMENT_ARGS, q, PAYMENT);

export const fetchPurchaseWallet = (q: URLSearchParams): Promise<PurchaseWallet> =>
  one("query", "purchaseWallet", WALLET_ARGS, vars(WALLET_ARGS, q), `{ currencyCode converted total credit paid ordersCount }`);

export const fetchPurchaseAnalytics = (q: URLSearchParams): Promise<PurchaseAnalytics> =>
  one("query", "purchaseAnalytics", MONEY_ARGS, vars(MONEY_ARGS, q), `{
    currencyCode converted ordersCount total buying paid credit selling margin unitsOrdered unitsReceiving unitsReceived receivedNone receivedPartly receivedFully
    byStatus { status orders } byMonth { month orders buying paid }
    topSuppliers { supplierId name orders products total credit paid margin marginPercent }
    topProducts { productId name image orders units currencyCode converted selling buying margin }
  }`);

export const fetchPurchaseProductsHealth = (q: URLSearchParams): Promise<TablePage<PurchaseProductHealth>> =>
  list("purchaseProductsHealth", HEALTH_ARGS, q, "productId name image categoryEn categoryAr orders suppliers currencyCode buying selling margin marginPercent");

export const fetchPurchaseProductBreakdown = (q: URLSearchParams): Promise<PurchaseProductBreakdown> =>
  one("query", "purchaseProductBreakdown", MONEY_ARGS, vars(MONEY_ARGS, q), "{ orders { orderId ref status currencyCode buying selling marginPercent } suppliers { supplier currencyCode buying selling } }");

export const fetchStockPreview = (orderIds: string[]): Promise<{ rows: PurchaseStockRow[]; skipped: PurchaseSkip[] }> =>
  one("query", "purchaseStockPreview", { orderIds: "[ID!]!" }, { orderIds },
    `{ rows { orderId orderRef itemId productName productImage skuId skuCode skuVariant skuCountry skuKind skuOwner qty receivedQty pending currentStock }
       skipped { id ref reason } }`);

// ── Writes ──────────────────────────────────────────────────────────────────

export interface SupplierInput {
  id?: number;
  name: string;
  phone: string | null;
  email: string | null;
  logo: string | null;
  currencyCode: string;
  /** Left out = his bank details stay as they are. */
  bank?: PurchaseBank;
  countryIds: number[];
  /** Another supplier has this name, and it was confirmed. */
  sameName?: boolean;
}
export const savePurchaseSupplier = (input: SupplierInput): Promise<PurchaseSupplier> =>
  one("mutation", "savePurchaseSupplier", { input: "SavePurchaseSupplierInput!" }, { input }, `{ ${SUPPLIER} }`);
export const deletePurchaseSupplier = (id: number): Promise<string> =>
  one("mutation", "deletePurchaseSupplier", { id: "Int!" }, { id });
export const restorePurchaseSupplier = (id: number): Promise<boolean> =>
  one("mutation", "restorePurchaseSupplier", { id: "Int!" }, { id });

export interface PricingInput {
  productId: number;
  prices: Array<{ id?: number; supplierId: number | null; minQty: number; buying: string | null; buyingCurrency: string; selling: string | null; sellingCurrency: string }>;
  removedPrices: number[];
  offers: Array<{ id?: number; minQty: number; selling: string; sellingCurrency: string }>;
  removedOffers: number[];
}
/** All of it is saved, or none of it. */
export const savePurchasePricing = (input: PricingInput): Promise<boolean> =>
  one("mutation", "savePurchasePricing", { input: "SavePurchasePricingInput!" }, { input });
export const fetchPurchaseOffers = (productId: number): Promise<PurchaseOffer[]> =>
  one("query", "purchaseOffers", { productId: "Int!" }, { productId }, `{ id minQty selling sellingCurrency }`);

export interface OrderInfoInput {
  supplierId?: number | null;
  currencyCode?: string | null;
  fromCountryId?: number | null;
  fromCity?: string | null;
  toCountryId?: number | null;
  transport?: PurchaseTransport | null;
  deadline?: string | null;
  note?: string | null;
  codes?: string[] | null;
}
export type LineInput = Omit<ItemInput, "id" | "orderId">;
export const createPurchaseOrder = (input: OrderInfoInput & { idemKey: string; items?: LineInput[] }): Promise<string> =>
  one("mutation", "createPurchaseOrder", { input: "CreatePurchaseOrderInput!" }, { input });

const change = (field: string, args: Args, v: Record<string, unknown>): Promise<PurchaseOrderDetail> =>
  one("mutation", field, args, v, DETAIL);

/** On a locked order: `update` = totals and wallets follow, `keep` = they stay. */
export type PurchaseTotalsChoice = "update" | "keep";

export const updatePurchaseOrder = (input: OrderInfoInput & { id: string; totals?: "update" }): Promise<PurchaseOrderDetail> =>
  change("updatePurchaseOrder", { input: "UpdatePurchaseOrderInput!" }, { input });

export interface ItemInput {
  id?: string;
  orderId: string;
  skuId: string;
  qty: number;
  buying: string;
  buyingCurrency: string;
  selling: string;
  sellingCurrency: string;
  taxPercent: string;
}
export const savePurchaseItem = (input: ItemInput & { receivedQty?: number; totals?: PurchaseTotalsChoice }): Promise<PurchaseOrderDetail> =>
  change("savePurchaseItem", { input: "SavePurchaseItemInput!" }, { input });
export const deletePurchaseItem = (id: string, totals: PurchaseTotalsChoice | null): Promise<PurchaseOrderDetail> =>
  change("deletePurchaseItem", { id: "ID!", totals: "String" }, { id, totals });
/** A field left out stays; null goes back to the automatic number. */
export const setPurchaseTotals = (input: {
  orderId: string;
  selling?: string | null;
  buying?: string | null;
  deliveryFees?: string | null;
  tax?: string | null;
  totals?: "update";
}): Promise<PurchaseOrderDetail> => change("setPurchaseTotals", { input: "SetPurchaseTotalsInput!" }, { input });
export const setPurchaseStatus = (id: string, status: PurchaseStatus): Promise<PurchaseOrderDetail> =>
  change("setPurchaseStatus", { id: "ID!", status: "PurchaseOrderStatus!" }, { id, status });
export const setPurchaseComplaint = (id: string, text: string | null): Promise<PurchaseOrderDetail> =>
  change("setPurchaseComplaint", { id: "ID!", text: "String" }, { id, text });
export const deletePurchaseOrder = (id: string, totals: PurchaseTotalsChoice | null): Promise<boolean> =>
  one("mutation", "deletePurchaseOrder", { id: "ID!", totals: "String" }, { id, totals });
export const setPurchaseCredit = (id: string): Promise<PurchaseOrderDetail> =>
  change("setPurchaseCredit", { id: "ID!" }, { id });
export const addPurchasePayment = (input: {
  orderId: string;
  /** Null = all that is left to pay. */
  amount: string | null;
  paidAt: string | null;
  reference: string | null;
  note: string | null;
  files: Array<{ url: string; name: string }>;
  idemKey: string;
}): Promise<PurchaseOrderDetail> => change("addPurchasePayment", { input: "AddPurchasePaymentInput!" }, { input });
export const voidPurchasePayment = (id: string, reason: string | null): Promise<PurchaseOrderDetail> =>
  change("voidPurchasePayment", { id: "ID!", reason: "String" }, { id, reason });
export const receivePurchaseGoods = (input: {
  orderId: string;
  lines: Array<{ itemId: string; qty: number }>;
  receivedAt: string | null;
  note: string | null;
  idemKey: string;
}): Promise<PurchaseOrderDetail> => change("receivePurchaseGoods", { input: "ReceivePurchaseGoodsInput!" }, { input });
export const confirmPurchaseStock = (
  lines: Array<{ itemId: string; pendingSeen: number }>,
): Promise<string[]> => one("mutation", "confirmPurchaseStock", { lines: "[PurchaseStockLineInput!]!" }, { lines });
export const resetPurchaseOrder = (id: string, type: PurchaseResetType): Promise<PurchaseOrderDetail> =>
  change("resetPurchaseOrder", { id: "ID!", type: "String!" }, { id, type });

export type PurchaseBulkAction =
  | "status"
  | "credit"
  | "pay_rest"
  | "receive_all"
  | "deadline"
  | "supplier"
  | "reset"
  | "delete";
export const bulkPurchaseOrders = (input: {
  ids: string[];
  action: PurchaseBulkAction;
  status?: PurchaseStatus;
  deadline?: string | null;
  supplierId?: number;
  resetType?: PurchaseResetType;
  totals?: PurchaseTotalsChoice;
  idemKey: string;
}): Promise<PurchaseBulkResult> =>
  one("mutation", "bulkPurchaseOrders", { input: "BulkPurchaseOrdersInput!" }, { input }, `{ done skipped { id ref reason } }`);

// ── Files ───────────────────────────────────────────────────────────────────

const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
export const PURCHASE_FILE_ACCEPT = UPLOAD_TYPES.join(",");

/** Stores one proof or logo and answers the path the API keeps. */
export async function uploadPurchaseFile(file: File): Promise<string> {
  if (!UPLOAD_TYPES.includes(file.type)) throw new Error("Use a JPG, PNG, WebP or PDF file.");
  if (file.size > 8 * 1024 * 1024) throw new Error(`${file.name}: the limit is 8MB.`);
  const data = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error(`Could not read ${file.name}.`));
    r.readAsDataURL(file);
  });
  const res = await one<{ url: string }>("mutation", "uploadPurchaseFile", { input: "UploadInvoiceProofInput!" },
    { input: { filename: file.name, contentType: file.type, data } }, `{ url }`);
  return res.url;
}

const LIST_EXPORTS = {
  exportPurchaseSuppliers: SUPPLIER_ARGS,
  exportPurchaseProducts: PRODUCT_ARGS,
  exportPurchaseOrders: ORDER_ARGS,
  exportPurchaseWallet: WALLET_ARGS,
  exportPurchaseAnalytics: MONEY_ARGS,
} as const;
export type PurchaseListExport = keyof typeof LIST_EXPORTS;

/** Export what the page shows now, with the same filters. */
export const startPurchaseExport = (kind: PurchaseListExport, q: URLSearchParams, format: PurchaseFormat): Promise<ExportJob> => {
  const a = LIST_EXPORTS[kind];
  return one("mutation", kind, { ...a, format: "String!" }, { ...vars(a, q), format }, JOB);
};
export const startOrderExport = (id: string, format: PurchaseFormat): Promise<ExportJob> =>
  one("mutation", "exportPurchaseOrder", { id: "ID!", format: "String!" }, { id, format }, JOB);
export const startManifestExport = (input: {
  orderId: string;
  client: string | null;
  courier: string | null;
  codes: string[];
  lines: Array<{ itemId: string; qty: number; cartons: number | null; received: number }>;
}): Promise<ExportJob> => one("mutation", "exportPurchaseManifest", { input: "PurchaseManifestInput!" }, { input }, JOB);
