import { visibleInStore } from './landing.store.service';
import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { OrderCreateService } from '../orders/order-create.service';
import { OrderItemsService } from '../orders/order-items.service';
import { LandingPublicService } from './landing.public.service';
import { LandingFunnelService } from './landing.funnel.service';
import { StoreBillingService } from '../store-billing/store-billing.service';
import { LandingGuardService, type Visitor } from './landing.guard.service';
import { readOffers, totalFor } from './landing.offers';
import type { StoreOrderInput, StoreOrderResultModel } from './landing.store.models';

interface Line {
  pageId: string;
  skuId: bigint;
  qty: number;
  total: Prisma.Decimal;
}

/**
 * 084 — the store's CART checkout.
 *
 * A cart is several landing pages' offers in one request. It writes ORDINARY
 * orders through the same layer every other door uses (`OrderCreateService`,
 * `OrderItemsService`), with every rule of the single-page form intact:
 *
 *  • PRICES FROM THE DATABASE. Each line is re-priced from its own page's
 *    `landing_page_skus` row and quantity ladder (`totalFor`) — the client
 *    sends page id + SKU code + quantity, never an amount.
 *  • EVERY PAGE MUST BE THIS STORE'S. Approved, live, owned by the store's
 *    merchant. A crafted cart cannot pull another seller's page into an order.
 *  • ONE COUNTRY. The customer has one address; an order has one country and
 *    one currency. The storefront's cart already refuses to mix; this refuses
 *    the crafted request that skips it.
 *  • ONE ORDER PER ORDER TYPE. Platform stock (drop-shipping) and the seller's
 *    own goods (a fee-profile order type) are different order types by
 *    construction (`ck_orders_dropship`); a cart mixing them becomes one order
 *    per (market, fee profile) group, normally just one.
 *  • IDEMPOTENT IN THE DATABASE, per group. Each group claims a key derived
 *    deterministically from the checkout's key, in `landing_order_keys` — so a
 *    retried submit returns the same order ids and never double-books.
 */
@Injectable()
export class LandingStoreCheckoutService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly orders: OrderCreateService,
    private readonly items: OrderItemsService,
    private readonly pub: LandingPublicService,
    private readonly funnel: LandingFunnelService,
    private readonly guard: LandingGuardService,
    private readonly billing: StoreBillingService,
  ) {}

  async submit(input: StoreOrderInput, visitor: Visitor): Promise<StoreOrderResultModel> {
    const store = await this.db.merchantStore.findFirst({
      where: { slug: input.storeSlug.trim().toLowerCase(), active: true },
      select: { slug: true, merchantId: true, countryId: true, allowedCountries: true, whatsapp: true },
    });
    if (!store) throw AppException.validation('This store is not available.');

    // Page-flood ceiling on the first page, then the abuse engine (104) —
    // BEFORE any validation, so failed attempts count too.
    await this.pub.rateLimit(input.items[0].landingPageId);
    const who: Visitor = {
      ...visitor,
      captchaToken: input.captchaToken,
      deviceId: input.deviceId,
      fingerprint: input.fingerprint,
    };
    await this.guard.preflight(who, {
      merchantId: store.merchantId,
      pageId: input.items[0].landingPageId,
      phoneCode: input.phoneCode,
      phone: input.phone,
      allowedCountries: store.allowedCountries,
    });

    const ids = [...new Set(input.items.map((i) => i.landingPageId))];
    const pages = await this.db.landingPage.findMany({
      where: {
        id: { in: ids },
        merchantId: store.merchantId,
        ...(store.countryId ? { countryId: store.countryId } : {}),
        ...visibleInStore(store.merchantId),
        status: 'approved',
        deletedAt: null,
      },
      select: {
        id: true,
        countryId: true,
        market: true,
        feeProfileId: true,
        locale: true,
        offers: true,
        country: { select: { currencyCode: true } },
      },
    });
    const byId = new Map(pages.map((p) => [p.id, p]));
    if (pages.length !== ids.length) {
      throw AppException.validation(
        'One of the products in your cart is no longer available. Please remove it and try again.',
      );
    }
    const countries = new Set(pages.map((p) => p.countryId));
    if (countries.size !== 1) {
      throw AppException.validation('Your cart has products from different countries.');
    }
    const first = pages[0];
    const cityId = await this.pub.resolveCity(first.countryId, input.city, first.locale);

    // Price every line from the database.
    const lines: Array<Line & { group: string }> = [];
    for (const it of input.items) {
      const page = byId.get(it.landingPageId)!;
      const line = await this.pub.resolveLine(page.id, it.skuCode);
      lines.push({
        pageId: page.id,
        skuId: line.skuId,
        qty: it.quantity,
        total: totalFor(line.price, it.quantity, readOffers(page.offers)),
        group: `${page.market}|${page.feeProfileId ?? ''}`,
      });
    }

    // 103 — blocklist + per-phone daily cap, AFTER every validation above so a
    // malformed request never burns a real customer's daily allowance.
    await this.guard.assertPhoneAllowed(store.merchantId, input.phoneCode, input.phone, who, {
      quota: true,
      whatsapp: store.whatsapp,
    });

    const groups = new Map<string, Line[]>();
    for (const l of lines) groups.set(l.group, [...(groups.get(l.group) ?? []), l]);

    const orderIds: string[] = [];
    let allDuplicate = true;
    let grand = new Prisma.Decimal(0);
    for (const [group, groupLines] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const page = byId.get(groupLines[0].pageId)!;
      const total = groupLines.reduce((s, l) => s.add(l.total), new Prisma.Decimal(0));
      grand = grand.add(total);
      const key = groups.size === 1 ? input.idempotencyKey : derivedKey(input.idempotencyKey, group);

      const claimed = await this.pub.claim(key, page.id);
      if (claimed) {
        orderIds.push(claimed.id);
        continue;
      }
      allDuplicate = false;

      try {
        const type = await this.pub.orderTypeFor(page.market, page.feeProfileId);
        const created = await this.orders.create(
          {
            type,
            merchantId: store.merchantId,
            countryId: page.countryId,
            feeProfileId: page.feeProfileId,
            clientName: input.fullName,
            phoneCode: input.phoneCode,
            phone: input.phone,
            cityId,
            address: input.address,
          },
          store.merchantId,
        );
        const orderId = BigInt(created.id);
        for (const l of groupLines) {
          await this.items.addItem(
            { orderId, skuId: l.skuId, kind: 'primary', qty: l.qty },
            store.merchantId,
          );
        }
        await this.items.setPrimaryTotal(orderId, total.toFixed(2), store.merchantId);

        const utm = input.utm?.length
          ? Object.fromEntries(input.utm.map((u) => [u.key, u.value]))
          : {};
        await this.db.$transaction([
          this.db.order.update({
            where: { id: orderId },
            data: {
              // Attributed to the first page of the cart; the full provenance
              // (which store, every page) rides in extra_json.
              landingPageId: page.id,
              extraJson: {
                ...utm,
                source: 'store',
                store: store.slug,
                pages: groupLines.map((l) => l.pageId),
              } as never,
            },
          }),
          ...[...new Set(groupLines.map((l) => l.pageId))].map((pid) =>
            this.db.landingPage.update({
              where: { id: pid },
              data: { ordersCount: { increment: 1 }, lastOrderAt: new Date() },
            }),
          ),
          this.db.landingOrderKey.update({
            where: { idempotencyKey: key },
            data: { orderId },
          }),
        ]);
        orderIds.push(created.id);
        // 105 — queue for the hourly store-fee run (never throws).
        void this.billing.enqueue(store.merchantId, orderId);

        // Each page's funnel gets its own share of the revenue.
        const perPage = new Map<string, Prisma.Decimal>();
        for (const l of groupLines) {
          perPage.set(l.pageId, (perPage.get(l.pageId) ?? new Prisma.Decimal(0)).add(l.total));
        }
        for (const [pid, rev] of perPage) {
          await this.funnel.orderPlaced({ id: pid, merchantId: store.merchantId }, key, orderId, rev);
        }
      } catch (e) {
        // Release the claim so a genuine retry is not refused — same rule as
        // the single-page form.
        await this.db.landingOrderKey.delete({ where: { idempotencyKey: key } }).catch(() => undefined);
        throw e;
      }
    }

    // The seller's own list carries order counters; only his key is stale.
    const v = await this.cache.version('lp');
    await this.cache.del(`cat:lp:v${v}:user:${store.merchantId}`);

    return {
      orderIds,
      total: grand.toFixed(2),
      currencyCode: first.country.currencyCode,
      duplicate: allDuplicate,
    };
  }
}

/**
 * A stable UUID-shaped key for one order group of a checkout. Deterministic,
 * so a retry of the same checkout derives the same keys and hits the same
 * claims.
 */
function derivedKey(key: string, group: string): string {
  const h = createHash('sha256').update(`${key}|${group}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
