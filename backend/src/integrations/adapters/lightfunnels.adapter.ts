/**
 * LIGHTFUNNELS → canonical. Fixed payload shape, so no mapping document.
 *
 * Only `order/confirmed` reaches this adapter — it fires once the customer is done with the
 * upsells/downsells, so `items` is the whole cart (`order/created` fires before that). Lightfunnels
 * wraps every webhook payload in `node`:
 *
 *   { "node": { id, name, email, phone, total, currency, test, account_id,
 *               items[{ sku, price, title, variant_id, product_id, … }],
 *               customer{ full_name }, billing_address{…}, shipping_address{…} } }
 *
 * Address = { first_name, last_name, line1, line2, city, state, zip, country, area, phone, email }.
 * Every read is defensive: the payload is attacker-controlled input regardless of the signature.
 *
 * PROVENANCE:
 *   storeUrl    — the storefront URL configured on the connection (none at install).
 *   utmSource   — none volunteered in the webhook payload.
 *   externalRef — `name` (the merchant-facing order number), else `id`.
 */
import { cleanPhone, num, str, type CanonicalOrder } from './canonical-order';

export interface LightfunnelsAdapterConfig {
  /** `IntegrationLightfunnels.storefrontUrl`. */
  storefrontUrl: string | null;
}

/** Lightfunnels' `node` object, or the body itself if a sender ever unwrapped it. */
export function lightfunnelsOrderNode(body: Record<string, any>): Record<string, any> {
  const n = body.node;
  return n && typeof n === 'object' && !Array.isArray(n) ? n : body;
}

export function lightfunnelsAdapter(
  body: Record<string, any>,
  cfg: LightfunnelsAdapterConfig,
): CanonicalOrder {
  const o = lightfunnelsOrderNode(body);
  const ship = obj(o.shipping_address);
  const bill = obj(o.billing_address);
  // Ship-to wins; a digital/no-shipping order only has billing.
  const addr = Object.keys(ship).length ? ship : bill;

  const clientName =
    [str(addr.first_name), str(addr.last_name)].filter(Boolean).join(' ').trim() ||
    str(obj(o.customer).full_name) ||
    null;

  const phone =
    cleanPhone(o.phone) ?? cleanPhone(addr.phone) ?? cleanPhone(bill.phone) ?? null;

  const street = [str(addr.line1), str(addr.line2)].filter(Boolean).join(', ') || null;
  const address =
    [street, str(addr.area), str(addr.city), str(addr.state), str(addr.zip)]
      .filter(Boolean)
      .join(', ') || null;

  const items: any[] = Array.isArray(o.items) ? o.items : [];

  return {
    clientName,
    phone,
    phoneCodeHint: null,
    city: str(addr.city),
    area: str(addr.area) ?? str(addr.state),
    address,
    nationalAddress: null,
    note: str(o.notes),
    lat: null,
    lng: null,
    codAmount: num(o.total),
    lines: items.map((it: any) => {
      const q = Number(it?.quantity);
      return {
        sku: str(it?.sku),
        quantity: Number.isInteger(q) && q > 0 ? q : 1,
        unitPrice: num(it?.price),
      };
    }),
    provenance: {
      source: 'lightfunnels',
      storeUrl: str(cfg.storefrontUrl),
      utmSource: null,
      externalRef: str(o.name ?? o.id),
    },
    extras: prune({
      lightfunnels_order_id: str(o.id),
      currency: str(o.currency),
      financial_status: str(o.financial_status),
      lightfunnels_test: o.test === true ? '1' : null,
    }),
  };
}

function obj(v: unknown): Record<string, any> {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, any>) : {};
}

function prune(o: Record<string, string | null>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) if (v) out[k] = v;
  return out;
}
