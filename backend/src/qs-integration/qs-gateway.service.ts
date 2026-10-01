import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { QsSettingsService } from './qs-settings.service';
import type {
  QsBulkQuantity,
  QsCreatePayload,
  QsCreated,
  QsLatestStatus,
  QsQuantity,
  QsResult,
  QsTrackRow,
} from './qs.types';

/**
 * The QS client + a flight recorder.
 *
 * Every outbound call is timed and written to `qs_call_log`: endpoint, order,
 * outcome, QS code, duration, and a truncated response. The credentials are
 * never in the row (they live in headers the log does not see), and the request
 * column holds a caller-chosen SUMMARY — for a create that is reference + SKUs,
 * never the customer's name, phone or address.
 *
 * Logging is best-effort and must never break a call: a full or locked log
 * table costs a line in the application log, not a lost shipment.
 */
@Injectable()
export class QsGateway {
  private readonly logger = new Logger(QsGateway.name);

  constructor(
    private readonly settings: QsSettingsService,
    private readonly db: CatalogPrismaService,
  ) {}

  createOrder(
    p: QsCreatePayload,
    orderId: bigint | null,
  ): Promise<QsResult<QsCreated>> {
    const summary = `ref=${p.reference} cod=${p.cod_amount} items=${p.items
      .map((i) => `${i.sku}x${i.pieces}`)
      .join(',')}`;
    return this.run('orders/create', orderId, summary, (c) => c.createOrder(p));
  }

  latestStatus(awb: string): Promise<QsResult<QsLatestStatus>> {
    return this.run('status/latest', null, `awb=${awb}`, (c) =>
      c.latestStatus(awb),
    );
  }

  bulkTracking(awbs: string[]): Promise<QsResult<QsTrackRow[]>> {
    return this.run('bulk/tracking', null, `${awbs.length} awbs`, (c) =>
      c.bulkTracking(awbs),
    );
  }

  productQuantity(sku: string): Promise<QsResult<QsQuantity>> {
    return this.run('product/quantity', null, `sku=${sku}`, (c) =>
      c.productQuantity(sku),
    );
  }

  bulkProductQuantity(skus: string[]): Promise<QsResult<QsBulkQuantity[]>> {
    return this.run('bulk/product/quantity', null, `${skus.length} skus`, (c) =>
      c.bulkProductQuantity(skus),
    );
  }

  updateProductName(sku: string, name: string) {
    return this.run('product/update', null, `sku=${sku}`, (c) =>
      c.updateProductName(sku, name),
    );
  }

  private async run<T>(
    endpoint: string,
    orderId: bigint | null,
    summary: string,
    fn: (
      c: Awaited<ReturnType<QsSettingsService['client']>>,
    ) => Promise<QsResult<T>>,
  ): Promise<QsResult<T>> {
    const client = await this.settings.client();
    const t0 = Date.now();
    const r = await fn(client);
    const ms = Date.now() - t0;
    void this.log(endpoint, orderId, summary, r, ms);
    return r;
  }

  private async log<T>(
    endpoint: string,
    orderId: bigint | null,
    summary: string,
    r: QsResult<T>,
    ms: number,
  ): Promise<void> {
    try {
      const response = JSON.stringify(r.raw ?? null).slice(0, 4000);
      await this.db.$executeRaw`
        INSERT INTO qs_call_log
          (endpoint, order_id, http_status, ok, qs_code, duration_ms, request, response, error)
        VALUES (${endpoint}, ${orderId}, ${r.ok || r.kind !== 'network' ? 200 : null},
                ${r.ok ? 1 : 0}, ${r.ok ? null : r.code}, ${ms}, ${summary.slice(0, 2000)},
                ${response}, ${r.ok ? null : r.message.slice(0, 500)})`;
    } catch (e) {
      this.logger.warn(`qs_call_log write failed: ${(e as Error).message}`);
    }
  }
}
