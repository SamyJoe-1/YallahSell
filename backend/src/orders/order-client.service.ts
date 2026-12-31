/**
 * The client section of the order view: who the parcel goes to, and where.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ ONE EDIT WRITES TWO ROWS, AND THEY MEAN DIFFERENT THINGS
 * ═════════════════════════════════════════════════════════════════════════════
 *
 *     orders.client_*   WHERE THIS PARCEL GOES. Frozen with the order.
 *     clients.*         WHERE THIS PERSON WAS LAST SEEN. Overwritten.
 *
 * The view page reads the ORDER. Saving writes BOTH, in one transaction, so the
 * next order from the same number pre-fills with what we just learned — while
 * an order already in transit keeps the address its waybill was printed with.
 *
 * Reading the client row to render an order instead is the classic bug this
 * split exists to prevent: a customer moves house, and six months of delivered
 * orders retroactively claim they were delivered to the new address.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE PHONE IS NORMALISED HERE, NEVER IN THE BROWSER
 * ═════════════════════════════════════════════════════════════════════════════
 * `clients.phone_e164` is UNIQUE, and that constraint is only worth anything if
 * exactly one code path produces the value. The form sends what the agent
 * typed or pasted — "+966 50 123 4567", "00966501234567", "0501234567" — and
 * `normalisePhone` decides. A client-side concat of "code" + "number" would
 * happily produce "966" + "0501234567" and file the same human twice.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE COUNTRY IS NOT EDITABLE, AND THAT IS STRUCTURAL
 * ═════════════════════════════════════════════════════════════════════════════
 * One order is one country: the delivery fee is a snapshot of that country's
 * fee, every SKU on it was validated against that country, and the merchant's
 * stock pool is scoped to it. Moving an order to another country would
 * invalidate all three at once. So `countryId` is read from the order and the
 * city is validated to belong to it — a city id from another country is
 * refused, not silently accepted.
 */

import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { GeoService } from '../geo/geo.service';
import {
  AGENT_PERF_CACHE_NS,
  INSIGHTS_CACHE_NS,
  ORDER_LIST_NS,
  orderCacheKey,
  orderFinKey,
  REPORTS_CACHE_NS,
  bumpOrderViews,
} from './orders.cache';
import { itemsEditable } from './order-status';
import type { OrderStatus } from './order-status';
import { normalisePhone, PhoneError } from './phone';
import { ActorLabelService } from './actor-label.service';
import { ClientStatsService } from '../clients/client-stats.service';

type Tx = Prisma.TransactionClient;

export interface UpdateClientInput {
  orderId: bigint;
  name: string;
  /** Dial prefix chosen in the form. A HINT — a pasted prefix overrides it. */
  phoneCode: string;
  /** Whatever was typed or pasted. */
  phone: string;
  phoneAlt?: string | null;
  email?: string | null;
  cityId?: bigint | null;
  areaId?: bigint | null;
  nationalAddress?: string | null;
  address?: string | null;
  lat?: string | null;
  lng?: string | null;
  note?: string | null;
  /** Free-form key/value pairs. Replaces the stored object wholesale. */
  extra?: Array<{ key: string; value: string }> | null;
}

/** Rendered into the activity diff — one line per changed field. */
type Diff = Record<string, [string | null, string | null]>;

@Injectable()
export class OrderClientService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly geo: GeoService,
    private readonly activity: ActivityService,
    private readonly cache: CacheService,
    private readonly actorLabels: ActorLabelService,
    private readonly clientStats: ClientStatsService,
  ) {}

  /**
   * Coordinates arrive as strings and stay strings until Prisma turns them into
   * DECIMAL. Parsing to a JS number here would be the one place the precision
   * the column was chosen for gets thrown away.
   */
  private static coordinate(
    value: string | null | undefined,
    limit: number,
    label: string,
  ): Prisma.Decimal | null {
    if (value == null || value.trim() === '') return null;
    if (!/^-?\d{1,3}(\.\d{1,8})?$/.test(value.trim())) {
      throw AppException.validation(`${label} must be a decimal number`);
    }
    const d = new Prisma.Decimal(value.trim());
    if (d.abs().greaterThan(limit)) {
      throw AppException.validation(`${label} is outside the valid range`);
    }
    return d;
  }

  /**
   * The dynamic "extra" column.
   *
   * Validated into a flat object of string→string and capped, because this is
   * the one field on the page a caller controls the SHAPE of. Without a cap it
   * is an unbounded write into a row that is read on every order view — a
   * 2MB JSON blob in a document the cache then has to serialise on every miss.
   */
  private static extra(
    rows: Array<{ key: string; value: string }> | null | undefined,
  ): Prisma.InputJsonValue | typeof Prisma.DbNull {
    // Prisma.DbNull, not `null`: on a nullable Json column `null` is ambiguous
    // between "SQL NULL" and "the JSON value null", so the client refuses it
    // outright and makes the caller say which one it meant.
    if (!rows || rows.length === 0) return Prisma.DbNull;
    if (rows.length > 30) {
      throw AppException.validation('At most 30 extra fields');
    }
    const out: Record<string, string> = {};
    for (const { key, value } of rows) {
      const k = key.trim();
      if (!k) continue;
      if (k.length > 60) {
        throw AppException.validation('An extra field name is too long');
      }
      if (value.length > 500) {
        throw AppException.validation(`"${k}" is too long (max 500)`);
      }
      // Last write wins on a duplicate key rather than erroring: the operator
      // typed the same label twice, and refusing the whole save over it is a
      // worse outcome than keeping one of them.
      out[k] = value;
    }
    return Object.keys(out).length ? out : Prisma.DbNull;
  }

  /** Validate the city/area pair against the order's own country. */
  private async resolvePlace(
    tx: Tx,
    countryId: number,
    cityId: bigint | null,
    areaId: bigint | null,
  ): Promise<{ cityId: bigint | null; areaId: bigint | null; cityName: string | null; areaName: string | null }> {
    if (!cityId) {
      // An area without a city is an address nobody can route. Refused rather
      // than stored, because the delivery company reads the pair.
      if (areaId) {
        throw AppException.validation('Pick a city before picking an area');
      }
      return { cityId: null, areaId: null, cityName: null, areaName: null };
    }

    const city = await tx.city.findFirst({
      where: { id: cityId, deletedAt: null },
      select: { id: true, countryId: true, nameEn: true },
    });
    if (!city) throw AppException.validation('That city does not exist');
    if (city.countryId !== countryId) {
      // Not a cosmetic check: the order's delivery fee, stock pool and product
      // eligibility are all scoped to its country.
      throw AppException.validation(
        'That city is not in this order’s country',
      );
    }

    if (!areaId) {
      return { cityId: city.id, areaId: null, cityName: city.nameEn, areaName: null };
    }

    const area = await tx.area.findFirst({
      where: { id: areaId, deletedAt: null },
      select: { id: true, cityId: true, nameEn: true },
    });
    if (!area) throw AppException.validation('That area does not exist');
    if (area.cityId !== city.id) {
      throw AppException.validation('That area is not in the selected city');
    }
    return {
      cityId: city.id,
      areaId: area.id,
      cityName: city.nameEn,
      areaName: area.nameEn,
    };
  }

  /**
   * Attach (or create) the client row for this phone.
   *
   * ▲ CONCURRENCY. Two orders from the same number saved in the same
   * millisecond both find no client and both insert. The UNIQUE index on
   * `phone_e164` decides which one wins; the loser catches P2002 and re-reads
   * instead of failing the operator's save. Checking "does it exist" and then
   * inserting is the textbook race, and it is a race that happens for real here
   * — a Shopify burst delivers the same customer's two orders together.
   */
  private async upsertClient(
    tx: Tx,
    phone: { code: string; national: string; e164: string },
    data: {
      name: string;
      email: string | null;
      phoneAlt: string | null;
      countryId: number;
      cityId: bigint | null;
      areaId: bigint | null;
      nationalAddress: string | null;
      address: string | null;
      lat: Prisma.Decimal | null;
      lng: Prisma.Decimal | null;
      note: string | null;
    },
  ): Promise<bigint> {
    const shared = {
      phoneCode: phone.code,
      phoneNational: phone.national,
      ...data,
    };
    try {
      const created = await tx.client.create({
        data: { phoneE164: phone.e164, ...shared },
        select: { id: true },
      });
      return created.id;
    } catch (e) {
      if (
        !(e instanceof Prisma.PrismaClientKnownRequestError) ||
        e.code !== 'P2002'
      ) {
        throw e;
      }
      const existing = await tx.client.update({
        where: { phoneE164: phone.e164 },
        data: shared,
        select: { id: true },
      });
      return existing.id;
    }
  }

  /**
   * Save the client information.
   *
   * Gated by the SAME editor rule as the product lines: once an order is
   * confirmed, its address is on a waybill and in a delivery company's system,
   * and changing it here would leave the two disagreeing with nobody informed.
   */
  async update(input: UpdateClientInput, actorId: bigint): Promise<void> {
    const actorLabel = await this.actorLabels.labelFor(actorId);
    const knownCodes = await this.geo.knownDialCodes();

    let parsed: { code: string; national: string; e164: string } | null = null;
    let phoneProblem = '';
    try {
      parsed = normalisePhone(input.phone, input.phoneCode, knownCodes);
    } catch (e) {
      if (!(e instanceof PhoneError)) throw e;
      phoneProblem = e.message; // decided below, against the stored phone
    }

    const name = input.name.trim();
    if (!name) throw AppException.validation('Client name is required');
    if (name.length > 120) {
      throw AppException.validation('Client name is too long (max 120)');
    }

    const lat = OrderClientService.coordinate(input.lat, 90, 'Latitude');
    const lng = OrderClientService.coordinate(input.lng, 180, 'Longitude');
    // Half a coordinate is not a location. Storing one of the pair produces a
    // map pin at (24.71, 0) — off the coast of Ghana.
    if ((lat === null) !== (lng === null)) {
      throw AppException.validation(
        'Latitude and longitude must be given together',
      );
    }

    const extraJson = OrderClientService.extra(input.extra);
    const trimmed = (v: string | null | undefined) => {
      const s = (v ?? '').trim();
      return s === '' ? null : s;
    };

    // 123 — the order may move to ANOTHER client (a corrected phone), so BOTH
    // the old and the new client's numbers must be re-derived afterwards.
    const touchedClients: Array<bigint | null> = [];
    await this.db.$transaction(async (tx) => {
      touchedClients.length = 0;
      const order = await tx.order.findFirst({
        where: { id: input.orderId, deletedAt: null },
        select: {
          id: true,
          status: true,
          countryId: true,
          clientId: true,
          clientName: true,
          clientPhone: true,
          clientPhoneCode: true,
          clientPhoneE164: true,
          clientPhoneAlt: true,
          clientEmail: true,
          clientCityId: true,
          clientAreaId: true,
          clientNationalAddress: true,
          clientAddress: true,
          clientNote: true,
        },
      });
      if (!order) throw AppException.notFound('Order not found');

      // Intake keeps an odd phone rather than lose the order. Saving the ADDRESS
      // of such an order must work, so an untouched phone is not judged again.
      const untouched =
        order.clientPhoneE164 !== '' &&
        input.phone === order.clientPhone &&
        input.phoneCode === order.clientPhoneCode;
      const phone =
        parsed ??
        (untouched
          ? {
              code: order.clientPhoneCode,
              national: order.clientPhone,
              e164: order.clientPhoneE164,
            }
          : null);
      if (!phone) throw AppException.validation(phoneProblem);

      if (!itemsEditable(order.status as OrderStatus)) {
        throw AppException.validation(
          'This order is locked — reset it before changing the client information',
        );
      }

      const place = await this.resolvePlace(
        tx,
        order.countryId,
        input.cityId ?? null,
        input.areaId ?? null,
      );

      const next = {
        clientName: name,
        clientPhone: phone.national,
        clientPhoneCode: phone.code,
        clientPhoneE164: phone.e164,
        clientPhoneAlt: trimmed(input.phoneAlt),
        clientEmail: trimmed(input.email),
        clientCityId: place.cityId,
        clientAreaId: place.areaId,
        clientNationalAddress: trimmed(input.nationalAddress),
        clientAddress: trimmed(input.address),
        clientLat: lat,
        clientLng: lng,
        clientNote: trimmed(input.note),
        extraJson,
      };

      // The customer's row: LATEST KNOWN state, and the reason the next order
      // from this number opens pre-filled.
      const clientId = await this.upsertClient(tx, phone, {
        name,
        email: next.clientEmail,
        phoneAlt: next.clientPhoneAlt,
        countryId: order.countryId,
        cityId: place.cityId,
        areaId: place.areaId,
        nationalAddress: next.clientNationalAddress,
        address: next.clientAddress,
        lat,
        lng,
        note: next.clientNote,
      });

      await tx.order.update({
        where: { id: order.id },
        data: { ...next, clientId },
      });
      touchedClients.push(order.clientId, clientId);

      // Only the fields that actually moved. A diff listing fourteen unchanged
      // rows is a timeline nobody reads, and the feed renders these as
      // before → after chips.
      const diff: Diff = {};
      const note = (field: string, before: unknown, after: unknown) => {
        const b = before == null ? null : String(before);
        const a = after == null ? null : String(after);
        if (b !== a) diff[field] = [b, a];
      };
      note('name', order.clientName, next.clientName);
      note(
        'phone',
        order.clientPhoneE164 || order.clientPhone,
        next.clientPhoneE164,
      );
      note('phoneAlt', order.clientPhoneAlt, next.clientPhoneAlt);
      note('email', order.clientEmail, next.clientEmail);
      note('city', order.clientCityId, place.cityId);
      note('area', order.clientAreaId, place.areaId);
      note(
        'nationalAddress',
        order.clientNationalAddress,
        next.clientNationalAddress,
      );
      note('address', order.clientAddress, next.clientAddress);
      note('note', order.clientNote, next.clientNote);

      if (Object.keys(diff).length > 0) {
        this.activity.record({
          action: 'order.client_updated',
          entityType: 'order',
          entityId: order.id,
          entityLabel: String(order.id),
          summary: `Updated client information (${Object.keys(diff).join(', ')})`,
          diff,
          actorId,
          actorLabel,
        });
      }
    });

    this.clientStats.touchClients(touchedClients);

    await this.cache.del(orderCacheKey(input.orderId), orderFinKey(input.orderId));

    await bumpOrderViews(this.cache);

    await this.cache.bumpVersion(REPORTS_CACHE_NS);

    await this.cache.bumpVersion(INSIGHTS_CACHE_NS);

    await this.cache.bumpVersion(AGENT_PERF_CACHE_NS);
  }
}
