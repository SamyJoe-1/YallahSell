import { gql } from "../graphql";
import type { ExportJob } from "./exports";
import type { ReportFilterInput } from "./reports";

/**
 * Insights & performance — the operational view, wired to the real `insights`
 * query.
 *
 * ONE request returns everything the page draws. It takes the SAME
 * `ReportFilterInput` as `/reports` — the two pages carry an identical filter
 * bar, and a second input type is a second place for them to drift.
 *
 * Money is a STRING end to end (DECIMAL columns; a JS number loses cents).
 * Parse with `Number(...)` only where a chart needs a plottable value.
 *
 * RATES ARE FRACTIONS (0..1), never pre-scaled percentages — `pct()` scales.
 */

export interface InsightsSummary {
  /** Products live on the marketplace: dropshipping AND admin-accepted. Admin card only. */
  marketplaceProducts: number;
  /** Admin card only. */
  productsTotal: number;
  /** Merchant card only — distinct products from the merchant's own product list. `null` on the admin view. */
  myProductsCount?: number | null;

  /** Every order in the window EXCEPT pending. Its own metric — NOT the rate denominator below. */
  handled: number;
  handledPrev: number;

  /** Delivery/return-rate denominator: orders that reached wfd/dip/delivered/returned. */
  deliveryDenom: number;
  delivered: number;
  deliveryRate: number;
  deliveryRatePrev: number;

  returned: number;
  returnRate: number;
  returnRatePrev: number;

  calls: number;
  callsPrev: number;
  callsPhone: number;
  callsWhatsapp: number;
  callsEmail: number;

  /** Confirmation-rate denominator: orders except duplicated/pending, and except logistic-type. */
  confirmDenom: number;
  confirmationRate: number;
  /** answered ÷ (answered + no answer). `sent` is excluded from both parts. */
  answerRate: number;
  answered: number;
  noAnswer: number;
  sent: number;

  /** Orders nobody has started on. The one number that should be zero. */
  pending: number;
}

export interface InsightsTrendBucket {
  key: string;
  label: string;
  orders: number;
  handled: number;
  confirmed: number;
  confirmDenom: number;
  delivered: number;
  returned: number;
  deliveryDenom: number;
  /** wfd + dip — with a carrier, not yet settled. */
  inTransit: number;
  calls: number;
}

export interface InsightsStatusChild {
  key: string;
  label: string;
  statuses: string[];
  count: number;
  /** Share of the PARENT group's total (not of all orders). */
  share: number;
}

export interface InsightsStatusGroup {
  key: string;
  label: string;
  /** The raw `orders.status` values summed into this row. */
  statuses: string[];
  count: number;
  share: number;
  /** On Hold / In transit break down into these; empty otherwise. */
  children: InsightsStatusChild[];
}

export interface InsightsAgent {
  agentId: string;
  name: string;
  username: string;
  avatar?: string | null;

  answered: number;
  noAnswer: number;
  /** answered + no answer, NOT the raw contact count. */
  calls: number;
  answerRate: number;

  orders: number;
  handled: number;
  confirmed: number;
  confirmDenom: number;
  confirmRate: number;
  delivered: number;
  deliveryDenom: number;
  deliveryRate: number;

  /** Grand total of confirmed-or-beyond orders. */
  expectedRevenue: string;
  hold: number;
  delayed: number;
  /** Orders with at least one up-sell or cross-sell line (yes/no per order). */
  liftOrders: number;
  /** Pieces sold as up-sell / cross-sell. */
  upPcs: number;
  crossPcs: number;
  /** `expectedRevenue` above the primary price (final − primary). */
  expectedLift: string;
  /** Grand total of delivered orders. */
  sales: string;
  /** `sales` above the primary price (final − primary). */
  salesLift: string;
}

export interface InsightsMerchant {
  merchantId: string;
  /** `*******` without the users.viewPii grant. */
  name: string;
  leads: number;
  hold: number;
  delayed: number;
  confirmed: number;
  confirmDenom: number;
  confirmRate: number;
  cancelled: number;
  cancelRate: number;
  delivered: number;
  deliveryDenom: number;
  deliveryRate: number;
  returned: number;
  returnRate: number;
  liftOrders: number;
  upPcs: number;
  crossPcs: number;
  expectedRevenue: string;
  expectedLift: string;
  sales: string;
  salesLift: string;
}

export interface InsightsCallCell {
  /** 0 = Sunday … 6 = Saturday. */
  weekday: number;
  /** 0–23, UTC. */
  hour: number;
  calls: number;
  answered: number;
  noAnswer: number;
  /** A WhatsApp/email contact that went through ("Contacted"). */
  sent: number;
}

export interface InsightsPayload {
  displayCurrency: string;
  displayCurrencySymbol: string;
  converted: boolean;
  grain: string;
  summary: InsightsSummary;
  trend: InsightsTrendBucket[];
  statusGroups: InsightsStatusGroup[];
  agents: InsightsAgent[];
  merchants: InsightsMerchant[];
  /** Sparse: only the hours that saw a contact. The page expands the grid. */
  callLoad: InsightsCallCell[];
}

const INSIGHTS_QUERY = `
  query Insights($filter: ReportFilterInput!) {
    insights(filter: $filter) {
      displayCurrency
      displayCurrencySymbol
      converted
      grain
      summary {
        marketplaceProducts productsTotal myProductsCount
        handled handledPrev
        deliveryDenom delivered deliveryRate deliveryRatePrev
        returned returnRate returnRatePrev
        calls callsPrev callsPhone callsWhatsapp callsEmail
        confirmDenom confirmationRate answerRate answered noAnswer sent
        pending
      }
      trend { key label orders handled confirmed confirmDenom delivered returned deliveryDenom inTransit calls }
      statusGroups { key label statuses count share children { key label statuses count share } }
      agents {
        agentId name username avatar
        answered noAnswer calls answerRate
        orders hold delayed liftOrders upPcs crossPcs
        handled confirmed confirmDenom confirmRate delivered deliveryDenom deliveryRate
        expectedRevenue expectedLift sales salesLift
      }
      merchants {
        merchantId name leads hold delayed liftOrders upPcs crossPcs
        confirmed confirmDenom confirmRate cancelled cancelRate
        delivered deliveryDenom deliveryRate returned returnRate
        expectedRevenue expectedLift sales salesLift
      }
      callLoad { weekday hour calls answered noAnswer sent }
    }
  }`;

export async function fetchInsights(
  filter: ReportFilterInput,
): Promise<InsightsPayload> {
  const res = await gql<{ insights: InsightsPayload }>(
    INSIGHTS_QUERY,
    { filter },
    { auth: true },
  );
  return res.insights;
}

// ─────────────────────────────────────────────────────────────────────────────
// Export — the same register → poll → download-once shape as `/reports`, on its
// own endpoint (`/insights/exports/:id`) so the two documents cannot collide.
// ─────────────────────────────────────────────────────────────────────────────

const EXPORT_FIELDS = `id status percent rowsDone rowsTotal filename downloadUrl error windowLabel`;

export async function startInsightsExport(
  filter: ReportFilterInput,
  format: "XLSX" | "PDF",
): Promise<ExportJob> {
  const res = await gql<{ insightsStartExport: ExportJob }>(
    `mutation StartInsightsExport($filter: ReportFilterInput!, $format: ReportExportFormat!) {
       insightsStartExport(filter: $filter, format: $format) { ${EXPORT_FIELDS} }
     }`,
    { filter, format },
    { auth: true },
  );
  return res.insightsStartExport;
}

export async function pollInsightsExportJob(id: string): Promise<ExportJob> {
  const res = await gql<{ insightsExportJob: ExportJob }>(
    `query InsightsExportJob($id: ID!) { insightsExportJob(id: $id) { ${EXPORT_FIELDS} } }`,
    { id },
    { auth: true },
  );
  return res.insightsExportJob;
}
