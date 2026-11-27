import { gql } from "../graphql";
import type { PageInfo, TablePage } from "@/components/table/types";

/**
 * The agency `/merchants` API (127). Every call is gated server-side by its own
 * `agency.merchants.*` grant AND re-scoped to the caller's own members — the
 * client hides buttons, it never decides. There is deliberately no
 * set-password call and no email change (owner decision R1).
 */
export interface AgencyMerchantRow {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  avatar?: string | null;
  countryCode?: string | null;
  status: string;
  /** The account kill-switch. */
  active: boolean;
  createdAt: string;
  isSelf: boolean;
}

const ROW = `id username firstName lastName email phone avatar countryCode status active createdAt isSelf`;
const PAGE_INFO = `pageInfo { page perPage total totalPages from to clamped }`;

export async function fetchAgencyMerchants(
  q: URLSearchParams,
): Promise<TablePage<AgencyMerchantRow>> {
  const res = await gql<{ agencyMerchants: { rows: AgencyMerchantRow[]; pageInfo: PageInfo } }>(
    `query AgencyMerchants($page: Int, $perPage: Int, $search: String, $sort: String,
                           $dir: SortDir, $datePreset: DatePreset, $dateFrom: String,
                           $dateTo: String, $active: Boolean) {
       agencyMerchants(page: $page, perPage: $perPage, search: $search, sort: $sort, dir: $dir,
                       datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo,
                       active: $active) {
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
      datePreset: q.get("datePreset") || undefined,
      dateFrom: q.get("dateFrom") || undefined,
      dateTo: q.get("dateTo") || undefined,
      active: q.get("active") === "true" ? true : q.get("active") === "false" ? false : undefined,
    },
    { auth: true },
  );
  return res.agencyMerchants;
}

export async function fetchAgencyMerchant(id: string): Promise<AgencyMerchantRow> {
  const res = await gql<{ agencyMerchant: AgencyMerchantRow }>(
    `query AgencyMerchant($id: ID!) { agencyMerchant(id: $id) { ${ROW} } }`,
    { id },
    { auth: true },
  );
  return res.agencyMerchant;
}

export interface CreateAgencyMerchantValues {
  firstName: string;
  lastName: string;
  username?: string;
  email: string;
  phone?: string;
  countryCode?: string;
  password: string;
}

export async function createAgencyMerchant(input: CreateAgencyMerchantValues): Promise<string> {
  const res = await gql<{ agencyCreateMerchant: string }>(
    `mutation AgencyCreateMerchant($input: CreateAgencyMerchantInput!) { agencyCreateMerchant(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.agencyCreateMerchant;
}

export interface UpdateAgencyMerchantValues {
  id: string;
  firstName: string;
  lastName: string;
  username?: string;
  phone?: string;
  countryCode?: string;
}

export async function updateAgencyMerchant(input: UpdateAgencyMerchantValues): Promise<string> {
  const res = await gql<{ agencyUpdateMerchant: string }>(
    `mutation AgencyUpdateMerchant($input: UpdateAgencyMerchantInput!) { agencyUpdateMerchant(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.agencyUpdateMerchant;
}

export async function setAgencyMerchantActive(id: string, active: boolean): Promise<boolean> {
  const res = await gql<{ agencySetMerchantActive: boolean }>(
    `mutation AgencySetMerchantActive($id: ID!, $active: Boolean!) { agencySetMerchantActive(id: $id, active: $active) }`,
    { id, active },
    { auth: true },
  );
  return res.agencySetMerchantActive;
}
