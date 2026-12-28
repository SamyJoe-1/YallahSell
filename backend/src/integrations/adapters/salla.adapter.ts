/**
 * SALLA → canonical. Fixed payload shape, so no mapping document.
 *
 * Only `order.created` reaches this adapter (the webhook door filters every
 * other event before it is enqueued). Salla wraps the order:
 *
 *   { "event": "order.created", "merchant": 1234567, "created_at": "…",
 *     "data": { id, reference_id, total|amounts.total, customer{…},
 *               shipping{receiver, address{…}}, items[{sku, quantity, …}] } }
 *
 * Every read is defensive and has a fallback: Salla ships webhook versions 1
 * and 2 with slightly different money/address nesting, and the payload is
 * attacker-controlled input regardless.
 *
 * PROVENANCE:
 *   storeUrl    — the storefront URL configured on the connection.
 *   utmSource   — none volunteered by Salla.
 *   externalRef — `reference_id` (the merchant-facing order number), else `id`.
 */
import { toAsciiDigits } from '../../orders/phone';
import { cleanPhone, num, str, type CanonicalOrder } from './canonical-order';

export interface SallaAdapterConfig {
  /** `IntegrationSalla.storefrontUrl`. */
  storefrontUrl: string | null;
}

/** Salla's `data` object, or the body itself if a sender ever unwrapped it. */
export function sallaOrderData(body: Record<string, any>): Record<string, any> {
  const d = body.data;
  return d && typeof d === 'object' && !Array.isArray(d) ? d : body;
}

export function sallaAdapter(
  body: Record<string, any>,
  cfg: SallaAdapterConfig,
): CanonicalOrder {
  const o = sallaOrderData(body);
  const customer = o.customer ?? {};
  const receiver = o.shipping?.receiver ?? o.receiver ?? {};
  const addr = o.shipping?.address ?? o.ship_to ?? o.address ?? {};

  const first = str(customer.first_name);
  const last = str(customer.last_name);
  const clientName =
    str(receiver.name) ||
    [first, last].filter(Boolean).join(' ').trim() ||
    str(customer.full_name) ||
    null;

  // Prefer the structured customer pair (`mobile_code` + national `mobile`) —
  // it is unambiguous. Fall back to the receiver's phone as sent.
  const phone = sallaPhone(customer.mobile_code, customer.mobile) ??
    cleanPhone(receiver.phone) ??
    cleanPhone(customer.mobile);

  const street = str(addr.shipping_address) ?? str(addr.street);
  const address =
    [
      street,
      str(addr.district),
      str(addr.block),
      str(addr.city),
      str(addr.postal_code),
    ]
      .filter(Boolean)
      .join(', ') || null;

  const items: any[] = Array.isArray(o.items)
    ? o.items
    : Array.isArray(o.order_items)
      ? o.order_items
      : [];

  return {
    clientName,
    phone,
    phoneCodeHint: str(customer.mobile_code),
    city: str(addr.city) ?? str(customer.city),
    area: str(addr.district) ?? str(addr.state),
    address,
    nationalAddress: null,
    note: null,
    lat: str(addr.geolocation?.lat ?? addr.latitude),
    lng: str(addr.geolocation?.lng ?? addr.longitude),
    codAmount: num(
      o.amounts?.total?.amount ?? o.total?.amount ?? o.total ?? o.grand_total,
    ),
    lines: items.map((it: any) => {
      const q = Number(it.quantity);
      return {
        sku: str(it.sku ?? it.product?.sku),
        quantity: Number.isInteger(q) && q > 0 ? q : 1,
        unitPrice: num(
          it.amounts?.price_without_tax?.amount ??
            it.price?.amount ??
            it.price ??
            it.product_price?.amount,
        ),
      };
    }),
    provenance: {
      source: 'salla',
      storeUrl: str(cfg.storefrontUrl),
      utmSource: null,
      externalRef: str(o.reference_id ?? o.id),
    },
    extras: prune({
      salla_order_id: str(o.id),
      payment_method: str(o.payment_method),
      currency: str(o.currency ?? o.amounts?.total?.currency ?? o.total?.currency),
    }),
  };
}

/**
 * `mobile_code` ("+966" / "966") + national `mobile` ("0501234567") → "+966501234567".
 * The national trunk zero is dropped; a `mobile` that already carries a `+`
 * is taken as-is. Null when either half is unusable so the caller falls back.
 */
function sallaPhone(code: unknown, mobile: unknown): string | null {
  const m = str(mobile);
  if (!m) return null;
  if (m.trim().startsWith('+') || m.trim().startsWith('00')) return cleanPhone(m);
  const c = toAsciiDigits(str(code) ?? '').replace(/[^0-9]/g, '');
  const national = toAsciiDigits(m).replace(/[^0-9]/g, '').replace(/^0+/, '');
  if (!c || national.length < 5) return null;
  return cleanPhone(`+${c}${national}`);
}

function prune(o: Record<string, string | null>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(o)) if (v) out[k] = v;
  return out;
}
