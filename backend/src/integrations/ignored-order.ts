import { Logger } from '@nestjs/common';
import type { CacheService } from '../cache/cache.service';
import type { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { OrderIngestService } from '../orders/order-ingest.service';
import { parseJsonObject, type IntakeSource } from './adapters';
import { pickedSkus } from './picked-skus';

const logger = new Logger('IgnoredOrder');

type Targets = Parameters<typeof OrderIngestService.adapt>[3];

/** True when the order names SKUs and NONE of them is picked on the integration. */
export async function isIgnoredOrder(
  db: CatalogPrismaService,
  cache: CacheService,
  integrationId: string,
  source: IntakeSource,
  rawPayload: string,
  /** Only the mapped sources (custom, sheet) need their mapping to find the SKUs. */
  targets: Pick<Partial<Targets>, 'custom' | 'googleSheet'> = {},
): Promise<boolean> {
  try {
    const isPicked = await pickedSkus(db, cache, integrationId);
    const body = isPicked && parseJsonObject(rawPayload);
    if (!isPicked || !body) return false;
    const { lines } = OrderIngestService.adapt(source, body, {}, {
      shopify: null,
      easyOrder: null,
      salla: null,
      lightfunnels: null,
      custom: targets.custom ?? null,
      googleSheet: targets.googleSheet ?? null,
    });
    const skus = lines.map((l) => l.sku).filter((s): s is string => !!s);
    return skus.length > 0 && !skus.some(isPicked);
  } catch (e) {
    // Never lose an order over this check: the usual path still judges it.
    logger.error(`product list check failed for ${integrationId}: ${(e as Error).message}`);
    return false;
  }
}
