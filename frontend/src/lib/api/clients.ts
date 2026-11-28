import { gql } from "../graphql";
import type { PageInfo, TablePage } from "@/components/table/types";
import type { ExportJob } from "./exports";

/**
 * Clients (migration 123) — wired to the real `clients*` GraphQL operations.
 *
 * The numbers are pre-summed server-side (confirmed / cancelled / delivered /
 * returned / active, COD, sales); the browser only formats them. COD and Sales
 * are USD strings with two decimals.
 */

export type ClientView = "all" | "active" | "junk" | "fresh" | "hidden";

export interface ClientLastOrder {
  id: string;
  idLabel: string;
  type: string;
  status: string;
  createdAt: string;
  finishedAt: string | null;
}

export interface ClientRow {
  id: string;
  name: string;
  phoneCode: string;
  phoneNational: string;
  countryId: number | null;
  createdAt: string;
  hidden: boolean;
  total: number;
  confirmed: number;
  cancelled: number;
  delivered: number;
  returned: number;
  active: number;
  codUsd: string;
  salesUsd: string;
  /** COD / Sales in the client's local currency, with its symbol. */
  codLocal: string;
  salesLocal: string;
  currencySymbol: string;
  lastOrder: ClientLastOrder | null;
  /** Fresh Leads only: archived (soft-deleted) orders. */
  allOrders: number | null;
  /** The groups this client is in (an agent: only his own; a merchant: none). */
  groups: Array<{ id: number; name: string }>;
}

const ROW_FIELDS = `
  id name phoneCode phoneNational countryId createdAt hidden
  total confirmed cancelled delivered returned active codUsd salesUsd codLocal salesLocal currencySymbol
  lastOrder { id idLabel type status createdAt finishedAt }
  allOrders
  groups { id name }`;

/** Table column key -> the API's whitelisted sort key. Creation sorts on the id (ids grow with time). */
const SORT_KEY: Record<string, string> = { order: "lastOrder", creation: "id" };

export function fetchClients(
  q: URLSearchParams,
  view: ClientView,
): Promise<TablePage<ClientRow> & { indexing: boolean }> {
  return gql<{
    clients: { rows: ClientRow[]; pageInfo: PageInfo; indexing: boolean };
  }>(
    `query Clients($page: Int, $perPage: Int, $tab: ClientTab, $search: String, $sort: String, $dir: SortDir, $statuses: [String!], $merchantIds: [String!], $productIds: [String!], $groupIds: [String!], $datePreset: DatePreset, $dateFrom: String, $dateTo: String) {
       clients(page: $page, perPage: $perPage, tab: $tab, search: $search, sort: $sort, dir: $dir, datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo, statuses: $statuses, merchantIds: $merchantIds, productIds: $productIds, groupIds: $groupIds) {
         rows { ${ROW_FIELDS} }
         pageInfo { page perPage total totalPages from to clamped }
         indexing
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      tab: view,
      search: q.get("search") || undefined,
      // The table's "Order" column key is `order`; the API's whitelisted key is
      // `lastOrder` (index-ordered). `id` passes straight through.
      sort: SORT_KEY[q.get("sort") ?? ""] ?? (q.get("sort") || undefined),
      dir: q.get("dir") === "asc" ? "asc" : "desc",
      datePreset: q.get("date") || "all",
      dateFrom: q.get("from") || undefined,
      dateTo: q.get("to") || undefined,
      ...clientFilterVars(q),
    },
    { auth: true },
  ).then((r) => r.clients);
}

/** The multi-choice filters, read from the table's URL state (repeated params). */
export function clientFilterVars(q: URLSearchParams): {
  statuses?: string[];
  merchantIds?: string[];
  productIds?: string[];
  groupIds?: string[];
} {
  const pick = (k: string): string[] | undefined => (q.getAll(k).length ? q.getAll(k) : undefined);
  return {
    statuses: pick("statuses"),
    merchantIds: pick("merchantIds"),
    productIds: pick("productIds"),
    groupIds: pick("groupIds"),
  };
}

/** Groups the Group filter can pick (staff: all, agent: only his own). */
export function fetchClientGroupFilterOptions(): Promise<Array<{ id: number; name: string }>> {
  return gql<{ clientGroupFilterOptions: Array<{ id: number; name: string }> }>(
    `query ClientGroupFilterOptions { clientGroupFilterOptions { id name } }`,
    {},
    { auth: true },
  ).then((r) => r.clientGroupFilterOptions);
}

export interface ClientTabCounts {
  all: number;
  active: number;
  junk: number;
  hidden: number;
  fresh: number;
}

export function fetchClientTabCounts(): Promise<ClientTabCounts> {
  return gql<{ clientTabCounts: ClientTabCounts }>(
    `query ClientTabCounts { clientTabCounts { all active junk hidden fresh } }`,
    {},
    { auth: true },
  ).then((r) => r.clientTabCounts);
}

export interface ClientPartner {
  id: string;
  name: string;
  username: string | null;
  avatar: string | null;
  total: number;
  confirmed: number;
  cancelled: number;
  delivered: number;
  returned: number;
  active: number;
  codUsd: string;
  salesUsd: string;
  codLocal: string;
  salesLocal: string;
  currencySymbol: string;
}

const PARTNER_FIELDS =
  "id name username avatar total confirmed cancelled delivered returned active codUsd salesUsd codLocal salesLocal currencySymbol";

export function fetchClientMerchants(id: string): Promise<ClientPartner[]> {
  return gql<{ clientMerchants: ClientPartner[] }>(
    `query ClientMerchants($id: ID!) { clientMerchants(id: $id) { ${PARTNER_FIELDS} } }`,
    { id },
    { auth: true },
  ).then((r) => r.clientMerchants);
}

export function fetchClientAgents(id: string): Promise<ClientPartner[]> {
  return gql<{ clientAgents: ClientPartner[] }>(
    `query ClientAgents($id: ID!) { clientAgents(id: $id) { ${PARTNER_FIELDS} } }`,
    { id },
    { auth: true },
  ).then((r) => r.clientAgents);
}

export interface ClientOrder {
  id: string;
  idLabel: string;
  type: string;
  status: string;
  createdAt: string;
  finishedAt: string | null;
  payable: string;
  currencySymbol: string;
  lines: Array<{ title: string; titleAr: string | null; kind: string; qty: number }>;
}

export function fetchClientOrders(id: string): Promise<ClientOrder[]> {
  return gql<{ clientOrders: ClientOrder[] }>(
    `query ClientOrders($id: ID!) {
       clientOrders(id: $id) {
         id idLabel type status createdAt finishedAt payable currencySymbol
         lines { title titleAr kind qty }
       }
     }`,
    { id },
    { auth: true },
  ).then((r) => r.clientOrders);
}

export type ClientOrderType = "drop_shipping" | "call_center" | "full_operation";
export type ClientOrderOutcome = "processing" | "cancelled" | "no_answer";

export interface ClientOrderDefaults {
  merchantId: string | null;
  merchantName: string | null;
  type: ClientOrderType | null;
  profileId: number | null;
  countryId: number | null;
}

export function fetchClientOrderDefaults(id: string): Promise<ClientOrderDefaults> {
  return gql<{ clientOrderDefaults: ClientOrderDefaults }>(
    `query ClientOrderDefaults($id: ID!) {
       clientOrderDefaults(id: $id) { merchantId merchantName type profileId countryId }
     }`,
    { id },
    { auth: true },
  ).then((r) => r.clientOrderDefaults);
}

export function createClientOrder(input: {
  clientId: string;
  merchantId: string;
  type: ClientOrderType;
  profileId?: number | null;
  agentId?: string | null;
  outcome: ClientOrderOutcome;
  cancelReasonId?: number | null;
}): Promise<{ orderId: string; status: string }> {
  return gql<{ createClientOrder: { orderId: string; status: string } }>(
    `mutation CreateClientOrder($input: CreateClientOrderInput!) {
       createClientOrder(input: $input) { orderId status }
     }`,
    {
      input: {
        ...input,
        profileId: input.profileId ?? undefined,
        agentId: input.agentId ?? undefined,
        cancelReasonId: input.cancelReasonId ?? undefined,
      },
    },
    { auth: true },
  ).then((r) => r.createClientOrder);
}

export function deleteClient(id: string): Promise<boolean> {
  return gql<{ deleteClient: boolean }>(
    `mutation DeleteClient($id: ID!) { deleteClient(id: $id) }`,
    { id },
    { auth: true },
  ).then((r) => r.deleteClient);
}

export function setClientsHidden(ids: string[], hidden: boolean): Promise<number> {
  return gql<{ setClientsHidden: number }>(
    `mutation SetClientsHidden($ids: [ID!]!, $hidden: Boolean!) {
       setClientsHidden(ids: $ids, hidden: $hidden)
     }`,
    { ids, hidden },
    { auth: true },
  ).then((r) => r.setClientsHidden);
}

export function createClient(input: {
  name: string;
  phone: string;
  countryId: number;
  cityId?: string | null;
  areaId?: string | null;
  address?: string | null;
  note?: string | null;
}): Promise<{ id: string }> {
  return gql<{ createClient: { id: string } }>(
    `mutation CreateClient($input: CreateClientInput!) { createClient(input: $input) { id } }`,
    {
      input: {
        ...input,
        cityId: input.cityId || undefined,
        areaId: input.areaId || undefined,
        address: input.address || undefined,
        note: input.note || undefined,
      },
    },
    { auth: true },
  ).then((r) => r.createClient);
}

export interface ImportClientRow {
  row: number;
  name: string;
  phone: string;
  country: string;
  city?: string;
  area?: string;
  address?: string;
  note?: string;
}

export interface ImportClientRowResult {
  row: number;
  status: "created" | "skipped" | "failed";
  reason: string | null;
  detail: string | null;
  clientId: string | null;
}

export function importClientsChunk(
  rows: ImportClientRow[],
): Promise<{ created: number; skipped: number; failed: number; rows: ImportClientRowResult[] }> {
  return gql<{
    importClients: {
      created: number;
      skipped: number;
      failed: number;
      rows: ImportClientRowResult[];
    };
  }>(
    `mutation ImportClients($input: ImportClientsInput!) {
       importClients(input: $input) {
         created skipped failed
         rows { row status reason detail clientId }
       }
     }`,
    { input: { rows } },
    { auth: true },
  ).then((r) => r.importClients);
}


// ── Groups ───────────────────────────────────────────────────────────────────

export interface ClientGroupRow {
  id: number;
  name: string;
  createdAt: string;
  clients: number;
  total: number;
  confirmed: number;
  cancelled: number;
  delivered: number;
  returned: number;
  active: number;
  /** One currency across the group -> that currency; several -> USD. */
  cod: string;
  sales: string;
  currencySymbol: string;
  agents: Array<{ id: string; name: string }>;
}

export function fetchClientGroups(q: URLSearchParams): Promise<TablePage<ClientGroupRow>> {
  return gql<{ clientGroups: { rows: ClientGroupRow[]; pageInfo: PageInfo } }>(
    `query ClientGroups($page: Int, $perPage: Int, $search: String) {
       clientGroups(page: $page, perPage: $perPage, search: $search) {
         rows { id name createdAt clients total confirmed cancelled delivered returned active cod sales currencySymbol agents { id name } }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      search: q.get("search") || undefined,
    },
    { auth: true },
  ).then((r) => r.clientGroups);
}

export function fetchClientGroupOptions(): Promise<Array<{ id: number; name: string }>> {
  return gql<{ clientGroupOptions: Array<{ id: number; name: string }> }>(
    `query ClientGroupOptions { clientGroupOptions { id name } }`,
    {},
    { auth: true },
  ).then((r) => r.clientGroupOptions);
}

export function createClientGroup(name: string): Promise<{ id: number; name: string }> {
  return gql<{ createClientGroup: { id: number; name: string } }>(
    `mutation CreateClientGroup($input: SaveClientGroupInput!) { createClientGroup(input: $input) { id name } }`,
    { input: { name } },
    { auth: true },
  ).then((r) => r.createClientGroup);
}

export function renameClientGroup(id: number, name: string): Promise<{ id: number; name: string }> {
  return gql<{ renameClientGroup: { id: number; name: string } }>(
    `mutation RenameClientGroup($id: Int!, $input: SaveClientGroupInput!) { renameClientGroup(id: $id, input: $input) { id name } }`,
    { id, input: { name } },
    { auth: true },
  ).then((r) => r.renameClientGroup);
}

export function deleteClientGroup(id: number): Promise<boolean> {
  return gql<{ deleteClientGroup: boolean }>(
    `mutation DeleteClientGroup($id: Int!) { deleteClientGroup(id: $id) }`,
    { id },
    { auth: true },
  ).then((r) => r.deleteClientGroup);
}

export function setClientGroups(input: {
  clientIds: string[];
  groupIds: number[];
  mode: "add" | "remove";
}): Promise<number> {
  return gql<{ setClientGroups: number }>(
    `mutation SetClientGroups($input: SetClientGroupsInput!) { setClientGroups(input: $input) }`,
    { input },
    { auth: true },
  ).then((r) => r.setClientGroups);
}

export function setClientGroupAgents(groupId: number, agentIds: string[]): Promise<boolean> {
  return gql<{ setClientGroupAgents: boolean }>(
    `mutation SetClientGroupAgents($groupId: Int!, $agentIds: [ID!]!) { setClientGroupAgents(groupId: $groupId, agentIds: $agentIds) }`,
    { groupId, agentIds },
    { auth: true },
  ).then((r) => r.setClientGroupAgents);
}

// ── Export (the Clients sheet: its own mutation, its own clients.export grant) ──

const EXPORT_FIELDS = "id status percent rowsDone rowsTotal filename downloadUrl error windowLabel";

export async function startClientsExport(args: Record<string, unknown>): Promise<ExportJob> {
  const res = await gql<{ clientsStartExport: ExportJob }>(
    `mutation StartClientsExport($tab: ClientTab, $search: String, $ids: [ID!], $columns: [String!], $perPage: Int, $statuses: [String!], $merchantIds: [String!], $productIds: [String!], $groupIds: [String!], $datePreset: DatePreset, $dateFrom: String, $dateTo: String) {
       clientsStartExport(datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo, tab: $tab, search: $search, ids: $ids, columns: $columns, perPage: $perPage, statuses: $statuses, merchantIds: $merchantIds, productIds: $productIds, groupIds: $groupIds) { ${EXPORT_FIELDS} }
     }`,
    args,
    { auth: true },
  );
  return res.clientsStartExport;
}

export async function pollClientsExportJob(id: string): Promise<ExportJob> {
  const res = await gql<{ clientsExportJob: ExportJob }>(
    `query ClientsExportJob($id: ID!) { clientsExportJob(id: $id) { ${EXPORT_FIELDS} } }`,
    { id },
    { auth: true },
  );
  return res.clientsExportJob;
}
