/**
 * EASYORDER → canonical. Fixed shape, taken from the old controller's reads.
 *
 * The payload carries NO store identifier and no campaign field (EasyOrder
 * publishes no schema for either), so provenance falls back entirely to the
 * connection's configured storefront URL. `externalRef` is their `id`
 * ("EO-1024587").
 *
 * The sample payload folds city into a single `address` string; `city` is read
 * when present but is not expected. The address text is what ships the parcel.
 */
import { cleanPhone, num, str, type CanonicalOrder } from './canonical-order';

export interface EasyOrderAdapterConfig {
  /** `IntegrationEasyOrder.storefrontUrl`. */
  storefrontUrl: string | null;
}

export function easyOrderAdapter(
  body: Record<string, any>,
  cfg: EasyOrderAdapterConfig,
): CanonicalOrder {
  return {
    clientName: str(body.full_name ?? body.name),
    phone: cleanPhone(body.phone),
    phoneCodeHint: null,
    city: str(body.city),
    area: str(body.area),
    address: str(body.address),
    nationalAddress: null,
    note: null,
    lat: null,
    lng: null,
    codAmount: num(body.total_cost ?? body.cost),
    lines: (Array.isArray(body.cart_items) ? body.cart_items : []).map(
      (it: any) => ({
        sku: str(it.product?.sku ?? it.sku),
        quantity:
          Number.isInteger(it.quantity) && it.quantity > 0 ? it.quantity : 1,
        unitPrice: num(it.price ?? it.product?.sale_price ?? it.product?.price),
      }),
    ),
    provenance: {
      source: 'easy_order',
      storeUrl: str(cfg.storefrontUrl),
      utmSource: null,
      externalRef: str(body.id),
    },
    extras: {},
  };
}
