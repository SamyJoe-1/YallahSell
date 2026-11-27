/**
 * BULK ORDER IMPORT — a 2,000-row sheet into the system in one breath.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE ONLY NUMBER THAT MATTERS: QUERIES PER CHUNK, NOT PER ROW
 * ═════════════════════════════════════════════════════════════════════════════
 * The naive importer is a `for` loop calling the single-order path. At 2,000
 * rows that is ~14,000 round trips to MySQL and takes minutes, and every one of
 * them holds a transaction open. This one issues **eight statements per chunk,
 * regardless of how many rows the chunk holds**:
 *
 *    1  resolve every SKU code in the chunk            (one `code IN (…)`)
 *    2  duplicate checkpoint for every phone           (one `open_phone_key IN (…)`)
 *    3  insert the new customers                       (`createMany`, skipDuplicates)
 *    4  read back their ids                            (one `phone_e164 IN (…)`)
 *    5  insert the orders                              (`createMany`)
 *    6  read back their ids                            (one `id > :before` range)
 *    7  insert every line of every order               (`createMany`)
 *    8  (unused)
 *
 * Cities and areas cost NOTHING — they come from `GeoService`'s cached
 * per-country lists and are matched in memory. Four chunks cover a 2,000-row
 * sheet, so the whole import is ~32 statements.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE DUPLICATE CHECKPOINT IS FREE, AND THAT IS ARCHITECTURE, NOT LUCK
 * ═════════════════════════════════════════════════════════════════════════════
 * "Does this customer already have an open order?" asked 2,000 times against a
 * table heading for 30M rows is the query that decides whether this feature is
 * usable. It is one statement here because migration 029 gave `orders` a
 * generated VIRTUAL column, `open_phone_key`, that holds the phone ONLY while
 * the order is open, and indexed it. MySQL has no partial indexes; that pair is
 * how you build one. The consequences:
 *
 *   • the probe is 2,000 equality dives into a B-tree whose live section is the
 *     OPEN BACKLOG — a few days of intake, not five years of history;
 *   • `(open_phone_key, id)` is COVERING, so not one clustered-index lookup;
 *   • an order that closes drops out of the live section by itself. No cron,
 *     no cleanup, no drift.
 *
 * The index therefore grows with the backlog, which is roughly constant, and
 * not with the business. At 30M rows the checkpoint costs the same as at 30k.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ WHY THE CLIENT CHUNKS, AND WHY THERE IS A `plan` CALL FIRST
 * ═════════════════════════════════════════════════════════════════════════════
 * `plan()` is a pure-CPU pass that normalises every phone in the file and hands
 * back the GROUP each row belongs to. It exists for two reasons:
 *
 *   1. Rows of one order (the same order repeated per product) must never be
 *      split across two chunks, or one parcel becomes two. The server cannot
 *      group them without the real phone normaliser, and the browser must not
 *      own a second copy of `phone.ts` — `clients.phone_e164` is UNIQUE and
 *      that constraint is only worth anything while ONE code path produces the
 *      value. So the server groups, the client chunks on those boundaries.
 *   2. It validates the type / merchant / country / fee-profile combination
 *      BEFORE a single row of data is uploaded. Discovering at row 1,900 that
 *      the fee profile was for the wrong country is not a thing to discover at
 *      row 1,900.
 *
 * Chunking after that is a PROGRESS device and a body-size bound, not a
 * performance one — see IMPORT_CHUNK_ROWS.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ NO STOCK MOVES. NO EXCEPTIONS.
 * ═════════════════════════════════════════════════════════════════════════════
 * See `order-intake.ts`. An imported order is a record, not a commitment; the
 * units leave the shelf when a human advances it. This is also what keeps the
 * import free of row locks on `product_skus` — 2,000 `SELECT … FOR UPDATE`s
 * against a few hot SKUs would serialise the whole thing behind one mutex and
 * turn "a few seconds" into "a few minutes, sometimes a deadlock".
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ SKIPPING IS PER ORDER, AND PARTIAL SUCCESS IS THE CONTRACT
 * ═════════════════════════════════════════════════════════════════════════════
 * One bad row kills its whole ORDER (half an order is worse than none — the
 * customer is rung about a parcel missing an item nobody knows was dropped),
 * but never its neighbours and never the chunk. Each chunk is its own
 * transaction: if chunk 3 explodes, chunks 1–2 are imported and reported as
 * such. An importer that rolls back 1,500 good orders because row 1,847 had a
 * typo is an importer nobody can use.
 */

import { OrderMoneyRollupService } from './order-money-rollup.service';
import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { ActivityService } from '../activity/activity.service';
import { GeoService } from '../geo/geo.service';
import { CacheService } from '../cache/cache.service';
import { ActorLabelService } from './actor-label.service';
import {
  INSIGHTS_CACHE_NS,
  AGENT_PERF_CACHE_NS,
  ORDER_COUNTS_NS,
  ORDER_LIST_NS,
  noteOrderCountry,
  REPORTS_CACHE_NS,
  bumpOrderViews,
} from './orders.cache';
import { normalisePhoneImport, PhoneError, type NormalisedPhone } from './phone';
import {
  OrderCreateService,
  type IntakeContext,
} from './order-create.service';
import { saleTypeFor } from './order-intake';
import { IMPORT_MAX_ROWS, type SkipReason, skipMessage } from './order-import.constants';
import type { OrderType } from './order-status';
import { dropColumns } from './drop-phases';

/* ══════════════════════════════════════════════════════════════════════════
 * WIRE SHAPES
 * ══════════════════════════════════════════════════════════════════════════ */

/** The scope every call carries. Identical on `plan` and every chunk. */
export interface ImportScope {
  type: OrderType;
  countryId: number;
  merchantId: bigint;
  feeProfileId: number | null;
  feePayerId?: bigint | null;
  /** 098. Optional private drop-shipping profile. */
  dropProfileId?: number | null;
}

/** What `plan` needs per row — the phone, and the reference that may override it. */
export interface PlanRow {
  /** 1-based row number IN THE OPERATOR'S SHEET. Everything is reported by it. */
  row: number;
  mobile: string;
  reference?: string | null;
}

export interface PlannedRow {
  row: number;
  /**
   * The order this row belongs to. `r:<reference>` when the sheet gave one,
   * `p:<e164>` otherwise, `x:<row>` when the phone could not be read (its own
   * doomed group of one, so it is reported rather than silently merged).
   */
  groupKey: string;
  /** Canonical phone, or null when it could not be read. */
  phoneE164: string | null;
  /** Present only when this row is already known to be unusable. */
  error: string | null;
}

export interface PlanResult {
  totalRows: number;
  /** How many ORDERS the sheet will produce, before validation. */
  groupCount: number;
  rows: PlannedRow[];
}

/** A full data row, already mapped from the operator's column names to ours. */
export interface ImportRow {
  row: number;
  product: string;
  name: string;
  mobile: string;
  address: string;
  quantity: string;
  codAmount: string;
  reference?: string | null;
  city?: string | null;
  area?: string | null;
  note?: string | null;
  lat?: string | null;
  lng?: string | null;
  nationalAddress?: string | null;
}

/** One order's worth of rows, grouped by the client from `plan`'s answer. */
export interface ImportGroup {
  key: string;
  rows: ImportRow[];
}

export interface ImportOutcome {
  /** The FIRST row of the group — what the report anchors on. */
  row: number;
  groupKey: string;
  ok: boolean;
  /** Present when `ok` is false. */
  reason: SkipReason | null;
  message: string | null;
  /** Present when `ok` is true. */
  orderId: string | null;
  clientName: string;
  phone: string;
  /** Products on the order (or attempted), for the report's context column. */
  products: string;
}

export interface ImportChunkResult {
  created: number;
  skipped: number;
  outcomes: ImportOutcome[];
  /**
   * Every phone this chunk actually IMPORTED. The client accumulates these and
   * sends them back as `seenPhones` on the next chunk — which is how the
   * in-file duplicate check works across a chunk boundary WITHOUT the server
   * holding session state in Redis or a table. Nothing to expire, nothing to
   * lose when Redis blinks, nothing to clean up when a browser tab dies.
   */
  importedPhones: string[];
}

/* ══════════════════════════════════════════════════════════════════════════
 * INTERNAL
 * ══════════════════════════════════════════════════════════════════════════ */

/** A group that survived validation and is ready to be written. */
interface StagedOrder {
  key: string;
  /** The sheet's own order number, stored verbatim in `orders.reference`. */
  externalRef: string | null;
  row: number;
  phone: NormalisedPhone;
  name: string;
  cityId: bigint | null;
  areaId: bigint | null;
  cityText: string | null;
  address: string | null;
  nationalAddress: string | null;
  note: string | null;
  lat: Prisma.Decimal | null;
  lng: Prisma.Decimal | null;
  cod: Prisma.Decimal;
  /** Merged by SKU — `uq_items_line` allows one row per (order, sku, kind). */
  lines: Array<{ skuId: bigint; productId: number; qty: number; unitCost: Prisma.Decimal }>;
  productLabel: string;
}

/** Everything the validator needs to know about one SKU code in the sheet. */
interface SkuCandidate {
  id: bigint;
  productId: number;
  code: string;
  countryId: number;
  merchantKey: bigint;
  saleType: string;
  traderPrice: Prisma.Decimal | null;
  active: boolean;
}

@Injectable()
export class OrderImportService {
  /**
   * Interactive-transaction budget for ONE chunk.
   *
   * Prisma's 5s default is sized for a two-statement write. A chunk is eight
   * statements over up to 500 orders, and on a cold buffer pool the two
   * `createMany`s can genuinely take a couple of seconds. Timing out here would
   * roll back work that had already succeeded and report it as a failure — the
   * one outcome worse than being slow.
   */
  private static readonly TX_TIMEOUT_MS = 60_000;
  private static readonly TX_MAX_WAIT_MS = 10_000;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly geo: GeoService,
    private readonly creates: OrderCreateService,
    private readonly activity: ActivityService,
    private readonly actorLabels: ActorLabelService,
    private readonly cache: CacheService,
    private readonly rollup: OrderMoneyRollupService,
  ) {}

  /* ══════════════════════════════════════════════════════════════════════
   * PHASE 1 — PLAN
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Normalise every phone in the file and say which order each row belongs to.
   *
   * Pure CPU after one context resolution — no per-row query, no transaction.
   * A 2,000-row plan is a few milliseconds.
   *
   * ▲ GROUPING RULE (owner's, and the reason `Reference` is worth a column):
   *
   *     Reference present  →  the reference is the group.
   *     Reference absent   →  the PHONE is the group.
   *
   *   Without the first half, a customer who genuinely ordered twice in one
   *   sheet has both orders melted into one row-set with a single COD figure.
   *   With it, the second order is created — or, if it trips the duplicate
   *   checkpoint, REPORTED, which is a thing the operator can act on.
   */
  async plan(scope: ImportScope, rows: PlanRow[]): Promise<PlanResult> {
    if (rows.length === 0) {
      throw AppException.validation('The sheet has no rows.');
    }
    if (rows.length > IMPORT_MAX_ROWS) {
      throw AppException.validation(
        `That sheet has ${rows.length.toLocaleString()} rows. Split it into files of ${IMPORT_MAX_ROWS.toLocaleString()} or fewer.`,
      );
    }

    // Fails the WHOLE import here if the combination is illegal — before a
    // single row of customer data has been uploaded.
    const ctx = await this.resolve(scope);
    const knownCodes = await this.geo.knownDialCodes();

    const keys = new Set<string>();
    const planned = rows.map<PlannedRow>((r) => {
      const ref = (r.reference ?? '').trim();
      let phoneE164: string | null = null;
      let error: string | null = null;

      try {
        phoneE164 = normalisePhoneImport(r.mobile ?? '', ctx.dialCode, knownCodes).e164;
      } catch (e) {
        if (!(e instanceof PhoneError)) throw e;
        error = e.message;
      }

      // A reference still groups even when the phone is unreadable: the other
      // rows of that same order carry the same reference, and the group is
      // rejected as a unit anyway. Only a row with NEITHER usable is orphaned.
      const groupKey = ref
        ? `r:${ref.toLowerCase()}`
        : phoneE164
          ? `p:${phoneE164}`
          : `x:${r.row}`;

      keys.add(groupKey);
      return { row: r.row, groupKey, phoneE164, error };
    });

    return {
      totalRows: rows.length,
      groupCount: keys.size,
      rows: planned,
    };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * PHASE 2 — IMPORT ONE CHUNK
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Validate and write one chunk of whole groups.
   *
   * @param seenPhones phones imported by EARLIER chunks of this same file.
   *                   Carried by the client; see `ImportChunkResult`.
   */
  async importChunk(
    scope: ImportScope,
    groups: ImportGroup[],
    seenPhones: readonly string[],
    actorId: bigint,
  ): Promise<ImportChunkResult> {
    if (groups.length === 0) {
      return { created: 0, skipped: 0, outcomes: [], importedPhones: [] };
    }

    const ctx = await this.resolve(scope);
    const [knownCodes, cities] = await Promise.all([
      this.geo.knownDialCodes(),
      this.geo.cities(scope.countryId),
    ]);

    /* ── Pass A: parse every group in memory, collect what needs looking up ── */

    const outcomes: ImportOutcome[] = [];
    const staged: StagedOrder[] = [];
    const codesWanted = new Set<string>();
    const phonesWanted = new Set<string>();

    interface Parsed {
      group: ImportGroup;
      row: number;
      name: string;
      phone: NormalisedPhone;
      cod: Prisma.Decimal;
      lines: Array<{ code: string; qty: number; row: number }>;
      first: ImportRow;
    }
    const parsed: Parsed[] = [];

    for (const group of groups) {
      const head = group.rows[0];
      if (!head) continue;
      const fail = (reason: SkipReason, detail: string, row = head.row): void => {
        outcomes.push({
          row,
          groupKey: group.key,
          ok: false,
          reason,
          message: skipMessage(reason, detail),
          orderId: null,
          clientName: (head.name ?? '').trim(),
          phone: (head.mobile ?? '').trim(),
          products: group.rows.map((r) => (r.product ?? '').trim()).join(', '),
        });
      };

      // ── Required fields, on EVERY row of the group ──────────────────────
      // Checked per row and not just on the head: the repeat rows carry the
      // product and quantity, and a blank quantity on row 3 of an order is
      // exactly the thing that silently becomes "qty 0" if nobody looks.
      let bad = false;
      for (const r of group.rows) {
        for (const [key, label] of [
          ['product', 'Product'],
          ['name', 'Name'],
          ['mobile', 'Mobile'],
          ['address', 'Address'],
          ['quantity', 'Quantity'],
          ['codAmount', 'COD Amount'],
        ] as const) {
          if (String(r[key] ?? '').trim() === '') {
            fail('missing_field', label, r.row);
            bad = true;
            break;
          }
        }
        if (bad) break;
      }
      if (bad) continue;

      // ── Phone ───────────────────────────────────────────────────────────
      let phone: NormalisedPhone;
      try {
        phone = normalisePhoneImport(head.mobile, ctx.dialCode, knownCodes);
      } catch (e) {
        if (!(e instanceof PhoneError)) throw e;
        fail('invalid_phone', head.mobile.trim());
        continue;
      }

      // ── Quantities ──────────────────────────────────────────────────────
      const lines: Array<{ code: string; qty: number; row: number }> = [];
      for (const r of group.rows) {
        const raw = String(r.quantity).trim();
        const qty = Number(raw);
        if (!Number.isInteger(qty) || qty < 1 || qty > 100_000) {
          fail('invalid_quantity', raw, r.row);
          bad = true;
          break;
        }
        lines.push({ code: String(r.product).trim(), qty, row: r.row });
      }
      if (bad) continue;

      // ── COD ─────────────────────────────────────────────────────────────
      //
      // Taken from the FIRST row of the group and nowhere else. The repeat
      // rows restate the same order total by construction, so summing them
      // would multiply the price of every multi-product order by its line
      // count — the single most expensive bug this importer could ship.
      const codRaw = String(head.codAmount).trim().replace(/[, ]/g, '');
      if (!/^\d+(\.\d{1,2})?$/.test(codRaw)) {
        fail('invalid_cod', String(head.codAmount).trim());
        continue;
      }
      const cod = new Prisma.Decimal(codRaw);

      for (const l of lines) codesWanted.add(l.code);
      phonesWanted.add(phone.e164);

      parsed.push({
        group,
        row: head.row,
        name: String(head.name).trim().slice(0, 120),
        phone,
        cod,
        lines,
        first: head,
      });
    }

    /* ── Pass B: the two batch lookups ─────────────────────────────────── */

    const [skuRows, openOrders] = await Promise.all([
      codesWanted.size
        ? this.db.productSku.findMany({
            // Deliberately NOT scoped to country / merchant / saleType. Scoping
            // here would make every rejection read "No such SKU", and "no such
            // SKU" versus "that SKU is another merchant's" are two completely
            // different corrections for the operator to make. `idx_sku_list_code`
            // (073) leads with `code`, so the unscoped probe is index dives.
            where: { skuList: { code: { in: [...codesWanted] } }, deletedAt: null },
            select: {
              id: true,
              productId: true,
              skuList: { select: { code: true } },
              countryId: true,
              merchantKey: true,
              saleType: true,
              traderPrice: true,
              active: true,
            },
          })
          .then((rows): SkuCandidate[] =>
            // 073: the code lives on sku_list — flattened back so everything
            // below keeps reading `s.code`.
            rows.map(({ skuList, ...r }) => ({ ...r, code: skuList.code })),
          )
        : Promise.resolve([] as SkuCandidate[]),
      phonesWanted.size
        ? this.db.order.findMany({
            // ONE statement, served by `idx_orders_open_phone` (029) as a range
            // of equality dives — EXPLAIN says `type: range, key:
            // idx_orders_open_phone`. See the file header for why that is the
            // same cost at 30M rows as at 30k.
            //
            // ▲ `reference` is not read here — a HIT is reported by its id.
            where: { openPhoneKey: { in: [...phonesWanted] } },
            select: { id: true, openPhoneKey: true },
          })
        : Promise.resolve([]),
    ]);

    const byCode = new Map<string, SkuCandidate[]>();
    for (const s of skuRows as SkuCandidate[]) {
      const list = byCode.get(s.code);
      if (list) list.push(s);
      else byCode.set(s.code, [s]);
    }

    const openByPhone = new Map<string, string>();
    for (const o of openOrders) {
      if (o.openPhoneKey && !openByPhone.has(o.openPhoneKey)) {
        openByPhone.set(o.openPhoneKey, o.id.toString());
      }
    }

    const wantedSaleType = saleTypeFor(scope.type);
    const cityByName = new Map<string, { id: bigint; name: string }>();
    for (const c of cities) {
      cityByName.set(c.nameEn.trim().toLowerCase(), { id: c.id, name: c.nameEn });
      cityByName.set(c.nameAr.trim().toLowerCase(), { id: c.id, name: c.nameEn });
    }

    /* ── Pass C: decide each group's fate ──────────────────────────────── */

    // In-file duplicates: earlier chunks (from the client) plus this one.
    const seen = new Map<string, number>();
    for (const p of seenPhones) seen.set(p, 0);

    for (const p of parsed) {
      const label = p.lines.map((l) => l.code).join(', ');
      const fail = (reason: SkipReason, detail: string, row = p.row): void => {
        outcomes.push({
          row,
          groupKey: p.group.key,
          ok: false,
          reason,
          message: skipMessage(reason, detail),
          orderId: null,
          clientName: p.name,
          phone: `+${p.phone.code} ${p.phone.national}`,
          products: label,
        });
      };

      // ── Duplicates, cheapest first ──────────────────────────────────────
      const earlier = seen.get(p.phone.e164);
      if (earlier !== undefined) {
        fail('duplicate_in_file', earlier ? String(earlier) : 'an earlier chunk');
        continue;
      }
      const openRef = openByPhone.get(p.phone.e164);
      if (openRef) {
        fail('duplicate_open_order', openRef);
        continue;
      }

      // ── SKUs ────────────────────────────────────────────────────────────
      //
      // Merged by SKU id as we go: `uq_items_line (order_id, sku_id, kind)`
      // permits ONE primary row per SKU, so a sheet listing the same code twice
      // for one customer is 4+2 units of one line, not two rows and a
      // duplicate-key error that would kill the whole chunk's INSERT.
      const merged = new Map<
        string,
        { skuId: bigint; productId: number; qty: number; unitCost: Prisma.Decimal }
      >();
      let rejected = false;

      for (const line of p.lines) {
        const candidates = byCode.get(line.code) ?? [];
        if (candidates.length === 0) {
          fail('unknown_sku', line.code, line.row);
          rejected = true;
          break;
        }

        const inScope = candidates.find(
          (c) =>
            c.saleType === wantedSaleType &&
            c.merchantKey === ctx.shape.merchantKey &&
            c.countryId === scope.countryId &&
            c.active,
        );

        if (!inScope) {
          // Name the ACTUAL problem rather than a blanket refusal. The order of
          // these tests is the order an operator can act on them.
          const wrongMerchant = candidates.some(
            (c) => c.saleType === wantedSaleType && c.merchantKey !== ctx.shape.merchantKey,
          );
          const wrongCountry = candidates.some(
            (c) =>
              c.saleType === wantedSaleType &&
              c.merchantKey === ctx.shape.merchantKey &&
              c.countryId !== scope.countryId,
          );
          fail(
            wrongMerchant
              ? 'merchant_mismatch'
              : wrongCountry
                ? 'sku_wrong_country'
                : 'unknown_sku',
            line.code,
            line.row,
          );
          rejected = true;
          break;
        }

        // Dropshipping platform SKUs require a trader price, but wholesale / service
        // SKUs belong to the merchant/seller and do not require platform trader prices.
        if (wantedSaleType === 'dropshipping' && inScope.traderPrice === null) {
          fail('sku_unpriced', line.code, line.row);
          rejected = true;
          break;
        }

        const k = inScope.id.toString();
        const existing = merged.get(k);
        if (existing) existing.qty += line.qty;
        else {
          merged.set(k, {
            skuId: inScope.id,
            productId: inScope.productId,
            qty: line.qty,
            unitCost: inScope.traderPrice ?? new Prisma.Decimal(0),
          });
        }
      }
      if (rejected) continue;

      // ── Place & coordinates ─────────────────────────────────────────────
      //
      // NEVER a reason to skip. A delivery company reads the free-text address;
      // the city id is a convenience for our own filters. Refusing an otherwise
      // perfect order because "Jeddah " had a trailing space would be the
      // importer failing at its one job.
      const rawCity = (p.first.city ?? '').trim();
      const match = rawCity ? cityByName.get(rawCity.toLowerCase()) : undefined;

      let lat: Prisma.Decimal | null = null;
      let lng: Prisma.Decimal | null = null;
      try {
        lat = OrderCreateService.coordinate(p.first.lat, 90, 'Latitude');
        lng = OrderCreateService.coordinate(p.first.lng, 180, 'Longitude');
        // Half a coordinate is a pin off the coast of Ghana. Drop the pair
        // rather than reject the order — the address is what ships it.
        if ((lat === null) !== (lng === null)) {
          lat = null;
          lng = null;
        }
      } catch {
        lat = null;
        lng = null;
      }

      const clip = (v: string | null | undefined, n: number): string | null => {
        const s = (v ?? '').trim();
        return s === '' ? null : s.slice(0, n);
      };

      seen.set(p.phone.e164, p.row);
      staged.push({
        key: p.group.key,
        externalRef: clip(p.first.reference, 190),
        row: p.row,
        phone: p.phone,
        name: p.name,
        cityId: match?.id ?? null,
        // The area is deliberately not resolved: it needs a second cached list
        // PER MATCHED CITY, and a sheet touching 40 cities would be 40 cache
        // reads to fill a column nothing routes on. The name survives in the
        // address text.
        areaId: null,
        cityText: match?.name ?? clip(rawCity, 120),
        address: clip(p.first.address, 500),
        nationalAddress: clip(p.first.nationalAddress, 190),
        note: clip(p.first.note, 1000),
        lat,
        lng,
        cod: p.cod,
        lines: [...merged.values()],
        productLabel: label,
      });
    }

    if (staged.length === 0) {
      return {
        created: 0,
        skipped: outcomes.length,
        outcomes,
        importedPhones: [],
      };
    }

    /* ── Pass D: write ─────────────────────────────────────────────────── */

    const cold = await this.creates.coldAssignment(ctx.merchantId, actorId);
    const written = await this.writeStaged(staged, ctx, scope, cold);

    // Every imported order lands in `pending`. One bump per chunk (not per row)
    // orphans the status-strip counts so the cards pick up the arrivals within
    // ~5s instead of after their 5m TTL; see orders.cache.ts.
    if (staged.length > 0) {
      void this.cache.bumpVersion(ORDER_COUNTS_NS);
      void noteOrderCountry(this.cache, scope.countryId, scope.merchantId);
    }
    await bumpOrderViews(this.cache);
    // Imported orders enter the reporting window regardless of status — orphan
    // every cached report so the Orders card and trend pick them up.
    void this.cache.bumpVersion(REPORTS_CACHE_NS);
    void this.cache.bumpVersion(INSIGHTS_CACHE_NS);
    void this.cache.bumpVersion(AGENT_PERF_CACHE_NS);
    // One touch for the whole chunk — the rollup batches it into a few upserts.
    this.rollup.touch([...written.values()].map((w) => w.id));

    for (const s of staged) {
      const hit = written.get(s.key)!;
      outcomes.push({
        row: s.row,
        groupKey: s.key,
        ok: true,
        reason: null,
        message: null,
        orderId: hit.id,
        clientName: s.name,
        phone: `+${s.phone.code} ${s.phone.national}`,
        products: s.productLabel,
      });
    }

    // ONE activity event for the whole chunk. 500 `order.created` rows would
    // evict every other verb from the bounded buffer and bury the feed for the
    // rest of the day — the audit exists to be readable.
    this.activity.record({
      action: 'order.imported',
      entityType: 'order',
      entityLabel: `${staged.length} orders`,
      summary: `Imported ${staged.length} ${scope.type.replace('_', ' ')} order(s) from a sheet`,
      actorId,
      actorLabel: await this.actorLabels.labelFor(actorId),
    });

    // Sorted by sheet row so the report reads like the operator's own file
    // rather than like our processing order.
    outcomes.sort((a, b) => a.row - b.row);

    return {
      created: staged.length,
      skipped: outcomes.length - staged.length,
      outcomes,
      importedPhones: staged.map((s) => s.phone.e164),
    };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * THE WRITE — five statements, however many orders
   * ══════════════════════════════════════════════════════════════════════ */

  private async writeStaged(
    staged: StagedOrder[],
    ctx: IntakeContext,
    scope: ImportScope,
    cold: Awaited<ReturnType<OrderCreateService['coldAssignment']>>,
  ): Promise<Map<string, { id: string }>> {
    return this.db.$transaction(
      async (tx) => {
        /* 1. Customers.
         *
         * `createMany({ skipDuplicates: true })` — ONE statement for every new
         * customer in the chunk, and existing ones fall through untouched.
         *
         * ▲ A BULK IMPORT DOES NOT OVERWRITE A KNOWN CUSTOMER'S STORED
         *   DETAILS, and that is a decision rather than a shortcut. The
         *   single-order path DOES update `clients.*` (it is "where this person
         *   was last seen"), because a human just read the address back down
         *   the phone. A 2,000-row sheet from a third party has done no such
         *   thing, and letting it overwrite an address we confirmed by voice
         *   last week — 500 UPDATE statements to do it — is a downgrade paid
         *   for at the worst possible price. The ORDER's own frozen
         *   `client_*` columns carry the sheet's version regardless, so the
         *   parcel still goes where the sheet said.
         */
        const phones = staged.map((s) => s.phone.e164);
        await tx.client.createMany({
          data: staged.map((s) => ({
            phoneE164: s.phone.e164,
            phoneCode: s.phone.code,
            phoneNational: s.phone.national,
            name: s.name,
            countryId: scope.countryId,
            cityId: s.cityId,
            areaId: s.areaId,
            address: s.address,
            nationalAddress: s.nationalAddress,
            note: s.note,
            lat: s.lat,
            lng: s.lng,
          })),
          skipDuplicates: true,
        });

        /* 2. Their ids. */
        const clientRows = await tx.client.findMany({
          where: { phoneE164: { in: phones } },
          select: { id: true, phoneE164: true },
        });
        const clientByPhone = new Map(
          clientRows.map((c) => [c.phoneE164, c.id] as const),
        );

        /* 3–5. Orders, their ids, their lines.
         *
         * ▲ THE JOIN KEY IS "ROWS WITH id > :before, FOR THESE PHONES".
         *   `createMany` does not return ids, and deriving them from
         *   `LAST_INSERT_ID()` + row count is quietly wrong under MySQL 8's
         *   default `innodb_autoinc_lock_mode=2` — wrong in the way that files
         *   one customer's parcel under another customer's order.
         *
         *   Inside this transaction's REPEATABLE READ snapshot, `MAX(id)` read
         *   BEFORE the insert bounds everything already committed; a concurrent
         *   writer's rows are invisible to us until we commit. So every visible
         *   row above that bound is one of OUR inserts, and one chunk holds at
         *   most one order per phone (`plan` dedupes phones), so the phone
         *   names the order. A PK range of just-inserted rows: no index on
         *   `reference` needed, and `reference` stays a plain passenger.
         */
        // COALESCE(MAX(id), 0) comes back as a Decimal through the MariaDB
        // adapter, and Prisma's `id: { gt }` only accepts a BigInt — coerce.
        const [{ m: rawBeforeId }] = await tx.$queryRaw<
          Array<{ m: bigint | number | string | Prisma.Decimal }>
        >`
          SELECT COALESCE(MAX(id), 0) AS m FROM orders
        `;
        const beforeId = BigInt(rawBeforeId.toString());

        // 122 — the first `freeCount` rows are free of fees (one row lock for the whole batch).
        const freeCount = await this.creates.grantFeeFree(tx, ctx.merchantId, staged.length);
        await tx.order.createMany({
          data: staged.map((s, i) => ({
            ...cold,
            reference: s.externalRef,
            type: scope.type,
            status: ctx.shape.status,
            dispatchStage: ctx.shape.dispatchStage,
            countryId: scope.countryId,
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
            feeFree: i < freeCount,
            clientId: clientByPhone.get(s.phone.e164) ?? null,
            clientName: s.name,
            clientPhone: s.phone.national,
            clientPhoneCode: s.phone.code,
            clientPhoneE164: s.phone.e164,
            clientCityId: s.cityId,
            clientAreaId: s.areaId,
            clientCity: s.cityText,
            clientAddress: s.address,
            clientNationalAddress: s.nationalAddress,
            clientNote: s.note,
            clientLat: s.lat,
            clientLng: s.lng,
            // COD is the whole order's price. It lands on BOTH:
            //   primaryTotal — the marketer's declared revenue, which is
            //                  what settlement is computed from;
            //   finalTotal   — what the driver actually collects.
            // `grandTotal` is primaryTotal + lift, and an imported order
            // has no lift yet, so it equals the COD too.
            primaryTotal: s.cod,
            finalTotal: s.cod,
            grandTotal: s.cod,
            // 117 — stored as 0 when the profile does not deduct product cost.
            primaryCostTotal: ctx.shape.deductCost
              ? s.lines.reduce(
                  (acc, l) => acc.add(l.unitCost.mul(l.qty)),
                  new Prisma.Decimal(0),
                )
              : new Prisma.Decimal(0),
          })),
        });

        const orderRows = await tx.order.findMany({
          where: { id: { gt: beforeId }, clientPhoneE164: { in: phones } },
          select: { id: true, clientPhoneE164: true },
        });
        const idByPhone = new Map(
          orderRows.map((o) => [o.clientPhoneE164, o.id] as const),
        );
        if (idByPhone.size !== staged.length) {
          // Never file a parcel under a guessed order — abort the chunk.
          throw new Error(
            `order import read-back mismatch: expected ${staged.length}, got ${idByPhone.size}`,
          );
        }

        await tx.orderItem.createMany({
          data: staged.flatMap((s) =>
            s.lines.map((l) => ({
              orderId: idByPhone.get(s.phone.e164)!,
              skuId: l.skuId,
              productId: l.productId,
              kind: 'primary' as const,
              merchantKey: ctx.shape.merchantKey,
              qty: l.qty,
              // SNAPSHOT. Config drift must not move a historical number.
              unitCost: l.unitCost,
              // NULL by contract on primary — revenue is order-level, and
              // `ck_items_price` refuses anything else.
              unitPrice: null,
              rateBp: 0,
              lineTotal: new Prisma.Decimal(0),
            })),
          ),
        });

        return new Map(
          staged.map(
            (s) =>
              [s.key, { id: idByPhone.get(s.phone.e164)!.toString() }] as const,
          ),
        );
      },
      {
        timeout: OrderImportService.TX_TIMEOUT_MS,
        maxWait: OrderImportService.TX_MAX_WAIT_MS,
      },
    );
  }

  /* ══════════════════════════════════════════════════════════════════════ */

  private resolve(scope: ImportScope): Promise<IntakeContext> {
    return this.creates.resolveContext(
      scope.type,
      scope.merchantId,
      scope.countryId,
      scope.feeProfileId,
      scope.dropProfileId ?? null,
    );
  }
}
