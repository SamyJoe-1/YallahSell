import { request as httpsRequest } from 'node:https';
import { request as httpRequest } from 'node:http';
import { URL } from 'node:url';
import type {
  QsHistory,
  QsBulkQuantity,
  QsCreatePayload,
  QsCreated,
  QsCredentials,
  QsFailureKind,
  QsLatestStatus,
  QsQuantity,
  QsResult,
  QsTrackRow,
} from './qs.types';

/**
 * The QS ERP HTTP client — one method per Postman request, nothing else.
 *
 * WHY `node:https` AND NOT `fetch`
 *   Three of QS's endpoints are `GET` **with a JSON body** (status/latest,
 *   product/quantity, bulk/product/quantity). The Fetch spec forbids a body on
 *   GET and undici throws on it, so `fetch` cannot call them at all.
 *
 * QS'S ERROR CONTRACT (observed live)
 *   HTTP is 200 for everything. A failure is `result.error` (string) plus
 *   `result.code`. Bad credentials → code 14. Duplicate reference → code 22 AND
 *   the original `awb` — which is what makes a retried create idempotent.
 *   Unknown SKU on create → code 10. Empty body → 13. This client turns that
 *   into a typed `QsResult` so callers never string-match a raw envelope.
 *
 * RETRIES: none here. The callers own retry policy, because only they know
 * whether a repeat is safe (create is — reference-idempotent; a status read is).
 *
 * The credentials object is passed per instance, never cached globally:
 * rotating the token in settings takes effect on the next request, no restart.
 */
export class QsClient {
  constructor(private readonly creds: QsCredentials) {}

  // ── Orders ───────────────────────────────────────────────────────────────

  async createOrder(payload: QsCreatePayload): Promise<QsResult<QsCreated>> {
    const r = await this.call('POST', '/api/orders/create', {
      params: { orders: payload },
    });
    if (!r.ok) return r;
    const data = asObj(asObj(asObj(r.raw).result).data);
    const awb = str(data.awb);
    if (!awb) {
      return failure(
        'protocol',
        null,
        'QS accepted the order but returned no AWB',
        r.raw,
      );
    }
    return {
      ok: true,
      raw: r.raw,
      data: {
        reference: str(data.reference) ?? payload.reference,
        awb,
        createDate: str(data.create_date),
      },
    };
  }

  async latestStatus(awb: string): Promise<QsResult<QsLatestStatus>> {
    const r = await this.call('GET', '/api/status/latest', {
      params: { orders: { awb } },
    });
    if (!r.ok) return r;
    const res = asObj(asObj(r.raw).result);
    // Unknown AWB is `{status:"error", awb:"Cannot be found"}` — no `error` key.
    if (res.status === 'error') {
      return failure(
        'business',
        null,
        `AWB ${awb}: ${str(res.awb) ?? 'not found'}`,
        r.raw,
      );
    }
    return {
      ok: true,
      raw: r.raw,
      data: {
        awb: str(res.tracking_number) ?? awb,
        code: str(res.status) ?? '',
        substatus: str(res.substatus) ?? '',
        updatedOn: str(res.updated_on),
      },
    };
  }

  /**
   * The full status flow of one AWB. GET-with-body, like status/latest.
   * Answer: { status:"success", tracking_number, current_status,
   * current_substatus, updated_at, history:[{status, updated_at, reason,
   * proof_url}] } — or { status:"error", message } (no `error` key, so the
   * generic envelope check lets it through and it is read here).
   */
  async statusHistory(awb: string): Promise<QsResult<QsHistory>> {
    const r = await this.call('GET', '/v2/api/status/history', {
      params: { orders: { awb } },
    });
    if (!r.ok) return r;
    const res = asObj(asObj(r.raw).result);
    if (res.status !== 'success') {
      return failure(
        'business',
        null,
        str(res.message) ?? 'History unavailable',
        r.raw,
      );
    }
    const events = asArr(res.history)
      .map((h) => {
        const o = asObj(h);
        return {
          status: str(o.status) ?? '',
          at: str(o.updated_at) ?? '',
          reason: str(o.reason),
          proofUrl: str(o.proof_url),
        };
      })
      .filter((e) => e.status || e.at);
    return {
      ok: true,
      raw: r.raw,
      data: {
        awb: str(res.tracking_number) ?? awb,
        currentCode: str(res.current_status) ?? '',
        currentSubstatus: str(res.current_substatus) ?? '',
        updatedAt: str(res.updated_at),
        events,
      },
    };
  }

  /** The caller chunks. AWBs QS does not know are simply absent from the answer. */
  async bulkTracking(waybills: string[]): Promise<QsResult<QsTrackRow[]>> {
    const r = await this.call('POST', '/api/bulk/tracking', { waybills });
    if (!r.ok) return r;
    const first = asObj(asArr(asObj(r.raw).result)[0]);
    if (first.success === false || first.error) {
      return failure(
        'business',
        null,
        str(first.error) ?? 'bulk tracking failed',
        r.raw,
      );
    }
    const rows = asArr(asObj(first.msg).status).map((s) => {
      const o = asObj(s);
      return {
        awb: str(o.waybill) ?? '',
        reference: str(o.reference),
        code: str(o.code) ?? '',
        substatus: str(o.status) ?? '',
        updatedOn: str(o.update_date),
      };
    });
    return { ok: true, raw: r.raw, data: rows.filter((x) => x.awb) };
  }

  // ── Products ─────────────────────────────────────────────────────────────

  async productQuantity(sku: string): Promise<QsResult<QsQuantity>> {
    const r = await this.call('GET', '/v2/api/product/quantity', {
      params: { product: { sku } },
    });
    if (!r.ok) return r;
    const d = asObj(asObj(asObj(r.raw).result).data);
    return {
      ok: true,
      raw: r.raw,
      data: { sku, name: str(d.name), available: Number(d.qty_available ?? 0) },
    };
  }

  /**
   * One SKU that does not exist does NOT fail the call: QS returns an
   * `{error}` row in its place. Each requested SKU gets exactly one answer.
   */
  async bulkProductQuantity(
    skus: string[],
  ): Promise<QsResult<QsBulkQuantity[]>> {
    const r = await this.call('GET', '/v2/api/bulk/product/quantity', {
      params: { product: { sku: skus } },
    });
    if (!r.ok) return r;
    const rows = asArr(asObj(asObj(r.raw).result).data).map(asObj);
    const bySku = new Map<string, QsBulkQuantity>();
    const errors: string[] = [];
    for (const o of rows) {
      const sku = str(o.sku);
      if (sku) {
        bySku.set(sku, {
          sku,
          found: true,
          name: str(o.name),
          available: Number(o.qty_available ?? 0),
        });
      } else if (typeof o.error === 'string') {
        errors.push(o.error);
      }
    }
    // An error row names its SKU only inside the message ("…for SKU: nope_x").
    for (const s of skus) {
      if (bySku.has(s)) continue;
      const msg = errors.find((e) => e.includes(s)) ?? 'not found in QS';
      bySku.set(s, { sku: s, found: false, message: msg });
    }
    return { ok: true, raw: r.raw, data: skus.map((s) => bySku.get(s)!) };
  }

  async updateProductName(
    sku: string,
    name: string,
  ): Promise<QsResult<{ sku: string; name: string }>> {
    const r = await this.call('POST', '/v2/api/product/update', {
      params: { product: { sku, name } },
    });
    if (!r.ok) return r;
    const d = asObj(asObj(asObj(r.raw).result).data);
    return {
      ok: true,
      raw: r.raw,
      data: { sku: str(d.sku) ?? sku, name: str(d.name) ?? name },
    };
  }

  // ── plumbing ─────────────────────────────────────────────────────────────

  private async call(
    method: 'GET' | 'POST',
    path: string,
    body: unknown,
  ): Promise<QsResult<undefined>> {
    let raw: unknown;
    try {
      raw = await this.send(method, path, JSON.stringify(body));
    } catch (e) {
      return failure(
        'network',
        null,
        e instanceof Error ? e.message : String(e),
        null,
      );
    }
    const res = asObj(asObj(raw).result);
    if (typeof res.error === 'string') {
      const code =
        typeof res.code === 'string' || typeof res.code === 'number'
          ? String(res.code)
          : null;
      const kind: QsFailureKind = code === '14' ? 'auth' : 'business';
      const extra = { ...res };
      delete extra.error;
      delete extra.code;
      return { ok: false, kind, code, message: res.error, extra, raw };
    }
    if (!('result' in asObj(raw))) {
      return failure(
        'protocol',
        null,
        'Response was not a QS JSON-RPC envelope',
        raw,
      );
    }
    return { ok: true, data: undefined, raw };
  }

  private send(method: string, path: string, body: string): Promise<unknown> {
    const url = new URL(path, this.creds.baseUrl);
    const doRequest = url.protocol === 'http:' ? httpRequest : httpsRequest;
    return new Promise((resolve, reject) => {
      const req = doRequest(
        url,
        {
          method,
          timeout: this.creds.timeoutMs,
          headers: {
            'Account-Number': this.creds.accountNumber,
            'Access-Token': this.creds.accessToken,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'Content-Length': Buffer.byteLength(body),
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c: Buffer) => chunks.push(c));
          res.on('end', () => {
            const text = Buffer.concat(chunks).toString('utf8');
            if ((res.statusCode ?? 0) >= 500) {
              return reject(new Error(`QS answered HTTP ${res.statusCode}`));
            }
            try {
              resolve(JSON.parse(text));
            } catch {
              reject(
                new Error(`QS returned non-JSON (HTTP ${res.statusCode})`),
              );
            }
          });
          res.on('error', reject);
        },
      );
      req.on('timeout', () =>
        req.destroy(new Error(`QS timed out after ${this.creds.timeoutMs}ms`)),
      );
      req.on('error', reject);
      req.end(body);
    });
  }
}

function failure(
  kind: QsFailureKind,
  code: string | null,
  message: string,
  raw: unknown,
): QsResult<never> {
  return { ok: false, kind, code, message, extra: {}, raw };
}

function asObj(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}
function asArr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function str(v: unknown): string | null {
  if (typeof v === 'string' && v !== '') return v;
  if (typeof v === 'number') return String(v);
  return null;
}
