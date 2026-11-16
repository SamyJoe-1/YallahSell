/**
 * SHOPIFY → canonical. Fixed payload shape, so no mapping document.
 *
 * Only `orders/create` carries an order; the consumer already filters other
 * topics before this runs. Field reads mirror the old `IntegrationIngestService.
 * fromShopify` exactly.
 *
 * PROVENANCE:
 *   storeUrl    — the `X-Shopify-Shop-Domain` header (platform-asserted), else
 *                 the storefront URL configured on the connection.
 *   utmSource   — `utm_source` parsed out of `landing_site`, else `source_name`
 *                 ("web", "pos", …). Shopify does not send a clean campaign
 *                 field, so this is the best the payload offers.
 *   externalRef — `order_number` (the merchant-facing "#1011"), else the id.
 */
import {
  cleanPhone,
  num,
  str,
  utmSourceFrom,
  type CanonicalOrder,
} from './canonical-order';

export interface ShopifyAdapterConfig {
  /** `IntegrationShopify.storefrontUrl`, used when the header is absent. */
  storefrontUrl: string | null;
}

export function shopifyAdapter(
  body: Record<string, any>,
  headers: Record<string, string>,
  cfg: ShopifyAdapterConfig,
): CanonicalOrder {
  const ship = body.shipping_address ?? body.billing_address ?? {};

  const storeUrl =
    str(headers['x-shopify-shop-domain']) ?? str(cfg.storefrontUrl);
  const utmSource = utmSourceFrom(body.landing_site) ?? str(body.source_name);

  return {
    clientName:
      [ship.first_name, ship.last_name].filter(Boolean).join(' ').trim() ||
      str(body.customer?.first_name) ||
      null,
    phone: cleanPhone(ship.phone ?? body.phone ?? body.customer?.phone),
    phoneCodeHint: null,
    city: str(ship.city),
    area: str(ship.province),
    address:
      [ship.address1, ship.address2, ship.city, ship.province, ship.zip]
        .filter(Boolean)
        .join(', ') || null,
    nationalAddress: null,
    note: null,
    lat: str(ship.latitude),
    lng: str(ship.longitude),
    codAmount: num(body.total_price ?? body.current_total_price),
    lines: (Array.isArray(body.line_items) ? body.line_items : []).map(
      (li: any) => ({
        sku: str(li.sku),
        quantity:
          Number.isInteger(li.quantity) && li.quantity > 0 ? li.quantity : 1,
        unitPrice: num(li.price),
      }),
    ),
    provenance: {
      source: 'shopify',
      storeUrl,
      utmSource,
      externalRef: str(body.order_number ?? body.number ?? body.id),
    },
    extras: prune({
      financial_status: str(body.financial_status),
      currency: str(body.currency),
      shopify_order_name: str(body.name),
    }),
  };
}

function prune(o: Record<string, string | null>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) if (v) out[k] = v;
  return out;
}
