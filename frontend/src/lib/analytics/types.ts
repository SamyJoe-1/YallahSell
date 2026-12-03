/**
 * Reporting & analytics — shared vocabulary (prototype).
 *
 * The three report pages (/reports, /insights, /analytics) all read the SAME
 * filter object and the SAME metric shape. That is deliberate: a KPI card, a
 * chart point and an exported spreadsheet row must never be able to disagree
 * about what "delivered orders in Morocco last week" means, and the only way
 * to guarantee that is for all three to derive from one record type.
 *
 * When these pages are wired to the API, `DayMetrics` becomes the response DTO
 * of a single `GET /admin/reports/series` endpoint and the mock generator is
 * deleted — nothing else on the pages has to change.
 */

/** Named windows offered by the filter bar. `custom` reads `from`/`to`. */
export type DatePresetKey =
  | "today"
  | "yesterday"
  | "last_7"
  | "last_30"
  | "last_90"
  | "this_month"
  | "last_month"
  | "this_year"
  /** One exact day — `from`/`to` both read as that single date. */
  | "custom_date"
  | "custom";

/**
 * The complete state of a report page — everything that changes what the
 * numbers say. Serialised into the URL query (see `useReportFilters`) so a
 * report is a link: what an operator sees is what a colleague opens.
 */
/** Which order timestamp the report window filters on. */
export type ReportDateFieldKey =
  | "CREATION"
  | "MODIFICATION"
  | "ASSIGNED"
  | "DELIVERED"
  | "CANCELLED"
  | "RETURNED";

export interface ReportFilters {
  preset: DatePresetKey;
  /** ISO `YYYY-MM-DD`, only meaningful when `preset` is `custom` or `custom_date`. */
  from: string;
  to: string;
  /** ISO-3166 alpha-2 codes. Empty array means "every market". */
  countries: string[];
  /** Which timestamp the window filters on. Default `CREATION`. */
  dateField: ReportDateFieldKey;
  /** Numeric user id, as a string. `/reports` only — the mock pages ignore it. */
  merchantId?: string;
  /** Agency user id (STAFF filter): that agency's merchants + itself. */
  agencyId?: string;
  /** Numeric product id, as a string. */
  productId?: string;
  /** Numeric user id, as a string. */
  agentId?: string;
  /** Order service type (`orders.type`). Omitted = all. */
  type?: "drop_shipping" | "call_center" | "logistic" | "full_operation" | "services";
  /** Bulk order ids (Operation Performance only) — bypasses the date window. */
  orderIds?: string[];
}

/** A resolved window: concrete dates plus the buckets charts plot against. */
export interface ResolvedRange {
  /** Inclusive ISO day bounds. */
  from: string;
  to: string;
  /** Every ISO day in the window, ascending. */
  days: string[];
  /** Human label for headers and the print/export footer. */
  label: string;
  /** How the window is chunked for the x-axis. */
  grain: "day" | "week" | "month";
}

/** One x-axis bucket — one or more days rolled up under one label. */
export interface Bucket {
  key: string;
  label: string;
  days: string[];
}

/**
 * One market-day of the business. Every figure on every page is a sum or a
 * ratio of these fields — there are no independent "chart numbers".
 */
export interface DayMetrics {
  date: string;
  country: string;

  /* Demand */
  visits: number;
  addToCart: number;
  checkout: number;
  leads: number;

  /* Call centre */
  calls: number;
  answered: number;
  talkMinutes: number;

  /* Order pipeline (each a subset of the one above it) */
  orders: number;
  confirmed: number;
  shipped: number;
  delivered: number;
  returned: number;
  cancelled: number;

  /* Money, USD */
  revenue: number;
  cod: number;
  cogs: number;
  shippingCost: number;
  adSpend: number;
}

/** Aggregate of any set of `DayMetrics` — same fields, summed. */
export type Totals = Omit<DayMetrics, "date" | "country">;
