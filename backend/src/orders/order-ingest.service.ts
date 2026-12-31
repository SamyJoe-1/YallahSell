/**
 * THE SERVICE OBJECT every integration door hands a finished order to (047).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ ONE WRITE PATH. NO PER-SOURCE LOGIC BELOW THE ADAPTER.
 * ═════════════════════════════════════════════════════════════════════════════
 * A per-source adapter has already turned the raw payload into a `CanonicalOrder`
 * — customer, destination, cart, provenance. This service does the rest, and it
 * does it identically no matter which source produced the canonical order:
 *
 *   1. read the commercial SCOPE off the `Integration` row (the payload never
 *      carries it): fee profile → order type, owner, country;
 *   2. `OrderCreateService.resolveContext` — the SAME validation the manual
 *      create form runs (country active, merchant real, profile matches the
 *      type and country);
 *   3. normalise the phone through the ONE normaliser allowed to feed
 *      `clients.phone_e164`;
 *   4. resolve city names in memory against the country's cached list;
 *   5. resolve SKU codes against the connection's OWN product scope;
 *   6. write the order + its lines + mark the job `done`, in ONE transaction,
 *      through `OrderCreateService.upsertClient` and the same column set the
 *      form and the importer write.
 *
 * ▲ NO STOCK MOVES. A new order — from any door — is a record, not a commitment.
 *   Units leave the shelf only when a human advances the order to `wfd`
 *   (`order-intake.ts`, and the owner's explicit ruling).
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * FAILURE TAXONOMY — the queue reads which exception it caught
 * ═════════════════════════════════════════════════════════════════════════════
 *   IntakeTerminal   the payload can never succeed — malformed JSON, no callable
 *                    phone, an unpriced SKU, a paused/deleted connection.
 *                    Straight to the `dead` queue.
 *   IntakeRetryable  a transient/config gap the operator can close — a SKU not
 *                    yet attached to the connection, a fee profile in the wrong
 *                    country. Retried on the hourly cadence up to `maxAttempts`.
 *   anything else    an unexpected fault (DB down mid-write). Treated as
 *                    retryable by the consumer.
 *
 * ▲ The job's `done` flip lives INSIDE the write transaction. A crash before the
 *   commit leaves nothing and the retry is clean; a crash after leaves both the
 *   order and a `done` job, and the retry is a no-op.
 */

import { OrderMoneyRollupService } from './order-money-rollup.service';
import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { GeoService } from '../geo/geo.service';
import { ActivityService } from '../activity/activity.service';
import { SignalsService } from '../signals/signals.service';
import { OrderCreateService, type IntakeContext } from './order-create.service';
import { saleTypeFor } from './order-intake';
import { dropColumns } from './drop-phases';
import { normalisePhoneLoose, PhoneError, type NormalisedPhone } from './phone';
import {
  INSIGHTS_CACHE_NS,
  AGENT_PERF_CACHE_NS,
  ORDER_COUNTS_NS,
  ORDER_LIST_NS,
  noteOrderCountry,
  REPORTS_CACHE_NS,
  bumpOrderViews,
} from './orders.cache';
import type { OrderType } from './order-status';
import {
  customAdapter,
  easyOrderAdapter,
  sallaAdapter,
  lightfunnelsAdapter,
  parseJsonObject,
  sheetAdapter,
  shopifyAdapter,
  str,
  num,
  cleanPhone,
  type CanonicalOrder,
  type IntakeSource,
} from '../integrations/adapters';
import type { MappingDocument } from '../integrations/integration-keys';
import { pickedSkus } from '../integrations/picked-skus';

export class IntakeTerminal extends Error {}
export class IntakeRetryable extends Error {}

/** The slice of a queue row this service needs. */
export interface IntakeJob {
  id: bigint;
  integrationId: string;
  source: IntakeSource;
  rawPayload: string;
  headersJson: unknown;
}

const clip = (v: string | null | undefined, n: number): string | null => {
  const s = (v ?? '').trim();
  return s === '' ? null : s.slice(0, n);
};
const errMsg = (e: unknown): string =>
  e instanceof Error ? e.message : String(e);

@Injectable()
export class OrderIngestService {
  private static readonly logger = new Logger(OrderIngestService.name);
  private static readonly TX_TIMEOUT_MS = 30_000;
  private static readonly TX_MAX_WAIT_MS = 10_000;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly creates: OrderCreateService,
    private readonly geo: GeoService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly signals: SignalsService,
    private readonly rollup: OrderMoneyRollupService,
  ) {}

  /**
   * Turn one queued job into an order. Returns the new order id, or throws
   * `IntakeTerminal` / `IntakeRetryable` for the consumer to record.
   *
   * `opts.dryRun` (054) runs every validation step — connection scope, phone,
   * city, SKU resolution, pricing — and then returns WITHOUT writing anything.
   * It exists so the Google Sheet Test screen can put a sample row through the
   * exact same service object a real intake uses and surface the same errors,
   * before the cron ever touches the sheet. `orderId` is `''` on a dry run.
   */
  async run(
    job: IntakeJob,
    opts: { dryRun?: boolean } = {},
  ): Promise<{ orderId: string }> {
    const body = parseJsonObject(job.rawPayload);
    if (!body) throw new IntakeTerminal('payload is not a JSON object');

    /* ── 1. Connection + its per-source config ──────────────────────────── */
    const integ = await this.db.integration.findFirst({
      where: { id: job.integrationId, deletedAt: null },
      select: {
        id: true,
        userId: true,
        countryId: true,
        feeProfileId: true,
        market: true,
        status: true,
        verifiedAt: true,
        feeProfile: { select: { operation: true, public: true } },
        type: true,
        label: true,
        shopify: { select: { storefrontUrl: true, storeName: true } },
        easyOrder: { select: { storefrontUrl: true, storeName: true } },
        salla: { select: { storefrontUrl: true, storeName: true } },
        lightfunnels: { select: { storefrontUrl: true, storeName: true } },
        custom: { select: { document: true, platformUrl: true, platformName: true } },
        googleSheet: {
          select: {
            columnMapping: true,
            spreadsheetId: true,
            sheetName: true,
            spreadsheetTitle: true,
          },
        },
      },
    });
    if (!integ) throw new IntakeTerminal('integration no longer exists');
    // A paused-but-verified connection authenticates but accepts no work. The
    // webhook door checks this too, but the job may have been queued before the
    // pause — so it is the last word here.
    if (!integ.status && integ.verifiedAt) {
      throw new IntakeTerminal('integration is paused');
    }

    /* ── 2. Scope from the connection (NEVER the payload) ────────────────── */
    const op = integ.feeProfileId
      ? (integ.feeProfile?.operation ?? null)
      : null;
    const type: OrderType =
      op === 'call_center' || op === 'logistic' || op === 'full_operation'
        ? op
        : 'drop_shipping';
    // `ck_orders_dropship` forbids a fee profile on a drop-shipping order even
    // when the connection pins one (the `dropshipping` ProfileOperation bundle).
    const feeProfileId = type === 'drop_shipping' ? null : integ.feeProfileId;
    // 098 — ONLY a PRIVATE drop-shipping profile pinned on the connection is
    // carried onto the order. The public default (what every existing
    // connection pins) is discarded exactly as before, so nothing changes for
    // them.
    const dropProfileId =
      type === 'drop_shipping' &&
      integ.feeProfile?.operation === 'dropshipping' &&
      integ.feeProfile.public === false
        ? integ.feeProfileId
        : null;
    const merchantId = integ.userId;

    const wantSaleType = saleTypeFor(type); // 'dropshipping' | 'wholesale'
    if (integ.market !== wantSaleType) {
      throw new IntakeTerminal(
        `connection market "${integ.market}" cannot produce a ${type} order`,
      );
    }

    /* ── 3. Reshape to the template ─────────────────────────────────────── */
    const canonical = OrderIngestService.adapt(job.source, body, this.headers(job), integ);

    /* ── 3b. Required fields — the SAME set the mapping editor marks with a
     *        red asterisk (`REQUIRED_ORDER_KEYS` / `REQUIRED_PRODUCT_KEYS`).
     *        The mapping guarantees the COLUMN exists; this guarantees the
     *        ROW filled it. A miss is `IntakeRetryable`, never a silent
     *        "Unknown customer" order: the job waits in intake and the sheet
     *        row is stamped failed, so fixing the cell and clearing the
     *        status re-imports it on the next sweep.
     *
     *        Scoped to the MAPPING-DRIVEN sources. Shopify and EasyOrder have
     *        no mapping editor and no "required" vocabulary — their fixed
     *        adapters already compose a complete order — so tightening them
     *        here would change a behaviour nobody asked about. Extend the set
     *        below if that changes. */
    if (
      job.source === 'google_sheet' ||
      job.source === 'excel' ||
      job.source === 'custom' ||
      job.source === 'partner_rest'
    ) {
      OrderIngestService.assertRequired(canonical);
    }

    /* ── 4. Shared context (same validation as the create form) ─────────── */
    let ctx: IntakeContext;
    try {
      ctx = await this.creates.resolveContext(
        type,
        merchantId,
        integ.countryId,
        feeProfileId,
        dropProfileId,
      );
    } catch (e) {
      // A mis-scoped fee profile / disabled country is something an operator
      // corrects on the connection — worth a retry, not the dead pile.
      throw new IntakeRetryable(errMsg(e));
    }

    /* ── 5. Phone — the one field a COD order cannot survive without ─────── */
    // Intake NEVER rejects an order for how its phone is written: `normalisePhoneLoose`
    // recognises a foreign dial code when it can (a `+20…` number stays Egyptian,
    // not forced to the connection's country), and otherwise stores the digits
    // whole under an empty code rather than dropping a customer already waiting
    // for a call. The only fatal case left is a phone with no digits at all.
    let phone: NormalisedPhone;
    try {
      phone = normalisePhoneLoose(
        canonical.phone ?? '',
        canonical.phoneCodeHint || ctx.dialCode,
        await this.geo.knownDialCodes(),
      );
    } catch (e) {
      if (e instanceof PhoneError) {
        throw new IntakeTerminal(`unusable phone number: ${e.message}`);
      }
      throw e;
    }

    /* ── 6. City in memory (never a reason to fail — the address ships it) ─ */
    const cities = await this.geo.cities(integ.countryId);
    const cityByName = new Map<string, { id: bigint; name: string }>();
    for (const c of cities) {
      cityByName.set(c.nameEn.trim().toLowerCase(), {
        id: c.id,
        name: c.nameEn,
      });
      cityByName.set(c.nameAr.trim().toLowerCase(), {
        id: c.id,
        name: c.nameEn,
      });
    }
    const rawCity = (canonical.city ?? '').trim();
    const cityMatch = rawCity
      ? cityByName.get(rawCity.toLowerCase())
      : undefined;

    /* ── 7. SKUs — the platform pool for this market + country ──────────── */
    // A drop-shipping connection sells the whole platform drop-shipping
    // catalogue for its country; a wholesale one sells the merchant's own
    // wholesale pool (`merchantKey` already pins that). With nothing picked on
    // the connection that is the only rule. With products picked (155), every
    // SKU must also be one of them: an order with NONE never gets here (it is
    // stored as `ignored`), an order with SOME fails on the one that is not.
    const wantedCodes = [
      ...new Set(
        canonical.lines
          .map((l) => l.sku)
          .filter((s): s is string => !!s && s.trim() !== ''),
      ),
    ];
    if (wantedCodes.length === 0) {
      throw new IntakeTerminal('payload has no resolvable product lines');
    }

    // The Partner API names its SKUs itself and never had a picked list.
    const isPicked =
      job.source === 'partner_rest'
        ? null
        : await pickedSkus(this.db, this.cache, integ.id);
    const notPicked = isPicked && wantedCodes.find((code) => !isPicked(code));
    if (notPicked) {
      throw new IntakeRetryable(
        `SKU "${notPicked}" is not in this integration's products. Add it there, then retry.`,
      );
    }

    const skuRows = await this.db.productSku.findMany({
      where: {
        skuList: { code: { in: wantedCodes } },
        deletedAt: null,
        saleType: wantSaleType,
        merchantKey: ctx.shape.merchantKey,
        countryId: integ.countryId,
        active: true,
      },
      select: {
        id: true,
        productId: true,
        skuList: { select: { code: true } },
        traderPrice: true,
      },
    });
    const byCode = new Map(skuRows.map((s) => [s.skuList.code, s]));

    // `uq_items_line (order_id, sku_id, kind)` allows ONE primary row per SKU —
    // a payload listing the same code twice is 4+2 units of one line.
    const merged = new Map<
      string,
      {
        skuId: bigint;
        productId: number;
        qty: number;
        unitCost: Prisma.Decimal;
      }
    >();
    for (const line of canonical.lines) {
      if (!line.sku) continue;
      const sku = byCode.get(line.sku);
      if (!sku) {
        throw new IntakeRetryable(
          `SKU "${line.sku}" was not found in the ${wantSaleType} catalogue for ` +
            `this connection's country, or is inactive/deleted. ` +
            `Publish or activate it, then retry.`,
        );
      }
      if (wantSaleType === 'dropshipping' && sku.traderPrice === null) {
        throw new IntakeTerminal(`SKU "${line.sku}" has no trader price`);
      }
      const k = sku.id.toString();
      const existing = merged.get(k);
      if (existing) existing.qty += line.quantity;
      else {
        merged.set(k, {
          skuId: sku.id,
          productId: sku.productId,
          qty: line.quantity,
          unitCost: sku.traderPrice ?? new Prisma.Decimal(0),
        });
      }
    }
    if (merged.size === 0) {
      throw new IntakeTerminal('no product line resolved to a stocked SKU');
    }

    /* ── 8. Money + coordinates ────────────────────────────────────────── */
    const codRaw = (canonical.codAmount ?? '0').replace(/[, ]/g, '');
    const cod = /^\d+(\.\d{1,2})?$/.test(codRaw)
      ? new Prisma.Decimal(codRaw)
      : new Prisma.Decimal(0);
    // 117 — a profile that does not deduct product cost stores it as 0.
    const primaryCost = ctx.shape.deductCost
      ? [...merged.values()].reduce(
          (acc, l) => acc.add(l.unitCost.mul(l.qty)),
          new Prisma.Decimal(0),
        )
      : new Prisma.Decimal(0);

    let lat: Prisma.Decimal | null = null;
    let lng: Prisma.Decimal | null = null;
    try {
      lat = OrderCreateService.coordinate(canonical.lat, 90, 'Latitude');
      lng = OrderCreateService.coordinate(canonical.lng, 180, 'Longitude');
      if ((lat === null) !== (lng === null)) {
        lat = null;
        lng = null;
      }
    } catch {
      lat = null;
      lng = null;
    }

    /* ── 9. Open-order duplicate — created anyway, flagged for the agent ── */
    const openDup = await this.db.order.findFirst({
      where: { openPhoneKey: phone.e164 },
      select: { id: true },
    });

    /* ── 10. extra_json — provenance under fixed keys, then his own bag ── */
    const name =
      (canonical.clientName ?? '').trim().slice(0, 120) || 'Unknown customer';
    const address = clip(canonical.address, 500);
    const nationalAddress = clip(canonical.nationalAddress, 190);
    const note = clip(canonical.note, 1000);

    const extra: Record<string, string> = {
      source: canonical.provenance.source,
    };
    for (const [k, v] of Object.entries(canonical.extras)) {
      if (v) extra[k] = String(v).slice(0, 500);
    }
    // The connection's identity (its store / platform / sheet name) rides on
    // the order itself, so an agent sees WHICH store an order came from without
    // opening the integration. Same derivation as `OrdersMapper.store`.
    const integrationName = (
      integ.shopify?.storeName ??
      integ.easyOrder?.storeName ??
      integ.salla?.storeName ??
      integ.lightfunnels?.storeName ??
      integ.custom?.platformName ??
      integ.googleSheet?.spreadsheetTitle ??
      integ.googleSheet?.sheetName ??
      integ.label ??
      ''
    ).trim();
    if (integrationName) extra.integration_name = integrationName.slice(0, 190);
    extra.integration_type = String(integ.type);
    if (canonical.provenance.storeUrl)
      extra.store_url = canonical.provenance.storeUrl.slice(0, 500);
    if (canonical.provenance.utmSource)
      extra.utm_source = canonical.provenance.utmSource.slice(0, 190);
    if (canonical.provenance.externalRef)
      extra.external_ref = canonical.provenance.externalRef.slice(0, 190);
    if (openDup) extra.duplicate_of = openDup.id.toString();

    /* ── dry run: every check above has passed, write nothing ──────────── */
    if (opts.dryRun) {
      return { orderId: '' };
    }

    /* ── 11. THE WRITE — order + lines + job done, one transaction ──────── */
    const created = await this.db.$transaction(
      async (tx) => {
        const clientId = await OrderCreateService.upsertClient(tx, phone, {
          name,
          countryId: ctx.countryId,
          cityId: cityMatch?.id ?? null,
          areaId: null,
          address,
          nationalAddress,
          note,
          lat,
          lng,
        });

        const free = (await this.creates.grantFeeFree(tx, ctx.merchantId, 1)) > 0;
        const order = await tx.order.create({
          data: {
            reference: canonical.provenance.externalRef
              ? canonical.provenance.externalRef.slice(0, 190)
              : null,
            type,
            status: ctx.shape.status,
            dispatchStage: ctx.shape.dispatchStage,
            countryId: ctx.countryId,
            currencyCode: ctx.currencyCode,
            exchangeRate: ctx.exchangeRate,
            merchantId: ctx.merchantId,
            merchantKey: ctx.shape.merchantKey,
            feeProfileId: ctx.feeProfileId,
            feePayerId: ctx.feePayerId ?? null,
            ...dropColumns(ctx.dropProfile),
            stockManaged: ctx.shape.stockManaged,
            financeManaged: ctx.shape.financeManaged,
            deductCost: ctx.shape.deductCost,
            feeFree: free,
            integrationId: integ.id,
            extraJson: extra,
            clientId,
            clientName: name,
            clientPhone: phone.national,
            clientPhoneCode: phone.code,
            clientPhoneE164: phone.e164,
            clientCityId: cityMatch?.id ?? null,
            clientAreaId: null,
            clientCity:
              cityMatch?.name ?? (rawCity ? rawCity.slice(0, 120) : null),
            clientAddress: address,
            clientNationalAddress: nationalAddress,
            clientNote: note,
            clientLat: lat,
            clientLng: lng,
            // COD is the whole order's price — primaryTotal (settlement
            // basis), finalTotal (door), grandTotal (= primary, no lift yet).
            primaryTotal: cod,
            finalTotal: cod,
            grandTotal: cod,
            primaryCostTotal: primaryCost,
          },
          select: { id: true },
        });

        await tx.orderItem.createMany({
          data: [...merged.values()].map((l) => ({
            orderId: order.id,
            skuId: l.skuId,
            productId: l.productId,
            kind: 'primary' as const,
            merchantKey: ctx.shape.merchantKey,
            qty: l.qty,
            unitCost: l.unitCost,
            unitPrice: null,
            rateBp: 0,
            lineTotal: new Prisma.Decimal(0),
          })),
        });

        // Same transaction as the order — see the header. A P2025 here means a
        // second worker already finished this job; let that surface and be
        // treated as retryable (it becomes a no-op on the re-read).
        // The Partner REST bulk door calls `run` with id 0n — no queue row was
        // ever written for it, so there is nothing to mark done (updating id 0
        // is a P2025 that rolled the whole order back).
        if (job.id !== 0n) {
          await tx.integrationIntakeJob.update({
            where: { id: job.id },
            data: { status: 'done', orderId: order.id, lastError: null },
          });
        }

        return order;
      },
      {
        timeout: OrderIngestService.TX_TIMEOUT_MS,
        maxWait: OrderIngestService.TX_MAX_WAIT_MS,
      },
    );

    /* ── 12. Post-commit, best-effort ──────────────────────────────────── */
    void this.cache.bumpVersion(ORDER_COUNTS_NS);
    void noteOrderCountry(this.cache, ctx.countryId, ctx.merchantId);
    await bumpOrderViews(this.cache);
    void this.cache.bumpVersion(REPORTS_CACHE_NS);
    void this.cache.bumpVersion(INSIGHTS_CACHE_NS);
    void this.cache.bumpVersion(AGENT_PERF_CACHE_NS);
    this.rollup.touch([created.id]);
    this.activity.record({
      action: 'order.created',
      entityType: 'order',
      entityId: created.id,
      entityLabel: String(created.id),
      summary: `${canonical.provenance.source} order for ${name}`,
      actorId: null,
      actorLabel: `Integration ${integ.id}`,
    });
    // No actor → always "external". The 038 badge counts non-staff arrivals,
    // and a webhook is the definitive one. See order-create.service.ts.
    void this.signals.recordIfExternal('order', null, {
      entityId: created.id,
      label: String(created.id),
      origin: 'integration',
      ownerId: ctx.merchantId,
    });

    OrderIngestService.logger.log(
      `Integration ${integ.id}: job ${job.id} → order ${created.id} ` +
        `(${canonical.provenance.source}, ${merged.size} line(s))`,
    );
    return { orderId: created.id.toString() };
  }

  /**
   * Reject a canonical order that is missing a required field, listing every
   * gap in one message. `IntakeRetryable` on purpose — the operator closes the
   * gap in the source (a blank sheet cell) and the hourly retry / reclaim lane
   * picks it up with no manual re-queue.
   */
  private static assertRequired(c: CanonicalOrder): void {
    const missing: string[] = [];
    const blank = (v: string | null | undefined): boolean =>
      v == null || v.trim() === '';

    if (blank(c.clientName)) missing.push('Name');
    if (blank(c.phone)) missing.push('Phone');
    if (blank(c.city)) missing.push('City');
    if (blank(c.address)) missing.push('Address');
    if (blank(c.codAmount)) missing.push('COD Amount');

    // Line keys: SKU and Pieces are required per product row. A single bad
    // line fails the WHOLE order — a 3-product order is one order or none.
    const lines = c.lines ?? [];
    if (lines.length === 0) {
      missing.push('SKU');
    } else {
      lines.forEach((l, i) => {
        const n = lines.length > 1 ? ` (product ${i + 1})` : '';
        if (blank(l.sku)) missing.push(`SKU${n}`);
        if (!Number.isInteger(l.quantity) || l.quantity < 1) {
          missing.push(`Pieces${n}`);
        }
      });
    }

    if (missing.length > 0) {
      throw new IntakeRetryable(
        `required field${missing.length === 1 ? '' : 's'} missing or empty: ` +
          `${[...new Set(missing)].join(', ')}. Fill the cell${
            missing.length === 1 ? '' : 's'
          } in the source and this row imports on the next sync.`,
      );
    }
  }

  /* ══════════════════════════════════════════════════════════════════════
   * ADAPTER DISPATCH — the only per-source branch in the pipeline
   * ══════════════════════════════════════════════════════════════════════ */

  static adapt(
    source: IntakeSource,
    body: Record<string, unknown>,
    headers: Record<string, string>,
    integ: {
      shopify: { storefrontUrl: string | null } | null;
      easyOrder: { storefrontUrl: string | null } | null;
      salla: { storefrontUrl: string | null } | null;
      lightfunnels: { storefrontUrl: string | null } | null;
      custom: { document: Prisma.JsonValue; platformUrl: string | null } | null;
      googleSheet: {
        columnMapping: Prisma.JsonValue;
        spreadsheetId: string | null;
        sheetName: string | null;
      } | null;
    },
  ): CanonicalOrder {
    switch (source) {
      case 'shopify':
        return shopifyAdapter(body as Record<string, any>, headers, {
          storefrontUrl: integ.shopify?.storefrontUrl ?? null,
        });
      case 'salla':
        return sallaAdapter(body as Record<string, any>, {
          storefrontUrl: integ.salla?.storefrontUrl ?? null,
        });
      case 'lightfunnels':
        return lightfunnelsAdapter(body as Record<string, any>, {
          storefrontUrl: integ.lightfunnels?.storefrontUrl ?? null,
        });
      case 'easy_order':
        return easyOrderAdapter(body as Record<string, any>, {
          storefrontUrl: integ.easyOrder?.storefrontUrl ?? null,
        });
      case 'custom': {
        if (!integ.custom?.document) {
          throw new IntakeTerminal('custom connection has no mapping document');
        }
        return customAdapter(body as Record<string, any>, {
          document: integ.custom.document as unknown as MappingDocument,
          platformUrl: integ.custom.platformUrl ?? null,
        });
      }
      case 'google_sheet':
      case 'excel': {
        if (!integ.googleSheet?.columnMapping) {
          throw new IntakeTerminal('sheet connection has no column mapping');
        }
        return sheetAdapter(body as Record<string, any>, {
          columnMapping: integ.googleSheet
            .columnMapping as unknown as MappingDocument,
          sheetRef:
            [integ.googleSheet.spreadsheetId, integ.googleSheet.sheetName]
              .filter(Boolean)
              .join(' · ') || null,
          source,
        });
      }
      case 'partner_rest': {
        // Canonical schema from the Partner REST API. Field names are fixed and
        // documented in Swagger — no mapping document involved. The body is
        // pre-built by PartnerApiService.bulkInsert() from validated DTOs.
        const rawLines: unknown[] = Array.isArray(body.products)
          ? (body.products as unknown[])
          : [];
        return {
          clientName: str(body.name),
          phone: cleanPhone(body.phone),
          phoneCodeHint: null,
          city: str(body.city),
          area: str(body.area),
          address: str(body.address),
          nationalAddress: null,
          note: null,
          lat: null,
          lng: null,
          codAmount: num(body.amount),
          lines: rawLines.map((li) => {
            const line = li as Record<string, unknown>;
            const qty = Number(line.quantity);
            return {
              sku: str(line.sku),
              quantity: Number.isInteger(qty) && qty > 0 ? qty : 1,
              unitPrice: num(line.price),
            };
          }),
          provenance: {
            source: 'custom',
            storeUrl: str(body.store),
            utmSource: null,
            externalRef: str(body.reference),
          },
          extras: {},
        };
      }
    }
  }

  private headers(job: IntakeJob): Record<string, string> {
    const h = job.headersJson;
    if (!h || typeof h !== 'object') return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(h as Record<string, unknown>)) {
      if (typeof v === 'string') out[k.toLowerCase()] = v;
    }
    return out;
  }
}
