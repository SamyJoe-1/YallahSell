/**
 * The adapter layer's public surface (047).
 *
 * Every source is reshaped into `CanonicalOrder` by exactly one function here.
 * `OrderIngestService` picks the function by the job's `source`, builds that
 * source's config from the `Integration` row, and calls it — nothing else in
 * the codebase imports an individual adapter.
 */
export * from './canonical-order';
export { shopifyAdapter, type ShopifyAdapterConfig } from './shopify.adapter';
export {
  easyOrderAdapter,
  type EasyOrderAdapterConfig,
} from './easy-order.adapter';
export {
  sallaAdapter,
  sallaOrderData,
  type SallaAdapterConfig,
} from './salla.adapter';
export {
  lightfunnelsAdapter,
  lightfunnelsOrderNode,
  type LightfunnelsAdapterConfig,
} from './lightfunnels.adapter';
export { customAdapter, type CustomAdapterConfig } from './custom.adapter';
export { sheetAdapter, type SheetAdapterConfig } from './sheet.adapter';

import type { IntakeSource } from './canonical-order';

/** Intake sources that can arrive via the DB queue (partner_rest bypasses the queue). */
type QueuedIntakeSource = Exclude<IntakeSource, 'partner_rest'>;

/**
 * Webhook URL segment → intake source. The route carries the OLD app's
 * hyphenated spelling (`easy-order`); this is the one place that translation
 * lives on the ingress side.
 */
export const SOURCE_FROM_URL: Record<string, QueuedIntakeSource> = {
  shopify: 'shopify',
  'easy-order': 'easy_order',
  custom: 'custom',
  'google-sheet': 'google_sheet',
  salla: 'salla',
  lightfunnels: 'lightfunnels',
};

/** Prisma enum wire value (`easy-order`) → intake source. */
export const SOURCE_FROM_DB: Record<string, QueuedIntakeSource> = {
  shopify: 'shopify',
  'easy-order': 'easy_order',
  custom: 'custom',
  'google-sheet': 'google_sheet',
  excel: 'excel',
  salla: 'salla',
  lightfunnels: 'lightfunnels',
};

/**
 * Parse a stored raw payload. A body that is not a JSON object is a permanent
 * fault — no retry will fix it — so the caller treats a `null` here as
 * terminal.
 */
export function parseJsonObject(raw: string): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === 'object' && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
