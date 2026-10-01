import { gql } from "../graphql";

/**
 * Website Integration → QS Integration (066). One permission:
 * `qs-integration.access`. Every call here is staff-only on the server.
 */

export interface QsSettings {
  enabled: boolean;
  integrated: boolean;
  baseUrl: string;
  accountNumber: string | null;
  hasAccessToken: boolean;
  timeoutMs: number;
  cronEnabled: boolean;
  cronIntervalMin: number;
  maxPushAttempts: number;
  countryCodes: string | null;
  systemActorId: string | null;
  deliveredCodes: string[];
  returnedCodes: string[];
  cancelledCodes: string[];
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestMessage: string | null;
  lastCronAt: string | null;
  lastCronSummary: string | null;
}

export interface QsSettingsInput {
  baseUrl?: string;
  accountNumber?: string;
  accessToken?: string;
  timeoutMs?: number;
  cronEnabled?: boolean;
  cronIntervalMin?: number;
  maxPushAttempts?: number;
  countryCodes?: string;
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

const SETTINGS_FIELDS = `enabled integrated baseUrl accountNumber hasAccessToken
  timeoutMs cronEnabled cronIntervalMin maxPushAttempts countryCodes systemActorId
  deliveredCodes returnedCodes cancelledCodes lastTestAt lastTestOk
  lastTestMessage lastCronAt lastCronSummary`;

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

export async function testQsConnection(): Promise<{ ok: boolean; message: string }> {
  const r = await gql<{ qsTestConnection: { ok: boolean; message: string } }>(
    `mutation { qsTestConnection { ok message } }`,
    {},
    A,
  );
  return r.qsTestConnection;
}

export async function setQsEnabled(enabled: boolean): Promise<QsSettings> {
  const r = await gql<{ qsSetEnabled: QsSettings }>(
    `mutation($enabled: Boolean!) { qsSetEnabled(enabled: $enabled) { ${SETTINGS_FIELDS} } }`,
    { enabled },
    A,
  );
  return r.qsSetEnabled;
}

export async function fetchQsQuantities(skus: string[]): Promise<QsQuantity[]> {
  const r = await gql<{ qsProductQuantities: QsQuantity[] }>(
    `query($skus: [String!]!) { qsProductQuantities(skus: $skus) { sku found name available message } }`,
    { skus },
    A,
  );
  return r.qsProductQuantities;
}

export async function fetchQsTrack(awbs: string[]): Promise<QsTrackRow[]> {
  const r = await gql<{ qsTrack: QsTrackRow[] }>(
    `query($awbs: [String!]!) { qsTrack(awbs: $awbs) { awb reference code substatus updatedOn orderStatus hold recognised } }`,
    { awbs },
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

export async function qsRenameProduct(sku: string, name: string): Promise<void> {
  await gql(
    `mutation($sku: String!, $name: String!) { qsRenameProduct(sku: $sku, name: $name) { sku } }`,
    { sku, name },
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

export async function fetchQsShipments(
  page: number,
  state?: string,
  search?: string,
): Promise<{ items: QsShipment[]; pageInfo: QsPageInfo }> {
  const r = await gql<{ qsShipments: { items: QsShipment[]; pageInfo: QsPageInfo } }>(
    `query($page: Int, $state: String, $search: String) {
       qsShipments(page: $page, perPage: 15, state: $state, search: $search) {
         items { id orderId epoch reference awb state qsStatusCode qsSubstatus attempts
                 lastError moveError orderMovedAt finalMovedAt createdAt }
         pageInfo { page perPage total totalPages }
       }
     }`,
    { page, state: state || undefined, search: search || undefined },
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
