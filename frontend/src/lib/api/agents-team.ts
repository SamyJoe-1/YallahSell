import { gql } from "../graphql";
import type { PageInfo, TablePage } from "@/components/table/types";
import type { MerchantStats } from "./admin";

/**
 * The Agents page API (supervisor-facing). Every call is gated server-side by
 * its own `agents.*` grant AND re-scoped to the agent team per target — the
 * client hides buttons, it never decides.
 */

export interface AgentRow {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  avatar?: string | null;
  countryCode?: string | null;
  /** The PRIMARY role only. */
  accountRoleKey?: string | null;
  accountRoleName?: string | null;
  status: string;
  /** The account kill-switch. */
  active: boolean;
  createdAt: string;
  updatedAt: string;
  /** Who created it, when the audit trail knows. */
  createdByLabel?: string | null;
  /** The caller's own row. */
  isSelf: boolean;
}

const ROW = `id username firstName lastName email phone avatar countryCode
  accountRoleKey accountRoleName status active createdAt updatedAt createdByLabel isSelf`;
const PAGE_INFO = `pageInfo { page perPage total totalPages from to clamped }`;

export async function fetchAgents(q: URLSearchParams): Promise<TablePage<AgentRow>> {
  const res = await gql<{ adminAgents: { rows: AgentRow[]; pageInfo: PageInfo } }>(
    `query AdminAgents($page: Int, $perPage: Int, $search: String, $sort: String,
                       $dir: SortDir, $datePreset: DatePreset, $dateFrom: String,
                       $dateTo: String, $status: String, $active: Boolean, $roleKey: String, $period: String) {
       adminAgents(page: $page, perPage: $perPage, search: $search, sort: $sort, dir: $dir,
                   datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo,
                   status: $status, active: $active, roleKey: $roleKey, period: $period) {
         rows { ${ROW} }
         ${PAGE_INFO}
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      search: q.get("search") || undefined,
      sort: q.get("sort") || undefined,
      dir: q.get("dir") === "asc" ? "asc" : "desc",
      // The table names these `date` / `from` / `to`.
      datePreset: q.get("date") || undefined,
      dateFrom: q.get("from") || undefined,
      dateTo: q.get("to") || undefined,
      period: q.get("period") || undefined,
      status: q.get("status") || undefined,
      active: q.get("active") === "true" ? true : q.get("active") === "false" ? false : undefined,
      roleKey: q.get("roleKey") || undefined,
    },
    { auth: true },
  );
  return res.adminAgents;
}

export async function fetchAgentStats(ids: string[], allTime: boolean): Promise<MerchantStats[]> {
  const res = await gql<{ adminAgentStats: MerchantStats[] }>(
    `query AdminAgentStats($ids: [ID!]!, $allTime: Boolean) {
       adminAgentStats(ids: $ids, allTime: $allTime) {
         merchantId orders48h orders30d orders confirmDenom confirmed cancelled shipDenom delivered returned calls48h calls30d calls
         worked waiting coldWorked coldWaiting
       }
     }`,
    { ids, allTime },
    { auth: true },
  );
  return res.adminAgentStats;
}

export async function fetchAgentDayOrders(
  id: string,
  worked: boolean,
  cold: boolean,
): Promise<Array<{ id: string; status: string }>> {
  const res = await gql<{ adminAgentDayOrders: Array<{ id: string; status: string }> }>(
    `query AdminAgentDayOrders($id: ID!, $worked: Boolean!, $cold: Boolean!) {
       adminAgentDayOrders(id: $id, worked: $worked, cold: $cold) { id status }
     }`,
    { id, worked, cold },
    { auth: true },
  );
  return res.adminAgentDayOrders;
}

export async function fetchAgent(id: string): Promise<AgentRow> {
  const res = await gql<{ adminAgent: AgentRow }>(
    `query AdminAgent($id: ID!) { adminAgent(id: $id) { ${ROW} } }`,
    { id },
    { auth: true },
  );
  return res.adminAgent;
}

export interface CreateAgentValues {
  firstName: string;
  lastName: string;
  username?: string;
  email: string;
  phone?: string;
  countryCode?: string;
  password: string;
  /** `agent` (default) or `supervisor` — the only two choices. */
  role?: "agent" | "supervisor";
}

export async function createAgent(input: CreateAgentValues): Promise<string> {
  const res = await gql<{ adminCreateAgent: string }>(
    `mutation CreateAgent($input: CreateAgentInput!) { adminCreateAgent(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.adminCreateAgent;
}

export interface UpdateAgentValues {
  id: string;
  firstName: string;
  lastName: string;
  username?: string;
  email: string;
  phone?: string;
  countryCode?: string;
}

export async function updateAgent(input: UpdateAgentValues): Promise<string> {
  const res = await gql<{ adminUpdateAgent: string }>(
    `mutation UpdateAgent($input: UpdateAgentInput!) { adminUpdateAgent(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.adminUpdateAgent;
}

export async function setAgentPassword(id: string, newPassword: string): Promise<void> {
  await gql<{ adminSetAgentPassword: boolean }>(
    `mutation SetAgentPassword($input: SetAgentPasswordInput!) { adminSetAgentPassword(input: $input) }`,
    { input: { id, newPassword } },
    { auth: true },
  );
}

export async function setAgentActive(id: string, active: boolean): Promise<boolean> {
  const res = await gql<{ adminSetAgentActive: boolean }>(
    `mutation SetAgentActive($id: ID!, $active: Boolean!) { adminSetAgentActive(id: $id, active: $active) }`,
    { id, active },
    { auth: true },
  );
  return res.adminSetAgentActive;
}
