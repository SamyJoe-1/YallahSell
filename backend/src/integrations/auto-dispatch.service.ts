/**
 * Auto-dispatch for whitelisted merchants' freshly fetched sheet orders.
 *
 * A freshly imported `logistic` order from a whitelisted merchant is walked
 * `pending → wfd → dip` with no human click. It is NOT a new write path: both
 * hops go through `OrderMutationsService.bulkTransition`, the very method the
 * Orders page's bulk action calls — same legality check, same stock gate into
 * `wfd`, same fee accrual, activity rows, notifications, cache invalidation,
 * and (on `dip`) the QS dispatch gate with its batch-wide stock pre-flight.
 * Anything that gate or the stock check refuses simply stays where it is
 * (pending / wfd) for a human, exactly as if an operator had bulk-moved it.
 *
 * Only the orders this drain created are touched — never the merchant's older
 * pending backlog.
 *
 * Cache policy: none of its own. Every cache key the moves affect is
 * invalidated inside `transition()`.
 */

import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { OrderMutationsService } from '../orders/order-mutations.service';

/** Merchant (user) ids whose fetched logistic orders auto-dispatch. CODE-ONLY
 *  by owner's ruling — there is deliberately no admin UI for this list. */
export const AUTO_DISPATCH_MERCHANT_IDS: ReadonlySet<string> = new Set(['47']);

@Injectable()
export class AutoDispatchService {
  private static readonly logger = new Logger(AutoDispatchService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly mutations: OrderMutationsService,
  ) {}

  /** `orderIds` = orders a sheet drain just created. Never throws. */
  async run(orderIds: bigint[]): Promise<void> {
    if (orderIds.length === 0 || AUTO_DISPATCH_MERCHANT_IDS.size === 0) return;
    try {
      const rows = await this.db.order.findMany({
        where: {
          id: { in: orderIds },
          type: 'logistic',
          status: 'pending',
          deletedAt: null,
          merchantId: {
            in: [...AUTO_DISPATCH_MERCHANT_IDS].map((m) => BigInt(m)),
          },
        },
        select: { id: true, merchantId: true },
      });
      if (rows.length === 0) return;

      const byMerchant = new Map<string, bigint[]>();
      for (const r of rows) {
        const k = r.merchantId.toString();
        const list = byMerchant.get(k) ?? [];
        list.push(r.id);
        byMerchant.set(k, list);
      }

      for (const [merchant, ids] of byMerchant) {
        const actor = BigInt(merchant);
        const toWfd = await this.mutations.bulkTransition(
          ids,
          'wfd',
          actor,
          null,
          null,
          'auto',
        );
        const wfdIds = toWfd.outcomes
          .filter((o) => o.kind === 'moved')
          .map((o) => BigInt(o.orderId));
        let dip = { moved: 0, failed: 0 };
        if (wfdIds.length > 0) {
          dip = await this.mutations.bulkTransition(
            wfdIds,
            'dip',
            actor,
            null,
            null,
            'auto',
          );
        }
        AutoDispatchService.logger.log(
          `merchant ${merchant}: ${ids.length} fetched → wfd ${toWfd.moved} ` +
            `(failed ${toWfd.failed}) → dip ${dip.moved} (failed ${dip.failed})`,
        );
      }
    } catch (e) {
      AutoDispatchService.logger.error(
        `auto-dispatch failed: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }
}
