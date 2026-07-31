import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import { LABELS, type ProductStatus } from '../catalog/product-status';
import type { ProductInput, ProductOfferInput, ProductSkuInput } from './admin.args';
import type {
  AdminProductFormDataModel,
  AdminProductFormModel,
  AdminProductOfferModel,
} from './admin.models';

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
 * LOOKUP lists are cached under `admin:v{n}:productform:lookups` (TTL 10m,
 * invalidated by the `catalog` version bump every catalog write already does).
 * The save invalidates `catalog`, `admincount` and `export`, in the same flow.
 */
@Injectable()
export class AdminProductService {
  private readonly logger = new Logger(AdminProductService.name);
  private static readonly LOOKUP_TTL = 600;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
  ) {}

  // ── Read ───────────────────────────────────────────────────────────────────

  /**
   * Everything the form needs, in one response: the product (when editing) and
   * the three lookup lists.
   *
   * The lists are cached and the PRODUCT is not, deliberately. A stale category
   * name in a dropdown is cosmetic; a stale price in the field you are about to
   * re-save is a silent write of an old value.
   */
  async form(productId?: number): Promise<AdminProductFormDataModel> {
    const [lookups, product] = await Promise.all([
      this.lookups(),
      productId ? this.readProduct(productId) : Promise.resolve(undefined),
    ]);
    return { ...lookups, product };
  }

  private async lookups(): Promise<Omit<AdminProductFormDataModel, 'product'>> {
    const v = await this.cache.version('catalog');
    return this.cache.getOrLoad(
      `admin:v${v}:productform:lookups`,
      AdminProductService.LOOKUP_TTL,
      async () => {
        const [categories, countries, lanes] = await Promise.all([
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
        };
      },
    );
  }

  private async readProduct(id: number): Promise<AdminProductFormModel> {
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
            },
          },
        },
      },
    });
    if (!row) throw AppException.notFound('That product does not exist.');

    const money = (d: Prisma.Decimal | null): string | undefined =>
      d === null ? undefined : d.toFixed(2);

    const offers: AdminProductOfferModel[] = row.offers.map((o) => ({
      id: o.id,
      countryId: o.countryId,
      countryCode: o.country.code,
      currencyCode: o.country.currencyCode,
      shipsFromCountryId: o.shipsFromCountryId,
      defaultTraderPrice: money(o.defaultTraderPrice),
      compareAtPrice: money(o.compareAtPrice),
      deliveryFeeOverride: money(o.deliveryFeeOverride),
      callcenterFeeOverride: money(o.callcenterFeeOverride),
      markupMinBp: o.markupMinBp ?? undefined,
      markupMaxBp: o.markupMaxBp ?? undefined,
      active: o.active,
      sortOrder: o.sortOrder,
      skus: o.skus.map((s) => ({
        id: String(s.id),
        code: s.code,
        varietyKey: s.varietyKey,
        traderPrice: money(s.traderPrice),
        stock: s.stock,
        virtualStock: s.virtualStock,
        shippingLaneId: s.shippingLaneId ?? undefined,
        active: s.active,
        ownerSellerId: s.ownerSellerId === null ? undefined : String(s.ownerSellerId),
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
      categoryId: row.categoryId ?? undefined,
      thumbnail: row.thumbnail ?? undefined,
      images: parseImages(row.images),
      video: row.video ?? undefined,
      badge: row.badge ?? undefined,
      code: row.code ?? undefined,
      price: money(row.price),
      compareAtPrice: money(row.compareAtPrice),
      availability: row.availability,
      supplyModel: row.supplyModel,
      sortOrder: row.sortOrder,
      status,
      statusLabel: LABELS[status],
      updatedAt: row.updatedAt.toISOString(),
      offers,
    };
  }

  // ── Write ──────────────────────────────────────────────────────────────────

  async save(input: ProductInput, actorId: bigint | null): Promise<number> {
    const groups = parseVarietyGroups(input.varieties);
    if (input.details !== undefined && input.details !== null) {
      assertJsonArray(input.details, 'details');
    }

    // Shape the whole tree BEFORE opening the transaction. Every validation
    // failure here is a field error; none of them should be discovered halfway
    // through a write that then has to roll back.
    const offers = input.offers.map((o) => this.prepareOffer(o, groups));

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
      descriptionAr: input.descriptionAr ?? null,
      descriptionEn: input.descriptionEn ?? null,
      descriptionRu: input.descriptionRu ?? null,
      details: input.details ?? null,
      varieties: input.varieties ?? null,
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
      supplyModel: input.supplyModel as 'dropshipping' | 'shared_stock' | 'seller_owned',
      sortOrder: input.sortOrder,
      // `status` is absent on purpose — see the class docblock. A new product
      // takes the schema default (`moderator_approval`) and moves only through
      // the workflow.
    };

    const productId = await this.db.$transaction(
      async (tx) => {
        const product = input.id
          ? await tx.product.update({ where: { id: input.id }, data })
          : await tx.product.create({ data });

        for (const [i, offer] of offers.entries()) {
          await this.writeOffer(tx, product.id, offer, i);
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

        return product.id;
      },
      // The default 5s is not enough for a 6-market × 40-SKU matrix on a busy
      // box, and a timeout here rolls back a save the admin believes succeeded.
      { timeout: 20_000 },
    );

    await Promise.all([
      this.cache.bumpVersion('catalog'),
      this.cache.bumpVersion('admincount'),
      this.cache.bumpVersion('export'),
    ]);

    this.activity.record({
      action: input.id ? 'product.updated' : 'product.created',
      entityType: 'product',
      entityId: productId,
      entityLabel: data.titleEn,
      summary: `${input.id ? 'Updated' : 'Created'} product ${data.titleEn} (${offers.length} market${offers.length === 1 ? '' : 's'})`,
      actorId,
      diff: this.diff(before, data),
    });
    return productId;
  }

  // ── Internals ──────────────────────────────────────────────────────────────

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
  ): Promise<void> {
    const offerData = {
      shipsFromCountryId: offer.shipsFromCountryId,
      defaultTraderPrice: offer.defaultTraderPrice ?? null,
      compareAtPrice: offer.compareAtPrice ?? null,
      deliveryFeeOverride: offer.deliveryFeeOverride ?? null,
      callcenterFeeOverride: offer.callcenterFeeOverride ?? null,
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
      where: { productId, countryId: offer.countryId, ownerKey: 0, deletedAt: null },
      select: { id: true, varietyKey: true },
    });
    const byKey = new Map(existing.map((s) => [s.varietyKey, s.id]));
    const wanted = new Set<string>();

    for (const sku of offer.skus) {
      wanted.add(sku.varietyKey);
      const id = byKey.get(sku.varietyKey);
      const skuData = {
        varietyJson: sku.varietyJson,
        traderPrice: sku.traderPrice ?? null,
        stock: sku.stock,
        virtualStock: sku.virtualStock,
        shippingLaneId: sku.shippingLaneId ?? null,
        active: sku.active,
      };
      if (id !== undefined) {
        // Keyed on the id we just read INSIDE this transaction, so the row
        // cannot have been repointed underneath us. `code` is never rewritten:
        // it is printed on picking slips and referenced by orders.
        await tx.productSku.update({ where: { id }, data: skuData });
      } else {
        await tx.productSku.create({
          data: {
            productId,
            countryId: offer.countryId,
            code: sku.code ?? this.skuCode(productId, offer.countryId, sku.varietyKey),
            varietyKey: sku.varietyKey,
            ownerKey: 0,
            ...skuData,
          },
        });
      }
    }

    const gone = existing.filter((s) => !wanted.has(s.varietyKey)).map((s) => s.id);
    if (gone.length > 0) {
      // Deactivated, not deleted — the row carries stock and order history.
      await tx.productSku.updateMany({ where: { id: { in: gone } }, data: { active: false } });
    }

    // Rollups, in the SAME transaction as the SKU writes that changed them.
    // Recomputed from the rows rather than accumulated in JS: an increment that
    // drifts is a "from PKR 799" on a product whose cheapest SKU is 1,200, and
    // nothing ever notices because nothing ever recomputes it.
    const agg = await tx.productSku.aggregate({
      where: {
        productId,
        countryId: offer.countryId,
        ownerKey: 0,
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
  private prepareOffer(offer: ProductOfferInput, groups: VarietyGroup[]): PreparedOffer {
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
      if (seen.has(key)) {
        throw AppException.validation(
          `Two SKUs describe the same combination (${key || 'no options'}) in one market.`,
        );
      }
      seen.add(key);
      if (s.virtualStock > s.stock) {
        throw AppException.validation(
          `Displayed stock (${s.virtualStock}) is higher than real stock (${s.stock}) — the storefront would promise units that do not exist.`,
        );
      }
      return { ...s, varietyKey: key, varietyJson: json } satisfies PreparedSku;
    });

    if (groups.length > 0 && skus.length === 0) {
      throw AppException.validation(
        'This product declares options but this market has no SKUs — nothing would be buyable.',
      );
    }
    return { ...offer, skus };
  }

  /** `P{product}-{country}-{combination}`, deterministic and ≤64 chars. */
  private skuCode(productId: number, countryId: number, varietyKey: string): string {
    const tail = varietyKey.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'std';
    return `P${productId}-C${countryId}-${tail}`.slice(0, 64).toUpperCase();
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

type PreparedSku = ProductSkuInput & { varietyJson: string | null };
type PreparedOffer = Omit<ProductOfferInput, 'skus'> & { skus: PreparedSku[] };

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
