import { gql } from "../graphql";
import type { TablePage } from "@/components/table/types";

/**
 * Stores → Integration Intake (047).
 *
 * The queue behind every inbound-order door. Staff-only (`integrations.viewAll`)
 * — every row can carry a customer address and a store's raw payload. This is
 * the "secret page" for inspecting a failed order, reading its attempt log, and
 * retrying or deleting it.
 */

export type IntakeJobStatus = "pending" | "retrying" | "dead" | "done" | "ignored";
export type IntakeJobSource =
  | "shopify"
  | "easy_order"
  | "custom"
  | "google_sheet"
  | "excel";

export interface IntakeJobRow {
  id: string;
  integrationId: string;
  integrationLabel: string | null;
  userId: string | null;
  userName: string | null;
  /** Store URL / spreadsheet link the lead came from, if known. */
  sourceUrl: string | null;
  source: IntakeJobSource;
  status: IntakeJobStatus;
  eventId: string;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  lastError: string | null;
  orderId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IntakeJobAttempt {
  attempt: number;
  at: string;
  error: string;
}

export interface IntakeJobDetail {
  job: IntakeJobRow;
  rawPayload: string;
  attemptLog: IntakeJobAttempt[];
  headers: Array<{ name: string; value: string }>;
}

export interface IntakeJobPage extends TablePage<IntakeJobRow> {
  pendingCount: number;
  retryingCount: number;
  deadCount: number;
}

const ROW_FIELDS = `
  id integrationId integrationLabel userId userName sourceUrl source status eventId
  attempts maxAttempts nextAttemptAt lastError orderId createdAt updatedAt
`;

export async function fetchIntakeJobs(
  q: URLSearchParams,
): Promise<IntakeJobPage> {
  const res = await gql<{
    intakeJobs: {
      rows: IntakeJobRow[];
      pageInfo: TablePage<IntakeJobRow>["pageInfo"];
      pendingCount: number;
      retryingCount: number;
      deadCount: number;
    };
  }>(
    `query IntakeJobs(
       $page: Int, $perPage: Int, $status: IntakeJobStatus,
       $source: IntakeJobSource, $integrationId: ID, $userId: ID,
       $search: String
     ) {
       intakeJobs(
         page: $page, perPage: $perPage, status: $status,
         source: $source, integrationId: $integrationId, userId: $userId,
         search: $search
       ) {
         rows { ${ROW_FIELDS} }
         pageInfo { page perPage total totalPages from to clamped }
         pendingCount retryingCount deadCount
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      status: (q.get("status") as IntakeJobStatus | null) || undefined,
      source: (q.get("source") as IntakeJobSource | null) || undefined,
      integrationId: q.get("integrationId") || undefined,
      userId: q.get("userId") || undefined,
      search: q.get("search") || undefined,
    },
    { auth: true },
  );
  return {
    rows: res.intakeJobs.rows,
    pageInfo: res.intakeJobs.pageInfo,
    pendingCount: res.intakeJobs.pendingCount,
    retryingCount: res.intakeJobs.retryingCount,
    deadCount: res.intakeJobs.deadCount,
  };
}

export async function fetchIntakeJob(id: string): Promise<IntakeJobDetail | null> {
  const res = await gql<{ intakeJob: IntakeJobDetail | null }>(
    `query IntakeJob($id: ID!) {
       intakeJob(id: $id) {
         job { ${ROW_FIELDS} }
         rawPayload
         attemptLog { attempt at error }
         headers { name value }
       }
     }`,
    { id },
    { auth: true },
  );
  return res.intakeJob;
}

export async function retryIntakeJobs(ids: string[]): Promise<number> {
  const res = await gql<{ retryIntakeJobs: { affected: number } }>(
    `mutation RetryIntakeJobs($ids: [ID!]!) {
       retryIntakeJobs(ids: $ids) { affected }
     }`,
    { ids },
    { auth: true },
  );
  return res.retryIntakeJobs.affected;
}

export async function deleteIntakeJobs(ids: string[]): Promise<number> {
  const res = await gql<{ deleteIntakeJobs: { affected: number } }>(
    `mutation DeleteIntakeJobs($ids: [ID!]!) {
       deleteIntakeJobs(ids: $ids) { affected }
     }`,
    { ids },
    { auth: true },
  );
  return res.deleteIntakeJobs.affected;
}

export const INTAKE_SOURCE_LABEL: Record<IntakeJobSource, string> = {
  shopify: "Shopify",
  easy_order: "EasyOrder",
  custom: "Custom platform",
  google_sheet: "Google Sheet",
  excel: "Excel",
};

export const INTAKE_STATUS_TONE: Record<
  IntakeJobStatus,
  "info" | "warning" | "danger" | "success" | "neutral"
> = {
  pending: "info",
  retrying: "warning",
  dead: "danger",
  done: "success",
  ignored: "neutral",
};
