/**
 * Products ▸ Bulk actions — apply a sheet of prices or stock figures to SKUs.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ SHAPE
 * ═════════════════════════════════════════════════════════════════════════════
 * The browser sends the sheet in chunks of ≤ BULK_CHUNK_MAX rows. EACH SHEET ROW
 * IS ITS OWN TRANSACTION: all the SKUs one row matches change together or not at
 * all, and a bad row never takes its neighbours down. Partial success is the
 * contract — the response says, row by row, updated / unchanged / failed.
 *
 * ▲ WHAT A ROW MATCHES
 * ═════════════════════════════════════════════════════════════════════════════
 * SKU code and/or product id, intersected with the chosen markets:
 *   dropshipping → sale_type 'dropshipping' (merchant_key 0)
 *   services     → sale_type 'wholesale'; one merchant when picked, else every
 *                  merchant's row of that SKU
 * A seller's own stock (owner_key ≠ 0) is never touched — those units are the
 * seller's record of goods they hold, exactly as `adjustStock` refuses.
 *
 * ▲ STOCK (mirrors AdminProductService.adjustStock, in batch)
 * ═════════════════════════════════════════════════════════════════════════════
 * Owner rows are locked FOR UPDATE (ascending id) BEFORE the physical totals
 * (`moveTotals`, ascending id) — the one lock order every stock writer shares.
 * Each changed row sets stock AND virtual_stock to the figure, flips on_request
 * off, and moves `sku_list.stock` by the same delta (unallocated unchanged).
 * "Set 100" on a SKU held by dropshipping (30) and a merchant (50) therefore
 * leaves two rows at 100 and a physical total of +120 — by design.
 * The offer's `available_units` is recomputed in the same transaction.
 *
 * ▲ PRICE
 * ═════════════════════════════════════════════════════════════════════════════
 * product_price → product_skus.trader_price (+ offer min/max and
 *                 products.price rollups for dropshipping rows)
 * selling_price / upsell_price → product_sell_prices for the row's owner key.
 * Drop-shipping values are validated against the same floors the Pricing dialog
 * enforces (SellRulesService); a blank cell leaves that value untouched.
 *
 * ▲ STATUS (product-level, not per SKU)
 * ═════════════════════════════════════════════════════════════════════════════
 * show_price → products.show_price, show_stock → products.show_request,
 * visibility → products.availability, status → products.status. A SKU cell
 * resolves to the product(s) that hold that code; markets do not apply. The
 * row's products are locked FOR UPDATE and EVERY approval move is checked
 * against the caller's gates (allowedTransitions — the Status page's rule,
 * plus the products.publish shortcut to Live) before anything is written: one
 * illegal move fails the whole row, nothing half-applied.
 *
 * CACHE POLICY (§5.1): no read cache here. After a chunk with any change the
 * `catalog`, `admincount`, `export`, `reports`, `insights`, `lp` namespaces are
 * bumped, per-SKU sell-price keys are deleted, and the storefront is
 * republished (debounced). Redis being down must not fail a committed write.
 */

import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { CacheService } from '../cache/cache.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { ActivityService } from '../activity/activity.service';
import { SellPriceService } from '../pricing/sell-price.service';
import { SellRulesService } from '../pricing/sell-rules.service';
import { StockBandService } from '../notifications/stock-band.service';
import { PerishableService } from '../perishable/perishable.service';
import { merchantRef } from '../common/merchant-ref';
import { AuthzService } from '../authz/authz.service';
import {
  allowedTransitions,
  LABELS,
  STAGE_PERMISSION,
  type ProductStatus,
} from '../catalog/product-status';
import {
  parseMoneyCell,
  parseProductIdCell,
  parseStatusCell,
  parseStockCell,
  parseToggleCell,
  type BulkAction,
  type BulkMarket,
} from './bulk-actions.constants';
import type {
  BulkActionOutcomeModel,
  BulkActionResultModel,
  BulkActionRowInput,
} from './bulk-actions.models';

type Tx = Prisma.TransactionClient;
const D = (v: string | number): Prisma.Decimal => new Prisma.Decimal(v);

const TARGET_SELECT = {
  id: true,
  productId: true,
  countryId: true,
  skuListId: true,
  stock: true,
  virtualStock: true,
  onRequest: true,
  traderPrice: true,
  saleType: true,
  merchantKey: true,
  merchantId: true,
  skuList: { select: { code: true } },
  country: { select: { code: true } },
} satisfies Prisma.ProductSkuSelect;
type Target = Prisma.ProductSkuGetPayload<{ select: typeof TARGET_SELECT }>;

/** A failure the operator should read (vs. a bug, which is logged and masked). */
class RowError extends Error {}

interface Ctx {
  action: BulkAction;
  markets: BulkMarket[];
  merchantKey: bigint | null;
  actorId: bigint | null;
  rules: Awaited<ReturnType<SellRulesService['all']>> | null;
  /** status action only: the caller's effective grants, read once per chunk. */
  held: Set<string> | null;
  touched: { skuIds: Set<bigint>; sellKeys: Map<bigint, Set<bigint>>; any: boolean };
}

@Injectable()
export class BulkActionsService {
  private readonly logger = new Logger(BulkActionsService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly storefront: StorefrontPublisherService,
    private readonly activity: ActivityService,
    private readonly sellPrices: SellPriceService,
    private readonly rules: SellRulesService,
    private readonly stockBands: StockBandService,
    private readonly authz: AuthzService,
    private readonly perishable: PerishableService,
  ) {}

  /** Merchant typeahead for the Services market. Cold path, uncached. */
  async merchants(
    search: string | null,
    canViewPii: boolean,
  ): Promise<Array<{ id: string; label: string }>> {
    const q = (search ?? '').trim().slice(0, 60);
    const or: Prisma.usersWhereInput[] = [];
    if (/^\d{1,18}$/.test(q)) or.push({ id: BigInt(q) });
    else if (q) {
      for (const f of ['first_name', 'last_name', 'username'] as const) {
        or.push({ [f]: { contains: q } });
      }
    }
    const rows = await this.db.users.findMany({
      where: {
        deleted_at: null,
        user_roles: { some: { roles: { key: { in: ['merchant', 'agency'] } } } },
        ...(or.length ? { OR: or } : {}),
      },
      select: { id: true, username: true },
      orderBy: [{ first_name: 'asc' }, { username: 'asc' }],
      take: 20,
    });
    return rows.map((u) => ({
      id: u.id.toString(),
      label: merchantRef(u.id, u.username, canViewPii),
    }));
  }

  async run(
    input: {
      action: BulkAction;
      markets: BulkMarket[];
      merchantId?: string | null;
      rows: BulkActionRowInput[];
    },
    actorId: bigint | null,
  ): Promise<BulkActionResultModel> {
    const markets = [...new Set(input.markets)];
    if (markets.length === 0) throw AppException.validation('Pick at least one market.');
    const merchantKey =
      markets.includes('services') && input.merchantId ? BigInt(input.merchantId) : null;

    const ctx: Ctx = {
      action: input.action,
      markets,
      merchantKey,
      actorId,
      rules: input.action === 'price' ? await this.rules.all() : null,
      held: input.action === 'status' && actorId !== null ? await this.authz.getEffectivePermissions(actorId) : null,
      touched: { skuIds: new Set(), sellKeys: new Map(), any: false },
    };

    const outcomes: BulkActionOutcomeModel[] = [];
    for (const row of input.rows) {
      try {
        outcomes.push(await this.applyRow(ctx, row));
      } catch (e) {
        if (e instanceof RowError) {
          outcomes.push({ row: row.row, status: 'failed', changed: 0, same: 0, message: e.message });
        } else {
          this.logger.error(`bulk ${input.action} row ${row.row} failed: ${(e as Error).stack ?? e}`);
          outcomes.push({
            row: row.row,
            status: 'failed',
            changed: 0,
            same: 0,
            message: 'Unexpected error while saving this row — nothing was changed for it.',
          });
        }
      }
    }

    if (ctx.touched.any) await this.afterChunk(ctx);

    return {
      updated: outcomes.filter((o) => o.status === 'updated').length,
      unchanged: outcomes.filter((o) => o.status === 'unchanged').length,
      failed: outcomes.filter((o) => o.status === 'failed').length,
      outcomes,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════ */

  private async applyRow(ctx: Ctx, row: BulkActionRowInput): Promise<BulkActionOutcomeModel> {
    const sku = (row.sku ?? '').trim();
    const pid = parseProductIdCell(row.productId);
    if (!pid.ok) throw new RowError(pid.error);
    if (!sku && pid.value === null) throw new RowError('Row has neither a SKU nor a product ID.');

    if (ctx.action === 'status') return this.applyStatus(ctx, row, sku, pid.value);

    const targets = await this.targetsFor(ctx, sku, pid.value);
    if (targets.length === 0) {
      throw new RowError(
        `No SKU matched${sku ? ` "${sku.slice(0, 40)}"` : ''}${pid.value ? ` (product #${pid.value})` : ''} in the selected market(s).`,
      );
    }

    const res =
      ctx.action === 'stock'
        ? await this.applyStock(ctx, row, targets)
        : await this.applyPrice(ctx, row, targets);

    const label = sku || `product #${pid.value}`;
    if (res.changed > 0) {
      this.activity.record({
        action: ctx.action === 'stock' ? 'sku.stock_changed' : 'product.pricing_changed',
        entityType: 'sku',
        entityId: res.firstId.toString(),
        entityLabel: label,
        summary: `Bulk ${ctx.action}: ${label} — ${res.changed} SKU row(s) changed, ${res.same} already matched. ${res.detail}`,
        actorId: ctx.actorId,
      });
    }
    return {
      row: row.row,
      status: res.changed > 0 ? 'updated' : 'unchanged',
      changed: res.changed,
      same: res.same,
      message: res.changed > 0 ? res.detail || undefined : res.detail || 'Already up to date.',
    };
  }

  private async targetsFor(ctx: Ctx, sku: string, productId: number | null): Promise<Target[]> {
    const lanes: Prisma.ProductSkuWhereInput[] = [];
    if (ctx.markets.includes('dropshipping')) lanes.push({ saleType: 'dropshipping', merchantKey: 0n });
    if (ctx.markets.includes('services')) {
      lanes.push({
        saleType: 'wholesale',
        merchantKey: ctx.merchantKey !== null ? ctx.merchantKey : { not: 0n },
      });
    }
    return this.db.productSku.findMany({
      where: {
        deletedAt: null,
        ownerKey: 0n,
        OR: lanes,
        ...(productId !== null ? { productId } : {}),
        ...(sku ? { skuList: { code: sku } } : {}),
      },
      select: TARGET_SELECT,
      orderBy: { id: 'asc' },
      take: 500,
    });
  }

  /* ── STOCK ──────────────────────────────────────────────────────────── */

  private async applyStock(ctx: Ctx, row: BulkActionRowInput, targets: Target[]) {
    const parsed = parseStockCell(row.stock);
    if (!parsed.ok) throw new RowError(parsed.error);
    const want = parsed.value;
    if (want === null) throw new RowError('Stock cell is empty.');

    const ids = targets.map((t) => t.id);
    const changedIds: bigint[] = [];
    const perishableProducts = new Set<number>();
    let same = 0;

    await this.db.$transaction(
      async (tx) => {
        // Owner rows first (ascending id), then the totals — the shared order.
        const locked = await tx.$queryRaw<
          { id: bigint; stock: number; virtual_stock: number; on_request: number }[]
        >`SELECT id, stock, virtual_stock, on_request FROM product_skus
           WHERE id IN (${Prisma.join(ids)}) AND deleted_at IS NULL AND owner_key = 0
           ORDER BY id FOR UPDATE`;
        const byId = new Map(locked.map((r) => [BigInt(r.id), r]));

        const deltas = new Map<bigint, number>();
        const offers = new Set<string>();
        for (const t of targets) {
          const cur = byId.get(t.id);
          if (!cur) continue; // archived / re-owned since the read
          if (Number(cur.stock) === want && Number(cur.virtual_stock) === want && !cur.on_request) {
            same++;
            continue;
          }
          await tx.productSku.update({
            where: { id: t.id },
            data: { stock: want, virtualStock: want, onRequest: false },
          });
          try {
            await this.perishable.assertAndRecordIncrease(tx, {
              productId: t.productId,
              skuId: t.id,
              delta: want - Number(cur.stock),
              expiresAt: row.expiresAt,
              actorId: ctx.actorId,
            });
          } catch (e) {
            // Shown on the row (a non-RowError reads "Unexpected error").
            if (e instanceof AppException) throw new RowError(e.message);
            throw e;
          }
          perishableProducts.add(t.productId);
          deltas.set(t.skuListId, (deltas.get(t.skuListId) ?? 0) + (want - Number(cur.stock)));
          changedIds.push(t.id);
          if (t.saleType === 'dropshipping') offers.add(`${t.productId}:${t.countryId}`);
        }
        await moveTotals(tx, deltas);

        for (const key of offers) {
          const [productId, countryId] = key.split(':').map(Number);
          const agg = await tx.productSku.aggregate({
            where: { productId, countryId, ownerKey: 0, saleType: 'dropshipping', active: true, deletedAt: null },
            _sum: { stock: true },
          });
          await tx.productCountryOffer.update({
            where: { productId_countryId: { productId, countryId } },
            data: { availableUnits: agg._sum.stock ?? 0 },
          });
        }
      },
      { timeout: 20_000 },
    );
    for (const pid of perishableProducts) await this.perishable.invalidate(pid);

    if (changedIds.length) {
      ctx.touched.any = true;
      changedIds.forEach((i) => ctx.touched.skuIds.add(i));
    }
    return {
      changed: changedIds.length,
      same,
      firstId: changedIds[0] ?? targets[0].id,
      detail: changedIds.length ? `Stock set to ${want}.` : '',
    };
  }

  /* ── PRICE ──────────────────────────────────────────────────────────── */

  private async applyPrice(ctx: Ctx, row: BulkActionRowInput, targets: Target[]) {
    const cells = {
      trader: parseMoneyCell(row.productPrice, 'Product price'),
      sell: parseMoneyCell(row.sellingPrice, 'Selling price'),
      up: parseMoneyCell(row.upsellPrice, 'Upsell price'),
    };
    for (const c of Object.values(cells)) if (!c.ok) throw new RowError(c.error);
    const trader = cells.trader.ok && cells.trader.value ? D(cells.trader.value) : null;
    const sell = cells.sell.ok && cells.sell.value ? D(cells.sell.value) : null;
    const up = cells.up.ok && cells.up.value ? D(cells.up.value) : null;
    if (!trader && !sell && !up) throw new RowError('No price values in this row.');

    const ids = targets.map((t) => t.id);
    const existing = await this.db.productSellPrice.findMany({
      where: { skuId: { in: ids }, deletedAt: null },
      select: { skuId: true, merchantKey: true, sellPrice: true, upSellPrice: true },
    });
    const sp = new Map(existing.map((e) => [`${e.merchantKey}:${e.skuId}`, e]));
    const rules = ctx.rules ?? {};

    // ── Validate EVERYTHING before writing ANYTHING ───────────────────────
    interface Plan {
      t: Target;
      trader: Prisma.Decimal | null;
      sell: Prisma.Decimal | null;
      up: Prisma.Decimal | null;
    }
    const plans: Plan[] = [];
    let same = 0;
    for (const t of targets) {
      const ex = sp.get(`${t.merchantKey}:${t.id}`);
      const effTrader = trader ?? t.traderPrice ?? D(0);

      if (t.merchantKey === 0n) {
        if (sell) {
          const { floor } = SellRulesService.derivePrimary(rules[t.countryId], effTrader);
          if (floor === null) {
            throw new RowError(
              `${t.country.code} has no operation fee configured (Country fees), so ${t.skuList.code} cannot take a selling price.`,
            );
          }
          if (sell.lessThan(floor)) {
            throw new RowError(
              `${t.skuList.code}: selling price cannot be below ${floor.toFixed(2)} (${t.country.code}).`,
            );
          }
        }
        if (up) {
          const { floor } = SellRulesService.derive(rules[t.countryId], effTrader);
          if (floor === null) {
            throw new RowError(
              `${t.country.code} has no pricing amounts configured, so ${t.skuList.code} cannot take an upsell price.`,
            );
          }
          if (up.lessThan(floor)) {
            throw new RowError(
              `${t.skuList.code}: upsell price cannot be below ${floor.toFixed(2)} (${t.country.code}).`,
            );
          }
        }
      }

      const p: Plan = {
        t,
        trader: trader && !(t.traderPrice && t.traderPrice.equals(trader)) ? trader : null,
        sell: sell && !(ex?.sellPrice && ex.sellPrice.equals(sell)) ? sell : null,
        up: up && !(ex?.upSellPrice && ex.upSellPrice.equals(up)) ? up : null,
      };
      if (!p.trader && !p.sell && !p.up) same++;
      else plans.push(p);
    }

    if (plans.length) {
      await this.db.$transaction(
        async (tx) => {
          const dsOffers = new Set<string>();
          for (const p of plans) {
            if (p.trader) {
              await tx.productSku.update({ where: { id: p.t.id }, data: { traderPrice: p.trader } });
              if (p.t.saleType === 'dropshipping') dsOffers.add(`${p.t.productId}:${p.t.countryId}`);
            }
            if (p.sell || p.up) {
              await tx.productSellPrice.upsert({
                where: { merchantKey_skuId: { merchantKey: p.t.merchantKey, skuId: p.t.id } },
                create: {
                  merchantKey: p.t.merchantKey,
                  merchantId: p.t.merchantId,
                  skuId: p.t.id,
                  productId: p.t.productId,
                  countryId: p.t.countryId,
                  sellPrice: p.sell,
                  upSellPrice: p.up,
                },
                update: {
                  ...(p.sell ? { sellPrice: p.sell } : {}),
                  ...(p.up ? { upSellPrice: p.up } : {}),
                  active: true,
                },
              });
            }
          }
          await rollTraderPrices(tx, dsOffers);
        },
        { timeout: 20_000 },
      );

      ctx.touched.any = true;
      for (const p of plans) {
        ctx.touched.skuIds.add(p.t.id);
        if (p.sell || p.up) {
          const set = ctx.touched.sellKeys.get(p.t.merchantKey) ?? new Set<bigint>();
          set.add(p.t.id);
          ctx.touched.sellKeys.set(p.t.merchantKey, set);
        }
      }
    }

    const parts = [trader && 'product price', sell && 'selling price', up && 'upsell price'].filter(Boolean);
    return {
      changed: plans.length,
      same,
      firstId: plans[0]?.t.id ?? targets[0].id,
      detail: plans.length ? `Set ${parts.join(', ')}.` : '',
    };
  }

  /* ── STATUS ─────────────────────────────────────────────────────────── */

  private async applyStatus(
    ctx: Ctx,
    row: BulkActionRowInput,
    sku: string,
    productId: number | null,
  ): Promise<BulkActionOutcomeModel> {
    const cells = {
      showPrice: parseToggleCell(row.showPrice, 'Show price'),
      showStock: parseToggleCell(row.showStock, 'Show stock'),
      visibility: parseToggleCell(row.visibility, 'Visibility'),
    };
    for (const c of Object.values(cells)) if (!c.ok) throw new RowError(c.error);
    const st = parseStatusCell(row.status);
    if (!st.ok) throw new RowError(st.error);
    const want = {
      showPrice: cells.showPrice.ok ? cells.showPrice.value : null,
      showRequest: cells.showStock.ok ? cells.showStock.value : null,
      availability: cells.visibility.ok ? cells.visibility.value : null,
      status: st.value,
    };
    if (Object.values(want).every((v) => v === null)) {
      throw new RowError('No status values in this row — fill at least one of Show price, Show stock, Visibility or Status.');
    }

    // Product ids this row means. A SKU code names the product(s) holding it.
    let ids: number[];
    if (sku) {
      const skus = await this.db.productSku.findMany({
        where: { deletedAt: null, skuList: { code: sku }, ...(productId !== null ? { productId } : {}) },
        select: { productId: true },
        distinct: ['productId'],
        take: 500,
      });
      ids = skus.map((r) => r.productId);
    } else {
      ids = [productId as number];
    }
    const label = sku || `product #${productId}`;
    if (ids.length === 0) throw new RowError(`No product matched "${label.slice(0, 40)}".`);

    // Approval moves: the caller's gates, plus products.publish's one-click Live.
    const held = ctx.held ?? new Set<string>();
    const gates = new Set(held);
    if (held.has('products.publish')) Object.values(STAGE_PERMISSION).forEach((g) => gates.add(g));

    type Locked = {
      id: number;
      title_en: string;
      status: ProductStatus;
      show_price: number;
      show_request: number;
      availability: number;
    };
    interface Change {
      p: Locked;
      data: { showPrice?: boolean; showRequest?: boolean; availability?: boolean; status?: ProductStatus };
      diff: Record<string, [unknown, unknown]>;
    }
    const changes: Change[] = [];
    let same = 0;

    await this.db.$transaction(
      async (tx) => {
        const locked = await tx.$queryRaw<Locked[]>`SELECT id, title_en, status, show_price, show_request, availability
             FROM products WHERE id IN (${Prisma.join(ids)}) AND deleted_at IS NULL
            ORDER BY id FOR UPDATE`;
        if (locked.length === 0) throw new RowError(`No product matched "${label.slice(0, 40)}".`);

        // Validate EVERY product before writing ANY.
        for (const raw of locked) {
          const p = { ...raw, id: Number(raw.id) };
          const c: Change = { p, data: {}, diff: {} };
          const flag = (k: 'showPrice' | 'showRequest' | 'availability', col: number): void => {
            const v = want[k];
            if (v !== null && Boolean(col) !== v) {
              c.data[k] = v;
              c.diff[k] = [Boolean(col), v];
            }
          };
          flag('showPrice', p.show_price);
          flag('showRequest', p.show_request);
          flag('availability', p.availability);
          if (want.status !== null && want.status !== p.status) {
            if (!allowedTransitions(p.status, gates).some((t) => t.to === want.status)) {
              throw new RowError(
                `Product #${p.id}: you cannot move "${LABELS[p.status]}" to "${LABELS[want.status]}".`,
              );
            }
            c.data.status = want.status;
            c.diff.status = [p.status, want.status];
          }
          if (Object.keys(c.data).length === 0) same++;
          else changes.push(c);
        }

        for (const c of changes) {
          await tx.product.update({ where: { id: c.p.id }, data: c.data });
        }
      },
      { timeout: 20_000 },
    );

    if (changes.length) ctx.touched.any = true;
    for (const c of changes) {
      const parts: string[] = [];
      if (c.data.showPrice !== undefined) parts.push(`price ${c.data.showPrice ? 'shown' : 'hidden'}`);
      if (c.data.showRequest !== undefined) parts.push(`stock ${c.data.showRequest ? 'shown' : 'hidden'}`);
      if (c.data.availability !== undefined) parts.push(c.data.availability ? 'shown on storefront' : 'hidden from storefront');
      if (c.data.status) parts.push(`${LABELS[c.p.status]} → ${LABELS[c.data.status]}`);
      this.activity.record({
        action: c.data.status
          ? 'product.status_changed'
          : c.data.availability !== undefined
            ? 'product.availability_changed'
            : 'product.updated',
        entityType: 'product',
        entityId: c.p.id,
        entityLabel: c.p.title_en,
        summary: `Bulk status: ${c.p.title_en} — ${parts.join(', ')}`,
        actorId: ctx.actorId,
        diff: c.diff,
      });
    }

    const n = changes.length;
    return {
      row: row.row,
      status: n > 0 ? 'updated' : 'unchanged',
      changed: n,
      same,
      message: n > 0 ? `${n} product(s) updated.` : 'Already up to date.',
    };
  }

  /* ── CACHES ─────────────────────────────────────────────────────────── */

  private async afterChunk(ctx: Ctx): Promise<void> {
    try {
      await Promise.all([
        ...[...ctx.touched.sellKeys].map(([mk, ids]) => this.sellPrices.invalidateMany(mk, [...ids])),
        this.cache.bumpVersion('catalog'),
        this.cache.bumpVersion('admincount'),
        this.cache.bumpVersion('export'),
        this.cache.bumpVersion('reports'),
        this.cache.bumpVersion('insights'),
        this.cache.bumpVersion('lp'),
        // Order product picker: bulk price/stock edits change what is offered.
        this.cache.bumpVersion('sellcfg'),
      ]);
      this.storefront.publish(['catalog']);
    } catch (e) {
      // The writes are committed; a cache outage must not turn them into an
      // error. Loud, because a silently stale storefront is a support ticket.
      this.logger.error(`bulk actions: cache invalidation failed — views may be stale: ${(e as Error).message}`);
    }
    if (ctx.action === 'stock') void this.stockBands.applyAndPublish([...ctx.touched.skuIds], ctx.actorId);
  }
}

/** `UPDATE sku_list SET stock = stock + d` — ascending id, one lock order everywhere. */
async function moveTotals(tx: Tx, deltas: Map<bigint, number>): Promise<void> {
  for (const id of [...deltas.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const d = deltas.get(id)!;
    if (d !== 0) await tx.$executeRaw`UPDATE sku_list SET stock = stock + ${d} WHERE id = ${id}`;
  }
}

/** Offer min/max trader price + products.price, derived from the rows (never accumulated). */
async function rollTraderPrices(tx: Tx, offers: Set<string>): Promise<void> {
  const products = new Set<number>();
  for (const key of offers) {
    const [productId, countryId] = key.split(':').map(Number);
    const agg = await tx.productSku.aggregate({
      where: { productId, countryId, ownerKey: 0, saleType: 'dropshipping', active: true, deletedAt: null },
      _min: { traderPrice: true },
      _max: { traderPrice: true },
    });
    await tx.productCountryOffer.update({
      where: { productId_countryId: { productId, countryId } },
      data: { minTraderPrice: agg._min.traderPrice ?? null, maxTraderPrice: agg._max.traderPrice ?? null },
    });
    products.add(productId);
  }
  for (const productId of products) {
    const primary = await tx.productCountryOffer.findFirst({
      where: { productId, active: true, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { countryId: 'asc' }],
      select: { minTraderPrice: true, compareAtPrice: true },
    });
    await tx.product.update({
      where: { id: productId },
      data: { price: primary?.minTraderPrice ?? null, compareAtPrice: primary?.compareAtPrice ?? null },
    });
  }
}
