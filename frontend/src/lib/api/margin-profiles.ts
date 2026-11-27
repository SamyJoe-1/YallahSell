import { gql } from "../graphql";
import type { TablePage } from "@/components/table/types";

/**
 * Finance → Margin Profiles (037).
 *
 * A per-country policy for up-sell / cross-sell add-on lines:
 *   merchantProfit + systemFee = the FLOOR a line may not be priced under
 *   autoUplift                 = what a drop-shipping add-on auto-fills at
 *                                (cost + this)
 *
 * ONE row per country — the country is the whole identity (no name, no active
 * flag). AMOUNTS ARE STRINGS end to end (a `type="number"` input yields a double
 * and a double into DECIMAL(12,2) is how 12.10 becomes 12.099999999).
 */

export interface MarginProfileRow {
  id: string;
  countryId: number;
  /** 116: absent = PUBLIC (drop-shipping). Set = PRIVATE to this Services merchant. */
  merchantId?: string | null;
  merchantLabel?: string | null;
  /** 128: set = an AGENCY's policy. */
  agencyId?: string | null;
  agencyLabel?: string | null;
  countryName: string;
  countryCode: string;
  flagSvg?: string | null;
  currencyCode: string;
  currencySymbol?: string | null;
  /** NULL = not set (never 0). */
  merchantProfit?: string | null;
  systemFee?: string | null;
  autoUplift?: string | null;
  /** merchantProfit + systemFee, or null when either is unset. */
  floor?: string | null;
  /**
   * The PRIMARY (drop-shipping) policy (043) as a JSON STRING — one of
   * `{"kind":"flat","mode":"percent|fixed","value":"20.00"}` or
   * `{"kind":"bands","bands":[{"min","max","mode","value"}, ...]}`, or null.
   */
  primaryMargin?: string | null;
  /**
   * `delivery_fee + callcenter_fee` for this country — the `operation` half of
   * the primary base. Read-only (edited on Country fees). null = no country_fees
   * row, so primary lines there cannot be auto-priced.
   */
  operationFee?: string | null;
  updatedAt: string;
}

const FIELDS = `
  id countryId merchantId merchantLabel agencyId agencyLabel countryName countryCode flagSvg currencyCode currencySymbol
  merchantProfit systemFee autoUplift floor primaryMargin operationFee updatedAt
`;

async function fetchAll(q: URLSearchParams): Promise<MarginProfileRow[]> {
  const res = await gql<{ marginProfiles: MarginProfileRow[] }>(
    `query MarginProfiles($countryId: Int, $search: String) {
       marginProfiles(countryId: $countryId, search: $search) { ${FIELDS} }
     }`,
    {
      countryId: q.get("countryId") ? Number(q.get("countryId")) : undefined,
      search: q.get("search") || undefined,
    },
    { auth: true },
  );
  return res.marginProfiles;
}

/** DataTable `load` — the server returns the whole (small) list; page here. */
export async function loadMarginProfiles(
  q: URLSearchParams,
): Promise<TablePage<MarginProfileRow>> {
  const rows = await fetchAll(q);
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
      to: (page - 1) * perPage + slice.length,
      clamped: (Number(q.get("page") ?? 1) || 1) !== page,
    },
  };
}

/** 128 — an agency's own rows, read-only. */
export async function loadAgencyMarginProfiles(
  q: URLSearchParams,
): Promise<TablePage<MarginProfileRow>> {
  const res = await gql<{ agencyMarginProfiles: MarginProfileRow[] }>(
    `query AgencyMarginProfiles { agencyMarginProfiles { ${FIELDS} } }`,
    {},
    { auth: true },
  );
  const rows = res.agencyMarginProfiles;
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

export interface SaveMarginProfileInput {
  id?: string;
  countryId: number;
  /** 116: omit = PUBLIC (drop-shipping). A merchant id = that merchant's PRIVATE profile. */
  merchantId?: string;
  /** 128: an AGENCY owner (staff; exclusive with merchantId). */
  agencyId?: string;
  /** "" clears the amount to NULL. */
  merchantProfit?: string;
  systemFee?: string;
  autoUplift?: string;
  /**
   * The PRIMARY policy (043) as a JSON string: `{"kind":"none"}` / `""` clears
   * it, `{"kind":"flat",...}` / `{"kind":"bands",...}` set it. OMIT to leave the
   * stored policy untouched.
   */
  primaryMargin?: string;
}

export async function saveMarginProfile(
  input: SaveMarginProfileInput,
): Promise<string> {
  const res = await gql<{ saveMarginProfile: string }>(
    `mutation SaveMarginProfile($input: SaveMarginProfileInput!) {
       saveMarginProfile(input: $input)
     }`,
    { input },
    { auth: true },
  );
  return res.saveMarginProfile;
}

export async function deleteMarginProfile(id: string): Promise<void> {
  await gql<{ deleteMarginProfile: boolean }>(
    `mutation DeleteMarginProfile($id: ID!) { deleteMarginProfile(id: $id) }`,
    { id },
    { auth: true },
  );
}
