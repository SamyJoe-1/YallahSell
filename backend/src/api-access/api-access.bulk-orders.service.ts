/**
 * Public API → bulk orders (`POST /v1/orders/bulk/import`, `…/bulk/find`).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ NOTHING EXISTING IS CHANGED, NOTHING IS CLONED
 * ═════════════════════════════════════════════════════════════════════════════
 * Orders are written by `OrderImportService.importChunk` — the very code behind
 * the Import Orders page — called with an explicit scope (type, country,
 * merchant, fee profile). That is what makes the API's feedback identical to the
 * page's: same required fields, same skip reasons, same duplicate checkpoint,
 * same all-or-nothing-per-order rule, same transaction. This file only adds what
 * the API needs on top: the scope resolution (country code + order type + fee
 * profile), per-order shape checks, reference de-duplication, `extra`, and the
 * downloadable report.
 *
 * CACHE POLICY: none. Import is a mutation (the cache is never the source of
 * truth for one) and find must show live status. Reference data read here
 * (one country row, one fee-profile row) is a single indexed probe per call and
 * a key is limited to a small number of calls per hour.
 *
 * CONCURRENCY: one bulk import per merchant at a time (Redis NX lock, short
 * TTL). Without it two simultaneous retries of the same batch both pass the
 * reference pre-check and create the order twice.
 *
 * ERRORS: business refusals that concern the WHOLE call (unknown country, no
 * public profile …) come back as `{ ok: false, status, code, message }` — the
 * bridge client flattens every backend 4xx to "Invalid request", which would
 * hide exactly the sentence the merchant needs. Per-order problems never fail
 * the call; they are reported per order.
 */
import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readdir, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { absoluteMediaUrl } from '../common/public-urls';
import { AppException } from '../common/errors/app.exception';
import { CacheService } from '../cache/cache.service';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { skipMessage, type SkipReason } from '../orders/order-import.constants';
import {
  OrderImportService,
  type ImportGroup,
  type ImportRow,
  type ImportScope,
} from '../orders/order-import.service';
import { OrderSheetService, type ReportRow } from '../orders/order-sheet.service';
import type { OrderType } from '../orders/order-status';

export const BULK_IMPORT_MAX = 15;
export const BULK_FIND_MAX = 50;
const MAX_LINES = 50;
const MAX_EXTRA_KEYS = 20;
/** Keys the platform owns inside `orders.extra_json`; a caller's `extra` can never overwrite them. */
const RESERVED_EXTRA = new Set(['source', 'store_url', 'external_ref', 'utm_source']);
const LOCK_TTL_SEC = 60;

const ORDER_TYPES: readonly OrderType[] = ['drop_shipping', 'call_center', 'logistic', 'full_operation'];

export type BulkReason = SkipReason | 'duplicate_reference' | 'invalid_order';

export type Envelope<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string };

const fail = (status: number, code: string, message: string): Envelope<never> => ({
  ok: false,
  status,
  code,
  message,
});

export interface BulkResultItem {
  /** 1-based position of the order in the request. */
  order: number;
  reference: string | null;
  status: 'imported' | 'skipped';
  /** Our order id — the new one when imported, the existing one for `duplicate_reference`. */
  orderId: string | null;
  reason: BulkReason | null;
  message: string | null;
  client: { name: string; phone: string };
  products: string;
  warnings: string[];
}

export interface BulkImportData {
  summary: { received: number; imported: number; skipped: number };
  scope: { country: string; orderType: OrderType; feeProfileId: number | null };
  results: BulkResultItem[];
  /** The same .xlsx the Import Orders page offers, as a download link. `null` only if the exporter was down. */
  report: { filename: string; contentType: string; url: string; expiresAt: string } | null;
}

/* ══════════════════════════════════════════════════════════════════════════
 * PURE HELPERS (unit-tested without a database)
 * ══════════════════════════════════════════════════════════════════════════ */

/** `undefined` = not sent, `null` = sent but unusable, otherwise the canonical type. */
export function normaliseOrderType(v: unknown): OrderType | null | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const canon = s === 'dropshipping' ? 'drop_shipping' : s;
  return (ORDER_TYPES as readonly string[]).includes(canon) ? (canon as OrderType) : null;
}

const scalar = (v: unknown): string | null => {
  if (typeof v === 'string') return v.trim() === '' ? null : v.trim();
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return null;
};

export interface ParsedOrder {
  reference: string | null;
  name: string;
  phone: string;
  city: string;
  address: string;
  amount: string;
  area: string | null;
  nationalAddress: string | null;
  note: string | null;
  store: string | null;
  lines: Array<{ sku: string; quantity: string }>;
  extra: Record<string, string>;
  ignoredExtra: string[];
}

export type ParseResult =
  | { ok: true; order: ParsedOrder }
  | { ok: false; reason: BulkReason; message: string; client: { name: string; phone: string }; products: string };

/**
 * Shape-check ONE order. Only PRESENCE is decided here (same required set as the
 * custom-integration webhook: Name, Phone, City, Address, COD Amount, and per
 * line SKU + quantity); whether a phone/quantity/amount is READABLE is left to
 * the importer so the wording stays identical to the page.
 */
export function parseOrder(raw: unknown): ParseResult {
  const client = { name: '', phone: '' };
  const bad = (reason: BulkReason, message: string, products = ''): ParseResult => ({
    ok: false,
    reason,
    message,
    client,
    products,
  });

  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return bad('invalid_order', 'Each order must be a JSON object.');
  }
  const o = raw as Record<string, unknown>;
  client.name = scalar(o.name) ?? '';
  client.phone = scalar(o.phone) ?? '';

  const lines = Array.isArray(o.products) ? o.products : null;
  const products = lines
    ? lines
        .map((l) => scalar((l as Record<string, unknown> | null)?.sku))
        .filter((s): s is string => !!s)
        .join(', ')
    : '';

  for (const key of ['name', 'phone', 'city', 'address', 'amount'] as const) {
    if (scalar(o[key]) === null) return bad('missing_field', skipMessage('missing_field', key), products);
  }
  if (!lines || lines.length === 0) {
    return bad('missing_field', skipMessage('missing_field', 'products'), products);
  }
  if (lines.length > MAX_LINES) {
    return bad('invalid_order', `An order can have at most ${MAX_LINES} product lines.`, products);
  }
  const parsedLines: Array<{ sku: string; quantity: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i] as Record<string, unknown> | null;
    const sku = scalar(l?.sku);
    const quantity = scalar(l?.quantity);
    if (sku === null) return bad('missing_field', skipMessage('missing_field', `products[${i}].sku`), products);
    if (quantity === null) {
      return bad('missing_field', skipMessage('missing_field', `products[${i}].quantity`), products);
    }
    parsedLines.push({ sku, quantity });
  }

  const extra: Record<string, string> = {};
  const ignoredExtra: string[] = [];
  if (o.extra !== undefined && o.extra !== null) {
    if (typeof o.extra !== 'object' || Array.isArray(o.extra)) {
      ignoredExtra.push('extra');
    } else {
      for (const [k, v] of Object.entries(o.extra as Record<string, unknown>)) {
        const val = scalar(v);
        const okKey = /^[A-Za-z0-9_. :-]{1,60}$/.test(k) && !RESERVED_EXTRA.has(k);
        if (!okKey || val === null || Object.keys(extra).length >= MAX_EXTRA_KEYS) {
          ignoredExtra.push(k.slice(0, 60));
          continue;
        }
        extra[k] = val.slice(0, 500);
      }
    }
  }

  const clip = (v: unknown, n: number): string | null => scalar(v)?.slice(0, n) ?? null;
  return {
    ok: true,
    order: {
      reference: clip(o.reference, 190),
      name: scalar(o.name)!,
      phone: scalar(o.phone)!,
      city: scalar(o.city)!,
      address: scalar(o.address)!,
      amount: scalar(o.amount)!,
      area: clip(o.area, 120),
      nationalAddress: clip(o.national_address, 190),
      note: clip(o.note, 1000),
      store: clip(o.store, 190),
      lines: parsedLines,
      extra,
      ignoredExtra,
    },
  };
}

/* ══════════════════════════════════════════════════════════════════════════ */

const REPORT_DIR = join(process.cwd(), 'storage', 'uploads', 'reports');
const REPORT_TTL_DAYS = 7;

@Injectable()
export class ApiAccessBulkOrdersService {
  private readonly logger = new Logger(ApiAccessBulkOrdersService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly importer: OrderImportService,
    private readonly sheets: OrderSheetService,
  ) {}

  /* ── scope: country + order type + fee profile ──────────────────────────── */

  /**
   * The webhook gets these from its Integration row; the API takes them from
   * the request. Rules (the owner's):
   *   • `fee_profile_id` given → it decides the type (a mismatch is refused) and
   *     is used whether it is public or private — holding the id is the
   *     permission, exactly as staff hand private profiles to clients.
   *   • otherwise the type (default drop_shipping) must have a PUBLIC profile in
   *     that country, else the call stops with a clear sentence.
   *   • drop-shipping needs no profile (billed by us); only a PRIVATE
   *     drop-shipping profile is carried, as the webhook does.
   */
  private async resolveScope(
    merchantId: bigint,
    body: Record<string, unknown>,
  ): Promise<Envelope<{ scope: ImportScope; country: string }>> {
    const code = typeof body.country === 'string' ? body.country.trim().toUpperCase() : '';
    if (!/^[A-Z]{2}$/.test(code)) {
      return fail(400, 'VALIDATION_ERROR', 'country must be a 2-letter country code.');
    }
    const requested = normaliseOrderType(body.order_type);
    if (requested === null) {
      return fail(
        400,
        'VALIDATION_ERROR',
        'order_type must be one of: drop_shipping, call_center, logistic, full_operation.',
      );
    }
    let profileId: number | null = null;
    if (body.fee_profile_id !== undefined && body.fee_profile_id !== null && body.fee_profile_id !== '') {
      const n = Number(body.fee_profile_id);
      if (!Number.isInteger(n) || n < 1 || n > 2_000_000_000) {
        return fail(400, 'VALIDATION_ERROR', 'fee_profile_id must be a positive integer.');
      }
      profileId = n;
    }

    const country = await this.db.country.findFirst({
      where: { code, active: true, deletedAt: null },
      select: { id: true },
    });
    if (!country) return fail(422, 'COUNTRY_NOT_AVAILABLE', 'That country is not available.');

    let type: OrderType = requested ?? 'drop_shipping';
    let feeProfileId: number | null = null;
    let dropProfileId: number | null = null;

    if (profileId !== null) {
      const p = await this.db.profileFee.findFirst({
        where: { id: profileId, agencyId: null }, // 128: agency profiles are never selectable
        select: { id: true, countryId: true, operation: true, public: true },
      });
      if (!p) return fail(422, 'FEE_PROFILE_NOT_FOUND', 'That fee profile does not exist.');
      if (p.countryId !== country.id) {
        return fail(422, 'FEE_PROFILE_COUNTRY_MISMATCH', 'That fee profile belongs to a different country.');
      }
      const profileType: OrderType = p.operation === 'dropshipping' ? 'drop_shipping' : p.operation;
      if (requested !== undefined && requested !== profileType) {
        return fail(422, 'FEE_PROFILE_TYPE_MISMATCH', 'That fee profile is for a different order type.');
      }
      type = profileType;
      if (type === 'drop_shipping') {
        // The public drop-shipping bundle is the default every order already gets.
        dropProfileId = p.public ? null : p.id;
      } else {
        feeProfileId = p.id;
      }
    } else if (type !== 'drop_shipping') {
      const pub = await this.db.profileFee.findFirst({
        where: { countryId: country.id, operation: type, public: true },
        select: { id: true },
      });
      if (!pub) {
        return fail(
          422,
          'FEE_PROFILE_NOT_FOUND',
          'No public fee profile exists for this country and order type. Send fee_profile_id, or choose another order_type.',
        );
      }
      feeProfileId = pub.id;
    }

    return {
      ok: true,
      data: {
        country: code,
        scope: { type, countryId: country.id, merchantId, feeProfileId, dropProfileId },
      },
    };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * IMPORT
   * ══════════════════════════════════════════════════════════════════════ */

  async importOrders(merchantId: bigint, body: unknown): Promise<Envelope<BulkImportData>> {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return fail(400, 'VALIDATION_ERROR', 'Body must be a JSON object.');
    }
    const b = body as Record<string, unknown>;
    if (!Array.isArray(b.orders) || b.orders.length < 1 || b.orders.length > BULK_IMPORT_MAX) {
      return fail(400, 'VALIDATION_ERROR', `orders must be a list of 1 to ${BULK_IMPORT_MAX} orders.`);
    }

    const scoped = await this.resolveScope(merchantId, b);
    if (!scoped.ok) return scoped;
    const { scope, country } = scoped.data;

    // One bulk import per merchant at a time — see the file header.
    const lockKey = `apiacc:bulkimport:${merchantId}`;
    if (!(await this.cache.setNx(lockKey, '1', LOCK_TTL_SEC))) {
      return fail(409, 'IMPORT_IN_PROGRESS', 'Another bulk import is still running. Wait for it to finish, then retry.');
    }
    try {
      return await this.runImport(merchantId, b.orders, scope, country);
    } finally {
      await this.cache.del(lockKey).catch(() => undefined);
    }
  }

  private async runImport(
    merchantId: bigint,
    rawOrders: unknown[],
    scope: ImportScope,
    country: string,
  ): Promise<Envelope<BulkImportData>> {
    const results: BulkResultItem[] = new Array<BulkResultItem>(rawOrders.length);
    const parsed = new Map<number, ParsedOrder>();

    const put = (i: number, r: Omit<BulkResultItem, 'order' | 'warnings'> & { warnings?: string[] }): void => {
      results[i] = { order: i + 1, warnings: [], ...r };
    };

    /* 1. shape check, and references repeated inside this request */
    const seenRef = new Map<string, number>();
    rawOrders.forEach((raw, i) => {
      const r = parseOrder(raw);
      if (!r.ok) {
        put(i, {
          reference: null,
          status: 'skipped',
          orderId: null,
          reason: r.reason,
          message: r.message,
          client: r.client,
          products: r.products,
        });
        return;
      }
      const ref = r.order.reference;
      if (ref) {
        const earlier = seenRef.get(ref.toLowerCase());
        if (earlier !== undefined) {
          put(i, {
            reference: ref,
            status: 'skipped',
            orderId: null,
            reason: 'duplicate_reference',
            message: `This reference was already sent earlier in this request (order ${earlier + 1}).`,
            client: { name: r.order.name, phone: r.order.phone },
            products: r.order.lines.map((l) => l.sku).join(', '),
          });
          return;
        }
        seenRef.set(ref.toLowerCase(), i);
      }
      parsed.set(i, r.order);
    });

    /* 2. references this merchant already has — a duplicate, not a second order */
    const refs = [...parsed.values()].map((o) => o.reference).filter((r): r is string => !!r);
    if (refs.length) {
      const existing = await this.db.order.findMany({
        where: { merchantId, deletedAt: null, reference: { in: refs } },
        select: { id: true, reference: true },
      });
      // MySQL compares case-insensitively; the API treats references as exact.
      const byRef = new Map(existing.map((e) => [e.reference ?? '', e.id.toString()] as const));
      for (const [i, o] of [...parsed]) {
        const hit = o.reference ? byRef.get(o.reference) : undefined;
        if (!hit) continue;
        put(i, {
          reference: o.reference,
          status: 'skipped',
          orderId: hit,
          reason: 'duplicate_reference',
          message: `An order with this reference already exists (order ${hit}) — nothing was imported.`,
          client: { name: o.name, phone: o.phone },
          products: o.lines.map((l) => l.sku).join(', '),
        });
        parsed.delete(i);
      }
    }

    /* 3. hand the rest to the Import Orders engine, one group per order */
    const groups: ImportGroup[] = [...parsed].map(([i, o]) => ({
      key: `o:${i}`,
      rows: o.lines.map<ImportRow>((l) => ({
        row: i + 1,
        product: l.sku,
        name: o.name,
        mobile: o.phone,
        address: o.address,
        quantity: l.quantity,
        codAmount: o.amount,
        reference: o.reference,
        city: o.city,
        area: o.area,
        nationalAddress: o.nationalAddress,
        note: o.note,
      })),
    }));

    if (groups.length) {
      let chunk: Awaited<ReturnType<OrderImportService['importChunk']>>;
      try {
        chunk = await this.importer.importChunk(scope, groups, [], merchantId);
      } catch (e) {
        if (e instanceof AppException) return fail(422, 'SCOPE_INVALID', e.message);
        this.logger.error(`bulk import failed for merchant ${merchantId}: ${(e as Error).message}`);
        throw e;
      }

      const created: Array<{ i: number; orderId: string }> = [];
      for (const out of chunk.outcomes) {
        const i = Number(out.groupKey.slice(2));
        const o = parsed.get(i)!;
        if (out.ok && out.orderId) {
          created.push({ i, orderId: out.orderId });
          put(i, {
            reference: o.reference,
            status: 'imported',
            orderId: out.orderId,
            reason: null,
            message: null,
            client: { name: out.clientName, phone: out.phone },
            products: out.products,
          });
        } else {
          put(i, {
            reference: o.reference,
            status: 'skipped',
            orderId: null,
            reason: out.reason,
            message: (out.message ?? '').replace('in this file (row', 'in this request (order'),
            client: { name: out.clientName, phone: out.phone },
            products: out.products,
          });
        }
      }
      await this.saveExtras(merchantId, created, parsed, results);
    }

    /* 4. the report */
    const imported = results.filter((r) => r.status === 'imported').length;
    return {
      ok: true,
      data: {
        summary: { received: results.length, imported, skipped: results.length - imported },
        scope: { country, orderType: scope.type, feeProfileId: scope.feeProfileId ?? scope.dropProfileId ?? null },
        results,
        report: await this.buildReport(results),
      },
    };
  }

  /**
   * `extra` / `store` / the source marker ride in `orders.extra_json`, like the
   * webhook's. Written after the importer commits (it owns that transaction and
   * is not modified), as ONE batched transaction. If that write fails the orders
   * stand — they are valid — and each affected result carries a warning.
   */
  private async saveExtras(
    merchantId: bigint,
    created: Array<{ i: number; orderId: string }>,
    parsed: Map<number, ParsedOrder>,
    results: BulkResultItem[],
  ): Promise<void> {
    if (created.length === 0) return;
    for (const { i } of created) {
      const ign = parsed.get(i)!.ignoredExtra;
      if (ign.length) results[i].warnings.push(`extra ignored: ${ign.join(', ')}`);
    }
    try {
      await this.db.$transaction(
        created.map(({ i, orderId }) => {
          const o = parsed.get(i)!;
          const json: Record<string, string> = {
            ...o.extra,
            source: 'api',
            ...(o.store ? { store_url: o.store } : {}),
            ...(o.reference ? { external_ref: o.reference } : {}),
          };
          return this.db.order.updateMany({
            where: { id: BigInt(orderId), merchantId },
            data: { extraJson: json as Prisma.InputJsonObject },
          });
        }),
      );
    } catch (e) {
      this.logger.warn(`bulk import: extra_json not saved for merchant ${merchantId}: ${(e as Error).message}`);
      for (const { i } of created) results[i].warnings.push('extra_not_saved');
    }
  }

  /** Best-effort: drop report files older than the retention window. Never throws. */
  private async sweepReports(): Promise<void> {
    try {
      const cutoff = Date.now() - REPORT_TTL_DAYS * 86_400_000;
      for (const f of await readdir(REPORT_DIR)) {
        const full = join(REPORT_DIR, f);
        if ((await stat(full)).mtimeMs < cutoff) await unlink(full);
      }
    } catch (e) {
      this.logger.warn(`report sweep failed: ${(e as Error).message}`);
    }
  }

  private async buildReport(results: BulkResultItem[]): Promise<BulkImportData['report']> {
    const rows: ReportRow[] = results.map((r) => ({
      row: r.order,
      status: r.status,
      orderId: r.orderId ?? '',
      clientName: r.client.name.slice(0, 120),
      phone: r.client.phone.slice(0, 40),
      products: r.products.slice(0, 300),
      reason: r.reason ?? '',
      detail: (r.message ?? '').slice(0, 500),
    }));
    try {
      const built = await this.sheets.report(rows);
      // A file under the public /uploads area, named by an unguessable UUID: the link IS
      // the access. Swept after REPORT_TTL_DAYS so customer names/phones do not pile up.
      await mkdir(REPORT_DIR, { recursive: true });
      const name = `${randomUUID()}.xlsx`;
      await writeFile(join(REPORT_DIR, name), built.buf);
      void this.sweepReports();
      return {
        filename: built.filename,
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        url: absoluteMediaUrl(`/uploads/reports/${name}`) ?? `/uploads/reports/${name}`,
        expiresAt: new Date(Date.now() + REPORT_TTL_DAYS * 86_400_000).toISOString(),
      };
    } catch (e) {
      // The orders are already created — a down exporter must not turn that into an error.
      this.logger.warn(`bulk import report not built: ${(e as Error).message}`);
      return null;
    }
  }

  /* ══════════════════════════════════════════════════════════════════════
   * FIND
   * ══════════════════════════════════════════════════════════════════════ */

  async findOrders(merchantId: bigint, body: unknown) {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return fail(400, 'VALIDATION_ERROR', 'Body must be a JSON object.');
    }
    const b = body as Record<string, unknown>;
    const by = b.by;
    if (by !== 'reference' && by !== 'order_id') {
      return fail(400, 'VALIDATION_ERROR', 'by must be "reference" or "order_id".');
    }
    if (!Array.isArray(b.values) || b.values.length < 1 || b.values.length > BULK_FIND_MAX) {
      return fail(400, 'VALIDATION_ERROR', `values must be a list of 1 to ${BULK_FIND_MAX} items.`);
    }
    const values = [...new Set(b.values.map((v) => scalar(v)))];
    if (values.some((v) => v === null || v.length > 190 || (by === 'order_id' && !/^\d{1,18}$/.test(v)))) {
      return fail(
        400,
        'VALIDATION_ERROR',
        by === 'order_id' ? 'Every order id must be digits only.' : 'Every reference must be a non-empty text of at most 190 characters.',
      );
    }
    const wanted = values as string[];

    const rows = await this.db.order.findMany({
      where: {
        merchantId,
        deletedAt: null,
        ...(by === 'order_id' ? { id: { in: wanted.map((v) => BigInt(v)) } } : { reference: { in: wanted } }),
      },
      orderBy: { id: 'asc' },
      select: {
        id: true,
        reference: true,
        type: true,
        status: true,
        payment: true,
        agentId: true,
        countryId: true,
        currencyCode: true,
        clientName: true,
        clientPhone: true,
        clientPhoneCode: true,
        finalTotal: true,
        grandTotal: true,
        createdAt: true,
        updatedAt: true,
        items: {
          orderBy: { id: 'asc' },
          select: { kind: true, qty: true, sku: { select: { skuList: { select: { code: true } } } } },
        },
      },
    });

    // References are matched EXACTLY (the column's collation is case-insensitive).
    const exact = by === 'reference' ? rows.filter((r) => r.reference !== null && wanted.includes(r.reference)) : rows;

    const countryIds = [...new Set(exact.map((r) => r.countryId))];
    const countries = countryIds.length
      ? await this.db.country.findMany({ where: { id: { in: countryIds } }, select: { id: true, code: true } })
      : [];
    const codeById = new Map(countries.map((c) => [c.id, c.code] as const));

    // Agent NAME only (never the id): one batched lookup over the distinct agents.
    const agentIds = [...new Set(exact.map((r) => r.agentId).filter((a): a is bigint => a != null))];
    const agentRows = agentIds.length
      ? await this.db.users.findMany({
          where: { id: { in: agentIds } },
          select: { id: true, first_name: true, last_name: true, username: true },
        })
      : [];
    const agentById = new Map(
      agentRows.map((u) => [u.id.toString(), `${u.first_name} ${u.last_name}`.trim() || u.username] as const),
    );

    const money = (v: unknown): string | null => (v == null ? null : Number(String(v)).toFixed(2));
    const found = exact.map((r) => ({
      id: r.id.toString(),
      reference: r.reference,
      agent: r.agentId != null ? (agentById.get(r.agentId.toString()) ?? null) : null,
      type: r.type,
      status: r.status,
      payment: r.payment,
      country: codeById.get(r.countryId) ?? null,
      currency: r.currencyCode,
      client: { name: r.clientName, phone: `${r.clientPhoneCode ?? ''}${r.clientPhone}` },
      total: money(r.finalTotal ?? r.grandTotal),
      items: r.items.map((i) => ({ sku: i.sku?.skuList?.code ?? null, kind: i.kind, quantity: i.qty })),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));

    const hit = new Set(found.map((f) => (by === 'order_id' ? f.id : (f.reference ?? ''))));
    const notFound = wanted.filter((v) => !hit.has(v));
    return {
      ok: true as const,
      data: {
        by,
        summary: { requested: wanted.length, found: found.length, notFound: notFound.length },
        found,
        notFound,
      },
    };
  }
}
