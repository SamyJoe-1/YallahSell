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
    // `all` — must match DEFAULT_PRESET in useTableState and the server's
    // AdminListArgs default. A this-month default emptied every list on the 1st
    // of the month; see the note on AdminListArgs.datePreset.
    datePreset: q.get("date") || "all",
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
  /** Only populated by `fetchRoleOptions` — absent on a user row's chips. */
  permissionIds?: string[];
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
  /** The admin kill-switch (`users.active`). Orthogonal to `status`. */
  active: boolean;
  emailVerified: boolean;
  phoneVerified: boolean;
  twoFactorEmail: boolean;
  roles: RoleChip[];
  overrideCount: number;
  storeName?: string | null;
  /** Assigned account manager (staff). NULL when none. */
  accountManagerId?: string | null;
  accountManagerLabel?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AccountManagerOption {
  id: string;
  label: string;
}

/** Staff who may be picked as an account manager — the Assign dialog's list. */
export async function fetchAccountManagers(): Promise<AccountManagerOption[]> {
  const res = await gql<{ adminAccountManagerOptions: AccountManagerOption[] }>(
    `query AdminAccountManagerOptions {
       adminAccountManagerOptions { id label }
     }`,
    {},
    { auth: true },
  );
  return res.adminAccountManagerOptions;
}

export async function fetchUsers(
  q: URLSearchParams,
): Promise<TablePage<AdminUserRow>> {
  const res = await gql<{ adminUsers: { rows: AdminUserRow[]; pageInfo: PageInfo } }>(
    `query AdminUsers(${LIST_VARS}, $roleKeys: [String!], $status: String,
                      $active: Boolean, $countryCode: String, $verified: Boolean,
                      $referredBy: String, $agencyId: String, $accountManagerId: String, $period: String, $managesIds: [String!]) {
       adminUsers(${LIST_ARGS}, roleKeys: $roleKeys, status: $status,
                  active: $active, countryCode: $countryCode, verified: $verified,
                  referredBy: $referredBy, agencyId: $agencyId, accountManagerId: $accountManagerId, period: $period, managesIds: $managesIds) {
         rows { id username firstName lastName email phone avatar countryCode
                status active emailVerified phoneVerified twoFactorEmail overrideCount
                storeName accountManagerId accountManagerLabel createdAt updatedAt
                roles { id key name scope } }
         ${PAGE_INFO}
       }
     }`,
    {
      ...baseVars(q),
      roleKeys: q.getAll("roleKeys").length ? q.getAll("roleKeys") : undefined,
      status: q.get("status") || undefined,
      active: bool(q.get("active")),
      countryCode: q.get("countryCode") || undefined,
      verified: bool(q.get("verified")),
      referredBy: q.get("referredBy") || undefined,
      managesIds: q.getAll("managesIds").length ? q.getAll("managesIds") : undefined,
      period: q.get("period") || undefined,
      agencyId: q.get("agencyId") || undefined,
      accountManagerId: q.get("accountManagerId") || undefined,
    },
    { auth: true },
  );
  return res.adminUsers;
}

/** One merchant's order counts: rolling 48h and 30 days. */
export interface MerchantStats {
  merchantId: string;
  orders48h: number;
  orders30d: number;
  /** Orders in the rate window: 30 days, or all of them in all-time mode. */
  orders: number;
  confirmDenom: number;
  confirmed: number;
  cancelled: number;
  shipDenom: number;
  delivered: number;
  returned: number;
  /** The Agents page's default window. */
  ordersToday?: number;
  callsToday?: number;
  /** Phone calls logged. Agents only. */
  calls48h?: number;
  calls30d?: number;
  calls?: number;
  /** Orders phoned today / assigned open orders not phoned today. */
  worked?: number;
  waiting?: number;
  coldWorked?: number;
  coldWaiting?: number;
}

export async function fetchManagedCounts(
  ids: string[],
): Promise<Array<{ managerId: string; merchants: number }>> {
  const res = await gql<{ adminManagedCounts: Array<{ managerId: string; merchants: number }> }>(
    `query AdminManagedCounts($ids: [ID!]!) {
       adminManagedCounts(ids: $ids) { managerId merchants }
     }`,
    { ids },
    { auth: true },
  );
  return res.adminManagedCounts;
}

export async function fetchMerchantStats(ids: string[], allTime = false): Promise<MerchantStats[]> {
  const res = await gql<{ adminMerchantStats: MerchantStats[] }>(
    `query AdminMerchantStats($ids: [ID!]!, $allTime: Boolean) {
       adminMerchantStats(ids: $ids, allTime: $allTime) {
         merchantId orders48h orders30d orders confirmDenom confirmed cancelled shipDenom delivered returned
       }
     }`,
    { ids, allTime },
    { auth: true },
  );
  return res.adminMerchantStats;
}

/** One product's order and stock activity, with what a unit sold for. */
export interface ProductStats {
  productId: number;
  orders48h: number;
  orders30d: number;
  ordersTotal: number;
  stockNet: number;
  selling: Array<{ currencyCode: string; currencySymbol: string; price: string; units: number }>;
}

export async function fetchProductStats(ids: number[], allTime: boolean): Promise<ProductStats[]> {
  const res = await gql<{ adminProductStats: ProductStats[] }>(
    `query AdminProductStats($ids: [Int!]!, $allTime: Boolean) {
       adminProductStats(ids: $ids, allTime: $allTime) {
         productId orders48h orders30d ordersTotal stockNet
         selling { currencyCode currencySymbol price units }
       }
     }`,
    { ids, allTime },
    { auth: true },
  );
  return res.adminProductStats;
}

/**
 * ONE user, in the same shape a table row has.
 *
 * For `/users/[id]/edit`, which — unlike the modal it replaced — can be reached
 * by URL with nothing in memory but the id.
 */
export async function fetchUser(id: string): Promise<AdminUserRow> {
  const res = await gql<{ adminUser: AdminUserRow }>(
    `query AdminUser($id: ID!) {
       adminUser(id: $id) {
         id username firstName lastName email phone avatar countryCode
         status active emailVerified phoneVerified twoFactorEmail overrideCount
         storeName accountManagerId accountManagerLabel createdAt updatedAt
         roles { id key name scope }
       }
     }`,
    { id },
    { auth: true },
  );
  return res.adminUser;
}

export async function fetchRoleOptions(): Promise<RoleChip[]> {
  const res = await gql<{ adminRoleOptions: RoleChip[] }>(
    // `permissionIds` rides along here rather than a second query: it is what
    // lets the Access tab compute "roles ∪ overrides" without a round trip
    // per role the admin ticks. Every caller of this list — the Users filter,
    // the roles/primary-role pickers — just ignores the extra field.
    `query AdminRoleOptions { adminRoleOptions { id key name scope permissionIds } }`,
    {},
    { auth: true },
  );
  return res.adminRoleOptions;
}

/** The user's ABAC overrides — permission ids granted on top of their roles. */
export async function fetchUserPermissionOverrides(userId: string): Promise<string[]> {
  const res = await gql<{ adminUserPermissionOverrides: string[] }>(
    `query AdminUserPermissionOverrides($userId: ID!) {
       adminUserPermissionOverrides(userId: $userId)
     }`,
    { userId },
    { auth: true },
  );
  return res.adminUserPermissionOverrides;
}

/**
 * Every permission that exists, for the "add a custom permission" search
 * picker. One page, not the Permissions table's paginated shape — the
 * catalog is a reference set (dozens, not thousands) and the picker filters
 * it client-side as the admin types, same as the product keywords field.
 * `perPage: 200` is the server's own ceiling (`AdminListArgs`) — if the
 * catalog ever grows past it, this picker needs real pagination, not a
 * bigger number here.
 */
export async function fetchAllPermissions(): Promise<AdminPermissionRow[]> {
  const res = await gql<{
    adminPermissions: { rows: AdminPermissionRow[] };
  }>(
    `query AdminAllPermissions {
       adminPermissions(page: 1, perPage: 200, sort: "group", dir: asc) {
         rows { id key group description }
       }
     }`,
    {},
    { auth: true },
  );
  return res.adminPermissions.rows;
}

// ── Products ─────────────────────────────────────────────────────────────────

export interface AdminProductRow {
  id: string;
  slug: string;
  title: string;
  thumbnail?: string | null;
  categoryName?: string | null;
  /**
   * How the product is sold (012). Two flags replaced the old `supplyModel`
   * string; `isDropshipping` is half the marketplace visibility gate.
   */
  isDropshipping: boolean;
  isWholesale: boolean;
  availability: boolean;
  /**
   * Approval-workflow status (009). `accepted_admin` is the only value the
   * public marketplace shows; the list's "View" action is live only for that
   * value AND a drop-shipping product (a wholesale-only product has no
   * storefront page). Anything else renders the action disabled.
   */
  status: string;
  countryCodes: string[];
  /** The same countries, carrying the name + flag the Markets column renders. */
  markets: Array<{ code: string; name: string; flagSvg?: string | null }>;
  /** Traders assigned to this product (step 1's checklist) — the Markets column's label. */
  traders: Array<{ id: number; name: string; code: string }>;
  skuCount: number;
  availableUnits: number;
  /**
   * Drop-shipping price, or — for a wholesale ("Services") product with none —
   * the merchant's lowest configured selling price. Null when there is nothing
   * to price; the column then shows "(-)" for a Services product, "—" otherwise.
   */
  fromPrice?: string | null;
  currencyCode?: string | null;
  /** Display glyph for `currencyCode` (country's symbol, code as fallback). */
  currencySymbol?: string | null;
  /** Services (wholesale) side: summed stock + cheapest SKU price. */
  servicesUnits?: number | null;
  servicesPrice?: string | null;
  servicesCurrencySymbol?: string | null;
  createdAt: string;
  /** `#id username` (users.viewPii) or `#id`; null when the creator is unknown. */
  createdByLabel?: string | null;
  createdById?: string | null;
  /** Merchant My Products only: 'marketplace' (picked, read-only) or 'services' (his own). */
  source?: string | null;
  /** Perishable stock (138). Null where the caller cannot see it. */
  perishable?: boolean | null;
}

export async function fetchProducts(
  q: URLSearchParams,
): Promise<TablePage<AdminProductRow>> {
  const res = await gql<{
    adminProducts: { rows: AdminProductRow[]; pageInfo: PageInfo };
  }>(
    `query AdminProducts(${LIST_VARS}, $countryCode: String, $categoryIds: [Int!],
                         $status: String, $inStock: Boolean, $hasOrders: Boolean,
                         $saleType: String, $merchantId: String, $traderIds: [Int!], $period: String) {
       adminProducts(${LIST_ARGS}, countryCode: $countryCode, categoryIds: $categoryIds,
                     status: $status, inStock: $inStock, hasOrders: $hasOrders,
                     saleType: $saleType, merchantId: $merchantId, traderIds: $traderIds, period: $period) {
         rows { id slug title thumbnail categoryName isDropshipping isWholesale availability
                status countryCodes markets { code name flagSvg } traders { id name code }
                skuCount availableUnits fromPrice currencyCode currencySymbol
                servicesUnits servicesPrice servicesCurrencySymbol createdAt createdByLabel createdById source perishable }
         ${PAGE_INFO}
       }
     }`,
    {
      ...baseVars(q),
      countryCode: q.get("countryCode") || undefined,
      categoryIds: (() => {
        const ids = q.getAll("categoryId").map(Number).filter((n) => Number.isInteger(n) && n > 0);
        return ids.length ? ids : undefined;
      })(),
      status: q.get("status") || undefined,
      inStock: bool(q.get("inStock")),
      hasOrders: bool(q.get("hasOrders")),
      saleType: q.get("saleType") || undefined,
      period: q.get("period") || undefined,
      // A STRING on the wire: user ids are BIGINT and a JS number stops being
      // exact above 2^53.
      merchantId: q.get("merchantId") || undefined,
      traderIds: (() => {
        const ids = q.getAll("traderId").map(Number).filter(Number.isInteger);
        return ids.length ? ids : undefined;
      })(),
    },
    { auth: true },
  );
  return res.adminProducts;
}

/**
 * Storefront path (`/p/<token>`) of the unlisted page for an approved-but-hidden
 * product. Staff get the platform link; a merchant gets one bound to himself.
 */
export async function fetchProductPrivateLink(productId: number): Promise<string> {
  const res = await gql<{ adminProductPrivateLink: string }>(
    `query AdminProductPrivateLink($productId: Int!) {
       adminProductPrivateLink(productId: $productId)
     }`,
    { productId },
    { auth: true },
  );
  return res.adminProductPrivateLink;
}

/** A merchant a wholesale SKU can be attributed to. */
export interface MerchantOption {
  id: string;
  label: string;
  username?: string | null;
}

/**
 * The merchant picker's options.
 *
 * Served by the product form's lookup bundle — the same cached list the SKU
 * editor uses — rather than an endpoint of its own, so "who may own wholesale
 * stock" is answered in exactly one place.
 */
export async function fetchMerchantOptions(): Promise<MerchantOption[]> {
  const res = await gql<{ adminProductForm: { merchants: MerchantOption[] } }>(
    `query MerchantOptions {
       adminProductForm { merchants { id label username } }
     }`,
    {},
    { auth: true },
  );
  return res.adminProductForm.merchants;
}

// ── Services Requests (catalog Services-tab lead form) ───────────────────────

export interface AdminServiceRequestRow {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  wantsLogistics: boolean;
  wantsCallcenter: boolean;
  note?: string | null;
  /** `new` | `contacted` | `closed`. */
  status: string;
  source: string;
  locale: string;
  productId?: string | null;
  productTitle?: string | null;
  productSlug?: string | null;
  countryCode?: string | null;
  countryName?: string | null;
  /** Set only when a signed-in seller submitted — otherwise a guest lead. */
  userId?: string | null;
  userLabel?: string | null;
  createdAt: string;
  updatedAt: string;
}

export async function fetchServiceRequests(
  q: URLSearchParams,
): Promise<TablePage<AdminServiceRequestRow>> {
  const res = await gql<{
    adminServiceRequests: { rows: AdminServiceRequestRow[]; pageInfo: PageInfo };
  }>(
    `query AdminServiceRequests(${LIST_VARS}, $status: String, $service: String,
                                $countryCode: String, $hasAccount: Boolean) {
       adminServiceRequests(${LIST_ARGS}, status: $status, service: $service,
                            countryCode: $countryCode, hasAccount: $hasAccount) {
         rows { id name phone email wantsLogistics wantsCallcenter note status
                source locale productId productTitle productSlug
                countryCode countryName userId userLabel createdAt updatedAt }
         ${PAGE_INFO}
       }
     }`,
    {
      ...baseVars(q),
      status: q.get("status") || undefined,
      service: q.get("service") || undefined,
      countryCode: q.get("countryCode") || undefined,
      hasAccount: bool(q.get("hasAccount")),
    },
    { auth: true },
  );
  return res.adminServiceRequests;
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
  /** When the rate last CHANGED (ISO); null = not changed since tracking began. */
  rateUpdatedAt?: string | null;
  usdPerUnit: string;
  active: boolean;
  productsCount: number;
  inboundLanes: number;
  citiesCount: number;
  areasCount: number;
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
                rateUpdatedAt usdPerUnit active productsCount inboundLanes
                citiesCount areasCount fulfillmentFee }
         ${PAGE_INFO}
       }
     }`,
    { ...baseVars(q), active: bool(q.get("active")) },
    { auth: true },
  );
  return res.adminCountries;
}

export interface ExchangeRateHistoryRow {
  id: string;
  countryId: number;
  countryName: string;
  countryCode: string;
  currencyCode: string;
  oldRate: string;
  newRate: string;
  /** "manual" | "auto" | "sync" */
  source: string;
  provider?: string | null;
  changedByName?: string | null;
  changedAt: string;
}

/** Newest first. Omit `countryId` for every country. */
export async function fetchExchangeRateHistory(
  countryId?: number,
): Promise<ExchangeRateHistoryRow[]> {
  const res = await gql<{ adminExchangeRateHistory: ExchangeRateHistoryRow[] }>(
    `query ExchangeRateHistory($countryId: Int) {
       adminExchangeRateHistory(countryId: $countryId, limit: 200) {
         id countryId countryName countryCode currencyCode oldRate newRate
         source provider changedByName changedAt
       }
     }`,
    { countryId: countryId ?? null },
    { auth: true },
  );
  return res.adminExchangeRateHistory;
}

// ── Cities / Areas ───────────────────────────────────────────────────────────

export interface AdminCityRow {
  id: string;
  nameEn: string;
  nameAr: string;
  countryId: number;
  countryName: string;
  countryCode: string;
  flagSvg?: string | null;
  active: boolean;
  sortOrder: number;
  areasCount: number;
}

export async function fetchAdminCities(
  q: URLSearchParams,
): Promise<TablePage<AdminCityRow>> {
  const res = await gql<{
    adminCities: { rows: AdminCityRow[]; pageInfo: PageInfo };
  }>(
    `query AdminCities(${LIST_VARS}, $active: Boolean, $countryId: Int) {
       adminCities(${LIST_ARGS}, active: $active, countryId: $countryId) {
         rows { id nameEn nameAr countryId countryName countryCode flagSvg
                active sortOrder areasCount }
         ${PAGE_INFO}
       }
     }`,
    {
      ...baseVars(q),
      active: bool(q.get("active")),
      countryId: q.get("countryId") ? Number(q.get("countryId")) : undefined,
    },
    { auth: true },
  );
  return res.adminCities;
}

export interface AdminAreaRow {
  id: string;
  nameEn: string;
  nameAr: string;
  cityId: string;
  cityName: string;
  countryId: number;
  countryName: string;
  active: boolean;
  sortOrder: number;
}

export async function fetchAdminAreas(
  q: URLSearchParams,
): Promise<TablePage<AdminAreaRow>> {
  const res = await gql<{
    adminAreas: { rows: AdminAreaRow[]; pageInfo: PageInfo };
  }>(
    `query AdminAreas(${LIST_VARS}, $active: Boolean, $cityId: ID, $countryId: Int) {
       adminAreas(${LIST_ARGS}, active: $active, cityId: $cityId, countryId: $countryId) {
         rows { id nameEn nameAr cityId cityName countryId countryName active sortOrder }
         ${PAGE_INFO}
       }
     }`,
    {
      ...baseVars(q),
      active: bool(q.get("active")),
      cityId: q.get("cityId") || undefined,
      countryId: q.get("countryId") ? Number(q.get("countryId")) : undefined,
    },
    { auth: true },
  );
  return res.adminAreas;
}

/**
 * ONE country, in the full shape every edit screen might need.
 *
 * The list row above carries only `name` (English) and a summed
 * `fulfillmentFee` — enough for a table, not enough to seed a form that needs
 * three name locales, `sortOrder`, `image`, or the two fees apart. This is for
 * `/countries/[id]/edit`, the Exchange Rates screen's dialog, and the Shipping
 * Lanes fee fields — each reads only the slice it uses.
 */
export interface AdminCountryDetail {
  id: string;
  nameAr: string;
  nameEn: string;
  nameRu: string;
  code: string;
  flagSvg?: string | null;
  image?: string | null;
  active: boolean;
  sortOrder: number;
  currencyCode: string;
  currencySymbol?: string | null;
  exchangeRate: string;
  deliveryFee?: string | null;
  rtoFee?: string | null;
  callcenterFee?: string | null;
}

export async function fetchCountry(id: number): Promise<AdminCountryDetail> {
  const res = await gql<{ adminCountry: AdminCountryDetail }>(
    `query AdminCountry($id: Int!) {
       adminCountry(id: $id) {
         id nameAr nameEn nameRu code flagSvg image active sortOrder
         currencyCode currencySymbol exchangeRate deliveryFee rtoFee callcenterFee
       }
     }`,
    { id },
    { auth: true },
  );
  return res.adminCountry;
}

// ── Traders ──────────────────────────────────────────────────────────────────

export interface AdminTraderRow {
  id: string;
  name: string;
  code: string;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export async function fetchTraders(
  q: URLSearchParams,
): Promise<TablePage<AdminTraderRow>> {
  const res = await gql<{
    adminTraders: { rows: AdminTraderRow[]; pageInfo: PageInfo };
  }>(
    `query AdminTraders(${LIST_VARS}, $active: Boolean) {
       adminTraders(${LIST_ARGS}, active: $active) {
         rows { id name code active createdAt updatedAt }
         ${PAGE_INFO}
       }
     }`,
    { ...baseVars(q), active: bool(q.get("active")) },
    { auth: true },
  );
  return res.adminTraders;
}

// ── Shipping lanes ───────────────────────────────────────────────────────────

export interface LaneOrigin {
  /** The LANE's id — what archive acts on. Not the origin country's. */
  id: string;
  /** The ORIGIN country's id — what the edit form binds to. */
  fromCountryId: number;
  code: string;
  name: string;
  flagSvg?: string | null;
  dispatchDays: string;
  deliveryDays: string;
  /** Raw values for the form; the strings above are for display only. */
  dispatchMinDays: number;
  dispatchMaxDays: number;
  deliveryMinDays: number;
  deliveryMaxDays: number;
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
                origins { id fromCountryId code name flagSvg dispatchDays deliveryDays
                          dispatchMinDays dispatchMaxDays deliveryMinDays deliveryMaxDays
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
  /** Exact granted set — the edit dialog pre-ticks its matrix from this. */
  permissionIds: string[];
  createdAt: string;
}

export async function fetchRoles(
  q: URLSearchParams,
): Promise<TablePage<AdminRoleRow>> {
  const res = await gql<{ adminRoles: { rows: AdminRoleRow[]; pageInfo: PageInfo } }>(
    `query AdminRoles(${LIST_VARS}, $scope: String) {
       adminRoles(${LIST_ARGS}, scope: $scope) {
         rows { id key name scope description isSystem userCount
                permissionCount permissionGroups permissionIds createdAt }
         ${PAGE_INFO}
       }
     }`,
    { ...baseVars(q), scope: q.get("scope") || undefined },
    { auth: true },
  );
  return res.adminRoles;
}

/** ONE role, for the Permissions page. */
export async function fetchRole(id: string): Promise<AdminRoleRow> {
  const res = await gql<{ adminRole: AdminRoleRow }>(
    `query AdminRole($id: ID!) {
       adminRole(id: $id) {
         id key name scope description isSystem userCount
         permissionCount permissionGroups permissionIds createdAt
       }
     }`,
    { id },
    { auth: true },
  );
  return res.adminRole;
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

// ── Categories / Collections / Banners ───────────────────────────────────────
//
// All three rows carry EVERY field their edit form needs, including the ar/ru
// locales the table never shows. That is deliberate: the dialog must open
// already populated (see useRowDialog), and a second fetch on click is exactly
// the "click Edit, stare at nothing" behaviour the table layer exists to avoid.
// These tables are tens of rows, so the extra columns cost nothing.

export interface AdminCategoryRow {
  id: string;
  nameAr: string;
  nameEn: string;
  nameRu: string;
  slug: string;
  image?: string | null;
  icon?: string | null;
  active: boolean;
  sortOrder: number;
  productsCount: number;
}

export async function fetchCategories(
  q: URLSearchParams,
): Promise<TablePage<AdminCategoryRow>> {
  const res = await gql<{
    adminCategories: { rows: AdminCategoryRow[]; pageInfo: PageInfo };
  }>(
    `query AdminCategories(${LIST_VARS}, $active: Boolean) {
       adminCategories(${LIST_ARGS}, active: $active) {
         rows { id nameAr nameEn nameRu slug image icon active sortOrder productsCount }
         ${PAGE_INFO}
       }
     }`,
    { ...baseVars(q), active: bool(q.get("active")) },
    { auth: true },
  );
  return res.adminCategories;
}

export interface AdminCollectionRow {
  id: string;
  nameAr: string;
  nameEn: string;
  nameRu: string;
  slug: string;
  image?: string | null;
  active: boolean;
  sortOrder: number;
  productsCount: number;
}

export async function fetchCollections(
  q: URLSearchParams,
): Promise<TablePage<AdminCollectionRow>> {
  const res = await gql<{
    adminCollections: { rows: AdminCollectionRow[]; pageInfo: PageInfo };
  }>(
    `query AdminCollections(${LIST_VARS}, $active: Boolean) {
       adminCollections(${LIST_ARGS}, active: $active) {
         rows { id nameAr nameEn nameRu slug image active sortOrder productsCount }
         ${PAGE_INFO}
       }
     }`,
    { ...baseVars(q), active: bool(q.get("active")) },
    { auth: true },
  );
  return res.adminCollections;
}

export interface AdminBannerRow {
  id: string;
  altAr?: string | null;
  altEn?: string | null;
  altRu?: string | null;
  imageAr?: string | null;
  imageEn?: string | null;
  imageRu?: string | null;
  imageMobileAr?: string | null;
  imageMobileEn?: string | null;
  imageMobileRu?: string | null;
  href?: string | null;
  isExternal: boolean;
  active: boolean;
  sortOrder: number;
  startsAt?: string | null;
  endsAt?: string | null;
  /** Showing right now — `active` AND inside its date window. */
  live: boolean;
}

export async function fetchBanners(
  q: URLSearchParams,
): Promise<TablePage<AdminBannerRow>> {
  const res = await gql<{
    adminBanners: { rows: AdminBannerRow[]; pageInfo: PageInfo };
  }>(
    `query AdminBanners(${LIST_VARS}, $active: Boolean) {
       adminBanners(${LIST_ARGS}, active: $active) {
         rows { id altAr altEn altRu imageAr imageEn imageRu
                imageMobileAr imageMobileEn imageMobileRu
                href isExternal active sortOrder startsAt endsAt live }
         ${PAGE_INFO}
       }
     }`,
    { ...baseVars(q), active: bool(q.get("active")) },
    { auth: true },
  );
  return res.adminBanners;
}

// ── Archive ──────────────────────────────────────────────────────────────────

export interface ArchiveBatchRow {
  id: string;
  rootType: string;
  rootId: string;
  rootLabel?: string | null;
  steps: Array<{ table: string; label: string; count: number }>;
  totalRows: number;
  actorName?: string | null;
  createdAt: string;
  restoredAt?: string | null;
  /** Non-null = force deleted. The batch row survives its own rows. */
  purgedAt?: string | null;
  purgedRows: number;
}

/*
 * ONE record each, for the create/edit routes that replaced the content
 * modals. A route can be reached by URL with nothing in memory but the id, so
 * seeding from a table row is not available the way it was inside a dialog.
 */

export async function fetchCategory(id: string): Promise<AdminCategoryRow> {
  const res = await gql<{ adminCategory: AdminCategoryRow }>(
    `query AdminCategory($id: ID!) {
       adminCategory(id: $id) {
         id nameAr nameEn nameRu slug image icon active sortOrder productsCount
       }
     }`,
    { id },
    { auth: true },
  );
  return res.adminCategory;
}

export async function fetchCollection(id: string): Promise<AdminCollectionRow> {
  const res = await gql<{ adminCollection: AdminCollectionRow }>(
    `query AdminCollection($id: ID!) {
       adminCollection(id: $id) {
         id nameAr nameEn nameRu slug image active sortOrder productsCount
       }
     }`,
    { id },
    { auth: true },
  );
  return res.adminCollection;
}

export async function fetchBanner(id: string): Promise<AdminBannerRow> {
  const res = await gql<{ adminBanner: AdminBannerRow }>(
    `query AdminBanner($id: ID!) {
       adminBanner(id: $id) {
         id altAr altEn altRu imageAr imageEn imageRu
         imageMobileAr imageMobileEn imageMobileRu
         href isExternal active sortOrder startsAt endsAt live
       }
     }`,
    { id },
    { auth: true },
  );
  return res.adminBanner;
}

// ── Notifications (full page) ────────────────────────────────────────────────

export interface NotificationRow {
  id: string;
  type: string;
  title: string;
  body?: string | null;
  /** Deep-link params as a JSON string — same scalar as the bell feed. */
  data?: string | null;
  entityType: string;
  entityId?: string | null;
  itemCount: number;
  actorLabel?: string | null;
  createdAt: string;
  read: boolean;
}

/**
 * `/notifications` — the bell's feed with room to breathe. Same
 * `URLSearchParams` contract as every other list; `section` and `read` are this
 * screen's own narrows on top of the shared search + date window.
 */
export async function fetchNotificationsPage(
  q: URLSearchParams,
): Promise<TablePage<NotificationRow>> {
  const res = await gql<{
    notificationsPage: { rows: NotificationRow[]; pageInfo: PageInfo };
  }>(
    `query NotificationsPage(${LIST_VARS}, $section: String, $read: String) {
       notificationsPage(${LIST_ARGS}, section: $section, read: $read) {
         rows { id type title body data entityType entityId itemCount
                actorLabel createdAt read }
         ${PAGE_INFO}
       }
     }`,
    {
      ...baseVars(q),
      section: q.get("section") || undefined,
      read: q.get("read") || "all",
    },
    { auth: true },
  );
  return res.notificationsPage;
}

// ── Activity log ─────────────────────────────────────────────────────────────

export interface ActivityLogRow {
  id: string;
  eventId: string;
  occurredAt: string;
  actorId?: string | null;
  actorLabel?: string | null;
  action: string;
  /** `entity_type` — the section the row belongs to. */
  section: string;
  entityId?: string | null;
  entityLabel?: string | null;
  summary?: string | null;
  /** Raw `diff_json` string, `{field:[before,after]}`. */
  diff?: string | null;
}

/** One user for the "User" filter typeahead on the Activity Logs screen. */
export interface ActivityActorOption {
  id: string;
  label: string;
}

/**
 * Search accounts for the Activity Logs "User" filter. Debounced typeahead;
 * the empty query returns the first page. The value submitted back as the
 * `actor` filter is the user id.
 */
export async function fetchActivityActors(
  search: string,
): Promise<ActivityActorOption[]> {
  const res = await gql<{ adminActivityActors: ActivityActorOption[] }>(
    `query AdminActivityActors($search: String) {
       adminActivityActors(search: $search) { id label }
     }`,
    { search: search || null },
    { auth: true },
  );
  return res.adminActivityActors;
}

/**
 * The dashboard-wide audit trail. Same `URLSearchParams` contract as every
 * other list; `section` / `action` / `actor` are this screen's own narrows on
 * top of the shared search + date window.
 */
export async function fetchActivityLog(
  q: URLSearchParams,
): Promise<TablePage<ActivityLogRow>> {
  const res = await gql<{
    adminActivityLog: { rows: ActivityLogRow[]; pageInfo: PageInfo };
  }>(
    `query AdminActivityLog(${LIST_VARS}, $section: String, $action: String, $actor: String) {
       adminActivityLog(${LIST_ARGS}, section: $section, action: $action, actor: $actor) {
         rows { id eventId occurredAt actorId actorLabel action section
                entityId entityLabel summary diff }
         ${PAGE_INFO}
       }
     }`,
    {
      ...baseVars(q),
      section: q.get("section") || undefined,
      action: q.get("action") || undefined,
      actor: q.get("actor") || undefined,
    },
    { auth: true },
  );
  return res.adminActivityLog;
}

export async function fetchArchive(
  q: URLSearchParams,
): Promise<TablePage<ArchiveBatchRow>> {
  const res = await gql<{
    adminArchiveList: { rows: ArchiveBatchRow[]; pageInfo: PageInfo };
  }>(
    `query AdminArchive(${LIST_VARS}, $entity: String, $restored: Boolean, $state: String) {
       adminArchiveList(${LIST_ARGS}, entity: $entity, restored: $restored, state: $state) {
         rows { id rootType rootId rootLabel totalRows actorName createdAt
                restoredAt purgedAt purgedRows
                steps { table label count } }
         ${PAGE_INFO}
       }
     }`,
    {
      ...baseVars(q),
      entity: q.get("entity") || undefined,
      restored: bool(q.get("restored")),
      // Defaulting here rather than server-side: the DEFAULT is a property of
      // this screen (show me what I can still act on), not of the API.
      state: q.get("state") || "archived",
    },
    { auth: true },
  );
  return res.adminArchiveList;
}
