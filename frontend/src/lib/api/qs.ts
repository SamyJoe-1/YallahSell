import { gql } from "../graphql";

/** Website Integration → QS Integration. Staff-only on the server. */

export interface QsSettings {
  enabled: boolean;
  integrated: boolean;
  canEditConnection: boolean;
  canEditCron: boolean;
  hasWebhook: boolean;
  cronEnabled: boolean;
  cronIntervalMin: number;
  maxPushAttempts: number;
  systemActorId: string | null;
  deliveredCodes: string[];
  returnedCodes: string[];
  cancelledCodes: string[];
  lastCronAt: string | null;
  lastCronSummary: string | null;
}

/** One QS account. A country may have several, asked in priority order. */
export interface QsAccount {
  id: number;
  countryCode: string;
  label: string | null;
  /** Lower is asked first among the same country's accounts. */
  priority: number;
  enabled: boolean;
  baseUrl: string;
  accountNumber: string;
  hasAccessToken: boolean;
  timeoutMs: number;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
}

export interface QsAccountInput {
  id?: number;
  countryCode: string;
  label?: string;
  priority?: number;
  enabled?: boolean;
  baseUrl?: string;
  accountNumber?: string;
  accessToken?: string;
  timeoutMs?: number;
}

export interface QsSettingsInput {
  cronEnabled?: boolean;
  cronIntervalMin?: number;
  maxPushAttempts?: number;
  systemActorId?: string;
  deliveredCodes?: string[];
  returnedCodes?: string[];
  cancelledCodes?: string[];
}

export interface QsShipment {
  id: string;
  orderId: string;
  epoch: number;
  reference: string;
  countryCode: string | null;
  awb: string | null;
  state: string;
  qsStatusCode: string | null;
  qsSubstatus: string | null;
  attempts: number;
  lastError: string | null;
  moveError: string | null;
  orderMovedAt: string | null;
  finalMovedAt: string | null;
  createdAt: string;
}

export interface QsAttempt {
  id: string;
  orderId: string;
  epoch: number;
  /** manual | bulk | auto */
  source: string;
  ok: boolean;
  awb: string | null;
  message: string | null;
  createdAt: string;
  shipmentState: string | null;
  orderStatus: string | null;
}

export interface QsCallLogRow {
  id: string;
  endpoint: string;
  orderId: string | null;
  ok: boolean;
  qsCode: string | null;
  durationMs: number;
  request: string | null;
  response: string | null;
  error: string | null;
  createdAt: string;
}

export interface QsQuantity {
  sku: string;
  found: boolean;
  name: string | null;
  available: number | null;
  message: string | null;
}

export interface QsTrackRow {
  awb: string;
  reference: string | null;
  code: string;
  substatus: string;
  updatedOn: string | null;
  /** OUR order status: dip | delivered | returned. */
  orderStatus: string;
  /** QS cancelled it: the order stays where it is, a human decides. */
  hold: boolean;
  recognised: boolean;
}

export interface QsSandboxResult {
  ok: boolean;
  awb: string | null;
  reference: string | null;
  message: string;
  stockRefused: boolean;
}

export interface QsSandboxOrderInput {
  accountId: number;
  name: string;
  mobile: string;
  city: string;
  area?: string;
  address: string;
  codAmount: number;
  items: Array<{ sku: string; pieces: number; price: number }>;
  skipStockCheck?: boolean;
  reference?: string;
}

interface QsPageInfo {
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
}

const SETTINGS_FIELDS = `enabled integrated canEditConnection canEditCron hasWebhook
  cronEnabled cronIntervalMin maxPushAttempts systemActorId
  deliveredCodes returnedCodes cancelledCodes lastCronAt lastCronSummary`;

const ACCOUNT_FIELDS = `id countryCode label priority enabled baseUrl accountNumber hasAccessToken
  timeoutMs lastTestAt lastTestOk lastTestMessage`;

const A = { auth: true } as const;

export async function fetchQsSettings(): Promise<QsSettings> {
  const r = await gql<{ qsSettings: QsSettings }>(
    `query { qsSettings { ${SETTINGS_FIELDS} } }`,
    {},
    A,
  );
  return r.qsSettings;
}

export async function saveQsSettings(input: QsSettingsInput): Promise<QsSettings> {
  const r = await gql<{ qsSaveSettings: QsSettings }>(
    `mutation($input: QsSettingsInput!) { qsSaveSettings(input: $input) { ${SETTINGS_FIELDS} } }`,
    { input },
    A,
  );
  return r.qsSaveSettings;
}

export interface QsWebhookSetup {
  url: string;
  headerName: string;
  token: string;
}

/** New webhook token (the old one stops working). Shown once — only its hash is stored. */
export async function rotateQsWebhook(): Promise<QsWebhookSetup> {
  const r = await gql<{ qsRotateWebhook: QsWebhookSetup }>(
    `mutation { qsRotateWebhook { url headerName token } }`,
    {},
    A,
  );
  return r.qsRotateWebhook;
}

export async function fetchQsAccounts(): Promise<QsAccount[]> {
  const r = await gql<{ qsAccounts: QsAccount[] }>(
    `query { qsAccounts { ${ACCOUNT_FIELDS} } }`,
    {},
    A,
  );
  return r.qsAccounts;
}

export async function saveQsAccount(input: QsAccountInput): Promise<QsAccount> {
  const r = await gql<{ qsSaveAccount: QsAccount }>(
    `mutation($input: QsAccountInput!) { qsSaveAccount(input: $input) { ${ACCOUNT_FIELDS} } }`,
    { input },
    A,
  );
  return r.qsSaveAccount;
}

export async function deleteQsAccount(id: number): Promise<void> {
  await gql(`mutation($id: Int!) { qsDeleteAccount(id: $id) }`, { id }, A);
}

export async function testQsAccount(id: number): Promise<{ ok: boolean; message: string }> {
  const r = await gql<{ qsTestAccount: { ok: boolean; message: string } }>(
    `mutation($id: Int!) { qsTestAccount(id: $id) { ok message } }`,
    { id },
    A,
  );
  return r.qsTestAccount;
}

export async function setQsEnabled(enabled: boolean): Promise<QsSettings> {
  const r = await gql<{ qsSetEnabled: QsSettings }>(
    `mutation($enabled: Boolean!) { qsSetEnabled(enabled: $enabled) { ${SETTINGS_FIELDS} } }`,
    { enabled },
    A,
  );
  return r.qsSetEnabled;
}

export async function fetchQsQuantities(accountId: number, skus: string[]): Promise<QsQuantity[]> {
  const r = await gql<{ qsProductQuantities: QsQuantity[] }>(
    `query($accountId: Int!, $skus: [String!]!) { qsProductQuantities(accountId: $accountId, skus: $skus) { sku found name available message } }`,
    { accountId, skus },
    A,
  );
  return r.qsProductQuantities;
}

export async function fetchQsTrack(accountId: number, awbs: string[]): Promise<QsTrackRow[]> {
  const r = await gql<{ qsTrack: QsTrackRow[] }>(
    `query($accountId: Int!, $awbs: [String!]!) { qsTrack(accountId: $accountId, awbs: $awbs) { awb reference code substatus updatedOn orderStatus hold recognised } }`,
    { accountId, awbs },
    A,
  );
  return r.qsTrack;
}

export async function qsSandboxOrder(input: QsSandboxOrderInput): Promise<QsSandboxResult> {
  const r = await gql<{ qsSandboxOrder: QsSandboxResult }>(
    `mutation($input: QsSandboxOrderInput!) { qsSandboxOrder(input: $input) { ok awb reference message stockRefused } }`,
    { input },
    A,
  );
  return r.qsSandboxOrder;
}

export async function qsRenameProduct(accountId: number, sku: string, name: string): Promise<void> {
  await gql(
    `mutation($accountId: Int!, $sku: String!, $name: String!) { qsRenameProduct(accountId: $accountId, sku: $sku, name: $name) { sku } }`,
    { accountId, sku, name },
    A,
  );
}

export async function qsSyncNow(): Promise<{
  checked: number;
  delivered: number;
  returned: number;
  cancelled: number;
  unknownAwb: number;
  error: string | null;
}> {
  const r = await gql<{
    qsSyncNow: {
      checked: number;
      delivered: number;
      returned: number;
      cancelled: number;
      unknownAwb: number;
      error: string | null;
    };
  }>(
    `mutation { qsSyncNow { checked delivered returned cancelled unknownAwb error } }`,
    {},
    A,
  );
  return r.qsSyncNow;
}

export async function qsRunCycle(): Promise<{ ran: boolean; summary: string }> {
  const r = await gql<{ qsRunCycle: { ran: boolean; summary: string } }>(
    `mutation { qsRunCycle { ran summary } }`,
    {},
    A,
  );
  return r.qsRunCycle;
}

/** One local calendar day (YYYY-MM-DD) → [start, next start) as ISO instants. */
function dayRange(day?: string): { from?: string; to?: string } {
  if (!day) return {};
  const [y, m, d] = day.split("-").map(Number);
  if (!y || !m || !d) return {};
  const from = new Date(y, m - 1, d);
  const to = new Date(y, m - 1, d + 1);
  return { from: from.toISOString(), to: to.toISOString() };
}

export async function fetchQsAttempts(
  page: number,
  search?: string,
  day?: string,
  onlyFailed?: boolean,
): Promise<{ items: QsAttempt[]; pageInfo: QsPageInfo }> {
  const r = await gql<{ qsAttempts: { items: QsAttempt[]; pageInfo: QsPageInfo } }>(
    `query($page: Int, $search: String, $from: DateTime, $to: DateTime, $onlyFailed: Boolean) {
       qsAttempts(page: $page, perPage: 15, search: $search, from: $from, to: $to, onlyFailed: $onlyFailed) {
         items { id orderId epoch source ok awb message createdAt shipmentState orderStatus }
         pageInfo { page perPage total totalPages }
       }
     }`,
    { page, search: search || undefined, ...dayRange(day), onlyFailed: onlyFailed || undefined },
    A,
  );
  return r.qsAttempts;
}

export async function qsRetryMove(
  ids: string[],
): Promise<Array<{ orderId: string; outcome: string; moved: boolean; message: string }>> {
  const r = await gql<{
    qsRetryMove: Array<{ orderId: string; outcome: string; moved: boolean; message: string }>;
  }>(
    `mutation($ids: [ID!]!) { qsRetryMove(ids: $ids) { orderId outcome moved message } }`,
    { ids },
    A,
  );
  return r.qsRetryMove;
}

export async function fetchQsShipments(
  page: number,
  state?: string,
  search?: string,
  day?: string,
): Promise<{ items: QsShipment[]; pageInfo: QsPageInfo }> {
  const r = await gql<{ qsShipments: { items: QsShipment[]; pageInfo: QsPageInfo } }>(
    `query($page: Int, $state: String, $search: String, $from: DateTime, $to: DateTime) {
       qsShipments(page: $page, perPage: 15, state: $state, search: $search, from: $from, to: $to) {
         items { id orderId epoch reference countryCode awb state qsStatusCode qsSubstatus attempts
                 lastError moveError orderMovedAt finalMovedAt createdAt }
         pageInfo { page perPage total totalPages }
       }
     }`,
    { page, state: state || undefined, search: search || undefined, ...dayRange(day) },
    A,
  );
  return r.qsShipments;
}

export async function fetchQsCallLog(
  page: number,
): Promise<{ items: QsCallLogRow[]; pageInfo: QsPageInfo }> {
  const r = await gql<{ qsCallLog: { items: QsCallLogRow[]; pageInfo: QsPageInfo } }>(
    `query($page: Int) {
       qsCallLog(page: $page, perPage: 15) {
         items { id endpoint orderId ok qsCode durationMs request response error createdAt }
         pageInfo { page perPage total totalPages }
       }
     }`,
    { page },
    A,
  );
  return r.qsCallLog;
}
