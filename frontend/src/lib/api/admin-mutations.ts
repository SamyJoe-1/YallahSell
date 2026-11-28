import { gql } from "../graphql";

/**
 * Admin writes.
 *
 * Every one of these is called from a dialog that is ALREADY on screen — the
 * mutation never gates the dialog opening. See components/ui/Modal.tsx.
 */

/**
 * Rates and money go up as STRINGS.
 *
 * `<input type="number">` gives a JS number, and a number is a double. Sending
 * 3.75 as a double and writing it into a DECIMAL(16,6) that the whole pricing
 * chain reads is how a rate becomes 3.7499999999999996. The field value is
 * already a string in the DOM — it just must not be parsed on the way out.
 */
export interface UpdateCountryCurrencyInput {
  id: number;
  currencyCode: string;
  currencySymbol?: string;
  exchangeRate: string;
}

/** The Exchange Rates screen's own write — currency, symbol, rate. */
export async function updateCountryCurrency(
  input: UpdateCountryCurrencyInput,
): Promise<void> {
  await gql<{ adminUpdateCountryCurrency: boolean }>(
    `mutation UpdateCountryCurrency($input: UpdateCountryCurrencyInput!) {
       adminUpdateCountryCurrency(input: $input)
     }`,
    { input },
    { auth: true },
  );
}

export interface ExchangeRateSyncResult {
  ok: boolean;
  provider?: string | null;
  updated: number;
  unchanged: number;
  notes: string[];
  message: string;
}

/** "Sync rates" — pull live rates now and apply what moved. */
export async function syncExchangeRates(): Promise<ExchangeRateSyncResult> {
  const res = await gql<{ adminSyncExchangeRates: ExchangeRateSyncResult }>(
    `mutation SyncExchangeRates {
       adminSyncExchangeRates { ok provider updated unchanged notes message }
     }`,
    {},
    { auth: true },
  );
  return res.adminSyncExchangeRates;
}

export interface UpdateCountryFeesInput {
  id: number;
  deliveryFee?: string;
  rtoFee?: string;
  callcenterFee?: string;
}

/** The Shipping Lanes screen's own write — delivery + call-center fee. */
export async function updateCountryFees(
  input: UpdateCountryFeesInput,
): Promise<void> {
  await gql<{ adminUpdateCountryFees: boolean }>(
    `mutation UpdateCountryFees($input: UpdateCountryFeesInput!) {
       adminUpdateCountryFees(input: $input)
     }`,
    { input },
    { auth: true },
  );
}

export interface ServiceRequestUpdateInput {
  id: string;
  /** `new` | `contacted` | `closed`. Omit to leave unchanged. */
  status?: string;
  /** Empty string clears the note; omit to leave it untouched. */
  note?: string;
}

/**
 * "Services Requests" — the one write that screen makes: a status transition,
 * an internal follow-up note, or both. `service-requests.manage`.
 */
export async function updateServiceRequest(
  input: ServiceRequestUpdateInput,
): Promise<void> {
  await gql<{ adminUpdateServiceRequest: boolean }>(
    `mutation UpdateServiceRequest($input: ServiceRequestUpdateInput!) {
       adminUpdateServiceRequest(input: $input)
     }`,
    { input },
    { auth: true },
  );
}

export interface UpsertLaneInput {
  fromCountryId: number;
  toCountryId: number;
  dispatchMinDays: number;
  dispatchMaxDays: number;
  deliveryMinDays: number;
  deliveryMaxDays: number;
  active: boolean;
}

export async function upsertLane(input: UpsertLaneInput): Promise<number> {
  const res = await gql<{ adminUpsertLane: number }>(
    `mutation UpsertLane($input: UpsertLaneInput!) {
       adminUpsertLane(input: $input)
     }`,
    { input },
    { auth: true },
  );
  return res.adminUpsertLane;
}

export async function deleteLane(id: number): Promise<void> {
  await gql<{ adminDeleteLane: boolean }>(
    `mutation DeleteLane($id: Int!) { adminDeleteLane(id: $id) }`,
    { id },
    { auth: true },
  );
}

export async function deleteRole(id: string): Promise<void> {
  await gql<{ adminDeleteRole: boolean }>(
    `mutation DeleteRole($id: ID!) { adminDeleteRole(id: $id) }`,
    { id },
    { auth: true },
  );
}

export async function deletePermission(id: string): Promise<void> {
  await gql<{ adminDeletePermission: boolean }>(
    `mutation DeletePermission($id: ID!) { adminDeletePermission(id: $id) }`,
    { id },
    { auth: true },
  );
}

export async function setUserRoles(input: {
  userId: string;
  roleIds: string[];
  primaryRoleId?: string;
}): Promise<void> {
  await gql<{ adminSetUserRoles: boolean }>(
    `mutation SetUserRoles($input: SetUserRolesInput!) {
       adminSetUserRoles(input: $input)
     }`,
    { input },
    { auth: true },
  );
}

// ── Create / edit, one call per section ──────────────────────────────────────
//
// All of them take the SAME shape: an input object whose `id` is absent for a
// create and present for an edit, returning the id. One function per section
// rather than one generic `save(entity, input)` because the input SHAPES differ
// and a generic call would erase the type that catches a missing required field
// at compile time instead of at the API.

/**
 * IDENTITY ONLY: name in three locales, ISO code, artwork, ordering.
 *
 * Currency/exchange and fees are NOT here — they write through
 * `updateCountryCurrency`/`updateCountryFees` on their own screens. See the
 * server-side `CountryInput` docblock for why.
 */
export interface TraderInput {
  id?: number;
  name: string;
  code: string;
  active: boolean;
}

export async function saveTrader(input: TraderInput): Promise<number> {
  const res = await gql<{ adminSaveTrader: number }>(
    `mutation SaveTrader($input: TraderInput!) { adminSaveTrader(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.adminSaveTrader;
}

export interface CountryInput {
  id?: number;
  nameAr: string;
  nameEn: string;
  nameRu: string;
  code: string;
  flagSvg: string;
  image?: string;
  active: boolean;
  sortOrder: number;
}

export async function saveCountry(input: CountryInput): Promise<number> {
  const mutation = input.id ? 'adminEditCountry' : 'adminCreateCountry';
  const res = await gql<Record<string, number>>(
    `mutation SaveCountry($input: CountryInput!) { ${mutation}(input: $input) }`,
    { input },
    { auth: true },
  );
  return res[mutation];
}

export interface CityInput {
  id?: string;
  countryId: number;
  nameEn: string;
  nameAr: string;
  active: boolean;
  sortOrder: number;
}

export async function saveCity(input: CityInput): Promise<string> {
  const mutation = input.id ? 'adminEditCity' : 'adminCreateCity';
  const res = await gql<Record<string, string>>(
    `mutation SaveCity($input: CityInput!) { ${mutation}(input: $input) }`,
    { input },
    { auth: true },
  );
  return res[mutation];
}

export interface AreaInput {
  id?: string;
  cityId: string;
  nameEn: string;
  nameAr: string;
  active: boolean;
  sortOrder: number;
}

export async function saveArea(input: AreaInput): Promise<string> {
  const mutation = input.id ? 'adminEditArea' : 'adminCreateArea';
  const res = await gql<Record<string, string>>(
    `mutation SaveArea($input: AreaInput!) { ${mutation}(input: $input) }`,
    { input },
    { auth: true },
  );
  return res[mutation];
}

export interface CategoryInput {
  id?: number;
  nameAr: string;
  nameEn: string;
  nameRu: string;
  slug?: string;
  descriptionAr?: string;
  descriptionEn?: string;
  descriptionRu?: string;
  image?: string;
  icon?: string;
  active: boolean;
  sortOrder: number;
}

export async function saveCategory(input: CategoryInput): Promise<number> {
  const res = await gql<{ adminSaveCategory: number }>(
    `mutation SaveCategory($input: CategoryInput!) { adminSaveCategory(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.adminSaveCategory;
}

export interface CollectionInput {
  id?: number;
  nameAr: string;
  nameEn: string;
  nameRu: string;
  slug?: string;
  image?: string;
  active: boolean;
  sortOrder: number;
}

export async function saveCollection(input: CollectionInput): Promise<number> {
  const res = await gql<{ adminSaveCollection: number }>(
    `mutation SaveCollection($input: CollectionInput!) { adminSaveCollection(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.adminSaveCollection;
}

export interface BannerInput {
  id?: number;
  altAr?: string;
  altEn?: string;
  altRu?: string;
  imageAr?: string;
  imageEn?: string;
  imageRu?: string;
  imageMobileAr?: string;
  imageMobileEn?: string;
  imageMobileRu?: string;
  href?: string;
  isExternal: boolean;
  active: boolean;
  sortOrder: number;
  startsAt?: string;
  endsAt?: string;
}

export async function saveBanner(input: BannerInput): Promise<number> {
  const res = await gql<{ adminSaveBanner: number }>(
    `mutation SaveBanner($input: BannerInput!) { adminSaveBanner(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.adminSaveBanner;
}

export interface LaneInput {
  id?: number;
  fromCountryId: number;
  toCountryId: number;
  dispatchMinDays: number;
  dispatchMaxDays: number;
  deliveryMinDays: number;
  deliveryMaxDays: number;
  active: boolean;
}

export async function saveLane(input: LaneInput): Promise<number> {
  const res = await gql<{ adminSaveLane: number }>(
    `mutation SaveLane($input: LaneInput!) { adminSaveLane(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.adminSaveLane;
}

export interface RoleInput {
  id?: string;
  name: string;
  key: string;
  scope: string;
  description?: string;
  permissionIds?: string[];
}

export async function saveRole(input: RoleInput): Promise<string> {
  const res = await gql<{ adminSaveRole: string }>(
    `mutation SaveRole($input: RoleInput!) { adminSaveRole(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.adminSaveRole;
}

export interface PermissionInput {
  id?: string;
  key: string;
  group: string;
  description?: string;
}

export async function savePermission(input: PermissionInput): Promise<string> {
  const res = await gql<{ adminSavePermission: string }>(
    `mutation SavePermission($input: PermissionInput!) { adminSavePermission(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.adminSavePermission;
}

export interface UserInput {
  id?: string;
  firstName: string;
  lastName: string;
  email: string;
  /** Raw local part when `phoneDialCode` is sent; the server normalizes. */
  phone?: string;
  phoneDialCode?: string;
  countryCode?: string;
  status: string;
  twoFactorEmail: boolean;
  primaryRoleId?: string;
  roleIds?: string[];
}

export async function saveUser(input: UserInput): Promise<string> {
  const res = await gql<{ adminSaveUser: string }>(
    `mutation SaveUser($input: UserInput!) { adminSaveUser(input: $input) }`,
    { input },
    { auth: true },
  );
  return res.adminSaveUser;
}

/** Admin sets any user's password directly — no old password required. */
export async function adminSetUserPassword(
  userId: string,
  newPassword: string,
): Promise<void> {
  await gql<{ adminSetUserPassword: boolean }>(
    `mutation AdminSetUserPassword($input: AdminSetPasswordInput!) {
       adminSetUserPassword(input: $input)
     }`,
    { input: { userId, newPassword } },
    { auth: true },
  );
}

/**
 * FULL REPLACEMENT of a user's permission overrides — the caller sends the
 * complete desired set (like `roleIds` on `UserInput`), not an add/remove
 * pair. The server diffs it against what exists.
 */
export async function setUserPermissionOverrides(
  userId: string,
  permissionIds: string[],
): Promise<boolean> {
  const res = await gql<{ adminSetUserPermissionOverrides: boolean }>(
    `mutation SetUserPermissionOverrides($userId: ID!, $permissionIds: [ID!]!) {
       adminSetUserPermissionOverrides(userId: $userId, permissionIds: $permissionIds)
     }`,
    { userId, permissionIds },
    { auth: true },
  );
  return res.adminSetUserPermissionOverrides;
}

/**
 * The account kill-switch. `active: false` signs the user out everywhere and
 * blocks their next login; `true` restores sign-in (sessions are NOT brought
 * back — they log in fresh). Server-guarded: you cannot disable yourself or an
 * account whose role outranks yours (the UI hides the button in those cases).
 */
export async function setUserActive(
  userId: string,
  active: boolean,
): Promise<boolean> {
  const res = await gql<{ adminSetUserActive: boolean }>(
    `mutation SetUserActive($userId: ID!, $active: Boolean!) {
       adminSetUserActive(userId: $userId, active: $active)
     }`,
    { userId, active },
    { auth: true },
  );
  return res.adminSetUserActive;
}

/**
 * Bulk "Assign / Unassign account manager" from the Users list. `managerId`
 * null clears it on every selected user. Returns how many rows actually
 * changed — non-merchant selections are skipped server-side. Guarded by
 * `users.assignManager`.
 */
export async function assignAccountManager(
  userIds: string[],
  managerId: string | null,
): Promise<number> {
  const res = await gql<{ adminAssignAccountManager: number }>(
    `mutation AssignAccountManager($input: AssignAccountManagerInput!) {
       adminAssignAccountManager(input: $input)
     }`,
    { input: { userIds, managerId } },
    { auth: true },
  );
  return res.adminAssignAccountManager;
}

/**
 * "Access Link" — mint a 5-minute, single-use URL that signs its holder
 * straight into `userId`'s account. Returns the full URL; the caller copies it
 * to the clipboard. Server-guarded by `users.accessLink` (super-admin +
 * developer only) — the row action is hidden for everyone else.
 */
export async function mintAccessLink(userId: string): Promise<string> {
  const res = await gql<{ adminMintAccessLink: string }>(
    `mutation MintAccessLink($userId: ID!) {
       adminMintAccessLink(userId: $userId)
     }`,
    { userId },
    { auth: true },
  );
  return res.adminMintAccessLink;
}

// ── Archive / restore ────────────────────────────────────────────────────────
//
// "Delete" means ARCHIVE everywhere in this application. Nothing is ever
// hard-deleted, so there is one pair of calls for every section rather than a
// `deleteX` per entity.

export interface DeletePreview {
  entity: string;
  id: string;
  label?: string | null;
  steps: Array<{ table: string; label: string; count: number }>;
  total: number;
  /** Non-null = this record may not be archived, and why. */
  blocked?: string | null;
}

/**
 * What WOULD be archived. Called when the confirm dialog opens, so the user
 * sees "40 products, 300 SKUs" before agreeing rather than discovering it in
 * the Archive screen afterwards.
 */
export async function archivePreview(
  entity: string,
  id: string,
): Promise<DeletePreview> {
  const res = await gql<{ adminArchivePreview: DeletePreview }>(
    `query ArchivePreview($input: ArchiveInput!) {
       adminArchivePreview(input: $input) {
         entity id label total blocked
         steps { table label count }
       }
     }`,
    { input: { entity, id } },
    { auth: true },
  );
  return res.adminArchivePreview;
}

export interface ArchiveResult {
  batchId: string;
  total: number;
  drift: string[];
}

export async function archiveEntity(
  entity: string,
  id: string,
): Promise<ArchiveResult> {
  const res = await gql<{ adminArchive: ArchiveResult }>(
    `mutation Archive($input: ArchiveInput!) {
       adminArchive(input: $input) { batchId total drift }
     }`,
    { input: { entity, id } },
    { auth: true },
  );
  return res.adminArchive;
}

/**
 * Bulk archive — one entity, many ids. The server archives each selected root
 * as ITS OWN batch (`SoftDeleteService.archiveMany`), so the Archive screen
 * lists them separately and each can be restored or force-deleted on its own,
 * or several at once via the Archive screen's own bulk bar. A blocked row fails
 * the whole call up front, named — nothing is archived until all pass.
 */
export async function archiveManyEntities(
  entity: string,
  ids: string[],
): Promise<ArchiveResult> {
  const res = await gql<{ adminArchiveMany: ArchiveResult }>(
    `mutation ArchiveMany($input: ArchiveManyInput!) {
       adminArchiveMany(input: $input) { batchId total drift }
     }`,
    { input: { entity, ids } },
    { auth: true },
  );
  return res.adminArchiveMany;
}

export async function restoreBatch(batchId: string): Promise<ArchiveResult> {
  const res = await gql<{ adminRestore: ArchiveResult }>(
    `mutation Restore($batchId: String!) {
       adminRestore(batchId: $batchId) { batchId total drift }
     }`,
    { batchId },
    { auth: true },
  );
  return res.adminRestore;
}

/**
 * One batch's outcome inside a bulk restore / bulk purge. The batches are
 * unrelated, so each stands or falls alone — `ok:false` carries the refusal
 * (`error`) while the rest still succeed.
 */
export interface BulkArchiveOpResult {
  batchId: string;
  ok: boolean;
  total: number;
  drift: string[];
  error?: string | null;
}

export interface BulkArchiveOpSummary {
  results: BulkArchiveOpResult[];
  ok: number;
  failed: number;
  totalRows: number;
}

const BULK_OP_FIELDS = `results { batchId ok total drift error } ok failed totalRows`;

/**
 * Bulk restore — the Archive screen's "Restore selected". Server loops
 * `adminRestore` per batch (NOT one transaction — the batches are unrelated),
 * so a blocked one comes back in `results` and the rest are restored.
 */
export async function restoreBatches(
  batchIds: string[],
): Promise<BulkArchiveOpSummary> {
  const res = await gql<{ adminRestoreMany: BulkArchiveOpSummary }>(
    `mutation RestoreMany($batchIds: [String!]!) {
       adminRestoreMany(batchIds: $batchIds) { ${BULK_OP_FIELDS} }
     }`,
    { batchIds },
    { auth: true },
  );
  return res.adminRestoreMany;
}

// ── Force delete ─────────────────────────────────────────────────────────────

export interface PurgePreview {
  batchId: string;
  rootLabel?: string | null;
  rootType: string;
  /** The batch's own rows, counted now — not read off the archive receipt. */
  steps: Array<{ table: string; label: string; count: number }>;
  total: number;
  /**
   * Rows the DATABASE destroys on its own through ON DELETE CASCADE. Nothing
   * stamped them, so this is the only place they are ever counted — and the
   * dialog shows them, because "delete 8 rows" that deletes 40 is not consent.
   */
  collateral: Array<{ table: string; label: string; count: number }>;
  /** Non-empty ⇒ the server will refuse, with the reason. */
  blockers: Array<{ message: string; table: string; column: string; count: number }>;
}

export async function purgePreview(batchId: string): Promise<PurgePreview> {
  const res = await gql<{ adminPurgePreview: PurgePreview }>(
    `query PurgePreview($batchId: String!) {
       adminPurgePreview(batchId: $batchId) {
         batchId rootLabel rootType total
         steps { table label count }
         collateral { table label count }
         blockers { message table column count }
       }
     }`,
    { batchId },
    { auth: true },
  );
  return res.adminPurgePreview;
}

export async function purgeBatch(batchId: string): Promise<ArchiveResult> {
  const res = await gql<{ adminPurge: ArchiveResult }>(
    `mutation Purge($batchId: String!) {
       adminPurge(batchId: $batchId) { batchId total drift }
     }`,
    { batchId },
    { auth: true },
  );
  return res.adminPurge;
}

/**
 * Bulk force-delete. Server loops `adminPurge`; a batch the database refuses
 * (RESTRICT — e.g. an order line still points at the SKU) lands as `ok:false`
 * with the reason and never aborts the others.
 */
export async function purgeBatches(
  batchIds: string[],
): Promise<BulkArchiveOpSummary> {
  const res = await gql<{ adminPurgeMany: BulkArchiveOpSummary }>(
    `mutation PurgeMany($batchIds: [String!]!) {
       adminPurgeMany(batchIds: $batchIds) { ${BULK_OP_FIELDS} }
     }`,
    { batchIds },
    { auth: true },
  );
  return res.adminPurgeMany;
}

// ── Products list: bulk actions + duplicate-title check ──────────────────────

export interface BulkProductsResult {
  done: number;
  skipped: Array<{ id: number; title: string; reason: string }>;
}

/** Bulk delete (archive). Approved/live/hidden products come back in `skipped`. */
export async function bulkDeleteProducts(ids: number[]): Promise<BulkProductsResult> {
  const res = await gql<{ adminBulkDeleteProducts: BulkProductsResult }>(
    `mutation BulkDeleteProducts($input: ProductIdsInput!) {
       adminBulkDeleteProducts(input: $input) { done skipped { id title reason } }
     }`,
    { input: { ids } },
    { auth: true },
  );
  return res.adminBulkDeleteProducts;
}

/** Bulk move to Moderator Approval or Accepted (Live), per the caller's gates. */
export async function bulkMoveProducts(
  ids: number[],
  to: "moderator_approval" | "accepted_admin",
): Promise<BulkProductsResult> {
  const res = await gql<{ adminBulkMoveProducts: BulkProductsResult }>(
    `mutation BulkMoveProducts($input: BulkMoveProductsInput!) {
       adminBulkMoveProducts(input: $input) { done skipped { id title reason } }
     }`,
    { input: { ids, to } },
    { auth: true },
  );
  return res.adminBulkMoveProducts;
}

export interface ProductDuplicate {
  id: number;
  title: string;
  status: string;
  thumbnail?: string | null;
}

/** Fuzzy "already in the catalog?" lookup used before submit / publish. */
export async function fetchProductDuplicates(
  title: string,
  excludeId?: number,
): Promise<ProductDuplicate[]> {
  const res = await gql<{ adminProductDuplicates: ProductDuplicate[] }>(
    `query ProductDuplicates($input: ProductDuplicatesInput!) {
       adminProductDuplicates(input: $input) { id title status thumbnail }
     }`,
    { input: { title, excludeId } },
    { auth: true },
  );
  return res.adminProductDuplicates;
}

// ── Merchant "My Products" ───────────────────────────────────────────────────

export interface MarketplacePick {
  /** The exact card data the public catalog renders. */
  card: {
    id: string;
    slug: string;
    title: string;
    thumbnail?: string | null;
    badge?: string | null;
    price?: { amount: string; currencyCode: string; currencySymbol?: string | null } | null;
  };
  /** Already in this merchant's My Products. */
  saved: boolean;
}

export interface MarketplacePickFilters {
  categories: Array<{ slug: string; name: string }>;
  countries: Array<{ code: string; name: string; flagSvg?: string | null }>;
}

/** Category / country options for the picker's two selects. */
export async function fetchPickerFilters(locale: string): Promise<MarketplacePickFilters> {
  const res = await gql<{ merchantPickerFilters: MarketplacePickFilters }>(
    `query PickerFilters($locale: Locale!) {
       merchantPickerFilters(locale: $locale) {
         categories { slug name } countries { code name flagSvg }
       }
     }`,
    { locale },
    { auth: true },
  );
  return res.merchantPickerFilters;
}

/**
 * Dropshipping products a merchant may pick (live + shown), paged. `search`
 * matches name, SKU code or product ID.
 */
export async function fetchMarketplacePicks(opts: {
  search: string;
  category: string;
  country: string;
  locale: string;
  page: number;
  perPage?: number;
  /** Agency only: the merchant whose "saved" flags to show. */
  merchantId?: string;
}): Promise<{ rows: MarketplacePick[]; total: number }> {
  const res = await gql<{
    merchantMarketplaceProducts: { rows: MarketplacePick[]; total: number };
  }>(
    `query MarketplacePicks($input: MarketplacePickArgs!) {
       merchantMarketplaceProducts(input: $input) {
         total
         rows { saved card { id slug title thumbnail badge
                             price { amount currencyCode currencySymbol } } }
       }
     }`,
    {
      input: {
        search: opts.search || undefined,
        category: opts.category || undefined,
        country: opts.country || undefined,
        locale: opts.locale,
        merchantId: opts.merchantId || undefined,
        page: opts.page,
        perPage: opts.perPage ?? 24,
      },
    },
    { auth: true },
  );
  return res.merchantMarketplaceProducts;
}

/** Add the picked Dropshipping products to My Products. Returns how many were added. */
export async function saveMyProducts(ids: number[], merchantId?: string): Promise<number> {
  const res = await gql<{ merchantSaveProducts: number }>(
    `mutation SaveMyProducts($input: SaveMyProductsInput!) {
       merchantSaveProducts(input: $input)
     }`,
    { input: { ids, merchantId: merchantId || undefined } },
    { auth: true },
  );
  return res.merchantSaveProducts;
}

/** Remove a picked product from My Products, or delete a service product he created. */
export async function deleteMyProduct(productId: number, merchantId?: string): Promise<void> {
  await gql<{ merchantDeleteMyProduct: boolean }>(
    `mutation DeleteMyProduct($productId: Int!, $merchantId: String) {
       merchantDeleteMyProduct(productId: $productId, merchantId: $merchantId)
     }`,
    { productId, merchantId: merchantId || null },
    { auth: true },
  );
}

/** 122 — an account's free-of-fees grant (Users → Edit → Access). */
export interface FeeWaiver {
  enabled: boolean;
  freeLeft: number;
  granted: number;
}

export async function fetchUserFeeWaiver(userId: string): Promise<FeeWaiver> {
  const res = await gql<{ adminUserFeeWaiver: FeeWaiver }>(
    `query AdminUserFeeWaiver($userId: ID!) {
       adminUserFeeWaiver(userId: $userId) { enabled freeLeft granted }
     }`,
    { userId },
    { auth: true },
  );
  return res.adminUserFeeWaiver;
}

/** `limit` is the TOTAL free orders for the account; already-used orders stay used. */
export async function setUserFeeWaiver(
  userId: string,
  enabled: boolean,
  limit: number,
): Promise<FeeWaiver> {
  const res = await gql<{ adminSetUserFeeWaiver: FeeWaiver }>(
    `mutation SetUserFeeWaiver($userId: ID!, $enabled: Boolean!, $limit: Int!) {
       adminSetUserFeeWaiver(userId: $userId, enabled: $enabled, limit: $limit) {
         enabled freeLeft granted
       }
     }`,
    { userId, enabled, limit },
    { auth: true },
  );
  return res.adminSetUserFeeWaiver;
}
