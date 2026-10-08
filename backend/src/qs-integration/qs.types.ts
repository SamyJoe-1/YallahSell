/**
 * Shapes shared by the QS (Quick Silver) integration. Pure types — no imports
 * from the rest of the app, so the module stays a self-contained unit.
 */

/** Everything a call to QS can come back as. HTTP is ALWAYS 200 on their side. */
export type QsFailureKind =
  /** Wrong / missing Account-Number or Access-Token (their code 14). */
  | 'auth'
  /** QS understood the request and said no (unknown SKU, duplicate, no orders…). */
  | 'business'
  /** Timeout, DNS, connection reset — we do not know whether QS acted. */
  | 'network'
  /** Non-2xx or a body that is not their JSON-RPC envelope. */
  | 'protocol';

export type QsResult<T> =
  | { ok: true; data: T; raw: unknown }
  | {
      ok: false;
      kind: QsFailureKind;
      code: string | null;
      message: string;
      /** Whatever QS attached to the error (duplicate-reference returns the AWB). */
      extra: Record<string, unknown>;
      raw: unknown;
    };

export interface QsCredentials {
  baseUrl: string;
  accountNumber: string;
  accessToken: string;
  timeoutMs: number;
}

export interface QsCreateItem {
  sku: string;
  pieces: number;
  weight: number;
  price: number;
  product_image_url: string;
}

export interface QsCreatePayload {
  reference: string;
  name: string;
  mobile: string;
  email: string;
  city: string;
  area: string;
  /** A STRING on purpose: QS rejects numeric 0 / null / '' and wants "0.0" when unknown. */
  latitude: string;
  longitude: string;
  short_address: string;
  address: string;
  payment_type: 'COD' | 'CREDIT';
  cod_amount: number;
  items: QsCreateItem[];
}

export interface QsCreated {
  reference: string;
  awb: string;
  createDate: string | null;
}

export interface QsLatestStatus {
  awb: string;
  code: string;
  substatus: string;
  updatedOn: string | null;
}

/** One entry of QS's /v2/api/status/history. QS sends no location. */
export interface QsHistoryEvent {
  status: string;
  /** QS's own timestamp string, kept as given (no timezone is stated). */
  at: string;
  reason: string | null;
  proofUrl: string | null;
}

export interface QsHistory {
  awb: string;
  currentCode: string;
  currentSubstatus: string;
  updatedAt: string | null;
  events: QsHistoryEvent[];
}

export interface QsTrackRow extends QsLatestStatus {
  reference: string | null;
}

export interface QsQuantity {
  sku: string;
  name: string | null;
  available: number;
}

/** Per-SKU answer inside a bulk quantity call — either a number or an error. */
export type QsBulkQuantity =
  | { sku: string; found: true; name: string | null; available: number }
  | { sku: string; found: false; message: string };

export type ShipmentState =
  | 'pushing'
  | 'pushed'
  | 'out_of_stock'
  | 'failed'
  | 'delivered'
  | 'returned'
  | 'cancelled';

/**
 * The ORDER status our order should be in, given what QS reports. Only real
 * order statuses (dip / delivered / returned) — the module invents none.
 */
export type QsTargetStatus = 'dip' | 'delivered' | 'returned';

export interface StatusMapOverride {
  delivered?: string[];
  returned?: string[];
  cancelled?: string[];
}
