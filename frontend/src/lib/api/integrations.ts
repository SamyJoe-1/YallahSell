import { gql } from "../graphql";
import type { TablePage } from "@/components/table/types";
import type { ProfileFeePick } from "./finance";

/**
 * Stores → Integrations.
 *
 * Its own file rather than part of `admin.ts`, matching `finance.ts`: the
 * backend surface is its own module (IntegrationsModule), and one file per API
 * module keeps "where does this query live" answerable.
 */

export type IntegrationType =
  | "shopify"
  | "easy_order"
  | "custom"
  | "google_sheet"
  | "lightfunnels";
export type IntegrationMarket = "dropshipping" | "wholesale";
export type IntegrationState = "pending" | "live" | "paused" | "disabled";

export interface IntegrationTarget {
  storeName?: string | null;
  storefrontUrl?: string | null;
  shopDomain?: string | null;
  /** The reusable Google account this sheet reads through (048), or null. */
  googleAccountId?: string | null;
  googleAccountEmail?: string | null;
  spreadsheetId?: string | null;
  sheetName?: string | null;
  /** Human-readable file title from the Sheets API — populated after first Test run. */
  spreadsheetTitle?: string | null;
  hasRefreshToken: boolean;
  /** Shopify: the store's app secret is stored — requests must be HMAC-signed by that store. */
  hasAppSecret?: boolean;
  /** Custom: a signing secret exists, so signed requests are mandatory. */
  hasSigningSecret?: boolean;
  lastRowImported: number;
  lastSyncedAt?: string | null;
}

export interface IntegrationRow {
  id: string;
  /** Optional free-text note (049) — the store name is the connection's name. */
  label: string | null;
  type: IntegrationType;
  market: IntegrationMarket;
  state: IntegrationState;
  status: boolean;
  countryId: number;
  countryName: string;
  countryCode: string;
  flagSvg?: string | null;
  userId: string;
  userName?: string | null;
  /** The pinned fee profile (033; mandatory since 051). `ProfileFee.id` is an integer. */
  feeProfileId: number;
  target: IntegrationTarget;
  /**
   * The URL WITHOUT its token. The full credential is returned exactly once, by
   * `saveIntegration` (on create) and `rotateIntegrationSecret` — never by a
   * list read, so it cannot end up in a browser cache or a shared screenshot of
   * this table.
   */
  webhookPath?: string | null;
  secretRotatedAt?: string | null;
  productCount: number;
  /** Failed deliveries (dead/retrying intake jobs) in the last 48h. */
  failedCount: number;
  /** Orders actually created from this connection in the last 48h. Absent on an older backend. */
  ordersCreated48h?: number;
  ordersReceived: number;
  lastReceivedAt?: string | null;
  verifiedAt?: string | null;
  /** Set while DISABLED: the webhook is blocked at the server door. */
  blockedAt?: string | null;
  /** manual | failures | flood */
  blockedReason?: string | null;
  createdAt: string;
  updatedAt?: string | null;
}

export interface MappingLine {
  key: string;
  labelKey: string;
  requirement: string;
  hint?: string | null;
  parameter: string;
}

export interface IntegrationMapping {
  fields: MappingLine[];
  products: MappingLine[];
  extras: MappingLine[];
}

export interface IntegrationSku {
  skuId: string;
  code: string;
  productId: number;
  productTitle: string;
  thumbnail?: string | null;
  varietyLabel: string;
  stock: number;
  traderPrice?: string | null;
  active: boolean;
}

export interface IntegrationDetail {
  integration: IntegrationRow;
  mapping?: IntegrationMapping | null;
  products: IntegrationSku[];
}

const ROW_FIELDS = `
  id label type market state status
  countryId countryName countryCode flagSvg
  feeProfileId
  userId userName
  target {
    storeName storefrontUrl shopDomain hasAppSecret
    googleAccountId googleAccountEmail spreadsheetId sheetName spreadsheetTitle hasRefreshToken
    lastRowImported lastSyncedAt
  }
  webhookPath secretRotatedAt productCount failedCount ordersReceived
  lastReceivedAt verifiedAt createdAt updatedAt`;

/**
 * PAGES ON THE SERVER, unlike `fetchProfileFees`.
 *
 * A merchant's own list is tiny, but this same query serves the staff view
 * across every merchant — tens of thousands of rows — so the page envelope is
 * built by the API (doctrine §6: never return unbounded lists). The service
 * still answers a merchant's own page from one cached document; that is an
 * implementation detail on its side of the wire, not a difference here.
 */
export async function fetchIntegrations(
  q: URLSearchParams,
): Promise<TablePage<IntegrationRow>> {
  const run = (extra: string) => gql<{
    integrations: { rows: IntegrationRow[]; pageInfo: TablePage<IntegrationRow>["pageInfo"] };
  }>(
    `query Integrations(
       $page: Int, $perPage: Int, $search: String,
       $type: IntegrationType, $market: IntegrationMarket,
       $state: IntegrationState, $countryId: Int, $userId: ID, $sort: String, $dir: String
     ) {
       integrations(
         page: $page, perPage: $perPage, search: $search,
         type: $type, market: $market, state: $state,
         countryId: $countryId, userId: $userId, sort: $sort, dir: $dir
       ) {
         rows { ${ROW_FIELDS} ${extra} }
         pageInfo { page perPage total totalPages from to clamped }
       }
     }`,
    {
      page: Number(q.get("page") ?? 1) || 1,
      perPage: Number(q.get("perPage") ?? 25) || 25,
      search: q.get("search") || undefined,
      type: (q.get("type") as IntegrationType | null) || undefined,
      market: (q.get("market") as IntegrationMarket | null) || undefined,
      state: (q.get("state") as IntegrationState | null) || undefined,
      countryId: q.get("countryId") ? Number(q.get("countryId")) : undefined,
      userId: q.get("userId") || undefined,
      sort: q.get("sort") || undefined,
      dir: q.get("dir") === "asc" ? "asc" : q.get("sort") ? "desc" : undefined,
    },
    { auth: true },
  );
  try {
    return (await run("ordersCreated48h")).integrations;
  } catch {
    // Older backend (field unknown, error masked by the server): retry without it, never break the list.
    return (await run("")).integrations;
  }
}

export async function fetchIntegration(id: string): Promise<IntegrationDetail> {
  // `hasSigningSecret` is requested ONLY here (never in the list query) and falls back when the
  // backend is older than this frontend, so a rolling deploy can never take a page down.
  const run = (extra: string): Promise<{ integration: IntegrationDetail }> =>
    gql<{ integration: IntegrationDetail }>(
      `query Integration($id: ID!) {
         integration(id: $id) {
           integration { ${ROW_FIELDS} ${extra} }
           mapping {
             fields { key labelKey requirement hint parameter }
             products { key labelKey requirement hint parameter }
             extras { key labelKey requirement hint parameter }
           }
           products { skuId code productId productTitle thumbnail varietyLabel stock traderPrice active }
         }
       }`,
      { id },
      { auth: true },
    );
  try {
    return (await run("target { hasSigningSecret }")).integration;
  } catch {
    // The server masks schema-validation errors as a generic failure, so the message can't be
    // inspected: ANY failure of the enriched query is retried once without the optional field.
    // A genuine error (auth, not found, network) fails the retry too and surfaces from there.
    return (await run("")).integration;
  }
}

/**
 * The product picker.
 *
 * Server-filtered on (country, market, owner) and capped at `limit`. Not a
 * client-side filter over a full product list: only the server can intersect
 * those three, and in wholesale mode the answer depends on WHOSE stock it is.
 */
export async function fetchIntegrationSkus(params: {
  countryId: number;
  market: IntegrationMarket;
  search?: string;
  userId?: string;
  limit?: number;
}): Promise<IntegrationSku[]> {
  const res = await gql<{ integrationSkuPicker: IntegrationSku[] }>(
    `query IntegrationSkus(
       $countryId: Int!, $market: IntegrationMarket!,
       $search: String, $userId: ID, $limit: Int
     ) {
       integrationSkuPicker(
         countryId: $countryId, market: $market,
         search: $search, userId: $userId, limit: $limit
       ) { skuId code productId productTitle thumbnail varietyLabel stock traderPrice active }
     }`,
    { ...params, limit: params.limit ?? 50 },
    { auth: true },
  );
  return res.integrationSkuPicker;
}

export interface SaveIntegrationInput {
  id?: string;
  /** Optional note (049). Blank/omitted stores nothing. */
  label?: string;
  type: IntegrationType;
  market: IntegrationMarket;
  countryId: number;
  /** Fee profile to pin — REQUIRED (051). Every inbound order is classified from it. */
  feeProfileId: number;
  userId?: string;
  storeName?: string;
  storefrontUrl?: string;
  /** Shopify only — the store's app secret (sealed server-side, never returned). */
  shopifyAppSecret?: string;
  spreadsheetId?: string;
  sheetName?: string;
  /** The reusable GoogleOAuthAccount id this sheet reads through (048). */
  googleAccountId?: string;
  mapping?: {
    fields: Array<{ key: string; parameter: string }>;
    products: Array<{ key: string; parameter: string }>;
    extras?: Array<{ key: string; parameter: string }>;
  };
  skuIds?: string[];
}

export interface IntegrationSecret {
  id: string;
  /**
   * Full URL INCLUDING the token, returned only on create and on rotate. The
   * server keeps a SHA-256 digest and cannot reproduce this string, so the UI
   * must present it as a one-time value.
   */
  webhookUrl: string;
}

export async function saveIntegration(
  input: SaveIntegrationInput,
): Promise<IntegrationSecret> {
  const res = await gql<{ saveIntegration: IntegrationSecret }>(
    `mutation SaveIntegration($input: SaveIntegrationInput!) {
       saveIntegration(input: $input) { id webhookUrl }
     }`,
    { input },
    { auth: true },
  );
  return res.saveIntegration;
}

/**
 * Finish a Lightfunnels install (136): the server consumes the one-time grant, creates the
 * connection and registers the order webhook with Lightfunnels. Returns the integration id.
 */
export async function connectLightfunnels(input: {
  grant: string;
  storeName: string;
  countryId: number;
  market: IntegrationMarket;
  feeProfileId: number;
  skuIds: string[];
  userId?: string;
}): Promise<string> {
  const res = await gql<{ connectLightfunnels: string }>(
    `mutation ConnectLightfunnels($input: ConnectLightfunnelsInput!) {
       connectLightfunnels(input: $input)
     }`,
    { input },
    { auth: true },
  );
  return res.connectLightfunnels;
}

export async function toggleIntegration(
  id: string,
  status: boolean,
): Promise<IntegrationRow> {
  const res = await gql<{ toggleIntegration: IntegrationRow }>(
    `mutation ToggleIntegration($id: ID!, $status: Boolean!) {
       toggleIntegration(id: $id, status: $status) { ${ROW_FIELDS} }
     }`,
    { id, status },
    { auth: true },
  );
  return res.toggleIntegration;
}

export async function rotateIntegrationSecret(
  id: string,
): Promise<IntegrationSecret> {
  const res = await gql<{ rotateIntegrationSecret: IntegrationSecret }>(
    `mutation RotateIntegrationSecret($id: ID!) {
       rotateIntegrationSecret(id: $id) { id webhookUrl }
     }`,
    { id },
    { auth: true },
  );
  return res.rotateIntegrationSecret;
}

/** The live check of a new Shopify connection (a 60-second window). */
export type ListenError = "token" | "unsigned" | "secret" | "domain_missing" | "domain_taken";
export interface ListenState {
  state: "waiting" | "verified" | "expired";
  secondsLeft: number;
  error: ListenError | null;
}
const LISTEN_FIELDS = "state secondsLeft error";

export async function startIntegrationListen(id: string): Promise<ListenState> {
  const res = await gql<{ startIntegrationListen: ListenState }>(
    `mutation StartIntegrationListen($id: ID!) { startIntegrationListen(id: $id) { ${LISTEN_FIELDS} } }`,
    { id },
    { auth: true },
  );
  return res.startIntegrationListen;
}

export async function fetchIntegrationListenState(id: string): Promise<ListenState> {
  const res = await gql<{ integrationListenState: ListenState }>(
    `query IntegrationListenState($id: ID!) { integrationListenState(id: $id) { ${LISTEN_FIELDS} } }`,
    { id },
    { auth: true },
  );
  return res.integrationListenState;
}

export async function stopIntegrationListen(id: string): Promise<void> {
  await gql(
    `mutation StopIntegrationListen($id: ID!) { stopIntegrationListen(id: $id) }`,
    { id },
    { auth: true },
  );
}

/** Custom Platform request signing — the secret is returned ONCE. */
export async function rotateIntegrationSigningSecret(
  id: string,
): Promise<{ id: string; signingSecret: string }> {
  const res = await gql<{
    rotateIntegrationSigningSecret: { id: string; signingSecret: string };
  }>(
    `mutation RotateIntegrationSigningSecret($id: ID!) {
       rotateIntegrationSigningSecret(id: $id) { id signingSecret }
     }`,
    { id },
    { auth: true },
  );
  return res.rotateIntegrationSigningSecret;
}

/** One line of the Google Sheet Test checklist (054). */
export interface SheetCheck {
  id: string;
  label: string;
  status: "pass" | "fail" | "warn";
  detail: string;
  critical: boolean;
}

export interface TestResult {
  ok: boolean;
  message: string;
  shopDomain?: string | null;
  activated: boolean;
  /** Google Sheet: data rows seen, real header row, mapped columns not in row 1. */
  rowsSeen?: number | null;
  headers?: string[] | null;
  missingColumns?: string[] | null;
  /** Google Sheet (054): the full checklist, one row per link in the chain. */
  checks?: SheetCheck[] | null;
  /** Google Sheet (054): true ⇒ every critical check passed; the connection
   *  now carries the verified badge the 30-minute sync requires. */
  verified?: boolean | null;
  /** Google Sheet (054): 'account' (merchant grant) | 'service' (platform). */
  writerMode?: string | null;
}

export async function testIntegration(id: string): Promise<TestResult> {
  const res = await gql<{ testIntegration: TestResult }>(
    `mutation TestIntegration($id: ID!) {
       testIntegration(id: $id) {
         ok message shopDomain activated rowsSeen headers missingColumns
         verified writerMode
         checks { id label status detail critical }
       }
     }`,
    { id },
    { auth: true },
  );
  return res.testIntegration;
}

/**
 * Read row 1 of a linked Google Sheet — powers the wizard's column auto-fill
 * and the pre-save "can this account open this sheet?" check. Throws (friendly
 * message) when the account cannot read the sheet or the tab name is wrong.
 */
export interface SheetHeaders {
  headers: string[];
  dataRows: number;
}

export async function fetchSheetHeaders(input: {
  googleAccountId: string;
  spreadsheetId: string;
  sheetName?: string | null;
}): Promise<SheetHeaders> {
  const res = await gql<{ integrationSheetHeaders: SheetHeaders }>(
    `query IntegrationSheetHeaders($googleAccountId: ID!, $spreadsheetId: String!, $sheetName: String) {
       integrationSheetHeaders(googleAccountId: $googleAccountId, spreadsheetId: $spreadsheetId, sheetName: $sheetName) {
         headers dataRows
       }
     }`,
    {
      googleAccountId: input.googleAccountId,
      spreadsheetId: input.spreadsheetId,
      sheetName: input.sheetName ?? null,
    },
    { auth: true },
  );
  return res.integrationSheetHeaders;
}

/** Manual "Fetch" — pull a Google Sheet connection now. `integrations.fetch`. */
export interface SheetFetchResult {
  ok: boolean;
  message: string;
  scanned: number;
  enqueued: number;
  duplicates: number;
  skippedCount: number;
}

export async function fetchIntegrationSheet(
  id: string,
): Promise<SheetFetchResult> {
  const res = await gql<{ fetchIntegrationSheet: SheetFetchResult }>(
    `mutation FetchIntegrationSheet($id: ID!) {
       fetchIntegrationSheet(id: $id) {
         ok message scanned enqueued duplicates skippedCount
       }
     }`,
    { id },
    { auth: true },
  );
  return res.fetchIntegrationSheet;
}

/** "Retry failed rows" (054) — clears the in-sheet `fetch_status` cell of every
 *  row currently stamped 'failed' so the next sync re-imports it. */
export interface SheetRetryResult {
  cleared: number;
  message: string;
}

export async function retryIntegrationSheetRows(
  id: string,
): Promise<SheetRetryResult> {
  const res = await gql<{ retryIntegrationSheetRows: SheetRetryResult }>(
    `mutation RetryIntegrationSheetRows($id: ID!) {
       retryIntegrationSheetRows(id: $id) { cleared message }
     }`,
    { id },
    { auth: true },
  );
  return res.retryIntegrationSheetRows;
}

/** Admin "Reset" (`integrations.reset`) — where the sync cursor is and where
 *  the sheet ends, plus a few cells of the latest row read. */
export interface SheetResetInfo {
  cursor: number;
  sheetLastRow: number | null;
  lastRowCapped: boolean;
  sample: Array<{ header: string; value: string }>;
  note: string | null;
}

export async function fetchSheetResetInfo(id: string): Promise<SheetResetInfo> {
  const res = await gql<{ integrationSheetResetInfo: SheetResetInfo }>(
    `query IntegrationSheetResetInfo($id: ID!) {
       integrationSheetResetInfo(id: $id) {
         cursor sheetLastRow lastRowCapped note sample { header value }
       }
     }`,
    { id },
    { auth: true },
  );
  return res.integrationSheetResetInfo;
}

export interface SheetResetResult {
  ok: boolean;
  message: string;
  cursor: number;
}

export async function resetIntegrationSheet(
  id: string,
  row: number,
  cleanup: boolean,
): Promise<SheetResetResult> {
  const res = await gql<{ resetIntegrationSheet: SheetResetResult }>(
    `mutation ResetIntegrationSheet($id: ID!, $row: Int!, $cleanup: Boolean!) {
       resetIntegrationSheet(id: $id, row: $row, cleanup: $cleanup) {
         ok message cursor
       }
     }`,
    { id, row, cleanup },
    { auth: true },
  );
  return res.resetIntegrationSheet;
}

/** One row of the per-connection intake log (the merchant-facing 047 slice). */
export interface IntakeLogRow {
  id: string;
  source: string;
  status: "pending" | "retrying" | "dead" | "done";
  eventId: string;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: string;
  lastError: string | null;
  orderId: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function fetchIntegrationIntakeLog(
  integrationId: string,
  limit = 25,
): Promise<IntakeLogRow[]> {
  const res = await gql<{ integrationIntakeLog: IntakeLogRow[] }>(
    `query IntegrationIntakeLog($integrationId: ID!, $limit: Int) {
       integrationIntakeLog(integrationId: $integrationId, limit: $limit) {
         id source status eventId attempts maxAttempts nextAttemptAt
         lastError orderId createdAt updatedAt
       }
     }`,
    { integrationId, limit },
    { auth: true },
  );
  return res.integrationIntakeLog;
}

/**
 * The setup wizard's Profile Fees picker.
 *
 * NOT `fetchProfileFeePicks` (finance.ts → `profileFees`, gated on
 * `profile-fees.view` — a staff grant): a merchant configuring his own store
 * doesn't hold it, so that list came back empty and he couldn't pick. This
 * hits `integrationFeeProfiles` (`integrations.manage`), and the server returns
 * only the country's PUBLIC standard profiles to a non-staff caller — the
 * private, per-client negotiated ones stay admin-only.
 */
export async function fetchIntegrationFeeProfiles(
  market: IntegrationMarket,
  countryId: number,
): Promise<ProfileFeePick[]> {
  const res = await gql<{ integrationFeeProfiles: ProfileFeePick[] }>(
    `query IntegrationFeeProfiles($market: IntegrationMarket!, $countryId: Int!) {
       integrationFeeProfiles(market: $market, countryId: $countryId) {
         id name operation public
       }
     }`,
    { market, countryId },
    { auth: true },
  );
  return res.integrationFeeProfiles;
}

// ── Presentation constants, shared by the list and the form ──────────────────

import type { MessageKey } from "@/lib/i18n";

export const TYPE_LABEL: Record<IntegrationType, MessageKey> = {
  shopify: "type.shopify",
  easy_order: "type.easyOrder",
  custom: "type.custom",
  google_sheet: "type.googleSheet",
  lightfunnels: "type.lightfunnels",
};

export const MARKET_LABEL: Record<IntegrationMarket, MessageKey> = {
  dropshipping: "cell.dropshipping",
  wholesale: "cell.wholesale",
};

export const STATE_LABEL: Record<IntegrationState, MessageKey> = {
  pending: "cell.pending",
  live: "cell.live",
  paused: "cell.paused",
  disabled: "cell.disabled",
};

/**
 * `pending` is a WARNING, not a neutral.
 *
 * An unverified connection looks configured and receives nothing — it is the
 * silent failure on this screen, the same way a fee profile pricing zero lines
 * is on Profile Fees. Grey would let it blend into the paused rows, which are
 * off on purpose.
 */
export const STATE_TONE: Record<
  IntegrationState,
  "success" | "warning" | "neutral" | "danger"
> = {
  live: "success",
  pending: "warning",
  paused: "neutral",
  disabled: "danger",
};

/** Which types receive a webhook — mirrors PUSH_TYPES on the server. */
export function isPushType(type: IntegrationType): boolean {
  return type !== "google_sheet";
}

/** Which types carry a merchant-authored mapping — mirrors MAPPED_TYPES. */
export function isMappedType(type: IntegrationType): boolean {
  return type === "custom" || type === "google_sheet";
}

/** OPERATORS ONLY — hard-block the webhook at the server door. */
export async function disableIntegration(id: string): Promise<void> {
  await gql(`mutation($id: ID!) { disableIntegration(id: $id) }`, { id }, { auth: true });
}

/** OPERATORS ONLY — lift the block; the integration returns to unverified. */
export async function enableIntegration(id: string): Promise<void> {
  await gql(`mutation($id: ID!) { enableIntegration(id: $id) }`, { id }, { auth: true });
}
