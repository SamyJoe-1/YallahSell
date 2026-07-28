import { gql } from "../graphql";
import type { PageInfo, TablePage } from "@/components/table/types";

/**
 * Admin list queries.
 *
 * Every function takes the SAME `URLSearchParams` the table produced and turns
 * it into GraphQL variables. The translation lives here, once, so no page ever
 * builds a query — and adding a filter is one line in two places rather than a
 * new shape invented per screen.
 */

const PAGE_INFO = `pageInfo { page perPage total totalPages from to clamped }`;

/** Shared argument block, in the order the schema declares it. */
const LIST_VARS =
  "$page: Int, $perPage: Int, $search: String, $sort: String, $dir: SortDir, " +
  "$datePreset: DatePreset, $dateFrom: String, $dateTo: String";
const LIST_ARGS =
  "page: $page, perPage: $perPage, search: $search, sort: $sort, dir: $dir, " +
  "datePreset: $datePreset, dateFrom: $dateFrom, dateTo: $dateTo";

/**
 * URL → variables.
 *
 * Unknown keys are ignored rather than forwarded: the query string is user
 * editable, and passing whatever it happens to contain into a GraphQL variable
 * map turns a typo into a validation error the user cannot interpret.
 */
function baseVars(q: URLSearchParams): Record<string, unknown> {
  return {
    page: Number(q.get("page") ?? 1) || 1,
    perPage: Number(q.get("perPage") ?? 25) || 25,
    search: q.get("search") || undefined,
    sort: q.get("sort") || undefined,
    dir: q.get("dir") === "asc" ? "asc" : "desc",
    datePreset: q.get("date") || "this_month",
    dateFrom: q.get("from") || undefined,
    dateTo: q.get("to") || undefined,
  };
}

const bool = (v: string | null): boolean | undefined =>
  v === "true" ? true : v === "false" ? false : undefined;

// ── Users ────────────────────────────────────────────────────────────────────

export interface RoleChip {
  id: string;
  key: string;
  name: string;
  scope: string;
}

export interface AdminUserRow {
  id: string;
  username: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  phone?: string | null;
  avatar?: string | null;
  countryCode?: string | null;
  status: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  twoFactorEmail: boolean;
  roles: RoleChip[];
  overrideCount: number;
  storeName?: string | null;
  createdAt: string;
}

export async function fetchUsers(
  q: URLSearchParams,
): Promise<TablePage<AdminUserRow>> {
  const res = await gql<{ adminUsers: { rows: AdminUserRow[]; pageInfo: PageInfo } }>(
    `query AdminUsers(${LIST_VARS}, $roleKeys: [String!], $status: String,
                      $countryCode: String, $verified: Boolean) {
       adminUsers(${LIST_ARGS}, roleKeys: $roleKeys, status: $status,
                  countryCode: $countryCode, verified: $verified) {
         rows { id username firstName lastName email phone avatar countryCode
                status emailVerified phoneVerified twoFactorEmail overrideCount
                storeName createdAt roles { id key name scope } }
         ${PAGE_INFO}
       }
     }`,
    {
      ...baseVars(q),
      roleKeys: q.getAll("roleKeys").length ? q.getAll("roleKeys") : undefined,
      status: q.get("status") || undefined,
      countryCode: q.get("countryCode") || undefined,
      verified: bool(q.get("verified")),
    },
    { auth: true },
  );
  return res.adminUsers;
}

export async function fetchRoleOptions(): Promise<RoleChip[]> {
  const res = await gql<{ adminRoleOptions: RoleChip[] }>(
    `query AdminRoleOptions { adminRoleOptions { id key name scope } }`,
    {},
    { auth: true },
  );
  return res.adminRoleOptions;
}

// ── Products ─────────────────────────────────────────────────────────────────

export interface AdminProductRow {
  id: string;
  slug: string;
  title: string;
  thumbnail?: string | null;
  categoryName?: string | null;
  supplyModel: string;
  availability: boolean;
  countryCodes: string[];
  skuCount: number;
  availableUnits: number;
  fromPrice?: string | null;
  currencyCode?: string | null;
  createdAt: string;
}

export async function fetchProducts(
  q: URLSearchParams,
): Promise<TablePage<AdminProductRow>> {
  const res = await gql<{
    adminProducts: { rows: AdminProductRow[]; pageInfo: PageInfo };
  }>(
    `query AdminProducts(${LIST_VARS}, $countryCode: String,
                         $availability: Boolean, $inStock: Boolean) {
       adminProducts(${LIST_ARGS}, countryCode: $countryCode,
                     availability: $availability, inStock: $inStock) {
         rows { id slug title thumbnail categoryName supplyModel availability
                countryCodes skuCount availableUnits fromPrice currencyCode createdAt }
         ${PAGE_INFO}
       }
     }`,
    {
      ...baseVars(q),
      countryCode: q.get("countryCode") || undefined,
      availability: bool(q.get("availability")),
      inStock: bool(q.get("inStock")),
    },
    { auth: true },
  );
  return res.adminProducts;
}

// ── Countries ────────────────────────────────────────────────────────────────

export interface AdminCountryRow {
  id: string;
  code: string;
  name: string;
  flagSvg?: string | null;
  currencyCode: string;
  currencySymbol?: string | null;
  exchangeRate: string;
  usdPerUnit: string;
  active: boolean;
  productsCount: number;
  inboundLanes: number;
  fulfillmentFee?: string | null;
}

export async function fetchCountries(
  q: URLSearchParams,
): Promise<TablePage<AdminCountryRow>> {
  const res = await gql<{
    adminCountries: { rows: AdminCountryRow[]; pageInfo: PageInfo };
  }>(
    `query AdminCountries(${LIST_VARS}, $active: Boolean) {
       adminCountries(${LIST_ARGS}, active: $active) {
         rows { id code name flagSvg currencyCode currencySymbol exchangeRate
                usdPerUnit active productsCount inboundLanes fulfillmentFee }
         ${PAGE_INFO}
       }
     }`,
    { ...baseVars(q), active: bool(q.get("active")) },
    { auth: true },
  );
  return res.adminCountries;
}

// ── Shipping lanes ───────────────────────────────────────────────────────────

export interface LaneOrigin {
  id: string;
  code: string;
  name: string;
  flagSvg?: string | null;
  dispatchDays: string;
  deliveryDays: string;
  active: boolean;
  domestic: boolean;
  skuCount: number;
}

export interface AdminLaneRow {
  countryId: string;
  countryCode: string;
  countryName: string;
  flagSvg?: string | null;
  origins: LaneOrigin[];
  originCount: number;
  unreachable: boolean;
  domesticMissing: boolean;
}

export async function fetchLanes(
  q: URLSearchParams,
): Promise<TablePage<AdminLaneRow>> {
  const res = await gql<{
    adminShippingLanes: { rows: AdminLaneRow[]; pageInfo: PageInfo };
  }>(
    `query AdminLanes(${LIST_VARS}, $toCountryCode: String, $active: Boolean) {
       adminShippingLanes(${LIST_ARGS}, toCountryCode: $toCountryCode, active: $active) {
         rows { countryId countryCode countryName flagSvg originCount
                unreachable domesticMissing
                origins { id code name flagSvg dispatchDays deliveryDays
                          active domestic skuCount } }
         ${PAGE_INFO}
       }
     }`,
    {
      ...baseVars(q),
      toCountryCode: q.get("toCountryCode") || undefined,
      active: bool(q.get("active")),
    },
    { auth: true },
  );
  return res.adminShippingLanes;
}

// ── Access control ───────────────────────────────────────────────────────────

export interface AdminRoleRow {
  id: string;
  key: string;
  name: string;
  scope: string;
  description?: string | null;
  isSystem: boolean;
  userCount: number;
  permissionCount: number;
  permissionGroups: string[];
  createdAt: string;
}

export async function fetchRoles(
  q: URLSearchParams,
): Promise<TablePage<AdminRoleRow>> {
  const res = await gql<{ adminRoles: { rows: AdminRoleRow[]; pageInfo: PageInfo } }>(
    `query AdminRoles(${LIST_VARS}, $scope: String) {
       adminRoles(${LIST_ARGS}, scope: $scope) {
         rows { id key name scope description isSystem userCount
                permissionCount permissionGroups createdAt }
         ${PAGE_INFO}
       }
     }`,
    { ...baseVars(q), scope: q.get("scope") || undefined },
    { auth: true },
  );
  return res.adminRoles;
}

export interface AdminPermissionRow {
  id: string;
  key: string;
  group: string;
  description?: string | null;
  roleCount: number;
  allowCount: number;
  denyCount: number;
  orphaned: boolean;
  createdAt: string;
}

export async function fetchPermissions(
  q: URLSearchParams,
): Promise<TablePage<AdminPermissionRow>> {
  const res = await gql<{
    adminPermissions: { rows: AdminPermissionRow[]; pageInfo: PageInfo };
  }>(
    `query AdminPermissions(${LIST_VARS}, $group: String) {
       adminPermissions(${LIST_ARGS}, group: $group) {
         rows { id key group description roleCount allowCount denyCount
                orphaned createdAt }
         ${PAGE_INFO}
       }
     }`,
    { ...baseVars(q), group: q.get("group") || undefined },
    { auth: true },
  );
  return res.adminPermissions;
}

export async function fetchPermissionGroups(): Promise<string[]> {
  const res = await gql<{ adminPermissionGroups: string[] }>(
    `query AdminPermissionGroups { adminPermissionGroups }`,
    {},
    { auth: true },
  );
  return res.adminPermissionGroups;
}
