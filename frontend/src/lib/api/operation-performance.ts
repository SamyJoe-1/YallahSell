import { gql } from "../graphql";
import type { ReportFilterInput } from "./reports";

/**
 * Operation Performance — how long each order leg takes, wired to the real
 * `operationPerformance` + `operationPerformanceOrders` queries.
 *
 * Same `ReportFilterInput` as every other report page. DURATIONS ARE SECONDS
 * (averages); `null` = nothing in the window reached that leg. Rates are
 * fractions 0..1. Table rows carry raw ISO timestamps — durations are derived
 * here in the browser so an open order's "so far" is never a cached number.
 */

export interface OpOrdersCard {
  total: number;
  pending: number;
  cancelled: number;
  active: number;
  completed: number;
}

export interface OpCallCenterCard {
  processingAvg: number | null;
  processingCount: number;
  handlingAvg: number | null;
  handlingCount: number;
  confirmationAvg: number | null;
  confirmedCount: number;
  cancellationAvg: number | null;
  cancelledCount: number;
  confirmDenom: number;
  confirmationRate: number;
  cancellationRate: number;
}

export interface OpLogisticCard {
  processingAvg: number | null;
  processingCount: number;
  handlingAvg: number | null;
  handlingCount: number;
  deliveryAvg: number | null;
  deliveredCount: number;
  returnAvg: number | null;
  returnedCount: number;
  paymentAvg: number | null;
  paidCount: number;
  shipDenom: number;
  deliveryRate: number;
  returnRate: number;
}

export interface OperationPerformancePayload {
  orders: OpOrdersCard;
  callCenter: OpCallCenterCard;
  logistic: OpLogisticCard;
}

export type OpOrdersScope = "FINISHED" | "OPEN";
export type OpOrdersSort =
  | "ID"
  | "CREATED"
  | "UPDATED"
  | "STATUS"
  | "HANDLING"
  | "CONFIRMATION"
  | "DELIVERY"
  | "PAYMENT";
export type OpSortDir = "ASC" | "DESC";

export interface OpOrderRow {
  id: string;
  type: string;
  status: string;
  payment: string;
  createdAt: string;
  updatedAt: string;
  handledAt: string | null;
  endedAt: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  wfdAt: string | null;
  dipAt: string | null;
  deliveredAt: string | null;
  returnedAt: string | null;
  paidAt: string | null;
}

export interface OpOrdersPage {
  rows: OpOrderRow[];
  total: number;
  page: number;
  pageSize: number;
  /** The DB clock at read time — measure "so far" against this, not Date.now(). */
  serverNow: string;
}

const CARDS_QUERY = `
  query OperationPerformance($filter: ReportFilterInput!) {
    operationPerformance(filter: $filter) {
      orders { total pending cancelled active completed }
      callCenter {
        processingAvg processingCount handlingAvg handlingCount
        confirmationAvg confirmedCount cancellationAvg cancelledCount
        confirmDenom confirmationRate cancellationRate
      }
      logistic {
        processingAvg processingCount handlingAvg handlingCount
        deliveryAvg deliveredCount returnAvg returnedCount
        paymentAvg paidCount shipDenom deliveryRate returnRate
      }
    }
  }`;

const ORDERS_QUERY = `
  query OperationPerformanceOrders($filter: ReportFilterInput!, $page: OpOrdersPageInput!) {
    operationPerformanceOrders(filter: $filter, page: $page) {
      total page pageSize serverNow
      rows {
        id type status payment createdAt updatedAt handledAt endedAt
        confirmedAt cancelledAt wfdAt dipAt deliveredAt returnedAt paidAt
      }
    }
  }`;

export async function fetchOperationPerformance(
  filter: ReportFilterInput,
): Promise<OperationPerformancePayload> {
  const res = await gql<{ operationPerformance: OperationPerformancePayload }>(
    CARDS_QUERY,
    { filter },
    { auth: true },
  );
  return res.operationPerformance;
}

export async function fetchOperationPerformanceOrders(
  filter: ReportFilterInput,
  page: {
    scope: OpOrdersScope;
    page: number;
    pageSize: number;
    sort?: OpOrdersSort;
    dir?: OpSortDir;
  },
): Promise<OpOrdersPage> {
  const res = await gql<{ operationPerformanceOrders: OpOrdersPage }>(
    ORDERS_QUERY,
    { filter, page },
    { auth: true },
  );
  return res.operationPerformanceOrders;
}
