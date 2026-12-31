import { Injectable, Logger } from '@nestjs/common';
import sanitizeHtml from 'sanitize-html';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { NotificationsService } from '../notifications/notifications.service';
import { SignalsService } from '../signals/signals.service';
import { StockBandService } from '../notifications/stock-band.service';
import { AuthzService } from '../authz/authz.service';
import { PerishableService } from '../perishable/perishable.service';
import { merchantRef } from '../common/merchant-ref';
import { searchWhere } from '../common/search-query';
import type { Prisma as AuthPrisma } from '@prisma/client';
import {
  dropOrphans,
  lockForAllocation,
  moveTotals,
  refreshFlags,
  resolveOrCreate,
} from '../sku-list/sku-list.store';
import { dropPickedSkusOfProduct } from '../integrations/picked-skus';
import { AllocationError, planAllocation } from '../sku-list/sku-list.math';
import {
  SkuListAllocateInput,
  SkuListEntryModel,
  SkuListOwnerModel,
  SkuListSetTotalInput,
  SkuRowCodeInput,
  SkuRowStockInput,
} from '../sku-list/sku-list.models';
import { AppException } from '../common/errors/app.exception';
import { LABELS, type ProductStatus } from '../catalog/product-status';
import type {
  ProductContentInput,
  ProductInput,
  ProductMarketOfferInput,
  ProductMarketsInput,
  ProductOfferInput,
  ProductSkuInput,
  SkuStockInput,
} from './admin.args';
import type {
  AdminProductFormDataModel,
  AdminProductFormModel,
  AdminProductHeaderModel,
  AdminProductOfferModel,
  AdminProductStockMovementsModel,
  AdminSkuStockDetailModel,
  AdminStockMovementModel,
  AdminStockSkuModel,
} from './admin.models';

/**
 * Server-side stored-XSS boundary for the three rich-text description fields.
 * The client's `RichTextField` sends real HTML (bold/italic/lists/links from
 * `document.execCommand`) — this is the ONLY place that HTML is trusted before
 * it lands in `data` and is later rendered, unescaped, on the public product
 * page. A narrow allow-list, not a blocklist: everything not explicitly named
 * here (including `class`, `style`, every `on*` handler, `<script>`, `<img>`,
 * `<iframe>`) is stripped, never merely neutered.
 */
const DESCRIPTION_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'b',
    'i',
    'u',
    'strong',
    'em',
    'ul',
    'ol',
    'li',
    'br',
    'p',
    'a',
    // Headings, sup/sub and `span` back the rest of the editor's toolbar.
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'sup',
    'sub',
    'span',
  ],
  allowedAttributes: { a: ['href'], span: ['style'] },
  // `styleWithCSS` makes the colour buttons emit `<span style="color:…">`, so
  // `style` has to survive on `span` — but ONLY these two properties, and only
  // as a colour literal. Anything else (`position`, `url(...)`, `expression`)
  // is dropped: an unrestricted `style` is a defacement primitive, not styling.
  allowedStyles: {
    span: {
      color: [/^#[0-9a-f]{3,8}$/i, /^rgba?\((?:[\d.\s]+,){2}[\d.\s]+\)$/i],
      'background-color': [
        /^#[0-9a-f]{3,8}$/i,
        /^rgba?\((?:[\d.\s]+,){2}[\d.\s]+\)$/i,
      ],
    },
  },
  // Belt and braces beyond the allow-list above: an `href` surviving the tag
  // filter could still be `javascript:...` — only http(s)/relative are kept.
  allowedSchemes: ['http', 'https'],
  allowProtocolRelative: false,
};

/** Exported for the sanitize-boundary unit test — not used outside this module. */
export function sanitizeDescription(raw: string): string {
  return sanitizeHtml(raw, DESCRIPTION_SANITIZE_OPTIONS);
}

/**
 * The product form's read and write — the one save in this dashboard that spans
 * three tables (products, product_country_offers, product_skus).
 *
 * Four things this file refuses to do, each of which is a real failure mode:
 *
 *  1. SAVE IN PIECES. The whole tree lands in ONE transaction. A product whose
 *     offers committed and whose SKUs did not is a listing with a price and
 *     nothing to sell; a client making three calls produces exactly that the
 *     first time the second one times out.
 *
 *  2. TOUCH `status`. Visibility moves only through ProductStatusService, which
 *     enforces the gate rules and the per-transition permission. A form that
 *     could write `status` would be a way to publish a product without passing
 *     the approvals — the workflow's whole point.
 *
 *  3. TOUCH A SELLER'S SKUs. Only platform rows (`ownerKey = 0`) are editable
 *     here. A seller's private share is his record of goods physically held;
 *     an admin editing this product must not be able to reprice or zero it.
 *
 *  4. DELETE ANYTHING. A market or a combination removed from the form is
 *     DEACTIVATED, never dropped: the SKU carries stock and order history, and
 *     "I removed the row from the grid" must not mean "the units stopped having
 *     existed". Real removal is Archive, which is batched and reversible.
 *
 * Cache policy — key: none (this is a write path plus an admin-only read that
 * must show DB truth, never a cached copy of the thing being edited); the
 * LOOKUP lists are cached under `admin:v{admincount}:productform:lookups`
 * (TTL 30d, invalidated by the `admincount` version bump every catalog write
 * already performs alongside its `catalog` bump).
 * The save invalidates `catalog`, `admincount` and `export`, in the same flow.
 */
/**
 * A blank money field means "no price", never an amount. The nested offer / SKU
 * inputs carry no `@ValidateNested`, so their per-field rules never run and a
 * form that sends `""` reached Prisma as an empty string, which a DECIMAL
 * column cannot parse — the save died with INTERNAL and the product was lost.
 */
const decimalOrNull = (
  v: string | null | undefined,
  label: string,
): string | null => {
  const s = v?.trim();
  if (!s) return null;
  // Same rule the input class declares but, being nested, never enforced. A
  // malformed amount used to die in Prisma as INTERNAL ("Something went
  // wrong"); the user now gets the field name and the format instead.
  if (!/^\d+(\.\d{1,2})?$/.test(s)) {
    throw AppException.validation(`${label} must be an amount like 12.50.`);
  }
  return s;
};

@Injectable()
export class AdminProductService {
  private readonly logger = new Logger(AdminProductService.name);
  /**
   * 30d. Reference tier — the product form's pickers (categories, countries,
   * collections, badges). Keyed under the `catalog` version, which every
   * admin write bumps, so an added category shows up in the picker on the
   * next request rather than up to 10 minutes later.
   */
  private static readonly LOOKUP_TTL = 2_592_000;
  /**
   * 24h. The header is re-read on every tab change inside the product editor,
   * which is exactly why it must NOT expire in a minute — the third tab you
   * open should not cost a query. It is keyed under the `catalog` version and
   * every product write bumps that, so editing the title updates the heading
   * on the next request; the TTL never decides freshness here.
   */
  private static readonly HEADER_TTL = 86_400;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    /** Auth database — merchants live in `users`, SKUs in the catalog. */
    private readonly prisma: PrismaService,
    private readonly storefront: StorefrontPublisherService,
    private readonly notifications: NotificationsService,
    private readonly signals: SignalsService,
    private readonly stockBands: StockBandService,
    private readonly authz: AuthzService,
    private readonly perishable: PerishableService,
  ) {}

  // ── Read ───────────────────────────────────────────────────────────────────

  /**
   * Does this caller see merchant usernames? `users.viewPii`, resolved ONCE per
   * request (a cached Redis GET) and threaded down so a merchant column reads
   * `#12 johndoe` for a PII holder and `#12` for everyone else. A null viewer
   * (an internal call with no request context) never gets the username.
   */
  private canSeeMerchantName(viewerId: bigint | null | undefined): Promise<boolean> {
    return viewerId == null
      ? Promise.resolve(false)
      : this.authz.hasAll(viewerId, ['users.viewPii']);
  }

  /**
   * A merchant's view of a product's stock is his OWN SKUs only — never the
   * platform's drop-shipping pool and never another merchant's units. Staff
   * pass `null` and see every SKU. Same definition as the stock report's
   * `skuScopeWhere`: he is the SKU's merchant or its owner-seller.
   */
  private static ownSkuScope(
    scopeMerchantId: bigint | null | undefined,
  ): { OR: Array<{ merchantId: bigint } | { ownerSellerId: bigint }> } | Record<string, never> {
    return scopeMerchantId == null
      ? {}
      : {
          OR: [
            { merchantId: scopeMerchantId },
            { ownerSellerId: scopeMerchantId },
          ],
        };
  }

  /**
   * Everything the form needs, in one response: the product (when editing) and
   * the three lookup lists.
   *
   * The lists are cached and the PRODUCT is not, deliberately. A stale category
   * name in a dropdown is cosmetic; a stale price in the field you are about to
   * re-save is a silent write of an old value.
   */
  async form(
    productId?: number,
    viewerId?: bigint | null,
  ): Promise<AdminProductFormDataModel> {
    const canViewPii = await this.canSeeMerchantName(viewerId);
    const [lookups, product] = await Promise.all([
      this.lookups(canViewPii),
      productId
        ? this.readProduct(productId, canViewPii)
        : Promise.resolve(undefined),
    ]);
    return { ...lookups, product };
  }

  /**
   * Server-searched merchant typeahead for the Services "Add a SKU" picker —
   * the whole `merchant` population is reachable by typing, never preloaded.
   * Digits → id; words → name/username (+ email/phone for `users.viewPii`).
   *
   * Cache: `admin:v<admincount>:prodmerch:<pii>:<q>:<take>`, 6h (combinatorial
   * tier — one key per query string); a user/role write bumps `admincount`.
   */
  async searchMerchants(
    search: string | null | undefined,
    limit: number | null | undefined,
    viewerId: bigint | null | undefined,
  ): Promise<Array<{ id: string; label: string; username?: string }>> {
    const canViewPii = await this.canSeeMerchantName(viewerId);
    const q = (search ?? '').trim().slice(0, 80);
    const take = Math.min(Math.max(limit ?? 20, 1), 50);
    const v = await this.cache.version('admincount');
    return this.cache.getOrLoad(
      `admin:v${v}:prodmerch:${canViewPii ? 'pii' : 'nopii'}:${q.toLowerCase()}:${take}`,
      21_600,
      async () => {
        const found = searchWhere<AuthPrisma.UserWhereInput>(
          q,
          (tok) => [
            { firstName: { contains: tok } },
            { lastName: { contains: tok } },
            { username: { contains: tok } },
            ...(canViewPii
              ? [{ email: { contains: tok } }, { phone: { contains: tok } }]
              : []),
          ],
          (id) => ({ id }),
        );
        const rows = await this.prisma.user.findMany({
          where: {
            deletedAt: null,
            status: 'active',
            roles: { some: { role: { key: { in: ['merchant', 'agency'] } } } },
            ...(found ?? {}),
          },
          select: { id: true, username: true },
          orderBy: [{ firstName: 'asc' }, { username: 'asc' }],
          take,
        });
        return rows.map((m) => ({
          id: String(m.id),
          label: merchantRef(m.id, m.username, canViewPii),
          username: m.username,
        }));
      },
    );
  }

  private async lookups(
    canViewPii: boolean,
  ): Promise<Omit<AdminProductFormDataModel, 'product'>> {
    // `admincount`, NOT `catalog`, even though the data is catalog data.
    //
    // The key carries the `admin:` PREFIX, and the cache registry's orphan
    // sweep reclaims a stranded generation by matching prefix against the
    // namespace it was bumped under. A key named `admin:*` whose version came
    // from `catalog` belongs to neither sweep: the catalog sweep looks for
    // `catalog:*` and skips it, and the admin sweep sees a version number that
    // is not the live `admincount` one. It leaked until TTL — invisible at the
    // old 10-minute TTL, a real orphan pile at 30 days.
    //
    // Every write that bumps `catalog` bumps `admincount` in the same call, so
    // the invalidation behaviour is unchanged; only the reclaim now works.
    const v = await this.cache.version('admincount');
    return this.cache.getOrLoad(
      // `users.viewPii` is in the key: the merchant picker's `label` carries a
      // username for a PII holder and not for anyone else, so the two viewers
      // must never share a cached generation (same contract as `users.list`).
      `admin:v${v}:productform:lookups:${canViewPii ? 'pii' : 'nopii'}`,
      AdminProductService.LOOKUP_TTL,
      async () => {
        const [categories, countries, lanes, merchants, tradersAll] = await Promise.all([
          this.db.category.findMany({
            where: { deletedAt: null },
            select: { id: true, nameEn: true },
            orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
          }),
          this.db.country.findMany({
            where: { deletedAt: null, active: true },
            select: {
              id: true,
              code: true,
              nameEn: true,
              currencyCode: true,
              currencySymbol: true,
            },
            orderBy: [{ sortOrder: 'asc' }, { nameEn: 'asc' }],
          }),
          this.db.shippingLane.findMany({
            where: { deletedAt: null, active: true },
            select: {
              id: true,
              fromCountryId: true,
              toCountryId: true,
              fromCountry: { select: { code: true } },
              toCountry: { select: { code: true } },
            },
          }),
          /*
            WHO MAY OWN WHOLESALE STOCK: active users holding the `merchant`
            role, by KEY rather than by id — keys survive a re-seed, ids do not.

            Matched through `user_roles` (the many side) and not `users.role_id`:
            the primary role is one of possibly several, and a user whose
            primary role is "Operations" while also carrying "Merchant" is still
            a merchant. `roles.some` compiles to an EXISTS over the indexed
            join, so this stays one indexed lookup however many roles exist.

            Cached with the rest of the lookups (TTL above), so the picker costs
            nothing per product page.
          */
          this.prisma.user.findMany({
            where: {
              deletedAt: null,
              status: 'active',
              roles: { some: { role: { key: { in: ['merchant', 'agency'] } } } },
            },
            select: { id: true, username: true },
            orderBy: [{ firstName: 'asc' }, { username: 'asc' }],
            // Bounded: this is only the preloaded head + label lookup. The
            // Services "Add a SKU" picker does NOT depend on it — it
            // searches the whole table through `searchMerchants`.
            take: 500,
          }),
          // Active traders for the SKU picker. Fetched alongside the other
          // reference data so no extra round trip is needed when the product
          // form opens on a product that has traders assigned.
          this.db.trader.findMany({
            where: { deletedAt: null, active: true },
            select: { id: true, name: true, code: true },
            orderBy: { name: 'asc' },
          }),
        ]);

        return {
          categories: categories.map((c) => ({ id: c.id, label: c.nameEn })),
          countries: countries.map((c) => ({
            id: c.id,
            code: c.code,
            name: c.nameEn,
            currencyCode: c.currencyCode,
            currencySymbol: c.currencySymbol ?? undefined,
          })),
          lanes: lanes.map((l) => ({
            id: l.id,
            fromCountryId: l.fromCountryId,
            toCountryId: l.toCountryId,
            label: `${l.fromCountry.code} → ${l.toCountry.code}`,
          })),
          merchants: merchants.map((m) => ({
            id: String(m.id),
            label: merchantRef(m.id, m.username, canViewPii),
            username: m.username,
          })),
          traders: tradersAll.map((t) => ({ id: t.id, name: t.name, code: t.code })),
        };
      },
    );
  }

  private async readProduct(
    id: number,
    canViewPii: boolean,
  ): Promise<AdminProductFormModel> {
    const row = await this.db.product.findFirst({
      where: { id, deletedAt: null },
      include: {
        offers: {
          where: { deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
          include: {
            country: { select: { code: true, currencyCode: true } },
            // Bounded by construction: ~40 SKUs per (product, country). The
            // form edits them all at once, so they all have to arrive — but
            // they arrive with the offer, not one query per offer.
            skus: {
              where: { deletedAt: null },
              orderBy: [{ ownerKey: 'asc' }, { varietyKey: 'asc' }],
              include: { skuList: { select: { code: true } } },
            },
          },
        },
        // Trader assignments for the product. Used to pre-tick the trader
        // picker on the form and to list which traders supply this product.
        traders: { select: { traderId: true } },
      },
    });
    if (!row) throw AppException.notFound('That product does not exist.');

    const money = (d: Prisma.Decimal | null): string | undefined =>
      d === null ? undefined : d.toFixed(2);

    // One lookup for every wholesale row on the product, before the map below.
    const merchantNames = await this.merchantNames(
      row.offers.flatMap((o) => o.skus.map((s) => s.merchantId)),
      canViewPii,
    );

    const offers: AdminProductOfferModel[] = row.offers.map((o) => ({
      id: o.id,
      countryId: o.countryId,
      countryCode: o.country.code,
      currencyCode: o.country.currencyCode,
      shipsFromCountryId: o.shipsFromCountryId,
      defaultTraderPrice: money(o.defaultTraderPrice),
      compareAtPrice: money(o.compareAtPrice),
      deliveryFeeOverride: money(o.deliveryFeeOverride),
      rtoFeeOverride: money(o.rtoFeeOverride),
      callcenterFeeOverride: money(o.callcenterFeeOverride),
      markupMinBp: o.markupMinBp ?? undefined,
      markupMaxBp: o.markupMaxBp ?? undefined,
      active: o.active,
      sortOrder: o.sortOrder,
      skus: o.skus.map((s) => ({
        id: String(s.id),
        code: s.skuList.code,
        varietyKey: s.varietyKey,
        traderPrice: money(s.traderPrice),
        stock: s.stock,
        virtualStock: s.virtualStock,
        shippingLaneId: s.shippingLaneId ?? undefined,
        active: s.active,
        ownerSellerId: s.ownerSellerId === null ? undefined : String(s.ownerSellerId),
        // What the form splits its two tabs on. Sent for EVERY row, including
        // drop-shipping ones, so the client never has to infer a lane from the
        // absence of a merchant.
        saleType: s.saleType,
        merchantId: s.merchantId === null ? undefined : String(s.merchantId),
        merchantName:
          s.merchantId === null ? undefined : merchantNames.get(String(s.merchantId)),
        traderId: s.traderId ?? undefined,
      })),
    }));

    const status = row.status as ProductStatus;
    return {
      id: row.id,
      titleAr: row.titleAr,
      titleEn: row.titleEn,
      titleRu: row.titleRu,
      slug: row.slug,
      descriptionAr: row.descriptionAr ?? undefined,
      descriptionEn: row.descriptionEn ?? undefined,
      descriptionRu: row.descriptionRu ?? undefined,
      details: row.details ?? undefined,
      varieties: row.varieties ?? undefined,
      keywords: row.keywords ?? undefined,
      categoryId: row.categoryId ?? undefined,
      thumbnail: row.thumbnail ?? undefined,
      images: parseImages(row.images),
      video: row.video ?? undefined,
      badge: row.badge ?? undefined,
      code: row.code ?? undefined,
      price: money(row.price),
      compareAtPrice: money(row.compareAtPrice),
      availability: row.availability,
      isDropshipping: row.isDropshipping,
      isWholesale: row.isWholesale,
      showPrice: row.showPrice,
      showRequest: row.showRequest,
      sortOrder: row.sortOrder,
      status,
      statusLabel: LABELS[status],
      updatedAt: row.updatedAt.toISOString(),
      offers,
      traderIds: (row.traders ?? []).map((pt) => pt.traderId),
    };
  }

  // ── Write ──────────────────────────────────────────────────────────────────

  /**
   * Re-impose the merchant limitations on the SHARED product write path.
   *
   * A merchant edits products through the SAME `save` / `saveContent` /
   * `saveMarkets` calls staff use — so a field the merchant form does not
   * render is not a control, and every rule the UI is meant to enforce is
   * enforced again here, over the raw input, before any validation runs:
   *
   *   • the product is Wholesale, never Drop-shipping — his SKUs are his own
   *     stock; the marketplace side belongs to the platform.
   *   • every SKU is wholesale and owned by HIM — any other `merchantId`, or a
   *     drop-shipping row, is rewritten rather than trusted.
   *   • no `badge` — the storefront merchandising pill ("Best seller", "New")
   *     is the platform's to assign; his form has no such control, so a value
   *     in the payload is a crafted request and is dropped.
   *   • stock is not his to set — the caller holds no `products.stock`, and the
   *     markets path already discards the two stock fields when `canStock` is
   *     false (see `widen`).
   *
   * The "an edit falls back to the first review gate" half is applied at the
   * `data` build in each method, because only there is create vs edit known.
   */
  private forceMerchantShape(
    input: {
      isDropshipping: boolean;
      isWholesale: boolean;
      badge?: string | null;
      offers?: { skus: { saleType: string; merchantId?: string }[] }[];
    },
    merchantId: bigint,
  ): void {
    input.isWholesale = true;
    input.isDropshipping = false;
    input.badge = null;
    const mid = merchantId.toString();
    for (const o of input.offers ?? []) {
      for (const s of o.skus) {
        s.saleType = 'wholesale';
        s.merchantId = mid;
      }
    }
  }

  async save(
    input: ProductInput,
    actorId: bigint | null,
    isMerchant = false,
    ownerId: bigint | null = actorId,
  ): Promise<number> {
    // A merchant's tree is normalised to "wholesale, mine, no stock" before a
    // single rule runs, so the ordinary validation below sees a shape it can
    // accept and the merchant never meets an error about a field his form does
    // not show. `ownerId` differs from the actor only when an agency acts as
    // one of its merchants (scope already asserted by the resolver).
    if (isMerchant && ownerId != null) {
      // Editing as another merchant: the product must already be HIS.
      if (input.id && actorId != null && ownerId !== actorId) {
        const [created, hasSku] = await Promise.all([
          this.db.product.findFirst({
            where: { id: input.id, deletedAt: null, createdBy: ownerId },
            select: { id: true },
          }),
          this.db.productSku.findFirst({
            where: { productId: input.id, merchantId: ownerId, deletedAt: null },
            select: { id: true },
          }),
        ]);
        if (!created && !hasSku) throw AppException.notFound('Product not found');
      }
      this.forceMerchantShape(input, ownerId);
    }
    const groups = parseVarietyGroups(input.varieties);
    if (input.details !== undefined && input.details !== null) {
      assertJsonArray(input.details, 'details');
    }
    if (input.keywords !== undefined && input.keywords !== null) {
      assertJsonArray(input.keywords, 'keywords');
    }
    // Category is REQUIRED. Enforced here rather than by making the column NOT
    // NULL: existing rows predate the rule, and a migration that rejects them
    // would break editing the very products that need fixing. New and edited
    // products both have to carry one.
    if (!input.categoryId) {
      throw AppException.validation('A product needs a category.');
    }

    // A TYPE IS MANDATORY. An untyped product cannot be sold anywhere: it is
    // barred from the marketplace (which reads `isDropshipping`) and has no
    // wholesale side either, so its SKUs would describe stock nobody can buy.
    // The database says the same thing through `ck_products_sale_type`; this
    // says it with a message that names the fix.
    if (!input.isDropshipping && !input.isWholesale) {
      throw AppException.validation(
        'Pick how this product is sold — Drop-shipping, Wholesale, or both.',
      );
    }

    // Shape the whole tree BEFORE opening the transaction. Every validation
    // failure here is a field error; none of them should be discovered halfway
    // through a write that then has to roll back.
    const offers = input.offers.map((o) => this.prepareOffer(o, groups));

    // ── The rules that tie SKUs to the product's declared types ──────────────
    //
    // Checked here, over the WHOLE tree, before anything is written: a rule
    // discovered mid-transaction is a rollback, and a rule discovered per-offer
    // reports the second problem only after the first is fixed.
    const skus = offers.flatMap((o) => o.skus.map((s) => ({ ...s, countryId: o.countryId })));

    for (const s of skus) {
      // A SKU cannot exist in a type the product is not sold in — that is the
      // "no SKU without a type" rule, applied per row rather than only to the
      // product as a whole.
      if (s.saleType === 'wholesale' && !input.isWholesale) {
        throw AppException.validation(
          'There are wholesale SKUs here but the product is not marked Wholesale. Tick Wholesale, or remove those SKUs.',
        );
      }
      if (s.saleType === 'dropshipping' && !input.isDropshipping) {
        throw AppException.validation(
          'There are drop-shipping SKUs here but the product is not marked Drop-shipping. Tick Drop-shipping, or remove those SKUs.',
        );
      }
      // Belt to the database's braces (`ck_sku_merchant`), with a message that
      // says which tab is wrong instead of quoting a constraint name.
      if (s.saleType === 'wholesale' && !s.merchantId) {
        throw AppException.validation(
          'Every wholesale SKU belongs to a merchant — choose the merchant before adding stock.',
        );
      }
      if (s.saleType === 'dropshipping' && s.merchantId) {
        throw AppException.validation(
          'A drop-shipping SKU cannot belong to a merchant — that row belongs under Wholesale.',
        );
      }
    }

    // THE UNIQUENESS RULE, IN THE SHAPE THE OWNER STATED IT: the same code may
    // exist once as drop-shipping and once per merchant as wholesale, so the
    // scope is (code, saleType, merchant) — not the code alone.
    //
    // Checked in memory across the submitted tree because the database's
    // `uq_sku_code_scope` only sees one row at a time: two identical rows in
    // the SAME payload would otherwise surface as a raw duplicate-key error
    // naming an index instead of a field.
    const seen = new Set<string>();
    for (const s of skus) {
      if (!s.code) continue;
      const scope = `${s.code.toLowerCase()}|${s.saleType}|${s.merchantId ?? 0}`;
      if (seen.has(scope)) {
        throw AppException.validation(
          s.saleType === 'wholesale'
            ? `SKU "${s.code}" is used twice for the same merchant under Wholesale. The same code may be reused for a DIFFERENT merchant or under Drop-shipping, but not twice in one place.`
            : `SKU "${s.code}" is used twice under Drop-shipping. The same code may be reused under Wholesale, but not twice in one place.`,
        );
      }
      seen.add(scope);
    }

    const countryIds = new Set<number>();
    for (const o of offers) {
      if (countryIds.has(o.countryId)) {
        throw AppException.validation(
          'The same destination country is listed twice — one offer per market.',
        );
      }
      countryIds.add(o.countryId);
    }

    const before = input.id
      ? await this.db.product.findFirst({
          where: { id: input.id, deletedAt: null },
        })
      : null;
    if (input.id && !before) {
      throw AppException.notFound('That product does not exist.');
    }

    /*
      A TYPE THAT HOLDS STOCK CANNOT BE UNTICKED. Refused, never auto-cleaned.

      Removing the badge while SKUs still sit under it would leave rows nothing
      can reach: invisible to the tab that was just turned off, still counted by
      any query that does not filter on the flag, and — for wholesale — still
      attributed to a merchant who would have no way to see his own goods. The
      alternatives are worse: silently deleting his stock because someone
      unticked a checkbox is not a save, it is data loss with a friendly UI.

      So the save is refused and says exactly what to remove first. Counted per
      type in ONE grouped query rather than two counts, and only when a flag is
      actually being turned off — an ordinary save pays nothing for this rule.

      Only the static "pick at least one type" half runs here. The "still
      holds stock of the type being turned off" half needs the POST-write SKU
      state — this same save can delete the very SKUs that would otherwise
      trip it — so it runs inside the transaction below, against `tx`, after
      the offer/SKU writes below have applied.
    */
    if (!input.isDropshipping && !input.isWholesale) {
      throw AppException.validation(
        'Pick how this product is sold — Drop-shipping, Wholesale, or both.',
      );
    }
    // Lost-update guard. Compared to the SECOND because MySQL TIMESTAMP(0)
    // holds no sub-second part and the ISO string round-trips through the
    // client, where a millisecond would be invented and then never match.
    if (before && input.updatedAt) {
      const seen = new Date(input.updatedAt).getTime();
      if (Number.isNaN(seen)) {
        throw AppException.validation('Malformed updatedAt token.');
      }
      if (Math.floor(seen / 1000) !== Math.floor(before.updatedAt.getTime() / 1000)) {
        throw AppException.conflict(
          'This product was changed by someone else while you were editing. Reload to see their version before saving yours.',
        );
      }
    }

    const slug = await this.uniqueSlug(input.slug?.trim() || input.titleEn, input.id);

    const data = {
      titleAr: input.titleAr.trim(),
      titleEn: input.titleEn.trim(),
      titleRu: input.titleRu.trim(),
      slug,
      // Sanitized before they ever reach storage — this is the last point
      // before `data` is written, and the public product page renders these
      // fields unescaped. See `DESCRIPTION_SANITIZE_OPTIONS`.
      descriptionAr: input.descriptionAr ? sanitizeDescription(input.descriptionAr) : null,
      descriptionEn: input.descriptionEn ? sanitizeDescription(input.descriptionEn) : null,
      descriptionRu: input.descriptionRu ? sanitizeDescription(input.descriptionRu) : null,
      details: input.details ?? null,
      varieties: input.varieties ?? null,
      keywords: input.keywords ?? null,
      categoryId: input.categoryId ?? null,
      thumbnail: input.thumbnail ?? null,
      images: input.images.length ? JSON.stringify(input.images) : null,
      video: input.video ?? null,
      badge: input.badge ?? null,
      code: input.code ?? null,
      // `price`/`compareAtPrice` are deliberately absent here — see
      // `syncTopLevelPrice`. They are never taken from client input; the
      // current admin form does not even send them, which is exactly how they
      // used to silently drift to null or a stale value while the real,
      // SKU-derived price moved on underneath.
      availability: input.availability,
      isDropshipping: input.isDropshipping,
      isWholesale: input.isWholesale,
      sortOrder: input.sortOrder,
      // `status` is absent on purpose for a STAFF save — see the class docblock:
      // a new product takes the schema default (`moderator_approval`) and moves
      // only through the workflow. The ONE exception is a MERCHANT editing an
      // existing product: that must fall back to the first review gate, because
      // a merchant may not change an approved product and keep it live. (A
      // merchant CREATE needs nothing here — the default is already the gate.)
      ...(isMerchant && input.id
        ? { status: 'moderator_approval' as const }
        : {}),
    };

    const productId = await this.db.$transaction(
      async (tx) => {
        const product = input.id
          ? await tx.product.update({ where: { id: input.id }, data })
          : await tx.product.create({ data: { ...data, createdBy: ownerId ?? actorId } });

        for (const [i, offer] of offers.entries()) {
          await this.writeOffer(tx, product.id, offer, i, data.titleEn);
        }

        // Markets dropped from the form are UNLISTED, not destroyed (rule 4).
        if (offers.length > 0) {
          await tx.productCountryOffer.updateMany({
            where: {
              productId: product.id,
              deletedAt: null,
              countryId: { notIn: [...countryIds] },
            },
            data: { active: false },
          });
        }

        // Mirror the primary offer's price onto the product row, in the same
        // transaction as everything that could have changed it (a new/edited
        // offer, a dropped market, a repriced SKU). This is the ONLY writer of
        // `products.price`/`compare_at_price` — see the docblock on
        // `syncTopLevelPrice` for why it must never come from client input.
        await this.syncTopLevelPrice(tx, product.id);

        // Evaluated AFTER this save's own offer/SKU writes above, so a
        // request that deletes a type's last SKU and unticks that type in the
        // SAME save is allowed — see the comment on `assertSaleTypeChangeSafe`.
        await this.assertSaleTypeChangeSafe(tx, before, product.id, input);

        // Sync the trader assignments when the caller provides them (057).
        // Absent = leave current assignments alone; empty array = unassign all.
        // Done inside the transaction so a failed offer/SKU write cannot leave
        // trader assignments in a half-saved state.
        if (input.traderIds !== undefined) {
          const incoming = [...new Set(input.traderIds)];
          // Remove any assignment not in the new set.
          await tx.productTrader.deleteMany({
            where: {
              productId: product.id,
              traderId: { notIn: incoming },
            },
          });
          // Create missing ones (existing rows survive thanks to deleteMany above).
          if (incoming.length > 0) {
            await tx.productTrader.createMany({
              data: incoming.map((traderId) => ({
                productId: product.id,
                traderId,
              })),
              // A second save with the same list must be idempotent — skip any
              // that already exist rather than failing on the composite PK.
              skipDuplicates: true,
            });
          }
        }

        return product.id;
      },
      // The default 5s is not enough for a 6-market × 40-SKU matrix on a busy
      // box, and a timeout here rolls back a save the admin believes succeeded.
      { timeout: 20_000 },
    );

    await this.invalidate();

    this.activity.record({
      action: input.id ? 'product.updated' : 'product.created',
      entityType: 'product',
      entityId: productId,
      entityLabel: data.titleEn,
      summary: `${input.id ? 'Updated' : 'Created'} product ${data.titleEn} (${offers.length} market${offers.length === 1 ? '' : 's'})`,
      actorId,
      diff: this.diff(before, data),
    });

    // CREATE only. An edit is not news: the catalog team touches products all
    // day, and notifying on `product.updated` would drown the feed in
    // description tweaks — the same reason ActivityAction keeps
    // `product.status_changed` as its own verb instead of folding it into
    // `.updated`.
    //
    // Emitted AFTER the transaction rather than inside it (unlike the order
    // path) because `save()` already committed above and there is nothing left
    // to be atomic with. `emit` swallows its own failures: a notification must
    // never be the reason a product save reports an error the admin cannot act
    // on.
    if (!input.id) {
      void this.notifications.emit({
        type: 'product.created',
        entityType: 'product',
        entityId: productId,
        title: `New product · ${data.titleEn}`,
        // No dedicated notifications page — this single truncated line is the
        // whole surface a reader gets. Tightened from "N markets. Awaiting the
        // approval gates." to leave room for the title (an arbitrary-length
        // product name, which is the part that CAN'T be shortened) before the
        // 400px offcanvas clips it.
        body: `${offers.length} market${offers.length === 1 ? '' : 's'} · pending approval`,
        data: { productId, markets: offers.length },
        actorId,
      });

      // …and the Products counter, but ONLY for a merchant's product.
      //
      // `isMerchant` is the SAME boolean that decided which half of this
      // mutation ran (AdminResolver.adminSaveProduct resolves it from
      // `products.manage` vs `products.request`), so the badge cannot disagree
      // with what the save actually did. A staff member creating a platform
      // product records nothing: they are the audience for this counter, and a
      // badge that counts your own clicks is a badge people learn to ignore.
      //
      // `record`, not `recordIfExternal`: re-asking the permission service here
      // would be a second, later answer to a question already answered twenty
      // lines up, and the two could disagree if the actor's role changed
      // mid-request.
      if (isMerchant) {
        void this.signals.record('product', {
          entityId: productId,
          label: data.titleEn,
          origin: 'merchant',
          actorId,
          // Forced to the actor by `forceMerchantShape` — a merchant's product
          // is always his own. Carried so an incident can answer "whose?"
          // without joining back to a row that may since have been archived.
          ownerId: ownerId ?? actorId,
        });
      }
    }
    return productId;
  }

  // ── The dedicated pages ────────────────────────────────────────────────────
  //
  // `save()` above is the CREATE wizard: one transaction, whole tree, because a
  // product that does not exist yet cannot be built in pieces. Everything below
  // edits a product that already exists, one page at a time, and each method is
  // the only writer of the columns its page shows. See the note above
  // `ProductContentInput` in admin.args.ts for why editing had to stop reusing
  // the wizard's input.

  /**
   * The shared header, for the layout that wraps every product sub-page.
   *
   * Cached (60s) because it is re-read on every tab change and every field on
   * it is either immutable-ish (title, slug) or a rollup (counts) — never a
   * value somebody is mid-edit. The tabs' own loaders below are uncached, for
   * the same reason `readProduct` is: you must not re-save a cached copy of the
   * thing you are editing.
   */
  async header(id: number): Promise<AdminProductHeaderModel> {
    // `admincount` — see the note in `lookups` for why this is not `catalog`.
    const v = await this.cache.version('admincount');
    return this.cache.getOrLoad(
      `admin:v${v}:product:${id}:header`,
      AdminProductService.HEADER_TTL,
      async () => {
        const row = await this.db.product.findFirst({
          where: { id, deletedAt: null },
          select: {
            id: true,
            titleEn: true,
            titleAr: true,
            slug: true,
            thumbnail: true,
            status: true,
            availability: true,
            isDropshipping: true,
            isWholesale: true,
            perishable: true,
            price: true,
            createdAt: true,
            updatedAt: true,
            category: { select: { nameEn: true } },
            offers: {
              where: { deletedAt: null, active: true },
              orderBy: [{ sortOrder: 'asc' }, { countryId: 'asc' }],
              select: {
                skuCount: true,
                availableUnits: true,
                country: {
                  select: { currencyCode: true, currencySymbol: true },
                },
              },
            },
          },
        });
        if (!row) throw AppException.notFound('That product does not exist.');

        // Summed from the rollups the SKU writes already maintain — never a
        // live COUNT/SUM over product_skus. Those columns exist precisely so
        // that painting a product header is a single indexed read.
        const skuCount = row.offers.reduce((n, o) => n + o.skuCount, 0);
        const totalStock = row.offers.reduce((n, o) => n + o.availableUnits, 0);
        const status = row.status as ProductStatus;

        return {
          id: row.id,
          titleEn: row.titleEn,
          titleAr: row.titleAr,
          slug: row.slug,
          thumbnail: row.thumbnail ?? undefined,
          categoryName: row.category?.nameEn ?? undefined,
          status,
          statusLabel: LABELS[status],
          availability: row.availability,
          isDropshipping: row.isDropshipping,
          isWholesale: row.isWholesale,
          perishable: row.perishable,
          marketCount: row.offers.length,
          skuCount,
          totalStock,
          fromPrice: row.price === null ? undefined : row.price.toFixed(2),
          // The PRIMARY offer's currency — the same "first active offer by
          // sortOrder then countryId" definition `syncTopLevelPrice` uses to
          // pick the price it sits next to. Two different definitions would
          // eventually print one country's number under another's symbol.
          currencyCode: row.offers[0]?.country.currencyCode,
          currencySymbol:
            row.offers[0]?.country.currencySymbol ??
            row.offers[0]?.country.currencyCode,
          createdAt: row.createdAt.toISOString(),
          updatedAt: row.updatedAt.toISOString(),
        };
      },
    );
  }

  /**
   * Page 1 — product information.
   *
   * Writes ONE row and nothing else. No transaction: there is no second table
   * to keep consistent with it, and a transaction around a single UPDATE is
   * ceremony that buys a row lock nobody needed.
   */
  /**
   * A TYPE IS MANDATORY, AND A TYPE THAT HOLDS STOCK CANNOT BE UNTICKED.
   *
   * Extracted so the create wizard (`save`) and the Information page
   * (`saveContent`) enforce the SAME rule from the same code. Two copies is how
   * one screen ends up able to strand a merchant's stock that the other screen
   * refuses to touch.
   *
   * Removing the flag while SKUs still sit under it would leave rows nothing
   * can reach: invisible to the tab that was just turned off, still counted by
   * any query that does not filter on the flag, and — for wholesale — still
   * attributed to a merchant who would have no way to see his own goods. The
   * alternative, silently deleting that stock, is not a save; it is data loss
   * with a friendly UI. So the save is refused and names what to remove first.
   *
   * Counted per type in ONE grouped query, and only when a flag is actually
   * being turned off — an ordinary save pays nothing for this rule.
   *
   * `db` is a PARAMETER, not always `this.db`, and that is load-bearing.
   * `saveContent` (page 1) cannot touch a SKU, so reading the outer client's
   * already-committed state is correct there. `saveMarkets` (page 2) CAN
   * delete/retype SKUs in the SAME request that flips the flag — its payload
   * carries both lanes now (see `widen()`) — so it must call this with its
   * OWN transaction client, AFTER `writeOffer` has applied that request's SKU
   * changes, not before. Checking the pre-write DB state from outside the
   * transaction (the original bug here) meant deleting a product's last
   * drop-shipping SKU and unticking Drop-shipping in the same save was
   * permanently blocked — the guard was always looking at the row it was
   * about to delete, never at what the save actually left behind.
   */
  private async assertSaleTypeChangeSafe(
    db: CatalogPrismaService | Prisma.TransactionClient,
    before: { isDropshipping: boolean; isWholesale: boolean } | null,
    productId: number | undefined,
    next: { isDropshipping: boolean; isWholesale: boolean },
  ): Promise<void> {
    if (!next.isDropshipping && !next.isWholesale) {
      throw AppException.validation(
        'Pick how this product is sold — Drop-shipping, Wholesale, or both.',
      );
    }
    if (!before || !productId) return;
    const turningOff =
      (before.isWholesale && !next.isWholesale) ||
      (before.isDropshipping && !next.isDropshipping);
    if (!turningOff) return;

    const held = await db.productSku.groupBy({
      by: ['saleType'],
      where: { productId, active: true, deletedAt: null },
      _count: { _all: true },
    });
    const countOf = (t: string): number =>
      held.find((h) => h.saleType === t)?._count._all ?? 0;

    if (before.isWholesale && !next.isWholesale && countOf('wholesale') > 0) {
      throw AppException.validation(
        `This product still has ${countOf('wholesale')} wholesale SKU(s). Remove them under the Wholesale tab before turning Wholesale off — unticking it here would strand a merchant's stock.`,
      );
    }
    if (before.isDropshipping && !next.isDropshipping && countOf('dropshipping') > 0) {
      throw AppException.validation(
        `This product still has ${countOf('dropshipping')} drop-shipping SKU(s). Remove them under the Drop-shipping tab before turning Drop-shipping off.`,
      );
    }
  }

  async saveContent(input: ProductContentInput, actorId: bigint | null): Promise<number> {
    if (input.keywords !== undefined && input.keywords !== null) {
      assertJsonArray(input.keywords, 'keywords');
    }
    if (!input.categoryId) {
      throw AppException.validation('A product needs a category.');
    }

    const before = await this.db.product.findFirst({ where: { id: input.id, deletedAt: null } });
    if (!before) throw AppException.notFound('That product does not exist.');
    this.assertUnchanged(input.updatedAt, before.updatedAt);
    // Page 1 cannot touch a SKU — the live DB state IS the post-save state
    // for this check, so it stays outside the transaction.
    await this.assertSaleTypeChangeSafe(this.db, before, input.id, input);

    const slug = await this.uniqueSlug(input.slug?.trim() || input.titleEn, input.id);

    const data = {
      titleAr: input.titleAr.trim(),
      titleEn: input.titleEn.trim(),
      titleRu: input.titleRu.trim(),
      slug,
      // The stored-XSS boundary. Same allow-list as `save()` — these three
      // fields are rendered unescaped on the public product page, and this is
      // the last point before they land in storage.
      descriptionAr: input.descriptionAr ? sanitizeDescription(input.descriptionAr) : null,
      descriptionEn: input.descriptionEn ? sanitizeDescription(input.descriptionEn) : null,
      descriptionRu: input.descriptionRu ? sanitizeDescription(input.descriptionRu) : null,
      keywords: input.keywords ?? null,
      categoryId: input.categoryId,
      // Editorial pill. Sent verbatim by the Information page (it loads the
      // stored value into the picker), so a save that does not touch it
      // round-trips rather than clearing it; "" / omitted → NULL.
      badge: input.badge ?? null,
      thumbnail: input.thumbnail ?? null,
      images: input.images.length ? JSON.stringify(input.images) : null,
      video: input.video ?? null,
      // The sale type IS editable here, unlike everything else omitted below.
      // It is not a commercial term — it is what KIND of thing the product is,
      // which belongs with the description of itself. Making it create-only
      // would mean a mistyped product has to be deleted and rebuilt.
      isDropshipping: input.isDropshipping,
      isWholesale: input.isWholesale,
      // The product-level price gate (017) — same reasoning as sale type
      // above: whether a price is shown is a property of the product's
      // description of itself, not a commercial term like the SKU price.
      showPrice: input.showPrice,
      // The product-level stock gate — same reasoning as showPrice above:
      // whether stock is displayed is a property of the product's
      // description of itself, not a stock/price field on a SKU.
      showRequest: input.showRequest,
      // Absent, and structurally unable to be present: `status`,
      // `availability`, `price`, `varieties`, and every offer/SKU column. This
      // page owns the product's DESCRIPTION of itself, nothing about what it
      // costs, where it sells, or whether it is live.
    };

    await this.db.$transaction(async (tx) => {
      await tx.product.update({ where: { id: input.id }, data });

      // Sync the trader assignments when the caller provides them — same
      // rule and shape as `save()`. Absent = leave current assignments
      // alone; empty array = unassign all. This never touches any already-
      // stored SKU: only a brand-new SKU created after this reads the join
      // table for its code prefix.
      if (input.traderIds !== undefined) {
        const incoming = [...new Set(input.traderIds)];
        await tx.productTrader.deleteMany({
          where: { productId: input.id, traderId: { notIn: incoming } },
        });
        if (incoming.length > 0) {
          await tx.productTrader.createMany({
            data: incoming.map((traderId) => ({ productId: input.id, traderId })),
            skipDuplicates: true,
          });
        }
      }
    });
    await this.invalidate();

    this.activity.record({
      action: 'product.updated',
      entityType: 'product',
      entityId: input.id,
      entityLabel: data.titleEn,
      summary: `Updated product information for ${data.titleEn}`,
      actorId,
      diff: this.diff(before, data),
    });
    return input.id;
  }

  /**
   * Page 2 — markets, variants, SKUs and (permission allowing) their prices.
   *
   * `canPrice` / `canStock` come from the resolver's permission checks rather
   * than from separate mutations, because the page is one form: a user with
   * `products.skus` but not `products.pricing` edits the matrix and the money
   * fields simply do not move, and one without `products.stock` sees a disabled
   * `0` stock field whose value is discarded here. Enforced HERE and not only in
   * the UI — a hidden input is a suggestion, and this is the line the request
   * actually has to cross.
   */
  async saveMarkets(
    input: ProductMarketsInput,
    actorId: bigint | null,
    canPrice: boolean,
    canStock: boolean,
  ): Promise<number> {
    const groups = parseVarietyGroups(input.varieties);

    const before = await this.db.product.findFirst({
      where: { id: input.id, deletedAt: null },
      select: {
        id: true,
        titleEn: true,
        updatedAt: true,
        varieties: true,
        isDropshipping: true,
        isWholesale: true,
      },
    });
    if (!before) throw AppException.notFound('That product does not exist.');
    this.assertUnchanged(input.updatedAt, before.updatedAt);
    // The "pick at least one type" half of the guard is static — cheap to
    // fail fast on before doing any other work. The "still holds stock of the
    // type being turned off" half needs the POST-write SKU state, because this
    // very save can delete the SKUs that would otherwise trip it — that half
    // runs inside the transaction below, against `tx`, after `writeOffer` has
    // applied this request's SKU changes.
    if (!input.isDropshipping && !input.isWholesale) {
      throw AppException.validation(
        'Pick how this product is sold — Drop-shipping, Wholesale, or both.',
      );
    }

    const offers = input.offers.map((o) =>
      this.prepareOffer(this.widen(o, canStock), groups),
    );

    const countryIds = new Set<number>();
    for (const o of offers) {
      if (countryIds.has(o.countryId)) {
        throw AppException.validation(
          'The same destination country is listed twice — one offer per market.',
        );
      }
      countryIds.add(o.countryId);
    }

    // Prices that the caller may not set are DROPPED before the write rather
    // than rejected: the client legitimately echoes back the values it was
    // shown, so refusing the whole save would make the page unusable for
    // exactly the user the split exists to support. What must never happen is
    // those echoed values being WRITTEN, and stripping them here is what makes
    // that true regardless of what the client sent.
    const priced = canPrice
      ? offers
      : await this.stripPrices(input.id, offers);

    // Existing SKUs whose real count moved on this save. Collected DURING the
    // transaction, emitted to the activity log only AFTER it commits — a
    // rollback must not leave a "40 → 45" entry describing a change that never
    // landed. Keeps the Stock tab's ledger honest now that this page is a third
    // writer of `product_skus.stock` alongside the order path and `adjustStock`.
    const stockLog: SkuStockDelta[] = [];

    const productId = await this.db.$transaction(
      async (tx) => {
        await tx.product.update({
          where: { id: input.id },
          data: {
            varieties: input.varieties ?? null,
            isDropshipping: input.isDropshipping,
            isWholesale: input.isWholesale,
            showPrice: input.showPrice,
            showRequest: input.showRequest,
          },
        });

        for (const [i, offer] of priced.entries()) {
          // The markets page now carries BOTH lanes (see `widen()`) — it may
          // retire either type's rows when its payload stops mentioning them.
          // Restricting this to `['dropshipping']` (as it used to, back when
          // this page had no Wholesale table) would silently strand any
          // wholesale SKU the user removes here: never deleted, never
          // deactivated, just orphaned as still "active" in the database.
          await this.writeOffer(tx, input.id, offer, i, before.titleEn, ['dropshipping', 'wholesale'], stockLog, { actorId });
        }

        // Evaluated AFTER this save's own SKU changes have been applied, so a
        // request that deletes a type's last SKU and unticks that type in the
        // SAME save is allowed — see the comment on `assertSaleTypeChangeSafe`
        // for why checking the pre-write DB state here was the actual bug.
        await this.assertSaleTypeChangeSafe(tx, before, input.id, input);

        if (priced.length > 0) {
          // Markets dropped from the page are UNLISTED, not destroyed — the
          // SKUs under them carry stock and order history.
          await tx.productCountryOffer.updateMany({
            where: {
              productId: input.id,
              deletedAt: null,
              countryId: { notIn: [...countryIds] },
            },
            data: { active: false },
          });
        }

        await this.syncTopLevelPrice(tx, input.id);
        return input.id;
      },
      { timeout: 20_000 },
    );

    await this.invalidate();
    await this.perishable.invalidate(productId);
    await this.dropPickedSkus(productId);

    // One entry per SKU whose count actually moved — the same `sku.stock_changed`
    // shape `adjustStock` writes, so the Stock tab's merged timeline and its
    // walked-back `balance` stay correct. No `expectedStock` compare-and-swap
    // here (this path is not the oversell-critical one; the order decrement is)
    // and no stock-band notification — a catalog edit is not a restock alert.
    for (const m of stockLog) {
      const delta = m.to - m.from;
      this.activity.record({
        action: 'sku.stock_changed',
        entityType: 'sku',
        entityId: m.skuId,
        entityLabel: m.code,
        summary:
          `${m.code}: ${m.from} → ${m.to} units ` +
          `(${delta >= 0 ? '+' : ''}${delta}) — from Markets & SKUs`,
        actorId,
        diff: { stock: [m.from, m.to] },
      });
    }

    this.activity.record({
      action: 'product.updated',
      entityType: 'product',
      entityId: productId,
      entityLabel: before.titleEn,
      summary: `Updated markets & SKUs for ${before.titleEn} (${offers.length} market${offers.length === 1 ? '' : 's'})`,
      actorId,
      diff:
        before.varieties === (input.varieties ?? null)
          ? {}
          : { varieties: [before.varieties, input.varieties ?? null] },
    });
    return productId;
  }

  /**
   * Every SKU of a product, from the warehouse's side. Page 3's list.
   *
   * Uncached and unpaginated, both deliberately: stock is the one number on
   * this product nobody may read a stale copy of, and the row count is bounded
   * by construction at ~40 SKUs per market — the same bound `readProduct`
   * relies on.
   */
  async stockList(
    productId: number,
    viewerId?: bigint | null,
    scopeMerchantId?: bigint | null,
  ): Promise<AdminStockSkuModel[]> {
    const canViewPii = await this.canSeeMerchantName(viewerId);
    const rows = await this.db.productSku.findMany({
      where: { productId, deletedAt: null, ...AdminProductService.ownSkuScope(scopeMerchantId) },
      orderBy: [{ countryId: 'asc' }, { ownerKey: 'asc' }, { varietyKey: 'asc' }],
      include: {
        country: { select: { code: true } },
        skuList: { select: { code: true } },
      },
    });
    if (rows.length === 0) {
      // Distinguishes "product has no SKUs" from "product does not exist" —
      // the first is a legitimate empty page, the second is a 404.
      const exists = await this.db.product.findFirst({
        where: { id: productId, deletedAt: null },
        select: { id: true },
      });
      if (!exists) throw AppException.notFound('That product does not exist.');
    }
    const names = await this.merchantNames(
      rows.map((r) => r.merchantId),
      canViewPii,
    );
    return rows.map((r) => toStockSku(r, names));
  }

  /**
   * merchant id → the uniform `#<id> <username>` / `#<id>` label, in ONE query
   * for the whole page.
   *
   * A cross-DATABASE lookup: `product_skus` lives in the catalog and `users` in
   * the auth database, so this cannot be a Prisma relation and is resolved here
   * instead — the same batched pattern the resolver layer uses for `deletedBy`.
   * One query per page, never one per row, and never the whole user table
   * shipped to the browser so it can do the join itself.
   *
   * `canViewPii` (the caller's `users.viewPii`) decides whether the username is
   * appended — see `merchantRef`. On any cached payload it is ALSO part of the
   * cache key.
   */
  private async merchantNames(
    ids: Array<bigint | null>,
    canViewPii: boolean,
  ): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((i): i is bigint => i !== null))];
    if (unique.length === 0) return new Map();
    const users = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, username: true },
    });
    return new Map(
      users.map((u) => [
        String(u.id),
        merchantRef(u.id, u.username, canViewPii),
      ]),
    );
  }

  /**
   * user id → `#<id> <username>` / `#<id>`, gated on the caller's
   * `users.viewPii`. For the stock movement log's ACTOR column — the same
   * two-state rule the whole dashboard uses for a person's name.
   */
  private async userLabels(
    ids: bigint[],
    canViewPii: boolean,
  ): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const users = await this.prisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, username: true },
    });
    return new Map(
      users.map((u) => [String(u.id), merchantRef(u.id, u.username, canViewPii)]),
    );
  }

  /**
   * Products-list "Created by" labels: user id → `#<id> <username>` / `#<id>`,
   * gated on the viewer's `users.viewPii`. Resolved per request on top of the
   * CACHED page (which carries only the raw id), so the viewer's capability
   * never has to enter the list's cache key. One query per page, never per row.
   */
  async creatorLabels(
    ids: Array<string | null | undefined>,
    viewerId: bigint | null | undefined,
  ): Promise<Map<string, string>> {
    const unique = [
      ...new Set(ids.filter((i): i is string => !!i).map((i) => BigInt(i))),
    ];
    if (unique.length === 0) return new Map();
    return this.userLabels(unique, await this.canSeeMerchantName(viewerId));
  }

  /** Movement-log page size. Cold path (one SKU's detail page) — a wide window. */
  private static readonly MOVEMENTS_PAGE = 60;
  private static readonly MOVEMENTS_MAX = 200;

  /**
   * One SKU and its REAL movement ledger.
   *
   * ─────────────────────────────────────────────────────────────────────────────
   * TWO SOURCES, ONE TIMELINE — AND NO `stock_movements` TABLE
   * ─────────────────────────────────────────────────────────────────────────────
   * Every unit that moves through a SKU is already recorded, in one of two
   * places, INSIDE the transaction that moved it:
   *
   *   • `order_stock_moves` — the order-driven ledger. `applyStock` writes a
   *     negative row on `→ wfd` (`confirm`), `restoreStock` a positive one on a
   *     return / reset / archive. Append-only, keyed `(sku_id, created_at)`.
   *   • `activity_log` (`sku.stock_changed`) — a manual admin correction from
   *     `adjustStock`. It has no order, so it is not in the ledger above; the
   *     before/after pair is in `diff_json.stock`.
   *
   * Both live in the catalog connection (`activity_log` is cloned into it, same
   * as `orders.service` reads it there), so this is two indexed range scans and
   * an in-memory merge — no cross-database round trip.
   *
   * `balance` is NOT stored; it is walked back from the SKU's CURRENT `stock`,
   * newest row first, so the top row's balance always equals the live figure.
   * That is the same contract the page had under the fixture, and it is exact
   * as long as these two are the only writers of `product_skus.stock` — which
   * they are today (`applyStock`, `restoreStock`, `adjustStock`).
   */
  async skuStock(
    productId: number,
    skuId: string,
    limit?: number | null,
    viewerId?: bigint | null,
    scopeMerchantId?: bigint | null,
  ): Promise<AdminSkuStockDetailModel> {
    const canViewPii = await this.canSeeMerchantName(viewerId);
    const row = await this.db.productSku.findFirst({
      // `productId` is in the WHERE, not just the path: without it, any SKU id
      // in the system resolves through any product's URL, and the permission
      // check on the product above it stops meaning anything.
      where: {
        id: BigInt(skuId),
        productId,
        deletedAt: null,
        ...AdminProductService.ownSkuScope(scopeMerchantId),
      },
      include: {
        country: { select: { code: true } },
        skuList: { select: { code: true } },
      },
    });
    if (!row) throw AppException.notFound('That SKU does not exist on this product.');
    const sku = toStockSku(
      row,
      await this.merchantNames([row.merchantId], canViewPii),
    );

    const take = Math.min(
      Math.max(1, limit ?? AdminProductService.MOVEMENTS_PAGE),
      AdminProductService.MOVEMENTS_MAX,
    );
    const { movements, hasMore } = await this.movementsFor(
      [{ id: BigInt(skuId), code: sku.code, saleType: sku.saleType, stock: sku.stock }],
      take,
      canViewPii,
    );
    return { sku, movements, hasMore };
  }

  /**
   * Page 3's outer tab — the SAME merged ledger as `skuStock`'s, across EVERY
   * live SKU of the product instead of one. One extra query (the SKU roster)
   * plus the same two-source read `movementsFor` already does; the SKU count
   * per product is bounded by construction (~40 per market, see `stockList`),
   * so this stays one page of reads even at the top of the ledger.
   */
  async productMovements(
    productId: number,
    limit?: number | null,
    viewerId?: bigint | null,
    scopeMerchantId?: bigint | null,
  ): Promise<AdminProductStockMovementsModel> {
    const canViewPii = await this.canSeeMerchantName(viewerId);
    const skus = await this.db.productSku.findMany({
      where: { productId, deletedAt: null, ...AdminProductService.ownSkuScope(scopeMerchantId) },
      select: { id: true, skuList: { select: { code: true } }, saleType: true, stock: true },
    }).then((rows) => rows.map(({ skuList, ...r }) => ({ ...r, code: skuList.code })));
    if (skus.length === 0) {
      const exists = await this.db.product.findFirst({
        where: { id: productId, deletedAt: null },
        select: { id: true },
      });
      if (!exists) throw AppException.notFound('That product does not exist.');
      return { movements: [], hasMore: false };
    }
    const take = Math.min(
      Math.max(1, limit ?? AdminProductService.MOVEMENTS_PAGE),
      AdminProductService.MOVEMENTS_MAX,
    );
    return this.movementsFor(skus, take, canViewPii);
  }

  /**
   * The merged ledger across one or more SKUs, newest first, with a walked
   * running balance PER SKU.
   *
   * Each source is asked for `take + 1` rows, GLOBALLY across every `skus[]`
   * id, so "is there an older page" is answered without a COUNT. Because the
   * probe is sorted `created_at DESC` before it is sliced to `take`, every row
   * that survives is — for its OWN sku — the true next-oldest movement: a
   * newer movement of the same sku, had one existed, would sort ahead of it
   * and be inside the same probe window. That is what makes it safe to walk
   * each sku's balance back from its CURRENT `stock` using only the rows in
   * `shown`, even though `shown` is not that sku's full history.
   */
  private async movementsFor(
    skus: Array<{ id: bigint; code: string; saleType: string; stock: number }>,
    take: number,
    canViewPii: boolean,
  ): Promise<{ movements: AdminStockMovementModel[]; hasMore: boolean }> {
    const skuIds = skus.map((s) => s.id);
    const skuMetaById = new Map(skus.map((s) => [s.id.toString(), s]));
    const probe = take + 1;

    const [ledger, corrections] = await Promise.all([
      this.db.$queryRaw<
        Array<{
          id: bigint;
          skuId: bigint;
          qty: number;
          reason: string;
          actorId: bigint | null;
          at: Date;
          orderId: bigint;
          orderMerchantId: bigint;
        }>
      >`
        SELECT m.id, m.sku_id AS skuId, m.qty, m.reason,
               m.actor_id  AS actorId,
               m.created_at AS at,
               o.id         AS orderId,
               o.merchant_id AS orderMerchantId
          FROM order_stock_moves m
          JOIN orders o ON o.id = m.order_id
         WHERE m.sku_id IN (${Prisma.join(skuIds)})
         ORDER BY m.created_at DESC, m.id DESC
         LIMIT ${probe}
      `,
      this.db.$queryRaw<
        Array<{
          id: bigint;
          skuId: string;
          at: Date;
          actorId: bigint | null;
          actorLabel: string | null;
          summary: string | null;
          diffJson: string | null;
        }>
      >`
        SELECT id,
               entity_id   AS skuId,
               occurred_at AS at,
               actor_id    AS actorId,
               actor_label AS actorLabel,
               summary,
               diff_json   AS diffJson
          FROM activity_log
         WHERE entity_type = 'sku'
           AND entity_id IN (${Prisma.join(skuIds.map((id) => id.toString()))})
           AND action = 'sku.stock_changed'
         ORDER BY occurred_at DESC, id DESC
         LIMIT ${probe}
      `,
    ]);

    // Actor labels for the order ledger (the correction rows already carry one,
    // captured at write time), and the ORDER's owning merchant/marketer — one
    // batched lookup each, never one per row.
    // Manual corrections (activity_log) are written with the actor's ID only —
    // the stored name is usually empty — so THEIR actors are resolved here too,
    // or the log would say "System" for edits a person made.
    const actorIds = [...ledger, ...corrections]
      .map((r) => r.actorId)
      .filter((v): v is bigint => v !== null);
    const [actorLabels, orderMerchantLabels] = await Promise.all([
      this.userLabels(actorIds, canViewPii),
      this.merchantNames(
        ledger.map((r) => r.orderMerchantId),
        canViewPii,
      ),
    ]);

    interface Merged {
      id: string;
      skuId: string;
      delta: number;
      kind: string;
      summary: string;
      actorLabel?: string;
      merchantName?: string;
      at: Date;
    }

    // `kind` stays the machine-readable reason family (unused in the UI
    // today, kept for whatever reads it next); `LABEL` is the short,
    // human-facing word the Stock tab's Label column actually shows.
    const KIND: Record<string, string> = {
      confirm: 'order',
      return: 'return',
      reset: 'reset',
      archive: 'archive',
    };
    const LABEL: Record<string, string> = {
      confirm: 'in transit',
      return: 'returned',
      reset: 'reset',
      archive: 'archived',
    };

    const merged: Merged[] = [];

    for (const r of ledger) {
      const delta = Number(r.qty);
      if (delta === 0) continue; // never happens; a defensive skip
      const label = LABEL[r.reason] ?? r.reason;
      merged.push({
        id: `mv-${r.id.toString()}`,
        skuId: r.skuId.toString(),
        delta,
        kind: KIND[r.reason] ?? r.reason,
        summary: `${label} order #${r.orderId.toString()}`,
        actorLabel:
          r.actorId === null
            ? undefined
            : (actorLabels.get(r.actorId.toString()) ?? undefined),
        merchantName: orderMerchantLabels.get(r.orderMerchantId.toString()),
        at: r.at,
      });
    }

    for (const r of corrections) {
      const pair = readStockDiff(r.diffJson);
      if (!pair) continue; // a stock_changed row with no numeric stock pair
      const delta = pair[1] - pair[0];
      if (delta === 0) continue;
      merged.push({
        id: `adj-${r.id.toString()}`,
        skuId: r.skuId,
        delta,
        kind: 'correction',
        // Short on purpose — no order to name, so the pair IS the story.
        // No `merchantName`: a manual correction has no order to attribute.
        summary: `modified from ${pair[0]} to ${pair[1]}`,
        actorLabel:
          r.actorLabel ??
          (r.actorId !== null ? actorLabels.get(r.actorId.toString()) : undefined) ??
          undefined,
        at: r.at,
      });
    }

    merged.sort((a, b) => {
      const d = b.at.getTime() - a.at.getTime();
      return d !== 0 ? d : b.id.localeCompare(a.id);
    });

    const hasMore =
      ledger.length > take ||
      corrections.length > take ||
      merged.length > take;

    const shown = merged.slice(0, take);

    // Walk each sku's balance back from ITS OWN live figure. `balance` is the
    // total AFTER that movement — see the docblock above for why this is
    // correct even though `shown` is not any one sku's complete history.
    const running = new Map<string, number>(skus.map((s) => [s.id.toString(), s.stock]));
    const movements: AdminStockMovementModel[] = shown.map((m) => {
      const before = running.get(m.skuId) ?? 0;
      running.set(m.skuId, before - m.delta);
      const meta = skuMetaById.get(m.skuId);
      return {
        id: m.id,
        delta: m.delta,
        balance: before,
        kind: m.kind,
        summary: m.summary,
        actorLabel: m.actorLabel,
        at: m.at.toISOString(),
        prototype: false,
        skuId: m.skuId,
        skuCode: meta?.code ?? '',
        saleType: meta?.saleType ?? 'dropshipping',
        merchantName: m.merchantName,
      };
    });

    return { movements, hasMore };
  }

  /**
   * Page 3's write — one SKU's real and displayed stock.
   *
   * THE ONE THING THIS METHOD IS: an atomic conditional UPDATE. The new value
   * lands only if the row still holds `expectedStock`, in a single statement
   * with no read-then-write window. Two admins adjusting the same SKU in the
   * same second do not both succeed, and an admin typing 45 while three units
   * are being sold underneath them does not resurrect those three units — the
   * update matches zero rows and they are told to reload.
   *
   * This is `affected_rows = 0 → reject`, the same shape the order path uses to
   * decrement, and the reason neither can oversell.
   */
  async adjustStock(
    productId: number,
    input: SkuStockInput,
    actorId: bigint | null,
    /** `manual`: a person typed this — perishable increases need `input.expiresAt`. Syncs leave it unset. */
    opts?: { totalTo?: number; manual?: boolean },
  ): Promise<AdminStockSkuModel> {
    const id = BigInt(input.skuId);
    const current = await this.db.productSku.findFirst({
      where: { id, productId, deletedAt: null },
      select: {
        id: true,
        skuListId: true,
        skuList: { select: { code: true } },
        ownerKey: true,
        stock: true,
      },
    });
    if (!current) throw AppException.notFound('That SKU does not exist on this product.');
    // Read only to say WHY. The guarantee is `ownerKey: 0` in the update's
    // WHERE below, which holds even if this row changed hands in between.
    if (current.ownerKey !== 0n) {
      throw AppException.forbidden(
        "That SKU is a seller's own stock. Their units are their record of goods physically held, not ours to edit.",
      );
    }

    const updated = await this.db.$transaction(async (tx) => {
      const res = await tx.productSku.updateMany({
        // Every condition here is load-bearing. `stock: expectedStock` is the
        // compare-and-swap; `ownerKey: 0` keeps a seller's share out of reach
        // even under a concurrent transfer; `deletedAt: null` stops an archived
        // SKU being restocked back into the rollups.
        where: { id, productId, ownerKey: 0, deletedAt: null, stock: input.expectedStock },
        // Saving a figure here — even 0 — is the "mention" (023): it is no
        // longer a placeholder default, so the storefront must stop showing
        // "On Request" and start showing the real (possibly zero) count.
        data: { stock: input.stock, virtualStock: input.virtualStock, onRequest: false },
      });
      if (res.count === 0) {
        throw AppException.conflict(
          `Stock for ${current.skuList.code} moved while this page was open — it is no longer ${input.expectedStock}. Reload to see the current figure before adjusting it.`,
        );
      }
      if (opts?.manual) {
        await this.perishable.assertAndRecordIncrease(tx, {
          productId,
          skuId: id,
          delta: input.stock - input.expectedStock,
          expiresAt: input.expiresAt,
          actorId,
        });
      }

      // 073: a person typing this row's units is a physical change on the
      // shelf — the total moves by the same delta, in this transaction, so
      // unallocated is untouched. (`opts.totalTo` = QS sync of a sole owner:
      // the total is SET to QS's figure instead.)
      if (opts?.totalTo !== undefined) {
        await tx.skuList.update({
          where: { id: current.skuListId },
          data: { stock: opts.totalTo },
        });
      } else {
        await moveTotals(tx, [[current.skuListId, input.stock - input.expectedStock]]);
      }

      const row = await tx.productSku.findUniqueOrThrow({
        where: { id },
        include: {
        country: { select: { code: true } },
        skuList: { select: { code: true } },
      },
      });

      // The offer's `availableUnits` rollup is what the storefront and the
      // products list read. Recomputed from the rows in the SAME transaction as
      // the change that invalidated it — an accumulated +5 that drifts is a
      // product that claims stock it does not have, and nothing ever notices
      // because nothing ever recomputes it.
      const agg = await tx.productSku.aggregate({
        where: {
          productId,
          countryId: row.countryId,
          ownerKey: 0,
          active: true,
          deletedAt: null,
        },
        _sum: { stock: true },
      });
      await tx.productCountryOffer.update({
        where: { productId_countryId: { productId, countryId: row.countryId } },
        data: { availableUnits: agg._sum.stock ?? 0 },
      });

      return row;
    });

    await this.invalidate();
    if (opts?.manual) await this.perishable.invalidate(productId);

    const delta = input.stock - input.expectedStock;
    this.activity.record({
      action: 'sku.stock_changed',
      entityType: 'sku',
      entityId: input.skuId,
      entityLabel: current.skuList.code,
      summary:
        `${current.skuList.code}: ${input.expectedStock} → ${input.stock} units ` +
        `(${delta >= 0 ? '+' : ''}${delta})` +
        (input.reason ? ` — ${input.reason}` : ''),
      actorId,
      diff: {
        stock: [input.expectedStock, input.stock],
        ...(input.virtualStock === updated.virtualStock && input.virtualStock === input.stock
          ? {}
          : { virtualStock: [null, input.virtualStock] }),
      },
    });

    // A manual figure is a stock movement — freshen the Reports section's cache
    // (shared `reports` namespace: `/reports` and Stock Management both read it).
    // Order-driven moves already bump it from the transition write paths.
    void this.cache.bumpVersion('reports');

    // An admin typing a new figure crosses bands too, and it is the one case
    // where a DOWNWARD crossing is deliberate. It still notifies: the person
    // who typed it is stripped out as the actor, but the rest of the stock team
    // has not seen it. Fire-and-forget — the stock itself is already saved, so
    // a failure here must not turn a successful adjustment into an error.
    void this.stockBands.applyAndPublish([id], actorId);

    return toStockSku(
      updated,
      await this.merchantNames(
        [updated.merchantId],
        await this.canSeeMerchantName(actorId),
      ),
    );
  }

  // ── 073: physical SKUs (sku_list) — read, edit total, allocate ─────────────

  /**
   * The physical SKUs behind one product (the table under the Drop-shipping /
   * Services checkboxes), or behind an explicit id list (the bulk Allocate
   * pop-up), or every one with something unallocated (`onlyUnallocated`).
   *
   * NOT CACHED: an admin-only editing surface whose next action is a write
   * decided against these exact numbers (§5.1 hard limit — the cache is never
   * the source of a mutation decision); bounded by `take`.
   */
  async skuLists(
    args: { productId?: number; ids?: string[]; onlyUnallocated?: boolean; take?: number },
    viewerId: bigint | null,
  ): Promise<SkuListEntryModel[]> {
    const take = Math.min(Math.max(1, args.take ?? 500), 1000);
    const idList = (args.ids ?? []).filter((s) => /^\d+$/.test(s)).map((s) => BigInt(s));
    // A physical SKU with no live owner row can be neither allocated, edited, sold nor deleted — it does not exist
    // at application level, so it is never listed (its units stay in the table and return with a restored owner).
    const where: Prisma.Sql[] = [
      Prisma.sql`p.deleted_at IS NULL`,
      Prisma.sql`EXISTS (SELECT 1 FROM product_skus o WHERE o.sku_list_id = l.id AND o.deleted_at IS NULL)`,
    ];
    if (args.productId != null) where.push(Prisma.sql`l.product_id = ${args.productId}`);
    if (idList.length) where.push(Prisma.sql`l.id IN (${Prisma.join(idList)})`);
    if (args.productId == null && !idList.length && !args.onlyUnallocated) return [];
    // Something to allocate AND somebody to give it to: a SKU with no live owner row is not allocatable, so it is not listed.
    const having = args.onlyUnallocated
      ? Prisma.sql`HAVING unallocated <> 0 AND EXISTS (SELECT 1 FROM product_skus o WHERE o.sku_list_id = l.id AND o.deleted_at IS NULL)`
      : Prisma.empty;
    const lists = await this.db.$queryRaw<
      Array<{
        id: bigint;
        code: string;
        product_id: number;
        title_en: string;
        country_code: string;
        is_dropshipping: number;
        is_services: number;
        stock: number;
        unallocated: number | bigint;
      }>
    >(Prisma.sql`
      SELECT l.id, l.code, l.product_id, p.title_en, c.code AS country_code,
             l.is_dropshipping, l.is_services, l.stock,
             CAST(l.stock - COALESCE((SELECT SUM(s.stock) FROM product_skus s
                 WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL), 0) AS SIGNED) AS unallocated
        FROM sku_list l
        JOIN products p ON p.id = l.product_id
        JOIN countries c ON c.id = l.country_id
       WHERE ${Prisma.join(where, ' AND ')}
       ${having}
       ORDER BY l.product_id, l.code
       LIMIT ${take}`);
    if (lists.length === 0) return [];
    const rows = await this.db.productSku.findMany({
      where: { skuListId: { in: lists.map((l) => l.id) }, deletedAt: null },
      orderBy: [{ saleType: 'asc' }, { merchantKey: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        skuListId: true,
        saleType: true,
        merchantId: true,
        ownerKey: true,
        varietyKey: true,
        stock: true,
        active: true,
        country: { select: { code: true } },
      },
    });
    const names = await this.merchantNames(
      rows.map((r) => r.merchantId),
      await this.canSeeMerchantName(viewerId),
    );
    const byList = new Map<string, SkuListOwnerModel[]>();
    for (const r of rows) {
      const k = r.skuListId.toString();
      const list = byList.get(k) ?? [];
      list.push({
        skuId: r.id.toString(),
        saleType: r.saleType,
        merchantName: r.merchantId ? names.get(String(r.merchantId)) ?? `#${r.merchantId}` : undefined,
        variety: r.varietyKey ? r.varietyKey.split('|').map((p) => p.split(':')[1] ?? p).join(' / ') : undefined,
        countryCode: r.country.code,
        stock: r.stock,
        editable: r.ownerKey === 0n,
        active: r.active,
      });
      byList.set(k, list);
    }
    return lists.map((l) => ({
      id: l.id.toString(),
      code: l.code,
      productId: Number(l.product_id),
      productTitle: l.title_en,
      countryCode: l.country_code,
      isDropshipping: Number(l.is_dropshipping) === 1,
      isServices: Number(l.is_services) === 1,
      stock: Number(l.stock),
      unallocated: Number(l.unallocated),
      owners: byList.get(l.id.toString()) ?? [],
    }));
  }

  /** Physical SKUs with units left to allocate (either sign) — the Allocate button's badge. */
  async countToAllocate(): Promise<number> {
    const [r] = await this.db.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) n
        FROM sku_list l
        JOIN products p ON p.id = l.product_id
       WHERE p.deleted_at IS NULL
         AND EXISTS (SELECT 1 FROM product_skus o WHERE o.sku_list_id = l.id AND o.deleted_at IS NULL)
         AND l.stock <> COALESCE((SELECT SUM(s.stock) FROM product_skus s
                                   WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL), 0)`;
    return Number(r?.n ?? 0);
  }

  /**
   * Edit a physical TOTAL (the SKU table on the product page). Only the total
   * moves; the owners' rows do not — the difference becomes unallocated, and
   * the page opens Allocate. With exactly one live, editable owner there is
   * nothing to decide, so that owner moves with it (same rule as a QS sync).
   */
  async setSkuListTotal(
    input: SkuListSetTotalInput,
    actorId: bigint | null,
  ): Promise<SkuListEntryModel> {
    const listId = BigInt(input.skuListId);
    const sole = await this.db.$transaction(async (tx) => {
      const locked = (await lockForAllocation(tx, [listId])).get(listId);
      if (!locked) throw AppException.notFound('That SKU does not exist.');
      if (locked.total !== input.expectedStock) {
        throw AppException.conflict(
          `The stock of ${locked.code} changed while this page was open — it is now ${locked.total}. Reload before editing it.`,
        );
      }
      const editable = locked.rows.filter((r) => r.ownerKey === 0n);
      if (locked.rows.length === 1 && editable.length === 1) {
        // One owner: hand back to the single-row writer after the lock is
        // released — it moves row + total together.
        return { skuId: editable[0].skuId, stock: editable[0].stock, code: locked.code, productId: locked.productId };
      }
      await tx.skuList.update({ where: { id: listId }, data: { stock: input.stock } });
      return null;
    });
    if (sole) {
      const row = await this.db.productSku.findUniqueOrThrow({
        where: { id: BigInt(sole.skuId) },
        select: { virtualStock: true },
      });
      await this.adjustStock(
        sole.productId,
        {
          skuId: sole.skuId,
          stock: input.stock,
          virtualStock: Math.max(0, row.virtualStock + (input.stock - sole.stock)),
          expectedStock: sole.stock,
          reason: 'Physical stock edited',
          expiresAt: input.expiresAt,
        },
        actorId,
        { totalTo: input.stock, manual: true },
      );
    } else {
      this.activity.record({
        action: 'sku_list.stock_changed',
        entityType: 'sku_list',
        entityId: input.skuListId,
        entityLabel: null,
        summary: `Physical stock ${input.expectedStock} → ${input.stock}`,
        actorId,
        diff: { stock: [input.expectedStock, input.stock] },
      });
      await this.invalidate();
    }
    const [entry] = await this.skuLists({ ids: [input.skuListId] }, actorId);
    if (!entry) throw AppException.notFound('That SKU does not exist.');
    return entry;
  }

  /**
   * One owner row's stock typed directly on the product page.
   *
   *   sole owner of the physical SKU → the row AND the total follow (nothing
   *     to decide, no confirmation);
   *   several owners → the change is an allocation of ±d: it draws on (or
   *     returns to) what is unallocated, and whatever goes beyond that changes
   *     the physical total — refused until the person confirms.
   */
  async setRowStock(input: SkuRowStockInput, actorId: bigint | null): Promise<SkuListEntryModel> {
    const id = BigInt(input.skuId);
    const row = await this.db.productSku.findFirst({
      where: { id, deletedAt: null },
      select: { productId: true, skuListId: true, stock: true, virtualStock: true, ownerKey: true },
    });
    if (!row) throw AppException.notFound('That SKU does not exist.');
    if (row.ownerKey !== 0n) {
      throw AppException.forbidden("That SKU is a seller's own stock — not ours to edit.");
    }
    if (row.stock !== input.expectedStock) {
      throw AppException.conflict(
        `This SKU's stock changed while the page was open — it is now ${row.stock}. Reload before editing it.`,
      );
    }
    const d = input.stock - row.stock;
    if (d !== 0) {
      const live = await this.db.productSku.count({ where: { skuListId: row.skuListId, deletedAt: null } });
      if (live === 1) {
        await this.adjustStock(
          row.productId,
          {
            skuId: input.skuId,
            stock: input.stock,
            virtualStock: input.virtualStock ?? Math.max(0, row.virtualStock + d),
            expectedStock: row.stock,
            reason: 'Stock edited',
            expiresAt: input.expiresAt,
          },
          actorId,
          { manual: true },
        );
      } else {
        const list = await this.db.skuList.findUniqueOrThrow({
          where: { id: row.skuListId },
          select: { stock: true },
        });
        await this.allocate(
          {
            items: [
              {
                skuListId: row.skuListId.toString(),
                expectedStock: list.stock,
                moves: [{ skuId: input.skuId, qty: d, expiresAt: input.expiresAt }],
              },
            ],
            confirmExcess: input.confirmExcess,
          },
          actorId,
          { dateEveryIncrease: true },
        );
      }
    }
    // Public (storefront) stock, set exactly — after the real stock has landed,
    // so a refused / cancelled stock change never leaves a half-applied edit.
    if (input.virtualStock !== undefined) {
      const cur = await this.db.productSku.findUniqueOrThrow({
        where: { id },
        select: { stock: true, virtualStock: true },
      });
      if (cur.virtualStock !== input.virtualStock) {
        await this.adjustStock(
          row.productId,
          {
            skuId: input.skuId,
            stock: cur.stock,
            virtualStock: input.virtualStock,
            expectedStock: cur.stock,
            reason: 'Public stock edited',
          },
          actorId,
        );
      }
    }
    const [entry] = await this.skuLists({ ids: [row.skuListId.toString()] }, actorId);
    if (!entry) throw AppException.notFound('That SKU does not exist.');
    return entry;
  }

  /**
   * Change ONE owner row's SKU code (the stock page's SKU edit).
   *
   * The row MOVES to the physical SKU of that code — created if it is new — and
   * carries its own units with it: the old total loses them, the new one gains
   * them. With a single owner this is simply a rename; with several, the others
   * keep the old code. A code that belongs to another product, a different
   * variant, or that this owner already holds is refused with a named error.
   * An emptied physical SKU is removed (refused while it still holds
   * unallocated units, so none vanish).
   */
  async setRowCode(input: SkuRowCodeInput, actorId: bigint | null): Promise<SkuListEntryModel> {
    const code = input.code.trim();
    if (!code) throw AppException.validation('A SKU code is required.');
    const id = BigInt(input.skuId);
    const row = await this.db.productSku.findFirst({
      where: { id, deletedAt: null },
      select: {
        productId: true,
        countryId: true,
        skuListId: true,
        stock: true,
        saleType: true,
        merchantKey: true,
        varietyKey: true,
        ownerKey: true,
        skuList: { select: { code: true } },
      },
    });
    if (!row) throw AppException.notFound('That SKU does not exist.');
    if (row.ownerKey !== 0n) {
      throw AppException.forbidden("That SKU is a seller's own stock — not ours to edit.");
    }
    const old = row.skuList.code;
    let newListId = row.skuListId;
    if (code !== old) {
      newListId = await this.db.$transaction(async (tx) => {
        const listId = await resolveOrCreate(tx, {
          countryId: row.countryId,
          code,
          productId: row.productId,
          varietyKey: row.varietyKey,
        });
        const clash = await tx.productSku.findFirst({
          where: { skuListId: listId, saleType: row.saleType, merchantKey: row.merchantKey, id: { not: id } },
          select: { id: true },
        });
        if (clash) {
          throw AppException.validation(
            row.saleType === 'wholesale'
              ? `SKU "${code}" is already used by this merchant. Choose a different code.`
              : `SKU "${code}" is already used under Drop-shipping. Choose a different code.`,
          );
        }
        await tx.productSku.update({ where: { id }, data: { skuListId: listId } });
        await moveTotals(tx, [
          [row.skuListId, -row.stock],
          [listId, row.stock],
        ]);
        await refreshFlags(tx, [row.skuListId, listId]);
        await dropOrphans(tx, [row.skuListId]);
        return listId;
      });
      this.activity.record({
        action: 'sku.code_changed',
        entityType: 'sku',
        entityId: input.skuId,
        entityLabel: code,
        summary: `${old} → ${code}`,
        actorId,
        diff: { code: [old, code] },
      });
      await this.invalidate();
      await this.dropPickedSkus(row.productId);
      void this.cache.bumpVersion('reports');
    }
    const [entry] = await this.skuLists({ ids: [newListId.toString()] }, actorId);
    if (!entry) throw AppException.notFound('That SKU does not exist.');
    return entry;
  }

  /**
   * Allocate unallocated units to owners — one SKU or many, ONE transaction.
   *
   * Rows and totals are locked (rows first, then totals — the order every
   * stock writer uses), the plan is priced by `planAllocation` (sku-list.math),
   * and an over-allocation is refused unless `confirmExcess` — the warning
   * pop-up the person confirmed. Each moved row writes the same
   * `sku.stock_changed` activity as a manual edit, so it appears in Stock
   * Movements under the person who did it. Public stock moves with real stock
   * (the gap is kept), and each touched market's `availableUnits` is
   * recomputed in the same transaction.
   */
  async allocate(
    input: SkuListAllocateInput,
    actorId: bigint | null,
    /** Direct row stock edit: every unit added to the row is dated, not just the excess. */
    opts?: { dateEveryIncrease?: boolean },
  ): Promise<SkuListEntryModel[]> {
    const listIds = [...new Set(input.items.map((i) => BigInt(i.skuListId)))];
    if (listIds.length !== input.items.length) {
      throw AppException.validation('Each SKU may appear once per allocation.');
    }
    const logs: Array<{ skuId: string; code: string; from: number; to: number; totalDelta: number }> = [];
    const bandIds: bigint[] = [];
    const perishableProducts = new Set<number>();
    await this.db.$transaction(async (tx) => {
      const locked = await lockForAllocation(tx, listIds);
      const offers = new Set<string>();
      for (const item of input.items) {
        const id = BigInt(item.skuListId);
        const l = locked.get(id);
        if (!l) throw AppException.notFound('That SKU does not exist.');
        if (l.total !== item.expectedStock) {
          throw AppException.conflict(
            `The stock of ${l.code} changed while this window was open — it is now ${l.total}. Reload and allocate again.`,
          );
        }
        const moves = new Map<string, number>();
        const expiries = new Map<string, Date>();
        for (const m of item.moves) {
          moves.set(m.skuId, (moves.get(m.skuId) ?? 0) + m.qty);
          if (m.expiresAt) expiries.set(m.skuId, m.expiresAt);
        }
        for (const [skuId, n] of moves) {
          const row = l.rows.find((r) => r.skuId === skuId);
          if (row && row.ownerKey !== 0n && n !== 0) {
            throw AppException.forbidden(
              `${l.code}: a seller's own units are their record of goods held — they cannot be allocated.`,
            );
          }
        }
        let plan;
        try {
          plan = planAllocation(l.total, l.rows, moves, input.confirmExcess);
        } catch (e) {
          if (e instanceof AllocationError) {
            throw AppException.validation(`${l.code}: ${e.message}`, {
              rule: input.confirmExcess ? 'allocation_invalid' : 'allocation_excess',
              // What the physical total WOULD become — the pop-up shows just this.
              code: l.code,
              oldTotal: l.total,
              newTotal: l.total + (e.excessInfo?.totalDelta ?? 0),
            });
          }
          throw e;
        }
        // Perishable: only the confirmed EXCESS is new physical units — it is
        // dated across the raised rows; units from unallocated stay undated.
        let excessLeft = opts?.dateEveryIncrease ? Number.MAX_SAFE_INTEGER : plan.totalDelta;
        for (const r of plan.rows) {
          const d = r.to - r.from;
          const done = await tx.$executeRaw`
            UPDATE product_skus
               SET stock = ${r.to},
                   virtual_stock = GREATEST(CAST(virtual_stock AS SIGNED) + ${d}, 0),
                   on_request = 0
             WHERE id = ${BigInt(r.skuId)} AND stock = ${r.from} AND owner_key = 0`;
          if (done === 0) {
            throw AppException.conflict(`${l.code}: an owner's stock moved meanwhile. Reload and allocate again.`);
          }
          if (excessLeft > 0 && d > 0) {
            const dated = Math.min(d, excessLeft);
            excessLeft -= dated;
            const owner = await tx.productSku.findUniqueOrThrow({
              where: { id: BigInt(r.skuId) },
              select: { productId: true },
            });
            await this.perishable.assertAndRecordIncrease(tx, {
              productId: owner.productId,
              skuId: BigInt(r.skuId),
              delta: dated,
              expiresAt: expiries.get(r.skuId),
              actorId,
            });
            perishableProducts.add(owner.productId);
          }
          bandIds.push(BigInt(r.skuId));
          logs.push({ skuId: r.skuId, code: l.code, from: r.from, to: r.to, totalDelta: 0 });
        }
        if (plan.totalDelta !== 0) {
          await tx.$executeRaw`UPDATE sku_list SET stock = stock + ${plan.totalDelta} WHERE id = ${id}`;
          logs.push({ skuId: '', code: l.code, from: l.total, to: l.total + plan.totalDelta, totalDelta: plan.totalDelta });
        }
        const touchedRows = await tx.productSku.findMany({
          where: { id: { in: plan.rows.map((r) => BigInt(r.skuId)) } },
          select: { productId: true, countryId: true },
        });
        for (const t of touchedRows) offers.add(`${t.productId}:${t.countryId}`);
      }
      for (const k of offers) {
        const [productId, countryId] = k.split(':').map(Number);
        const agg = await tx.productSku.aggregate({
          where: { productId, countryId, ownerKey: 0, saleType: 'dropshipping', active: true, deletedAt: null },
          _sum: { stock: true },
        });
        await tx.productCountryOffer.updateMany({
          where: { productId, countryId },
          data: { availableUnits: agg._sum.stock ?? 0 },
        });
      }
    });

    for (const g of logs) {
      if (g.skuId) {
        this.activity.record({
          action: 'sku.stock_changed',
          entityType: 'sku',
          entityId: g.skuId,
          entityLabel: g.code,
          summary: `${g.code}: ${g.from} → ${g.to} units (${g.to - g.from >= 0 ? '+' : ''}${g.to - g.from}) — allocated`,
          actorId,
          diff: { stock: [g.from, g.to] },
        });
      } else {
        this.activity.record({
          action: 'sku_list.stock_changed',
          entityType: 'sku_list',
          entityId: null,
          entityLabel: g.code,
          summary: `${g.code}: physical stock ${g.from} → ${g.to} (confirmed over-allocation)`,
          actorId,
          diff: { stock: [g.from, g.to] },
        });
      }
    }
    await this.invalidate();
    for (const pid of perishableProducts) await this.perishable.invalidate(pid);
    void this.cache.bumpVersion('reports');
    if (bandIds.length) void this.stockBands.applyAndPublish(bandIds, actorId);
    return this.skuLists({ ids: input.items.map((i) => i.skuListId) }, actorId);
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  /**
   * Lost-update guard, shared by all three edit pages.
   *
   * Compared to the SECOND because MySQL TIMESTAMP(0) holds no sub-second part
   * and the ISO string round-trips through the client, where a millisecond
   * would be invented and then never match.
   */
  private assertUnchanged(seenIso: string | undefined, stored: Date): void {
    if (!seenIso) return;
    const seen = new Date(seenIso).getTime();
    if (Number.isNaN(seen)) throw AppException.validation('Malformed updatedAt token.');
    if (Math.floor(seen / 1000) !== Math.floor(stored.getTime() / 1000)) {
      throw AppException.conflict(
        'This product was changed by someone else while you were editing. Reload to see their version before saving yours.',
      );
    }
  }

  /**
   * Markets-page offer → the shape `prepareOffer` validates.
   *
   * `canStock` is the gate on the two per-SKU stock fields: for a caller without
   * `products.stock` they are FORCED to `undefined` here regardless of what the
   * client sent, so `writeOffer` leaves every existing count alone and every new
   * row starts at zero. The UI already disables the field for them — this is the
   * line that makes the disable a guarantee.
   */
  private widen(o: ProductMarketOfferInput, canStock: boolean): AnyOfferInput {
    return {
      ...o,
      // The markets page now carries BOTH lanes, so the row's own `saleType` is
      // authoritative. It used to be pinned to 'dropshipping' here because that
      // page had no Wholesale table — with one, pinning would silently rewrite
      // every merchant's row into a platform row on the next save, which is the
      // worst possible way for stock to change owner.
      //
      // The default still lands on 'dropshipping' (ProductMarketSkuInput), so an
      // older client that sends no type behaves exactly as before.
      skus: o.skus.map((s) => ({
        ...s,
        saleType: s.saleType as 'dropshipping' | 'wholesale',
        // Permission gate — not "trust the client because the UI disables it".
        stock: canStock ? (s.stock ?? undefined) : undefined,
        virtualStock: canStock ? (s.virtualStock ?? undefined) : undefined,
      })),
    };
  }

  /**
   * Replace every money field with what the database already holds.
   *
   * For a caller without `products.pricing`. Reading the stored values back —
   * rather than nulling them — matters: the offer upsert writes whole rows, so
   * a dropped field would not be "left alone", it would be written as NULL, and
   * a user editing the variant matrix would wipe every price on the product.
   */
  private async stripPrices(
    productId: number,
    offers: PreparedOffer[],
  ): Promise<PreparedOffer[]> {
    const stored = await this.db.productCountryOffer.findMany({
      where: { productId, deletedAt: null },
      select: {
        countryId: true,
        defaultTraderPrice: true,
        compareAtPrice: true,
        deliveryFeeOverride: true,
        rtoFeeOverride: true,
        callcenterFeeOverride: true,
        markupMinBp: true,
        markupMaxBp: true,
        skus: {
          where: { deletedAt: null, ownerKey: 0 },
          select: { varietyKey: true, traderPrice: true },
        },
      },
    });
    const byCountry = new Map(stored.map((o) => [o.countryId, o]));
    const money = (d: Prisma.Decimal | null): string | undefined =>
      d === null ? undefined : d.toFixed(2);

    return offers.map((offer) => {
      const prev = byCountry.get(offer.countryId);
      const prices = new Map(prev?.skus.map((s) => [s.varietyKey, s.traderPrice]) ?? []);
      return {
        ...offer,
        defaultTraderPrice: money(prev?.defaultTraderPrice ?? null),
        compareAtPrice: money(prev?.compareAtPrice ?? null),
        deliveryFeeOverride: money(prev?.deliveryFeeOverride ?? null),
        rtoFeeOverride: money(prev?.rtoFeeOverride ?? null),
        callcenterFeeOverride: money(prev?.callcenterFeeOverride ?? null),
        markupMinBp: prev?.markupMinBp ?? undefined,
        markupMaxBp: prev?.markupMaxBp ?? undefined,
        skus: offer.skus.map((s) => ({
          ...s,
          // A NEW combination has no stored price to preserve, so it is created
          // priceless and stays that way until someone who may price it does.
          traderPrice: money(prices.get(s.varietyKey) ?? null),
        })),
      };
    });
  }

  /**
   * The three version bumps every product write performs, plus the storefront
   * publish, in one place.
   *
   * This is the method behind "I changed the title and the marketplace still
   * showed the old one". The bumps made the API correct immediately and always
   * did; what was missing was the second tier — `products-frontend` caches the
   * API's responses itself, and nothing told it to drop them.
   */
  /** Integrations keep the SKU codes they picked in Redis; a saved code may have changed one. */
  private async dropPickedSkus(productId: number): Promise<void> {
    await dropPickedSkusOfProduct(this.db, this.cache, productId).catch((e: unknown) =>
      this.logger.error(`picked products cache not dropped for product ${productId}: ${String(e)}`),
    );
  }

  private async invalidate(): Promise<void> {
    await Promise.all([
      this.cache.bumpVersion('catalog'),
      this.cache.bumpVersion('admincount'),
      this.cache.bumpVersion('export'),
      // A product/SKU write also changes what the Stock Management roster,
      // Reports and Insights show (they join product + sku) and what a public
      // landing page renders (price, availability). Those are separate version
      // namespaces, so before this a status/price/availability edit reached the
      // Products table instantly and the other tables only when a TTL expired.
      this.cache.bumpVersion('reports'),
      this.cache.bumpVersion('insights'),
      this.cache.bumpVersion('lp'),
      // The order product picker (`ord:picker:v{sellcfg}`, 6h) lists products;
      // a created / renamed / deactivated product must show up there at once.
      this.cache.bumpVersion('sellcfg'),
    ]);
    this.storefront.publish(['catalog']);
  }


  /**
   * One market and its SKU rows.
   *
   * The offer is upserted on (productId, countryId) — its natural key — so a
   * market that was previously deactivated is REVIVED rather than colliding
   * with the unique index.
   */
  private async writeOffer(
    tx: Prisma.TransactionClient,
    productId: number,
    offer: PreparedOffer,
    sortOrder: number,
    titleEn: string,
    /**
     * The sale types this caller's payload is authoritative for. Only rows of
     * these types may be deactivated when the payload stops mentioning them —
     * see the `gone` computation below for why a caller that cannot see a tab
     * must not be allowed to retire it.
     */
    reconcile: readonly string[] = ['dropshipping', 'wholesale'],
    /**
     * When present, every EXISTING platform SKU whose real count changes on
     * this write is appended here — so `saveMarkets` can emit one
     * `sku.stock_changed` activity entry per move after the transaction commits.
     * Left undefined by the create-wizard call site, which has no prior counts
     * to diff against.
     */
    stockLog?: SkuStockDelta[],
    /** Present on the Markets & SKUs save only: perishable increases need the SKU's `expiresAt`. */
    perishable?: { actorId: bigint | null },
  ): Promise<void> {
    const offerData = {
      shipsFromCountryId: offer.shipsFromCountryId,
      defaultTraderPrice: decimalOrNull(offer.defaultTraderPrice, 'Default price'),
      compareAtPrice: decimalOrNull(offer.compareAtPrice, 'Compare-at price'),
      deliveryFeeOverride: decimalOrNull(offer.deliveryFeeOverride, 'Delivery fee'),
      rtoFeeOverride: decimalOrNull(offer.rtoFeeOverride, 'Return fee'),
      callcenterFeeOverride: decimalOrNull(offer.callcenterFeeOverride, 'Call-center fee'),
      markupMinBp: offer.markupMinBp ?? null,
      markupMaxBp: offer.markupMaxBp ?? null,
      active: offer.active,
      sortOrder: offer.sortOrder || sortOrder,
      deletedAt: null,
      deletedBy: null,
      deletedBatch: null,
    };

    await tx.productCountryOffer.upsert({
      where: {
        productId_countryId: { productId, countryId: offer.countryId },
      },
      create: { productId, countryId: offer.countryId, ...offerData },
      update: offerData,
    });

    // PLATFORM rows only. A seller's share (ownerKey != 0) is never read into
    // this comparison and therefore can never be deactivated by it.
    const existing = await tx.productSku.findMany({
      // Tombstoned rows are READ too: `uq_sku_combo` ignores `deleted_at`, so a
      // soft-deleted row still occupies its (country, variety, lane, merchant)
      // seat. Matching only live rows made a re-added SKU try to INSERT into
      // that seat and die on a raw duplicate-key error. A tombstone that
      // matches the lane is REVIVED by the update branch below instead.
      where: { productId, countryId: offer.countryId, ownerKey: 0 },
      select: {
        id: true,
        deletedAt: true,
        skuListId: true,
        skuList: { select: { code: true } },
        varietyKey: true,
        saleType: true,
        merchantKey: true,
        // Diffed against the incoming count: the activity log AND the physical
        // total (073) both move by exactly that difference.
        stock: true,
      },
    });
    // 073 — what this save does to each physical total, applied once at the
    // end of the offer in the same transaction. `touched` = lists whose lane
    // flags may change; `left` = lists a row moved away from (orphan check).
    const totals = new Map<bigint, number>();
    const addTotal = (listId: bigint, d: number): void => {
      totals.set(listId, (totals.get(listId) ?? 0) + d);
    };
    const touched = new Set<bigint>();
    const left = new Set<bigint>();
    /** A (list, lane, merchant) seat already taken by ANOTHER row → named error. */
    const assertSeatFree = async (
      listId: bigint,
      saleType: string,
      merchantKey: bigint,
      code: string,
      exceptId?: bigint,
    ): Promise<void> => {
      const clash = await tx.productSku.findFirst({
        where: {
          skuListId: listId,
          saleType: saleType as 'dropshipping' | 'wholesale',
          merchantKey,
          ...(exceptId !== undefined ? { id: { not: exceptId } } : {}),
        },
        select: { id: true, deletedAt: true },
      });
      if (clash?.deletedAt) {
        throw AppException.validation(
          `SKU "${code}" already exists but is ARCHIVED (soft-deleted, SKU #${clash.id}). Restore it from Archive → SKUs instead of adding it again.`,
        );
      }
      if (clash) {
        throw AppException.validation(
          saleType === 'wholesale'
            ? `SKU "${code}" is already used by this merchant under Services. The same code may be reused for a DIFFERENT merchant or under Drop-shipping, but not twice in one place.`
            : `SKU "${code}" is already used under Drop-shipping. The same code may be reused under Services, but not twice in one place.`,
        );
      }
    };
    /**
     * THE MATCHING KEY IS THE LANE, NOT THE COMBINATION (012).
     *
     * "Black / M" can now be up to N+1 rows in one market: ours, plus one per
     * merchant. Keying this map on `varietyKey` alone would make the first of
     * them shadow the rest — the second merchant's stock would overwrite the
     * first merchant's row instead of creating its own, and one of them would
     * lose his goods to an edit of somebody else's.
     */
    const laneOf = (saleType: string, merchantKey: bigint, varietyKey: string): string =>
      `${saleType}|${merchantKey}|${varietyKey}`;
    const byKey = new Map(
      existing.map((s) => [laneOf(s.saleType, s.merchantKey, s.varietyKey), s.id]),
    );
    const priorByLane = new Map(
      existing.map((s) => [laneOf(s.saleType, s.merchantKey, s.varietyKey), s]),
    );
    const wanted = new Set<string>();

    // Looked up at most once per offer, and only if a new SKU is actually
    // created — most saves touch zero new rows (they are edits to existing
    // SKUs), so this stays off the hot path.
    let countryCode: string | undefined;

    // Perishable products only: an existing row's delta is taken from its
    // stock re-read under FOR UPDATE (product_skus before sku_list, as everywhere).
    const perishableProduct =
      perishable !== undefined &&
      offer.skus.some((s) => s.stock !== undefined) &&
      (await tx.product.findUnique({ where: { id: productId }, select: { perishable: true } }))?.perishable === true;

    for (const sku of offer.skus) {
      const merchantKey = sku.merchantId ? BigInt(sku.merchantId) : 0n;
      const lane = laneOf(sku.saleType, merchantKey, sku.varietyKey);
      wanted.add(lane);
      const id = byKey.get(lane);
      // Drop-shipping: the price is a MUST. Services (wholesale): optional.
      if (
        sku.saleType !== 'wholesale' &&
        sku.traderPrice != null &&
        sku.traderPrice.trim() === ''
      ) {
        throw AppException.validation(
          'Enter a price for every Drop-shipping SKU — one of them is blank.',
        );
      }
      const skuData = {
        varietyJson: sku.varietyJson,
        traderPrice: decimalOrNull(sku.traderPrice, 'SKU price'),
        // OMITTED, not defaulted, when the caller sent no traderId at all —
        // same shape as `stock` below. A save that doesn't mention this row's
        // trader must leave it alone; writing `null` here on every plain save
        // is how an existing SKU's trader assignment gets silently erased.
        // Drop-shipping only — a wholesale row is a merchant's own goods, not
        // one of ours to attribute to a trader.
        ...(sku.traderId === undefined
          ? {}
          : { traderId: sku.saleType === 'wholesale' ? null : sku.traderId }),
        // OMITTED, not defaulted, when the caller does not own stock. Writing
        // `stock: 0` here because the markets page never sent one is how a
        // catalog edit silently empties a warehouse.
        ...(sku.stock === undefined
          ? {}
          : { stock: sku.stock, virtualStock: sku.virtualStock ?? sku.stock }),
        shippingLaneId: sku.shippingLaneId ?? null,
        active: sku.active,
      };
      if (id !== undefined) {
        // Keyed on the id we just read INSIDE this transaction, so the row
        // cannot have been repointed underneath us.
        const prior = priorByLane.get(lane);
        const revive = prior!.deletedAt !== null;
        let lockedStock = prior!.stock;
        if (perishableProduct && sku.stock !== undefined) {
          const [cur] = await tx.$queryRaw<{ stock: number }[]>`
            SELECT stock FROM product_skus WHERE id = ${id} FOR UPDATE`;
          lockedStock = Number(cur?.stock ?? prior!.stock);
        }
        if (
          stockLog &&
          sku.stock !== undefined &&
          prior &&
          prior.stock !== sku.stock
        ) {
          stockLog.push({
            skuId: String(id),
            code: prior.skuList.code,
            from: prior.stock,
            to: sku.stock,
          });
        }
        // A code the admin deliberately retyped is honoured, not silently
        // reverted. Auto-generation only ever FILLS the box for a brand-new
        // row (the `else` branch below) — it must never fight the admin for
        // a value he already touched. Checked for uniqueness the same way a
        // create is: NOT NULL/unique per (code, saleType, merchant), so a
        // typo that collides with another product fails with a named error
        // instead of a raw duplicate-key one.
        //
        // 073: a retyped code MOVES the row to that code's physical SKU
        // (created if new). The row carries its own units with it — the old
        // total loses them, the new total gains them — and the old entry is
        // dropped if nothing points at it any more.
        const trimmedCode = sku.code?.trim();
        const codeChanged = !!trimmedCode && !!prior && trimmedCode !== prior.skuList.code;
        let listId = prior!.skuListId;
        if (codeChanged) {
          listId = await resolveOrCreate(tx, {
            countryId: offer.countryId,
            code: trimmedCode,
            productId,
            varietyKey: sku.varietyKey,
          });
          await assertSeatFree(listId, sku.saleType, merchantKey, trimmedCode, id);
          addTotal(prior!.skuListId, -prior!.stock);
          addTotal(listId, sku.stock ?? prior!.stock);
          left.add(prior!.skuListId);
          touched.add(prior!.skuListId);
        } else if (sku.stock !== undefined && prior && sku.stock !== prior.stock) {
          addTotal(listId, sku.stock - prior.stock);
        }
        touched.add(listId);
        await tx.productSku.update({
          where: { id },
          data: {
            ...skuData,
            ...(codeChanged ? { skuListId: listId } : {}),
            ...(revive ? { deletedAt: null, deletedBy: null, deletedBatch: null } : {}),
          },
        });
        if (perishable && sku.stock !== undefined) {
          await this.perishable.assertAndRecordIncrease(tx, {
            productId,
            skuId: id,
            delta: sku.stock - lockedStock,
            expiresAt: sku.expiresAt,
            actorId: perishable.actorId,
          });
        }
      } else {
        if (countryCode === undefined) {
          const country = await tx.country.findUnique({
            where: { id: offer.countryId },
            select: { code: true },
          });
          // A missing country here would already have failed FK validation on
          // the offer upsert above — this fallback only guards a defensive
          // read, never a real code path.
          countryCode = country?.code ?? 'XX';
        }
        const newCode = sku.code?.trim()
          ? sku.code.trim()
          : await this.skuCode(tx, productId, offer.countryId, countryCode, titleEn);
        const newListId = await resolveOrCreate(tx, {
          countryId: offer.countryId,
          code: newCode,
          productId,
          varietyKey: sku.varietyKey,
        });
        await assertSeatFree(newListId, sku.saleType, merchantKey, newCode);
        // The new row's units are new physical units on that shelf.
        addTotal(newListId, sku.stock ?? 0);
        touched.add(newListId);
        const created = await tx.productSku.create({
          data: {
            productId,
            countryId: offer.countryId,
            /*
              A CLIENT-SUPPLIED CODE IS CHECKED, NOT TRUSTED.

              `skuCode()` below is collision-safe by construction — it suffixes
              the product id and retries against `tx` on a clash. A code that
              arrives in the payload gets NEITHER, and the admin form always
              sends one (the SKU box is pre-filled), so in practice the safe
              path was never taken on a create. Two admins creating a
              similar-titled product for the same country in the same moment
              landed on `uq_sku_code_scope` and got a raw duplicate-key error
              naming an index.

              Read inside the transaction, so it also sees rows created earlier
              in this same save. The clash is REPORTED rather than silently
              regenerated: a code is an identifier somebody may have typed on
              purpose, and rewriting it under them would put a different string
              on the picking slip than the one they entered.
            */
            //
            // 073: rows sharing a code are ONE physical SKU (sku_list) — a
            // code already on this product is joined, a new one is created.
            skuListId: newListId,
            varietyKey: sku.varietyKey,
            ownerKey: 0,
            // The type and its owner are set ONLY on create. A row cannot
            // change lanes by being edited: moving stock from drop-shipping to
            // a merchant, or between merchants, is a transfer of goods, not a
            // form field — and doing it silently on save would rewrite who owns
            // physical units.
            saleType: sku.saleType as 'dropshipping' | 'wholesale',
            merchantId: sku.merchantId ? BigInt(sku.merchantId) : null,
            merchantKey,
            // A brand-new combination holds nothing until the warehouse says
            // it does; `skuData` overrides these when the caller owns stock.
            stock: 0,
            virtualStock: 0,
            ...skuData,
          },
        });
        if (perishable && sku.stock !== undefined) {
          await this.perishable.assertAndRecordIncrease(tx, {
            productId,
            skuId: created.id,
            delta: sku.stock,
            expiresAt: sku.expiresAt,
            actorId: perishable.actorId,
          });
        }
      }
    }

    /*
      WHAT THIS CALLER IS ALLOWED TO RETIRE.

      Reconciliation deactivates rows the payload no longer mentions — correct
      when the payload IS the whole picture, catastrophic when it is not. The
      product form sends both tabs, so it owns both lanes. The markets page
      sends drop-shipping SKUs only, and without this scoping its first save
      would silently deactivate every merchant's wholesale stock on the product
      simply because it never had a wholesale tab to send.

      So a caller can only retire rows of a type it actually submits.
    */
    const gone = existing
      .filter(
        (s) =>
          s.deletedAt === null &&
          reconcile.includes(s.saleType) &&
          !wanted.has(laneOf(s.saleType, s.merchantKey, s.varietyKey)),
      )
      .map((s) => s.id);
    if (gone.length > 0) {
      // Deactivated, not deleted — the row carries stock and order history.
      await tx.productSku.updateMany({ where: { id: { in: gone } }, data: { active: false } });
    }

    // 073 — physical totals move with the rows, in this same transaction.
    await moveTotals(tx, totals);
    await refreshFlags(tx, touched);
    await dropOrphans(tx, left);

    // Rollups, in the SAME transaction as the SKU writes that changed them.
    // Recomputed from the rows rather than accumulated in JS: an increment that
    // drifts is a "from PKR 799" on a product whose cheapest SKU is 1,200, and
    // nothing ever notices because nothing ever recomputes it.
    const agg = await tx.productSku.aggregate({
      where: {
        productId,
        countryId: offer.countryId,
        ownerKey: 0,
        // DROP-SHIPPING ONLY, and this is load-bearing (012).
        //
        // These rollups are what the storefront reads: `minTraderPrice` becomes
        // the card's "from" price and `availableUnits` becomes its stock. A
        // merchant's wholesale price is a number negotiated privately with him
        // — letting it into this aggregate would publish it as our public price
        // the moment it happened to be the lowest, and would advertise his
        // warehouse as our availability.
        saleType: 'dropshipping',
        active: true,
        deletedAt: null,
      },
      _count: { _all: true },
      _min: { traderPrice: true },
      _max: { traderPrice: true },
      _sum: { stock: true },
    });

    await tx.productCountryOffer.update({
      where: { productId_countryId: { productId, countryId: offer.countryId } },
      data: {
        skuCount: agg._count._all,
        availableUnits: agg._sum.stock ?? 0,
        minTraderPrice: agg._min.traderPrice ?? null,
        maxTraderPrice: agg._max.traderPrice ?? null,
      },
    });
  }

  /**
   * `products.price`/`compare_at_price` exist so the home page and listing
   * grid — which read one flat, indexed column per card and sort/filter/
   * paginate on it (CatalogService, `idx_products_status_price`) — never pay a
   * live join across offers and SKUs on every request. That is a legitimate,
   * necessary denormalization at this table's scale.
   *
   * The bug it must never regress into: two independently-writable copies of
   * the same fact. This method is the ONLY place these two columns are
   * written, and it always DERIVES them — from the PRIMARY offer (lowest
   * sortOrder, tie-broken by lowest countryId — the identical definition
   * CatalogService and the public product page use to pick "the" country for
   * a product) — never from a form field. A product with no active offer has
   * no price to show, so both columns fall back to null rather than keep
   * whatever was last typed into a field that no longer exists in the form.
   */
  private async syncTopLevelPrice(
    tx: Prisma.TransactionClient,
    productId: number,
  ): Promise<void> {
    const primary = await tx.productCountryOffer.findFirst({
      where: { productId, active: true, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { countryId: 'asc' }],
      select: { minTraderPrice: true, compareAtPrice: true },
    });
    await tx.product.update({
      where: { id: productId },
      data: {
        price: primary?.minTraderPrice ?? null,
        compareAtPrice: primary?.compareAtPrice ?? null,
      },
    });
  }

  /**
   * Validate and canonicalise one offer's input.
   *
   * Every SKU's variety key is checked against what the product DECLARES it
   * offers. Without this, a typo creates a SKU nobody can ever select — it is
   * unreachable from the picker, invisible in the UI, and still counted in the
   * rollups the storefront prices from.
   */
  private prepareOffer(offer: AnyOfferInput, groups: VarietyGroup[]): PreparedOffer {
    if (
      offer.markupMinBp !== undefined &&
      offer.markupMaxBp !== undefined &&
      offer.markupMinBp > offer.markupMaxBp
    ) {
      throw AppException.validation('The minimum markup cannot exceed the maximum.');
    }

    const seen = new Set<string>();
    const skus = offer.skus.map((s) => {
      const { key, json } = canonicalVarietyKey(s.varietyKey, groups);
      // THE COMBINATION IS ONLY UNIQUE WITHIN ITS OWN LANE (012).
      //
      // "Black / M in Saudi Arabia" is legitimately three different rows: ours
      // to drop-ship, merchant A's wholesale stock, and merchant B's. They are
      // separate physical stock owned by separate people — which is why
      // `uq_sku_combo` now carries `sale_type` and `merchant_key` too. Deduping
      // on the variety key alone would reject the feature as if it were a typo.
      const lane = `${s.saleType}|${s.merchantId ?? 0}|${key}`;
      if (seen.has(lane)) {
        throw AppException.validation(
          s.saleType === 'wholesale'
            ? `Two wholesale SKUs describe the same combination (${key || 'no options'}) for the same merchant in one market.`
            : `Two SKUs describe the same combination (${key || 'no options'}) in one market.`,
        );
      }
      seen.add(lane);
      return { ...s, varietyKey: key, varietyJson: json } satisfies PreparedSku;
    });

    if (groups.length > 0 && skus.length === 0) {
      throw AppException.validation(
        'This product declares options but this market has no SKUs — nothing would be buyable.',
      );
    }
    return { ...offer, skus };
  }

  /**
   * `{countryCode}-{titleInitials}-{random101-999}{productId}`, e.g.
   * `SA-WH-542107` for "Wireless Headphones", country SA, product 107.
   *
   * `titleInitials` is the first alphanumeric character of each word in the
   * English title, uppercased — punctuation-only "words" contribute nothing.
   * Falls back to `X` for a title with no alphanumeric characters at all
   * (never actually reachable past `titleEn`'s own `@IsString` validation,
   * but a code generator must not throw on a weird title).
   *
   * `ProductSku.code` is unique per (code, saleType, merchant) since 012, so
   * the collision check is scoped the same way — a generated drop-shipping code
   * that happens to equal one merchant's wholesale code is NOT a collision, and
   * treating it as one would spend retries avoiding a legal value. Retries with
   * a fresh random suffix on a real clash — same retry-loop shape as
   * `uniqueSlug()` — checked against `tx` so it sees rows created earlier in
   * this same transaction, not just what was committed before it started.
   */
  /**
   * A fresh code for a new row: `${country}-${initials}-${random}${productId}`,
   * checked against the physical SKU list (073: unique per country + code).
   */
  private async skuCode(
    tx: Prisma.TransactionClient,
    productId: number,
    countryId: number,
    countryCode: string,
    titleEn: string,
  ): Promise<string> {
    const titleInitials =
      titleEn
        .split(/\s+/)
        .map((word) => word.replace(/[^a-zA-Z0-9]/g, ''))
        .filter((word) => word.length > 0)
        .map((word) => word.charAt(0).toUpperCase())
        .join('') || 'X';

    for (let n = 0; n < 50; n++) {
      const random = 101 + Math.floor(Math.random() * 899); // 101–999 inclusive
      const candidate = `${countryCode}-${titleInitials}-${random}${productId}`
        .slice(0, 64)
        .toUpperCase();
      const clash = await tx.skuList.findUnique({
        where: { countryId_code: { countryId, code: candidate } },
        select: { id: true },
      });
      if (!clash) return candidate;
    }
    throw AppException.validation('Could not derive a unique SKU code.');
  }

  private async uniqueSlug(desired: string, excludeId?: number): Promise<string> {
    const base =
      desired
        .toLowerCase()
        .normalize('NFKD')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 200) || 'product';

    for (let n = 0; n < 50; n++) {
      const candidate = n === 0 ? base : `${base}-${n}`;
      const clash = await this.db.product.findFirst({
        where: { slug: candidate },
        select: { id: true },
      });
      if (!clash || clash.id === excludeId) return candidate;
    }
    throw AppException.validation('Could not derive a unique slug for that title.');
  }

  /** Changed fields only — same rule as AdminCrudService.diff. */
  private diff(
    before: Record<string, unknown> | null,
    after: Record<string, unknown>,
  ): Record<string, [unknown, unknown]> {
    const out: Record<string, [unknown, unknown]> = {};
    for (const [k, v] of Object.entries(after)) {
      const prev = before?.[k];
      const norm = (x: unknown): unknown =>
        x instanceof Date ? x.toISOString() : (x?.toString?.() ?? x);
      if (before === null || norm(prev) !== norm(v)) out[k] = [prev ?? null, v ?? null];
    }
    return out;
  }
}

// ── Pure helpers ─────────────────────────────────────────────────────────────

interface VarietyValue {
  v: string;
  label?: Record<string, string>;
  hex?: string;
}
interface VarietyGroup {
  key: string;
  values: VarietyValue[];
}

/**
 * A SKU shaped for `writeOffer`, from either of its two callers.
 *
 * `stock`/`virtualStock` are OPTIONAL, and that is the only difference between
 * the create wizard's SKU and the markets page's. Undefined means "this caller
 * does not own stock": an existing row keeps whatever the warehouse says it
 * holds, and a new row starts at zero. See `ProductMarketSkuInput`.
 */
type PreparedSku = Omit<ProductSkuInput, 'stock' | 'virtualStock'> & {
  varietyJson: string | null;
  stock?: number;
  virtualStock?: number;
  expiresAt?: Date | null;
};

/** One existing SKU's real-count move on a Markets & SKUs save — for the log. */
interface SkuStockDelta {
  skuId: string;
  code: string;
  from: number;
  to: number;
}
type PreparedOffer = Omit<ProductOfferInput, 'skus'> & { skus: PreparedSku[] };

/**
 * What `prepareOffer` accepts: either wizard input or markets-page input. The
 * two differ only in whether their SKUs carry stock, so one preparer validates
 * both rather than the variety-key canonicalisation existing in two copies that
 * eventually disagree about what "black" means.
 */
type AnyOfferInput = Omit<ProductOfferInput, 'skus'> & {
  skus: Array<Omit<ProductSkuInput, 'stock' | 'virtualStock'> & {
    stock?: number;
    virtualStock?: number;
    expiresAt?: Date | null;
  }>;
};

/** A `product_skus` row (with its country joined) as the stock page sees it. */
function toStockSku(row: {
  id: bigint;
  skuList: { code: string };
  varietyKey: string;
  varietyJson: string | null;
  countryId: number;
  stock: number;
  virtualStock: number;
  expiredStock: number;
  onRequest: boolean;
  active: boolean;
  ownerSellerId: bigint | null;
  saleType: string;
  merchantId: bigint | null;
  updatedAt: Date;
  country: { code: string };
}, merchantNames?: Map<string, string>): AdminStockSkuModel {
  return {
    id: String(row.id),
    code: row.skuList.code,
    varietyKey: row.varietyKey,
    varietyJson: row.varietyJson ?? undefined,
    countryId: row.countryId,
    countryCode: row.country.code,
    stock: row.stock,
    virtualStock: row.virtualStock,
    expiredStock: row.expiredStock,
    onRequest: row.onRequest,
    active: row.active,
    ownerSellerId: row.ownerSellerId === null ? undefined : String(row.ownerSellerId),
    saleType: row.saleType,
    merchantId: row.merchantId === null ? undefined : String(row.merchantId),
    merchantName:
      row.merchantId === null
        ? undefined
        : merchantNames?.get(String(row.merchantId)),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Pull the `[before, after]` stock pair out of an `activity_log` diff blob.
 *
 * `adjustStock` writes `diff_json` as `{ stock: [before, after], ... }`. The
 * column is TEXT written by our own mutation code, but it is still parsed
 * defensively — a malformed row degrades to "not a stock movement" rather than
 * throwing the whole ledger.
 */
function readStockDiff(raw: string | null): [number, number] | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    const pair = (parsed as { stock?: unknown }).stock;
    if (
      Array.isArray(pair) &&
      pair.length === 2 &&
      typeof pair[0] === 'number' &&
      typeof pair[1] === 'number'
    ) {
      return [pair[0], pair[1]];
    }
    return null;
  } catch {
    return null;
  }
}

function parseImages(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    // A malformed blob degrades to "no images" — the same tolerance the public
    // read path applies, for the same reason: one bad row must not throw a page.
    return [];
  }
}

function assertJsonArray(raw: string, field: string): unknown[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw AppException.validation(`${field} is not valid JSON.`);
  }
  if (!Array.isArray(parsed)) {
    throw AppException.validation(`${field} must be a JSON array.`);
  }
  return parsed;
}

/**
 * STRICT read of the variety definition — the write path's counterpart to the
 * tolerant parser the storefront uses.
 *
 * The public reader skips a malformed group so one bad row cannot throw a page.
 * Here, silently dropping a group would store a definition the admin never
 * intended and orphan every SKU that referenced it, so the same input is an
 * error instead.
 */
function parseVarietyGroups(raw?: string | null): VarietyGroup[] {
  if (!raw || raw.trim() === '' || raw.trim() === '[]') return [];
  const parsed = assertJsonArray(raw, 'varieties');

  const groups: VarietyGroup[] = [];
  const seenKeys = new Set<string>();
  for (const g of parsed) {
    if (typeof g !== 'object' || g === null) {
      throw AppException.validation('Each variety group must be an object.');
    }
    const rec = g as Record<string, unknown>;
    const key = typeof rec.key === 'string' ? rec.key.trim().toLowerCase() : '';
    if (!key) throw AppException.validation('A variety group is missing its key.');
    if (seenKeys.has(key)) {
      throw AppException.validation(`Duplicate variety group "${key}".`);
    }
    seenKeys.add(key);

    const rawValues = Array.isArray(rec.values) ? rec.values : [];
    const values: VarietyValue[] = [];
    const seenValues = new Set<string>();
    for (const v of rawValues) {
      if (typeof v !== 'object' || v === null) continue;
      const vr = v as Record<string, unknown>;
      const value = typeof vr.v === 'string' ? vr.v.trim().toLowerCase() : '';
      if (!value) continue;
      if (seenValues.has(value)) {
        throw AppException.validation(`Duplicate value "${value}" in "${key}".`);
      }
      seenValues.add(value);
      values.push({
        v: value,
        label: (vr.label as Record<string, string>) ?? undefined,
        hex: typeof vr.hex === 'string' ? vr.hex : undefined,
      });
    }
    if (values.length === 0) {
      throw AppException.validation(`Variety group "${key}" has no values.`);
    }
    groups.push({ key, values });
  }
  return groups;
}

/**
 * `Size:M|color:Black` → `color:black|size:m`, checked against the definition.
 *
 * Canonical means lowercased, key-sorted, and every declared group present
 * exactly once. The UNIQUE index on (product, country, varietyKey, ownerKey) is
 * only a real guarantee if the key is spelled one way — "Black" and "black"
 * otherwise become two SKUs for one physical combination.
 */
function canonicalVarietyKey(
  raw: string,
  groups: VarietyGroup[],
): { key: string; json: string | null } {
  if (groups.length === 0) {
    if (raw.trim() !== '') {
      throw AppException.validation(
        `SKU declares options ("${raw}") but the product defines none.`,
      );
    }
    return { key: '', json: null };
  }

  const picked = new Map<string, string>();
  for (const part of raw.split('|')) {
    if (!part.trim()) continue;
    const i = part.indexOf(':');
    if (i <= 0) {
      throw AppException.validation(`Malformed option "${part}" — expected "key:value".`);
    }
    picked.set(part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim().toLowerCase());
  }

  const parts: string[] = [];
  const json: Record<string, string> = {};
  for (const g of [...groups].sort((a, b) => a.key.localeCompare(b.key))) {
    const value = picked.get(g.key);
    if (value === undefined) {
      throw AppException.validation(`A SKU is missing the "${g.key}" option.`);
    }
    if (!g.values.some((v) => v.v === value)) {
      throw AppException.validation(`"${value}" is not a declared value of "${g.key}".`);
    }
    parts.push(`${g.key}:${value}`);
    json[g.key] = value;
    picked.delete(g.key);
  }
  if (picked.size > 0) {
    throw AppException.validation(
      `A SKU declares undefined option(s): ${[...picked.keys()].join(', ')}.`,
    );
  }
  // varietyJson is VARCHAR(512) and display-only; truncating it loses a label,
  // while letting it overflow loses the whole write.
  return { key: parts.join('|'), json: JSON.stringify(json).slice(0, 512) };
}
