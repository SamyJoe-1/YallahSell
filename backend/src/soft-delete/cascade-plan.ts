/**
 * Declarative cascade plans — what a delete actually takes down, and in what
 * order, for every archivable entity.
 *
 * Why plans rather than a generic graph walker:
 *   A walker would have to infer intent from foreign keys, and the FKs here do
 *   not carry it. `product_skus.ships_from_country_id` and
 *   `product_skus.country_id` are both FKs to `countries`, but archiving a
 *   destination country must archive its SKUs while archiving an origin country
 *   must not — the goods still exist, they just ship from somewhere else now.
 *   No amount of schema introspection distinguishes those. So each plan is
 *   written out and each step carries the reason it exists.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 * THE TWO INVARIANTS EVERY PREDICATE MUST HOLD
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * 1. ROOT-ANCHORED, never chained through intermediate state.
 *
 *    A step must describe its rows in terms of the ROOT being deleted, not in
 *    terms of rows an earlier step just archived. The tempting version of the
 *    SKU step —
 *        WHERE product_id IN (SELECT product_id FROM offers WHERE deleted_at IS NOT NULL)
 *    — reads "SKUs of archived offers", which silently includes offers archived
 *    last month by an unrelated action, and drags their SKUs into this batch.
 *    Restore would then resurrect them. Every predicate below keys off the root
 *    id, or off `deleted_batch = :batch` (this batch, explicitly), and never off
 *    a bare `deleted_at IS NOT NULL`.
 *
 * 2. `deleted_at IS NULL` on every archive predicate.
 *
 *    Only LIVE rows may be stamped. Re-stamping a row that was already archived
 *    (by an earlier batch, for its own reasons) would move it into this batch,
 *    and restoring this batch would then resurrect something nobody archived
 *    here. This single clause is what keeps batches disjoint, and disjoint
 *    batches are what make restore exact.
 *
 * Order within a plan matters only for the `requiresBatch` steps, which read the
 * effect of the steps above them. Everything else is order-independent by
 * construction — that is what invariant 1 buys.
 */

/** Which Prisma client a step runs against. */
export type DbTarget = 'catalog' | 'auth';

export interface CascadeStep {
  /** Physical table. Interpolated into SQL, so it is never user input. */
  table: string;
  /** Human label for the confirmation dialog and the restore receipt. */
  label: string;
  db: DbTarget;
  /**
   * WHERE fragment, excluding the mandatory `deleted_at IS NULL` guard which
   * the engine appends. `:root` is the root id; `:batch` is this batch's id.
   */
  where: string;
  /**
   * True when `where` references `:batch` — meaning the step reads what earlier
   * steps did and therefore must run after them. Also excluded from the
   * pre-flight preview, where no batch exists yet.
   */
  requiresBatch?: boolean;
}

export interface CascadePlan {
  /** The root's own table. */
  table: string;
  db: DbTarget;
  label: string;
  /** Column holding the display name, for `deletion_batches.root_label`. */
  labelColumn: string;
  /** Refuse to archive when this SQL predicate matches — see `blockReason`. */
  blockWhen?: string;
  blockReason?: string;
  steps: CascadeStep[];
}

/**
 * COUNTRY — the scenario this system was designed against.
 *
 * "add a country, its products and SKUs, delete the country, restore it, and
 *  everything below must come back exactly as it was."
 *
 * A country is a DESTINATION (sold into) and an ORIGIN (shipped from), and the
 * two roles cascade differently. Destination rows cannot survive: an offer into
 * a country that no longer exists is unsellable, priced in a currency with no
 * market. Origin rows CAN survive: the goods are real, they simply need another
 * lane. So `ships_from_country_id` never appears as a delete predicate here.
 */
const COUNTRY: CascadePlan = {
  table: 'countries',
  db: 'catalog',
  label: 'Country',
  labelColumn: 'name_en',
  steps: [
    {
      table: 'country_fees',
      label: 'Fee configuration',
      db: 'catalog',
      // PK is country_id — strictly one row, and meaningless without its country.
      where: 'country_id = :root',
    },
    {
      table: 'shipping_lanes',
      label: 'Shipping lanes',
      db: 'catalog',
      // BOTH directions here, unlike the SKU rules below. A lane is a ROUTE:
      // it is defined by its two endpoints, so losing either endpoint destroys
      // the lane itself rather than merely one of its attributes.
      where: '(from_country_id = :root OR to_country_id = :root)',
    },
    {
      table: 'product_country_offers',
      label: 'Country offers',
      db: 'catalog',
      // Destination only. An offer's price, currency and fees are all properties
      // of the country sold INTO; that country going away invalidates the row.
      where: 'country_id = :root',
    },
    {
      table: 'product_skus',
      label: 'SKUs',
      db: 'catalog',
      // Destination only, and stated directly against the SKU's own country_id
      // rather than by joining the offers archived one step above — invariant 1.
      where: 'country_id = :root',
    },
    {
      table: 'cities',
      label: 'Cities',
      db: 'catalog',
      where: 'country_id = :root',
    },
    {
      table: 'areas',
      label: 'Areas',
      db: 'catalog',
      // Re-derived from the country (invariant 1), not from "cities archived a
      // moment ago", so an area of a city archived last month is not swept in.
      where: 'city_id IN (SELECT id FROM cities WHERE country_id = :root)',
    },
    {
      table: 'service_requests',
      label: 'Service requests',
      db: 'catalog',
      where: 'country_id = :root',
    },
    {
      table: 'products',
      label: 'Products left with no market',
      db: 'catalog',
      // The subtle one. A product sold into six countries loses one and is
      // fine; a product sold ONLY here is now unreachable and must follow.
      //
      // Both halves are load-bearing:
      //   NOT EXISTS(live offer)  — nothing is left to sell.
      //   EXISTS(offer in :batch) — and it was THIS action that did it, not a
      //                             product that already had no offers for its
      //                             own reasons and merely happens to be empty.
      // Without the second clause, archiving any country would sweep up every
      // offerless draft product in the catalog and restoring it would publish
      // them.
      where:
        'NOT EXISTS (SELECT 1 FROM product_country_offers o ' +
        'WHERE o.product_id = products.id AND o.deleted_at IS NULL) ' +
        'AND EXISTS (SELECT 1 FROM product_country_offers o2 ' +
        'WHERE o2.product_id = products.id AND o2.deleted_batch = :batch)',
      requiresBatch: true,
    },
  ],
};

/** CITY — its areas are owned outright; clients/orders keep their own copy. */
const CITY: CascadePlan = {
  table: 'cities',
  db: 'catalog',
  label: 'City',
  labelColumn: 'name_en',
  steps: [{ table: 'areas', label: 'Areas', db: 'catalog', where: 'city_id = :root' }],
};

const AREA: CascadePlan = {
  table: 'areas',
  db: 'catalog',
  label: 'Area',
  labelColumn: 'name_en',
  steps: [],
};

/**
 * CATEGORY — taxonomy. Products carry `category_id`, so archiving a category
 * would leave live products pointing at an archived parent, and the public
 * listing groups by category.
 */
const CATEGORY: CascadePlan = {
  table: 'categories',
  db: 'catalog',
  label: 'Category',
  labelColumn: 'name_en',
  steps: [
    { table: 'products', label: 'Products', db: 'catalog', where: 'category_id = :root' },
    // Both child steps re-derive the product set from `category_id = :root`
    // rather than from "products archived a moment ago" (invariant 1). It costs
    // one extra index lookup on idx_products_category_id and buys immunity to
    // sweeping up products that were already archived for other reasons.
    {
      table: 'product_country_offers',
      label: 'Country offers',
      db: 'catalog',
      where:
        'product_id IN (SELECT id FROM products WHERE category_id = :root)',
    },
    {
      table: 'product_skus',
      label: 'SKUs',
      db: 'catalog',
      where:
        'product_id IN (SELECT id FROM products WHERE category_id = :root)',
    },
  ],
};

/**
 * PRODUCT — everything below a product is owned by it outright.
 */
const PRODUCT: CascadePlan = {
  table: 'products',
  db: 'catalog',
  label: 'Product',
  labelColumn: 'title_en',
  steps: [
    {
      table: 'product_country_offers',
      label: 'Country offers',
      db: 'catalog',
      where: 'product_id = :root',
    },
    { table: 'product_skus', label: 'SKUs', db: 'catalog', where: 'product_id = :root' },
    {
      table: 'service_requests',
      label: 'Service requests',
      db: 'catalog',
      where: 'product_id = :root',
    },
  ],
};

/**
 * OFFER — one (product × country). Its SKUs are keyed on exactly that pair.
 * Root id is the offer's surrogate id, so the SKU step resolves the pair from
 * it rather than taking two parameters.
 */
const OFFER: CascadePlan = {
  table: 'product_country_offers',
  db: 'catalog',
  label: 'Country offer',
  labelColumn: 'id',
  steps: [
    {
      table: 'product_skus',
      label: 'SKUs',
      db: 'catalog',
      where:
        '(product_id, country_id) IN (SELECT product_id, country_id ' +
        'FROM product_country_offers WHERE id = :root)',
    },
  ],
};

/**
 * SKU — the same shape as OFFER, one level deeper.
 *
 * A SKU archived on its own (from the Services/wholesale tab, not as part of a
 * country/category/product/offer cascade) has no children to stamp: `sellPrices`
 * and `integrations` are ON DELETE CASCADE in Prisma but carry no independent
 * meaning of their own — same reasoning as INTEGRATION's `integration_products` —
 * so they are left unstamped at archive time and only swept up by `fk-graph.ts`'s
 * live FK introspection at purge time. `orderItems` and `stockMoves` are ON
 * DELETE RESTRICT, so a purge attempt against a SKU that ever sold correctly
 * blocks via that same live introspection — no plan changes needed for that.
 */
const SKU: CascadePlan = {
  table: 'product_skus',
  db: 'catalog',
  label: 'SKU',
  // 073: the code lives on sku_list. Spliced into `SELECT <expr> AS label FROM
  // product_skus WHERE id = ?`, so a correlated PK lookup is the label.
  labelColumn:
    '(SELECT l.code FROM sku_list l WHERE l.id = product_skus.sku_list_id)',
  steps: [],
};

/**
 * SHIPPING LANE — deliberately childless.
 *
 * `product_skus.shipping_lane_id` is nullable and means "inherit the offer's
 * lane". Archiving a lane must NOT archive stock that travels it: the goods
 * exist and the correct response is to route them differently. The read path
 * already falls back to the offer's lane when the SKU's own is unusable, so an
 * archived lane degrades to inherited durations rather than to a missing
 * product. Cascading here would delete inventory to express a logistics change.
 */
const LANE: CascadePlan = {
  table: 'shipping_lanes',
  db: 'catalog',
  label: 'Shipping lane',
  labelColumn: 'id',
  steps: [],
};

const COLLECTION: CascadePlan = {
  table: 'collections',
  db: 'catalog',
  label: 'Collection',
  labelColumn: 'name_en',
  // collection_products is a pivot: an edge, not an entity. It has no tombstone
  // and needs none — the edge is unreachable the moment either endpoint is
  // archived, and it is still there, intact, when the collection returns.
  steps: [],
};

const BANNER: CascadePlan = {
  table: 'banners',
  db: 'catalog',
  label: 'Banner',
  labelColumn: 'alt_en',
  steps: [],
};

const SERVICE_REQUEST: CascadePlan = {
  table: 'service_requests',
  db: 'catalog',
  label: 'Service request',
  labelColumn: 'name',
  steps: [],
};

/**
 * INTEGRATION (015) — no cascade, deliberately, in BOTH directions.
 *
 * DOWNWARD: `integration_products` is not a step. Those rows are the
 * connection's product scope and they carry no independent meaning — they exist
 * only as part of it. Their FK is ON DELETE CASCADE, which fires on a PURGE and
 * never on an archive, so archiving keeps the scope intact and a restore comes
 * back with the same products attached. Stamping them would be work whose only
 * effect is to make restore able to get it wrong.
 *
 * SIDEWAYS: the platform row (`integration_shopify` and friends) is NOT a step
 * either, and this is the one that would be a real bug. One Shopify store backs
 * MANY integrations — archiving the SA drop-shipping connection must not take
 * down the AE wholesale connection that shares the store. The platform row
 * outlives any single connection to it by design.
 *
 * RESTORE can legitimately fail here, unlike most entities: `uq_int_combo` is
 * scoped to live rows, so archiving frees the (user, country, type, market)
 * combination and the merchant may re-create it. Restoring the original then
 * hits a duplicate key — which is the correct answer, not a defect. The
 * database refuses it and the error surfaces; there is no silent resurrection.
 */
const INTEGRATION: CascadePlan = {
  table: 'integrations',
  db: 'catalog',
  label: 'Integration',
  labelColumn: 'label',
  steps: [],
};

/**
 * ROLE — the "deleted a role with 100 users and the application fell down" case.
 *
 * No cascade, and that is the entire fix. `user_roles` rows are never touched,
 * so the membership list survives untouched and a restored role has its 100
 * users back because nothing ever severed them. Under the old hard DELETE the
 * FK either destroyed those rows or refused the delete outright; neither is
 * recoverable.
 *
 * System roles are blocked outright — archiving super-admin locks everyone out
 * of the dashboard that would be used to un-archive it.
 */
/**
 * LANDING PAGE (041) — no cascade, for the same reason as INTEGRATION.
 *
 * DOWNWARD: `landing_page_skus` is not a step. Those rows ARE the page's offer
 * — a price and an image index that mean nothing apart from it — and their FK
 * is ON DELETE CASCADE, which fires on a purge and never on an archive. So an
 * archived page keeps its prices and a restore comes back sellable.
 * `landing_order_keys` is likewise not a step: it is a submission ledger, not
 * content.
 *
 * SIDEWAYS: the ORDERS this page sold are emphatically not a step. They are
 * settled commerce that outlives the page it came through, exactly like an
 * order outliving the integration that delivered it; `fk_orders_landing` is ON
 * DELETE SET NULL so even a purge only forgets the attribution.
 *
 * RESTORE can legitimately fail, like INTEGRATION: archiving frees the slug
 * (`uq_lp_slug` is scoped to live rows via `deleted_key`), so if someone has
 * since published a page on that URL the restore hits a duplicate key. That is
 * the correct answer — two live pages cannot share one public address.
 */
const LANDING_PAGE: CascadePlan = {
  table: 'landing_pages',
  db: 'catalog',
  label: 'Landing page',
  labelColumn: 'title',
  steps: [],
};

const ROLE: CascadePlan = {
  table: 'roles',
  db: 'auth',
  label: 'Role',
  labelColumn: 'name',
  blockWhen: 'is_system = 1',
  blockReason:
    'System roles cannot be archived — the platform depends on them existing.',
  steps: [],
};

/**
 * PERMISSION — same reasoning as ROLE. `role_permissions` and
 * `user_permissions` keep their rows, so a restored permission returns with
 * every grant it had.
 */
const PERMISSION: CascadePlan = {
  table: 'permissions',
  db: 'auth',
  label: 'Permission',
  labelColumn: '`key`',
  steps: [],
};

/**
 * USER — the only cascade that crosses databases.
 *
 * A seller's own goods (`supply_model = 'seller_owned'`) leave with them; the
 * platform's stock does not, even where the seller held a private share of it.
 * See the service for why the two halves cannot be one transaction.
 */
const USER: CascadePlan = {
  table: 'users',
  db: 'auth',
  label: 'User',
  labelColumn: 'email',
  steps: [
    {
      table: 'products',
      label: 'Seller-owned products',
      db: 'catalog',
      where: 'owner_seller_id = :root',
    },
    {
      table: 'product_skus',
      label: 'Seller stock',
      db: 'catalog',
      // Their private SHARE rows only. Platform rows (owner_key = 0) carry the
      // stock every other dropshipper sells and must never move.
      where: 'owner_seller_id = :root',
    },
  ],
};

/**
 * ORDER — childless on purpose, same reasoning as ROLE and INTEGRATION.
 *
 * An order's children — `order_items`, `order_contacts`, `order_fees`,
 * `order_ledger`, `order_stock_moves`, `order_phase_applied` — carry no
 * tombstone columns and are only ever read THROUGH a live order (every orders
 * query already filters `deleted_at IS NULL`, and `idx_orders_queue` leads with
 * it). Stamping just the root hides the entire tree from every list, and a
 * restore that un-stamps the root brings it back exactly, because nothing
 * underneath was ever touched. Adding tombstones to `order_items` — the hottest
 * child table in the schema — to express a delete that a single root stamp
 * already expresses would be cost with no benefit.
 *
 * BLOCKED once finance is settled. `finance_settled_at` is stamped when the
 * payout ledger is finalised; the wallet balance is `SUM(amount)` over
 * `order_ledger`, so hiding a settled order would silently move a real balance.
 * Reset (which bumps `epoch` and supersedes the old ledger rows) or cancel the
 * order first. Unsettled accruals and reversals are fine to archive over — they
 * are superseded by epoch, not by row deletion.
 */
const ORDER: CascadePlan = {
  table: 'orders',
  db: 'catalog',
  label: 'Order',
  // The order ID is the only handle we surface — everywhere except the row
  // directly under the ID in the orders table. `reference` is never shown here.
  labelColumn: 'id',
  blockWhen: 'finance_settled_at IS NOT NULL',
  blockReason:
    'This order is financially settled — archiving it would hide a paid order from the wallet ledger. Reset or cancel it first.',
  steps: [],
};

export const CASCADE_PLANS = {
  order: ORDER,
  country: COUNTRY,
  city: CITY,
  area: AREA,
  category: CATEGORY,
  product: PRODUCT,
  offer: OFFER,
  sku: SKU,
  lane: LANE,
  collection: COLLECTION,
  banner: BANNER,
  serviceRequest: SERVICE_REQUEST,
  integration: INTEGRATION,
  landingPage: LANDING_PAGE,
  role: ROLE,
  permission: PERMISSION,
  user: USER,
} as const satisfies Record<string, CascadePlan>;

export type EntityKey = keyof typeof CASCADE_PLANS;

export const ENTITY_KEYS = Object.keys(CASCADE_PLANS) as EntityKey[];

export function isEntityKey(v: string): v is EntityKey {
  return Object.prototype.hasOwnProperty.call(CASCADE_PLANS, v);
}
