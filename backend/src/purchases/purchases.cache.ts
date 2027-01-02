import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { CacheService } from '../cache/cache.service';
import { getOrLoadStamped, nsStamp } from '../cache/stamped';
import type { PurchaseCaps } from './purchases.access';

/**
 * Cache policy of Order Purchases (145).
 *
 *   keys   `pur:{version}:{kind}:{caps}:{hash of the arguments}`, overwritten in
 *          place. Raise KEY_VERSION when a cached shape or formula changes.
 *   fresh  a stamp inside the value over version namespaces:
 *            purchases   raised by every write of this section;
 *            admincount  country, currency-rate, product and SKU edits;
 *            reports     every stock movement (the products table shows stock).
 *   TTL    lists 6h, suppliers and prices 7d, wallets and analytics 24h. It only
 *          reclaims space; freshness is the stamp.
 *   none   one order's page and its pop-ups, the stock pop-up and the SKU choices:
 *          the next click on them is a write decided from these numbers. No
 *          payment limit or stock number is ever decided from cache.
 */
export const PURCHASES_NS = 'purchases';
const STAMP_NS = [PURCHASES_NS, 'admincount', 'reports'] as const;

/** 18: buying prices, margin and payments read ****** without the costs right. */
const KEY_VERSION = 18;

const HOUR = 3600;
export const PURCHASE_TTL = {
  list: 6 * HOUR,
  reference: 7 * 24 * HOUR,
  money: 24 * HOUR,
} as const;

@Injectable()
export class PurchasesCache {
  constructor(private readonly cache: CacheService) {}

  /** `load` must return plain JSON: dates as ISO strings, money as text. */
  read<T>(
    kind: string,
    caps: PurchaseCaps,
    args: unknown,
    ttl: number,
    load: () => Promise<T>,
  ): Promise<T> {
    const bits = [caps.contact, caps.costs, caps.payments, caps.pii]
      .map(Number)
      .join('');
    const sig = createHash('sha1').update(JSON.stringify(args)).digest('hex');
    return getOrLoadStamped(
      this.cache,
      `pur:${KEY_VERSION}:${kind}:${bits}:${sig}`,
      ttl,
      nsStamp(this.cache, STAMP_NS),
      load,
    );
  }

  bump(): Promise<void> {
    return this.cache.bumpVersion(PURCHASES_NS);
  }

  /** What a manual stock edit refreshes, so the shop and reports show new units. */
  async bumpStock(): Promise<void> {
    await Promise.all(
      [
        PURCHASES_NS,
        'catalog',
        'admincount',
        'export',
        'reports',
        'insights',
        'lp',
        'sellcfg',
      ].map((ns) => this.cache.bumpVersion(ns)),
    );
  }
}
