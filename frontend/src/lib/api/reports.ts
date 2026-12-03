import { gql } from "../graphql";
import type { ExportJob } from "./exports";

/**
 * Reports — the money view, wired to the real `report` query.
 *
 * ONE request returns everything the page draws: four headline figures (+ their
 * previous-window counterparts for the delta chips), the bucketed trend, the
 * fulfilment mix (folded into the same trend buckets), and the market / product
 * breakdowns. The page derives nothing from a second call.
 *
 * Money is a STRING end to end — the backend columns are DECIMAL and a JS
 * number would lose cents at scale. Parse with `Number(...)` only where a chart
 * needs a plottable value; never for display arithmetic.
 */

export type ReportDateField =
  | "CREATION"
  | "MODIFICATION"
  | "ASSIGNED"
  | "DELIVERED"
  | "CANCELLED"
  | "RETURNED";

export type ReportOrderType =
  | "drop_shipping"
  | "call_center"
  | "logistic"
  | "full_operation";

export type ReportGrain = "day" | "week" | "month" | "year";

export interface ReportFilterInput {
  /** `YYYY-MM-DD` (or full ISO). */
  from: string;
  to: string;
  dateField: ReportDateField;
  /** Country ids. Empty = all markets. */
  countryIds?: number[];
  merchantId?: string;
  /** STAFF only: that agency's numbers (its merchants + itself). */
  agencyId?: string;
  productId?: string;
  agentId?: string;
  /** Order service type. Omitted = all. */
  type?: ReportOrderType;
  /** Several service types at once (the "Services" group). */
  types?: ReportOrderType[];
  /** Bulk order-id lookup — the date window is skipped when set. */
  orderIds?: string[];
  grain?: ReportGrain;
}

export interface ReportSummary {
  revenue: string;
  revenuePrev: string;
  /** Part of `revenue` above the primary price (final − primary). */
  revenueLift: string;
  orders: number;
  ordersPrev: number;
  delivered: number;
  deliveredPrev: number;
  marginProfit: string;
  marginProfitPrev: string;
}

export interface ReportTrendBucket {
  key: string;
  label: string;
  orders: number;
  confirmed: number;
  delivered: number;
  revenue: string;
  marginProfit: string;
  mixProcessing: number;
  mixCancelled: number;
  mixInTransit: number;
  mixDelivered: number;
  mixReturned: number;
  /** Orders in this bucket with at least one up-sell line item. */
  upsellOrders: number;
  /** Orders in this bucket with at least one cross-sell line item. */
  crossSellOrders: number;
}

export interface ReportMarketRevenue {
  countryId: number;
  name: string;
  code: string;
  currency: string;
  currencySymbol: string;
  revenueLocal: string;
  revenueBase: string;
}

export interface ReportMarketPerf {
  countryId: number;
  name: string;
  code: string;
  currency: string;
  currencySymbol: string;
  orders: number;
  delivered: number;
  deliveryRate: number;
  rtoRate: number;
  revenue: string;
  /** Part of `revenue` above the primary price (final − primary). */
  revenueLift: string;
  marginProfit: string;
}

export interface ReportProduct {
  productId: string;
  name: string;
  thumbnail: string | null;
  category: string | null;
  slug: string | null;
  storefront: "public" | "private" | null;
  orders: number;
  delivered: number;
  deliveryRate: number;
  revenue: string;
  /** Part of `revenue` above the primary price (final − primary). */
  revenueLift: string;
  marginProfit: string;
}

export interface ReportPayload {
  displayCurrency: string;
  displayCurrencySymbol: string;
  converted: boolean;
  grain: ReportGrain;
  summary: ReportSummary;
  trend: ReportTrendBucket[];
  revenueByMarket: ReportMarketRevenue[];
  marketPerformance: ReportMarketPerf[];
  topProducts: ReportProduct[];
}

const REPORT_QUERY = `
  query Report($filter: ReportFilterInput!) {
    report(filter: $filter) {
      displayCurrency
      displayCurrencySymbol
      converted
      grain
      summary {
        revenue revenuePrev revenueLift
        orders ordersPrev
        delivered deliveredPrev
        marginProfit marginProfitPrev
      }
      trend {
        key label
        orders confirmed delivered
        revenue marginProfit
        mixProcessing mixCancelled mixInTransit mixDelivered mixReturned
        upsellOrders crossSellOrders
      }
      revenueByMarket { countryId name code currency currencySymbol revenueLocal revenueBase }
      marketPerformance {
        countryId name code currency currencySymbol
        orders delivered deliveryRate rtoRate
        revenue revenueLift marginProfit
      }
      topProducts {
        productId name thumbnail category slug storefront
        orders delivered deliveryRate
        revenue revenueLift marginProfit
      }
    }
  }`;

export async function fetchReport(
  filter: ReportFilterInput,
): Promise<ReportPayload> {
  const res = await gql<{ report: ReportPayload }>(
    REPORT_QUERY,
    { filter },
    { auth: true },
  );
  return res.report;
}

// ─────────────────────────────────────────────────────────────────────────────
// Export — the real server-side job (xlsx / pdf), same engine as the Orders
// export: register → poll → download-once at `/admin/exports/:id`.
// ─────────────────────────────────────────────────────────────────────────────

export type ReportExportFormat = "XLSX" | "PDF";

const EXPORT_FIELDS = `id status percent rowsDone rowsTotal filename downloadUrl error windowLabel`;

export async function startReportExport(
  filter: ReportFilterInput,
  format: ReportExportFormat,
): Promise<ExportJob> {
  const res = await gql<{ reportsStartExport: ExportJob }>(
    `mutation StartReportExport($filter: ReportFilterInput!, $format: ReportExportFormat!) {
       reportsStartExport(filter: $filter, format: $format) { ${EXPORT_FIELDS} }
     }`,
    { filter, format },
    { auth: true },
  );
  return res.reportsStartExport;
}

export async function pollReportExportJob(id: string): Promise<ExportJob> {
  const res = await gql<{ reportsExportJob: ExportJob }>(
    `query ReportsExportJob($id: ID!) { reportsExportJob(id: $id) { ${EXPORT_FIELDS} } }`,
    { id },
    { auth: true },
  );
  return res.reportsExportJob;
}
