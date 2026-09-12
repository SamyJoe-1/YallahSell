/**
 * Creating an order — the single-order form's write path, and the resolver both
 * doors share.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ WHAT MAKES A NEW ORDER LEGAL IS RESOLVED ONCE, HERE
 * ═════════════════════════════════════════════════════════════════════════════
 * Country, merchant and fee profile are the three ids a caller supplies that
 * the database will happily accept as foreign keys but that BUSINESS rules can
 * still reject: a fee profile from another country, a profile priced for
 * logistics attached to a call-centre order, a merchant id that is really a
 * staff account. `resolveContext` answers all three in ONE round trip and both
 * the form and the 2,000-row importer call it — the importer calls it exactly
 * once for the whole sheet, which is the point.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE ORDER IS CREATED EMPTY, AND THAT IS THE DESIGN
 * ═════════════════════════════════════════════════════════════════════════════
 * The single-order form collects a customer and a destination. It collects no
 * products, so the order is born with no lines, `primary_total` 0 and — per the
 * owner's ruling and `order-intake.ts` — no stock movement of any kind. The
 * agent adds lines on the view page, where `OrderItemsService` already owns
 * every pricing and scope rule. Duplicating a line editor into the create form
 * would be a second implementation of the hardest code in the module.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ THE CLIENT ROW IS WRITTEN THE SAME WAY IT IS ON EDIT
 * ═════════════════════════════════════════════════════════════════════════════
 * `orders.client_*` is WHERE THIS PARCEL GOES (frozen); `clients.*` is WHERE
 * THIS PERSON WAS LAST SEEN (overwritten). Both are written in one transaction,
 * with the same P2002-tolerant upsert `OrderClientService` uses — because two
 * orders for the same new customer arriving in the same millisecond is not
 * hypothetical here, it is what a bulk import IS.
 */

import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import type { ProfileOperation } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { GeoService } from '../geo/geo.service';
import { ActorLabelService } from './actor-label.service';
import { SignalsService } from '../signals/signals.service';
import { normalisePhone, PhoneError, type NormalisedPhone } from './phone';
import {
  IntakeError,
  needsFeeProfile,
  newReference,
  orderShape,
  type OrderShape,
} from './order-intake';
import {
  ORDER_COUNTS_NS,
  REPORTS_CACHE_NS,
  INSIGHTS_CACHE_NS,
  AGENT_PERF_CACHE_NS,
  ORDER_FEE_PROFILE_TTL,
  orderFeeProfileKey,
} from './orders.cache';
import type { OrderType } from './order-status';

type Tx = Prisma.TransactionClient;

/** The three ids every new order is scoped by, once they have been vetted. */
export interface IntakeContext {
  countryId: number;
  /** Snapshots — a country re-denominating must not restate settled history. */
  currencyCode: string;
  exchangeRate: Prisma.Decimal;
  /** The country's own dial code, the phone normaliser's default hint. */
  dialCode: string;
  merchantId: bigint;
  merchantLabel: string;
  feeProfileId: number | null;
  shape: OrderShape;
}

export interface CreateOrderInput {
  type: OrderType;
  merchantId: bigint;
  countryId: number;
  feeProfileId?: number | null;
  clientName: string;
  /** Dial prefix chosen in the form. A HINT — a pasted prefix overrides it. */
  phoneCode: string;
  phone: string;
  cityId?: bigint | null;
  areaId?: bigint | null;
  lat?: string | null;
  lng?: string | null;
  address?: string | null;
  nationalAddress?: string | null;
}

@Injectable()
export class OrderCreateService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly geo: GeoService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly actorLabels: ActorLabelService,
    private readonly signals: SignalsService,
  ) {}

  /* ══════════════════════════════════════════════════════════════════════
   * SHARED RESOLUTION — one round trip, both doors
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Vet country + merchant + fee profile together and return everything a new
   * order needs to be stamped with.
   *
   * ▲ ONE `Promise.all`, NOT THREE AWAITS. The importer calls this once per
   *   sheet, so its cost is irrelevant there — but the single-order form calls
   *   it on every save, and three sequential round trips to MySQL for three
   *   independent lookups is the junior mistake this codebase keeps catching.
   *
   * Every check below is a BUSINESS rule the foreign keys cannot express. The
   * FKs still fire underneath as the second line of defence.
   */
  async resolveContext(
    type: OrderType,
    merchantId: bigint,
    countryId: number,
    feeProfileId: number | null,
  ): Promise<IntakeContext> {
    if (needsFeeProfile(type) && !feeProfileId) {
      // Refused here with a sentence rather than in the database as
      // `ck_orders_profile`. Same rule, readable outcome.
      throw AppException.validation(
        'Pick a fee profile — it is what prices this kind of work.',
      );
    }
    if (!needsFeeProfile(type) && feeProfileId) {
      throw AppException.validation(
        'A drop-shipping order is billed by us and takes no fee profile.',
      );
    }

    const [country, merchant, profile, dialCode] = await Promise.all([
      this.db.country.findFirst({
        where: { id: countryId, active: true, deletedAt: null },
        select: { id: true, currencyCode: true, exchangeRate: true },
      }),
      this.db.users.findFirst({
        where: { id: merchantId, deleted_at: null },
        select: { id: true, first_name: true, last_name: true, username: true },
      }),
      feeProfileId
        ? this.db.profileFee.findFirst({
            where: { id: feeProfileId },
            select: {
              id: true,
              countryId: true,
              operation: true,
              inventory: true,
              payment: true,
            },
          })
        : Promise.resolve(null),
      this.geo.dialCodeFor(countryId),
    ]);

    if (!country) throw AppException.validation('That country is not available.');
    if (!merchant) throw AppException.validation('That merchant does not exist.');

    if (feeProfileId) {
      if (!profile) throw AppException.validation('That fee profile does not exist.');
      // A profile priced for another country prices the wrong delivery, the
      // wrong currency and the wrong lane. The FK only checks the row exists.
      if (profile.countryId !== countryId) {
        throw AppException.validation(
          'That fee profile belongs to a different country.',
        );
      }
      // `profile_operation` is 1:1 with the three non-drop-shipping order
      // types by construction, so this is an equality check and not a table.
      if (profile.operation !== type) {
        throw AppException.validation(
          'That fee profile prices a different kind of operation.',
        );
      }
    }

    let shape: OrderShape;
    try {
      shape = orderShape(type, merchantId, profile);
    } catch (e) {
      if (e instanceof IntakeError) throw AppException.validation(e.message);
      throw e;
    }

    return {
      countryId: country.id,
      currencyCode: country.currencyCode,
      exchangeRate: country.exchangeRate,
      dialCode,
      merchantId: merchant.id,
      // Internal-only (nothing renders this). Kept as the bare id handle so no
      // un-gated name string exists on any code path — the merchant identity
      // shown to a human always goes through `merchantRef` at a resolver that
      // knows the viewer's `users.viewPii`.
      merchantLabel: `#${merchant.id}`,
      feeProfileId: profile?.id ?? null,
      shape,
    };
  }

  /**
   * The fee profiles that may be attached to an order of this type, in this
   * country.
   *
   * `profile_operation` is 1:1 with the three non-drop-shipping order types by
   * construction, so the filter is an equality and not a mapping table. Empty
   * for drop-shipping, which takes no profile at all — the form hides the field
   * rather than showing an empty select.
   *
   * Reference tier, 30d (§5.1). Read on every create-form open; written when a
   * contract is renegotiated.
   */
  async feeProfiles(
    type: OrderType,
    countryId: number,
  ): Promise<
    Array<{ id: number; name: string; isPublic: boolean; inventory: boolean; payment: boolean }>
  > {
    if (!needsFeeProfile(type)) return [];
    return this.cache.getOrLoad(
      orderFeeProfileKey(countryId, type),
      ORDER_FEE_PROFILE_TTL,
      async () => {
        const rows = await this.db.profileFee.findMany({
          // `type` is narrowed to the three non-drop-shipping values by the
          // `needsFeeProfile` guard above, but TypeScript cannot see that
          // through the helper — and ProfileOperation has no `drop_shipping`
          // member, which is the point: the two enums agree on exactly the
          // three operations that can be billed.
          where: { countryId, operation: type as ProfileOperation },
          select: {
            id: true,
            name: true,
            public: true,
            inventory: true,
            payment: true,
          },
          // Public price lists first: they are the answer for most orders, and
          // a negotiated one is a deliberate choice the operator goes looking
          // for rather than the top of the list.
          orderBy: [{ public: 'desc' }, { name: 'asc' }],
        });
        return rows.map((r) => ({
          id: r.id,
          name: r.name,
          isPublic: r.public,
          inventory: r.inventory,
          payment: r.payment,
        }));
      },
    );
  }

  /* ══════════════════════════════════════════════════════════════════════
   * THE CLIENT ROW
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Attach (or create) the `clients` row for this phone, and answer with its id.
   *
   * ▲ CONCURRENCY. `phone_e164` is UNIQUE. Two orders for the same brand-new
   *   customer saved in the same millisecond both find nothing and both INSERT;
   *   the index decides, the loser catches P2002 and UPDATEs instead. A
   *   find-then-insert would be the textbook race — and a bulk import is a
   *   machine for producing it.
   *
   * Exported to the module (not private) because the importer performs the same
   * upsert for every accepted order and must not grow a second copy of it.
   */
  static async upsertClient(
    tx: Tx,
    phone: NormalisedPhone,
    data: {
      name: string;
      countryId: number;
      cityId: bigint | null;
      areaId: bigint | null;
      address: string | null;
      nationalAddress?: string | null;
      note?: string | null;
      lat: Prisma.Decimal | null;
      lng: Prisma.Decimal | null;
    },
  ): Promise<bigint> {
    const shared = {
      phoneCode: phone.code,
      phoneNational: phone.national,
      name: data.name,
      countryId: data.countryId,
      cityId: data.cityId,
      areaId: data.areaId,
      address: data.address,
      nationalAddress: data.nationalAddress ?? null,
      note: data.note ?? null,
      lat: data.lat,
      lng: data.lng,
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

  /* ══════════════════════════════════════════════════════════════════════
   * COORDINATES
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Coordinates arrive as strings and stay strings until Prisma turns them into
   * DECIMAL. Parsing to a JS `number` here is where the precision the column
   * was chosen for would be thrown away — 24.7136 and 24.713600000000001 must
   * not be two different places.
   *
   * Shared with the importer, which sees far worse input than a form does.
   */
  static coordinate(
    value: string | null | undefined,
    limit: number,
    label: string,
  ): Prisma.Decimal | null {
    if (value == null || String(value).trim() === '') return null;
    const s = String(value).trim();
    if (!/^-?\d{1,3}(\.\d{1,8})?$/.test(s)) {
      throw AppException.validation(`${label} must be a decimal number`);
    }
    const d = new Prisma.Decimal(s);
    if (d.abs().greaterThan(limit)) {
      throw AppException.validation(`${label} is outside the valid range`);
    }
    return d;
  }

  /**
   * Half a coordinate is not a location — storing one of the pair produces a
   * map pin at (24.71, 0), off the coast of Ghana.
   */
  static assertCoordinatePair(
    lat: Prisma.Decimal | null,
    lng: Prisma.Decimal | null,
  ): void {
    if ((lat === null) !== (lng === null)) {
      throw AppException.validation(
        'Latitude and longitude must be given together',
      );
    }
  }

  /* ══════════════════════════════════════════════════════════════════════
   * PLACE
   * ══════════════════════════════════════════════════════════════════════ */

  /** Validate the city/area pair against the order's own country. */
  private async resolvePlace(
    tx: Tx,
    countryId: number,
    cityId: bigint | null,
    areaId: bigint | null,
  ): Promise<{ cityId: bigint | null; areaId: bigint | null; cityName: string | null }> {
    if (!cityId) {
      // An area with no city is an address nobody can route; the delivery
      // company reads the pair, not one half of it.
      if (areaId) throw AppException.validation('Pick a city before picking an area');
      return { cityId: null, areaId: null, cityName: null };
    }
    const city = await tx.city.findFirst({
      where: { id: cityId, deletedAt: null },
      select: { id: true, countryId: true, nameEn: true },
    });
    if (!city) throw AppException.validation('That city does not exist');
    if (city.countryId !== countryId) {
      throw AppException.validation('That city is not in this order’s country');
    }
    if (!areaId) return { cityId: city.id, areaId: null, cityName: city.nameEn };

    const area = await tx.area.findFirst({
      where: { id: areaId, deletedAt: null },
      select: { id: true, cityId: true },
    });
    if (!area) throw AppException.validation('That area does not exist');
    if (area.cityId !== city.id) {
      throw AppException.validation('That area is not in the selected city');
    }
    return { cityId: city.id, areaId: area.id, cityName: city.nameEn };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * CREATE
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * The single-order form's save.
   *
   * Returns the new order's id (and its raw `reference` for internal consumers
   * such as the landing-page idempotency record — never shown in the UI, which
   * identifies every order by id).
   */
  async create(
    input: CreateOrderInput,
    actorId: bigint,
  ): Promise<{ id: string; reference: string }> {
    const name = input.clientName.trim();
    if (!name) throw AppException.validation('Client name is required');
    if (name.length > 120) {
      throw AppException.validation('Client name is too long (max 120)');
    }

    const [ctx, knownCodes, actorLabel] = await Promise.all([
      this.resolveContext(
        input.type,
        input.merchantId,
        input.countryId,
        input.feeProfileId ?? null,
      ),
      this.geo.knownDialCodes(),
      this.actorLabels.labelFor(actorId),
    ]);

    // The phone is decided SERVER-SIDE, always. `clients.phone_e164` is UNIQUE
    // and that constraint is only worth anything if exactly one code path
    // produces the value — a client-side concat of "code" + "number" happily
    // yields "966" + "0501234567" and files the same human twice.
    let phone: NormalisedPhone;
    try {
      phone = normalisePhone(
        input.phone,
        input.phoneCode || ctx.dialCode,
        knownCodes,
      );
    } catch (e) {
      if (e instanceof PhoneError) throw AppException.validation(e.message);
      throw e;
    }

    const lat = OrderCreateService.coordinate(input.lat, 90, 'Latitude');
    const lng = OrderCreateService.coordinate(input.lng, 180, 'Longitude');
    OrderCreateService.assertCoordinatePair(lat, lng);

    const trimmed = (v: string | null | undefined): string | null => {
      const s = (v ?? '').trim();
      return s === '' ? null : s;
    };
    const address = trimmed(input.address);
    if (address && address.length > 500) {
      throw AppException.validation('Address is too long (max 500)');
    }
    const nationalAddress = trimmed(input.nationalAddress);
    if (nationalAddress && nationalAddress.length > 190) {
      throw AppException.validation('National address is too long (max 190)');
    }

    const created = await this.db.$transaction(async (tx) => {
      const place = await this.resolvePlace(
        tx,
        ctx.countryId,
        input.cityId ?? null,
        input.areaId ?? null,
      );

      const clientId = await OrderCreateService.upsertClient(tx, phone, {
        name,
        countryId: ctx.countryId,
        cityId: place.cityId,
        areaId: place.areaId,
        address,
        nationalAddress,
        lat,
        lng,
      });

      // ▲ Reference collisions are handled by RETRYING, not by pre-checking.
      //   `uq_orders_reference` is the authority; a SELECT-then-INSERT would be
      //   a race with the very concurrency this system is built for. Two
      //   attempts is already absurd headroom at 30^8 per day.
      for (let attempt = 0; ; attempt++) {
        const reference = newReference();
        try {
          return await tx.order.create({
            data: {
              reference,
              type: input.type,
              status: ctx.shape.status,
              dispatchStage: ctx.shape.dispatchStage,
              countryId: ctx.countryId,
              currencyCode: ctx.currencyCode,
              exchangeRate: ctx.exchangeRate,
              merchantId: ctx.merchantId,
              merchantKey: ctx.shape.merchantKey,
              feeProfileId: ctx.feeProfileId,
              stockManaged: ctx.shape.stockManaged,
              financeManaged: ctx.shape.financeManaged,
              clientId,
              clientName: name,
              clientPhone: phone.national,
              clientPhoneCode: phone.code,
              clientPhoneE164: phone.e164,
              clientCityId: place.cityId,
              clientAreaId: place.areaId,
              clientCity: place.cityName,
              clientAddress: address,
              clientNationalAddress: nationalAddress,
              clientLat: lat,
              clientLng: lng,
            },
            select: { id: true, reference: true },
          });
        } catch (e) {
          const collision =
            e instanceof Prisma.PrismaClientKnownRequestError &&
            e.code === 'P2002' &&
            attempt < 2;
          if (!collision) throw e;
        }
      }
    });

    this.activity.record({
      action: 'order.created',
      entityType: 'order',
      entityId: created.id,
      entityLabel: String(created.id),
      summary: `Created a ${input.type.replace('_', ' ')} order for ${name}`,
      actorId,
      actorLabel,
    });

    // A new order lands in `pending` — bump the status-strip namespace so it
    // shows in the cards on the next read, not after their 5m TTL. The queue
    // LIST rides its own 30s window. One INCR; see orders.cache.ts.
    void this.cache.bumpVersion(ORDER_COUNTS_NS);
    void this.cache.bumpVersion(REPORTS_CACHE_NS);
    void this.cache.bumpVersion(INSIGHTS_CACHE_NS);
    void this.cache.bumpVersion(AGENT_PERF_CACHE_NS);

    /* ══════════════════════════════════════════════════════════════════════
     * THE ORDERS COUNTER (038) — and why it does nothing today
     * ══════════════════════════════════════════════════════════════════════
     * The badge counts orders that arrived FROM OUTSIDE THE STAFF. Every order
     * reaching this method today came from a staff member: `orders.create` and
     * `orders.import` are staff-only grants (SELLER_PERMS has neither, by
     * design — "any change a merchant wants on an order goes through a request,
     * never a direct grant"). So `recordIfExternal` correctly records NOTHING
     * on every call this line currently sees.
     *
     * It is wired anyway, and deliberately so. The door it is waiting for is
     * IntegrationIngestService, which today stops at `pending()` because the
     * order write did not exist when it was built. When that lands it will call
     * this same method with `actorId` for a merchant account — or with no actor
     * at all, for a webhook — and the counter starts working with no change
     * here and no second copy of the rule somewhere else.
     *
     * The alternative was to leave it out and "add it when integrations land",
     * which is how the rule ends up re-derived, differently, in the ingest
     * service. One rule, one place, stated in SECTION_SPEC.
     * ══════════════════════════════════════════════════════════════════════ */
    void this.signals.recordIfExternal('order', actorId, {
      entityId: created.id,
      label: String(created.id),
      origin: 'integration',
      ownerId: ctx.merchantId,
    });

    return { id: created.id.toString(), reference: created.reference };
  }
}
