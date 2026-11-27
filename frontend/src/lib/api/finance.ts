import { gql } from "../graphql";
import type { TablePage } from "@/components/table/types";

/**
 * Finance → Profile Fees.
 *
 * Separate from `admin.ts` because the backend surface is separate: fee
 * profiles are served by FinanceModule, which the order pipeline also reads
 * from. One file per API module keeps "where does this query live" answerable.
 */

export type ProfileOperation =
  | "call_center"
  | "logistic"
  | "full_operation"
  /** 033. The drop-shipping bundle — a pickable price list on a drop-shipping
   *  Integration. Prices the same groups as `full_operation`. */
  | "dropshipping";

export interface ProfileFeeLine {
  key: string;
  group: "call_center" | "logistic";
  label: string;
  labelKey: string;
  /** Decimal STRING. Never parsed to a number on the way in or out. */
  amount: string;
}

export interface ProfileFeeRow {
  id: string;
  name: string;
  countryId: number;
  countryName: string;
  countryCode: string;
  flagSvg?: string | null;
  currencyCode: string;
  operation: ProfileOperation;
  payment: boolean;
  /** 117 — Payment ON only: deduct the product cost from the COD profit. */
  deductCost: boolean;
  /** 119 — optional ID prefix shown before an order's id. NULL = none. */
  idPrefix: string | null;
  idSuffix: string | null;
  inventory: boolean;
  public: boolean;
  /** 128 — set = an AGENCY profile (replaces the public one for that agency's merchants). */
  agencyId?: string | null;
  agencyLabel?: string | null;
  /** 098 — phase switches; true/true on everything but private drop-shipping. */
  callCenterOn: boolean;
  logisticOn: boolean;
  lines: ProfileFeeLine[];
  lineCount: number;
}

export interface FeeOption {
  key: string;
  group: "call_center" | "logistic";
  label: string;
  labelKey: string;
}

const ROW_FIELDS = `id name countryId countryName countryCode flagSvg currencyCode
  operation payment deductCost idPrefix idSuffix inventory public agencyId agencyLabel callCenterOn logisticOn lineCount
  lines { key group label labelKey amount }`;

/**
 * THE ONLY LIST QUERY THAT PAGINATES IN THE BROWSER.
 *
 * Stated loudly because it contradicts the rule every other screen follows
 * (doctrine §6: never return unbounded lists). The exception is bounded by the
 * data, not by hope: this table holds ~3 public profiles per country plus one
 * per negotiated client — a few hundred rows at its lifetime maximum, and the
 * server already keeps the whole set in ONE cached document because the fee
 * engine needs it that way.
 *
 * Given that, a SQL LIMIT/OFFSET would slice a cached array on the server so
 * the browser could re-request it on every page change — more round trips for
 * strictly less responsiveness. If this table ever grows a per-order or
 * per-client row, this function moves server-side and the cache policy in
 * FinanceService goes with it. That is the trigger; it is not a "someday".
 */
export async function fetchProfileFees(
  q: URLSearchParams,
): Promise<TablePage<ProfileFeeRow>> {
  const res = await gql<{ profileFees: ProfileFeeRow[] }>(
    `query ProfileFees($countryId: Int, $operation: ProfileOperation, $operations: [ProfileOperation!], $public: Boolean, $search: String, $includeAgency: Boolean) {
       profileFees(countryId: $countryId, operation: $operation, operations: $operations, public: $public, search: $search, includeAgency: $includeAgency) {
         ${ROW_FIELDS}
       }
     }`,
    {
      countryId: q.get("countryId") ? Number(q.get("countryId")) : undefined,
      ...(q.get("operation") === "services"
        ? { operations: ["call_center", "logistic", "full_operation"] }
        : { operation: (q.get("operation") as ProfileOperation | null) || undefined }),
      public:
        q.get("public") === "true"
          ? true
          : q.get("public") === "false"
            ? false
            : undefined,
      search: q.get("search") || undefined,
      // 128 — the staff list shows agency profiles too (a pill marks them);
      // every picker omits this and never sees them.
      includeAgency: true,
    },
    { auth: true },
  );

  const rows = res.profileFees;
  const perPage = Number(q.get("perPage") ?? 25) || 25;
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  // Clamp rather than return an empty page: deleting the last profile on page 3
  // must land the user on page 2 with rows on it, not on a blank table that
  // looks like the list broke.
  const requested = Number(q.get("page") ?? 1) || 1;
  const page = Math.min(Math.max(1, requested), totalPages);
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const slice = rows.slice((page - 1) * perPage, page * perPage);

  return {
    rows: slice,
    pageInfo: {
      page,
      perPage,
      total,
      totalPages,
      from,
      to: total === 0 ? 0 : from + slice.length - 1,
      clamped: page !== requested,
    },
  };
}

/** Just enough of each profile to populate a picker. */
export interface ProfileFeePick {
  id: string;
  name: string;
  operation: ProfileOperation;
  /** true = a standard price list ("Default profiles"); false = negotiated. */
  public: boolean;
}

/**
 * Every fee profile for one country, trimmed for a select.
 *
 * Used by the Integrations setup wizard. The server already holds the whole
 * table in one cached document and filters it in memory, so a country-scoped
 * read here is one Redis hit, not a query.
 */
export async function fetchProfileFeePicks(
  countryId: number,
): Promise<ProfileFeePick[]> {
  const res = await gql<{ profileFees: ProfileFeePick[] }>(
    `query ProfileFeePicks($countryId: Int) {
       profileFees(countryId: $countryId) { id name operation public }
     }`,
    { countryId },
    { auth: true },
  );
  return res.profileFees;
}

/** One profile, for the edit page. */
export async function fetchProfileFee(id: number): Promise<ProfileFeeRow> {
  const res = await gql<{ profileFee: ProfileFeeRow }>(
    `query ProfileFee($id: ID!) { profileFee(id: $id) { ${ROW_FIELDS} } }`,
    { id: String(id) },
    { auth: true },
  );
  return res.profileFee;
}

/**
 * The billable events the form renders, FROM THE SERVER.
 *
 * Not a constant in this file on purpose. The same list validates every write
 * (`fee-options.ts`), so a hardcoded copy here means adding a fee in two places
 * and shipping a checkbox the API rejects.
 */
export async function fetchFeeOptions(): Promise<FeeOption[]> {
  const res = await gql<{ profileFeeOptions: FeeOption[] }>(
    `query FeeOptions { profileFeeOptions { key group label labelKey } }`,
    {},
    { auth: true },
  );
  return res.profileFeeOptions;
}

export interface SaveProfileFeeInput {
  id?: string;
  name: string;
  countryId: number;
  operation: ProfileOperation;
  payment: boolean;
  /** 117 — stored true unless Payment is on (and the operation prices a profit). */
  deductCost: boolean;
  /** 119 — blank/null = no prefix. */
  idPrefix?: string | null;
  idSuffix?: string | null;
  inventory: boolean;
  public: boolean;
  /** 128 — owner agency (create only; forces private). */
  agencyId?: string;
  /** 098 — only honoured on a PRIVATE dropshipping profile. */
  callCenterOn?: boolean;
  logisticOn?: boolean;
  /** Checked lines only. Amounts stay STRINGS — see the note in admin-mutations. */
  lines: Array<{ key: string; amount: string }>;
}

export async function saveProfileFee(
  input: SaveProfileFeeInput,
): Promise<string> {
  const res = await gql<{ saveProfileFee: string }>(
    `mutation SaveProfileFee($input: SaveProfileFeeInput!) {
       saveProfileFee(input: $input)
     }`,
    { input },
    { auth: true },
  );
  return res.saveProfileFee;
}

/** 128 — an agency's OWN profiles (flags + only fee lines > 0), read-only. */
export async function fetchAgencyProfileFees(
  q: URLSearchParams,
): Promise<TablePage<ProfileFeeRow>> {
  const res = await gql<{ agencyProfileFees: ProfileFeeRow[] }>(
    `query AgencyProfileFees { agencyProfileFees { ${ROW_FIELDS} } }`,
    {},
    { auth: true },
  );
  const rows = res.agencyProfileFees;
  const perPage = Number(q.get("perPage") ?? 25) || 25;
  const total = rows.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(1, Number(q.get("page") ?? 1) || 1), totalPages);
  const slice = rows.slice((page - 1) * perPage, page * perPage);
  return {
    rows: slice,
    pageInfo: {
      page,
      perPage,
      total,
      totalPages,
      from: total === 0 ? 0 : (page - 1) * perPage + 1,
      to: total === 0 ? 0 : (page - 1) * perPage + slice.length,
      clamped: false,
    },
  };
}

export async function deleteProfileFee(id: string): Promise<void> {
  await gql<{ deleteProfileFee: boolean }>(
    `mutation DeleteProfileFee($id: ID!) { deleteProfileFee(id: $id) }`,
    { id },
    { auth: true },
  );
}
