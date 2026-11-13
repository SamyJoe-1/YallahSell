import { gql } from "../graphql";
import type { ExportJob } from "./exports";
import type { ReportFilterInput } from "./reports";

/**
 * Agent performance — the roster view, wired to the real `agentsPerformance`
 * query. Same `ReportFilterInput` as `/reports` and `/insights`.
 *
 * Money is a STRING (DECIMAL columns). Rates are fractions (0..1).
 *
 * NO TARGET / QUOTA / ATTAINMENT FIELDS — the database has no table for a
 * planned target, so this reports only what actually happened.
 */

export interface AgentPerfSummary {
  activeAgents: number;
  activeAgentsPrev: number;
  handled: number;
  confirmed: number;
  confirmDenom: number;
  confirmRate: number;
  confirmRatePrev: number;
  delivered: number;
  deliveryDenom: number;
  deliveryRate: number;
  deliveryRatePrev: number;
  answered: number;
  noAnswer: number;
  answerRate: number;
  answerRatePrev: number;
  revenue: string;
  revenuePrev: string;
  /** `revenue` above the primary price (final − primary). */
  revenueLift: string;
}

export interface AgentPerfTrendBucket {
  key: string;
  label: string;
  activeAgents: number;
  handled: number;
  confirmed: number;
  confirmDenom: number;
  delivered: number;
  deliveryDenom: number;
  answered: number;
  noAnswer: number;
  revenue: string;
}

interface AgentPerfRow {
  orders: number;
  handled: number;
  confirmed: number;
  confirmDenom: number;
  confirmRate: number;
  delivered: number;
  deliveryDenom: number;
  deliveryRate: number;
  answered: number;
  noAnswer: number;
  answerRate: number;
  hold: number;
  delayed: number;
  cancelled: number;
  returned: number;
  /** Confirmed-or-beyond orders' grand total. */
  expectedRevenue: string;
  /** `expectedRevenue` above the primary price (final − primary). */
  expectedLift: string;
  /** Delivered orders' grand total. */
  sales: string;
  /** `sales` above the primary price (final − primary). */
  salesLift: string;
}

export interface AgentPerfAgent extends AgentPerfRow {
  agentId: string;
  name: string;
  username: string;
  avatar?: string | null;
  daysActive: number;
}

export interface AgentPerfDate extends AgentPerfRow {
  date: string;
  activeAgents: number;
}

export interface AgentPerfDetail extends AgentPerfRow {
  date: string;
  agentId: string;
  name: string;
  username: string;
  avatar?: string | null;
}

export interface AgentPerfPayload {
  displayCurrency: string;
  displayCurrencySymbol: string;
  converted: boolean;
  grain: string;
  summary: AgentPerfSummary;
  trend: AgentPerfTrendBucket[];
  byAgent: AgentPerfAgent[];
  byDate: AgentPerfDate[];
  detail: AgentPerfDetail[];
}

const ROW_FIELDS = `orders handled confirmed confirmDenom confirmRate delivered deliveryDenom deliveryRate answered noAnswer answerRate hold delayed cancelled returned expectedRevenue expectedLift sales salesLift`;

const AGENTS_PERFORMANCE_QUERY = `
  query AgentsPerformance($filter: ReportFilterInput!) {
    agentsPerformance(filter: $filter) {
      displayCurrency
      displayCurrencySymbol
      converted
      grain
      summary {
        activeAgents activeAgentsPrev
        handled confirmed confirmDenom confirmRate confirmRatePrev
        delivered deliveryDenom deliveryRate deliveryRatePrev
        answered noAnswer answerRate answerRatePrev
        revenue revenuePrev revenueLift
      }
      trend { key label activeAgents handled confirmed confirmDenom delivered deliveryDenom answered noAnswer revenue }
      byAgent { agentId name username avatar daysActive ${ROW_FIELDS} }
      byDate { date activeAgents ${ROW_FIELDS} }
      detail { date agentId name username avatar ${ROW_FIELDS} }
    }
  }`;

export async function fetchAgentsPerformance(
  filter: ReportFilterInput,
): Promise<AgentPerfPayload> {
  const res = await gql<{ agentsPerformance: AgentPerfPayload }>(
    AGENTS_PERFORMANCE_QUERY,
    { filter },
    { auth: true },
  );
  return res.agentsPerformance;
}

const EXPORT_FIELDS = `id status percent rowsDone rowsTotal filename downloadUrl error windowLabel`;

export async function startAgentsPerformanceExport(
  filter: ReportFilterInput,
  format: "XLSX" | "PDF",
): Promise<ExportJob> {
  const res = await gql<{ agentsPerformanceStartExport: ExportJob }>(
    `mutation StartAgentsPerformanceExport($filter: ReportFilterInput!, $format: ReportExportFormat!) {
       agentsPerformanceStartExport(filter: $filter, format: $format) { ${EXPORT_FIELDS} }
     }`,
    { filter, format },
    { auth: true },
  );
  return res.agentsPerformanceStartExport;
}

export async function pollAgentsPerformanceExportJob(id: string): Promise<ExportJob> {
  const res = await gql<{ agentsPerformanceExportJob: ExportJob }>(
    `query AgentsPerformanceExportJob($id: ID!) { agentsPerformanceExportJob(id: $id) { ${EXPORT_FIELDS} } }`,
    { id },
    { auth: true },
  );
  return res.agentsPerformanceExportJob;
}
