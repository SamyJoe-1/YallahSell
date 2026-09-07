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
  | "google_sheet";
export type IntegrationMarket = "dropshipping" | "wholesale";
export type IntegrationState = "pending" | "live" | "paused";

export interface IntegrationTarget {
  storeName?: string | null;
  storefrontUrl?: string | null;
  shopDomain?: string | null;
  /** The reusable Google account this sheet reads through (048), or null. */
  googleAccountId?: string | null;
  googleAccountEmail?: string | null;
  spreadsheetId?: string | null;
  sheetName?: string | null;
  hasRefreshToken: boolean;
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
  ordersReceived: number;
  lastReceivedAt?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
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
    storeName storefrontUrl shopDomain
    googleAccountId googleAccountEmail spreadsheetId sheetName hasRefreshToken
    lastRowImported lastSyncedAt
  }
  webhookPath secretRotatedAt productCount ordersReceived
  lastReceivedAt verifiedAt createdAt`;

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
  const res = await gql<{
    integrations: { rows: IntegrationRow[]; pageInfo: TablePage<IntegrationRow>["pageInfo"] };
  }>(
    `query Integrations(
       $page: Int, $perPage: Int, $search: String,
       $type: IntegrationType, $market: IntegrationMarket,
       $state: IntegrationState, $countryId: Int, $userId: ID
     ) {
       integrations(
         page: $page, perPage: $perPage, search: $search,
         type: $type, market: $market, state: $state,
         countryId: $countryId, userId: $userId
       ) {
         rows { ${ROW_FIELDS} }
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
    },
    { auth: true },
  );
  return res.integrations;
}

export async function fetchIntegration(id: string): Promise<IntegrationDetail> {
  const res = await gql<{ integration: IntegrationDetail }>(
    `query Integration($id: ID!) {
       integration(id: $id) {
         integration { ${ROW_FIELDS} }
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
  return res.integration;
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

export interface TestResult {
  ok: boolean;
  message: string;
  shopDomain?: string | null;
  activated: boolean;
}

export async function testIntegration(id: string): Promise<TestResult> {
  const res = await gql<{ testIntegration: TestResult }>(
    `mutation TestIntegration($id: ID!) {
       testIntegration(id: $id) { ok message shopDomain activated }
     }`,
    { id },
    { auth: true },
  );
  return res.testIntegration;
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
};

export const MARKET_LABEL: Record<IntegrationMarket, MessageKey> = {
  dropshipping: "cell.dropshipping",
  wholesale: "cell.wholesale",
};

export const STATE_LABEL: Record<IntegrationState, MessageKey> = {
  pending: "cell.pending",
  live: "cell.live",
  paused: "cell.paused",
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
  "success" | "warning" | "neutral"
> = {
  live: "success",
  pending: "warning",
  paused: "neutral",
};

/** Which types receive a webhook — mirrors PUSH_TYPES on the server. */
export function isPushType(type: IntegrationType): boolean {
  return type !== "google_sheet";
}

/** Which types carry a merchant-authored mapping — mirrors MAPPED_TYPES. */
export function isMappedType(type: IntegrationType): boolean {
  return type === "custom" || type === "google_sheet";
}
