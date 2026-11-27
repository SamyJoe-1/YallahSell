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
 * logistics attached to a call-center order, a merchant id that is really a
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

import { InHouseMerchantsService } from '../settings/in-house-merchants.service';
import { OrderMoneyRollupService } from './order-money-rollup.service';
import { Injectable, Logger } from '@nestjs/common';
import { OrderMutationsService } from './order-mutations.service';
import { FeeWaiverService } from './fee-waiver.service';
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
  orderShape,
  type OrderShape,
} from './order-intake';
import { dropColumns, phasesValid, type DropProfileRef } from './drop-phases';
import {
  ORDER_COUNTS_NS,
  ORDER_LIST_NS,
  noteOrderCountry,
  REPORTS_CACHE_NS,
  INSIGHTS_CACHE_NS,
  AGENT_PERF_CACHE_NS,
  bumpOrderViews,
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
  /** 130 — the agency that pays this order's fees (frozen), or null = the merchant. */
  feePayerId?: bigint | null;
  /**
   * 098. The PRIVATE drop-shipping profile this order is priced by, with its
   * phase switches. Null for every order that did not pick one — which is every
   * order that existed before 098.
   */
  dropProfile: DropProfileRef | null;
  shape: OrderShape;
}

export interface CreateOrderInput {
  type: OrderType;
  merchantId: bigint;
  countryId: number;
  feeProfileId?: number | null;
  /** 098. Optional private drop-shipping profile (drop_shipping orders only). */
  dropProfileId?: number | null;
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
    private readonly rollup: OrderMoneyRollupService,
    private readonly inHouse: InHouseMerchantsService,
    private readonly mutations: OrderMutationsService,
    private readonly feeWaiver: FeeWaiverService,
  ) {}

  /** 122 — how many of `n` new orders for this merchant are free of fees. Call inside the creating tx. */
  grantFeeFree(tx: Prisma.TransactionClient, merchantId: bigint, n: number): Promise<number> {
    return this.feeWaiver.grant(tx, merchantId, n);
  }

  private readonly logger = new Logger(OrderCreateService.name);

  /**
   * Cold (in-house merchant) orders are born assigned to whoever created them.
   * `ids()` is cache-first (30d, invalidated on write) — no MySQL per create.
   * Any other order stays unassigned for the call-center queue.
   */
  async coldAssignment(
    merchantId: bigint,
    actorId: bigint,
  ): Promise<{ agentId: bigint; assignedAt: Date } | Record<string, never>> {
    return (await this.inHouse.includes(merchantId))
      ? { agentId: actorId, assignedAt: new Date() }
      : {};
  }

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
    dropProfileId: number | null = null,
  ): Promise<IntakeContext> {
    if (dropProfileId && type !== 'drop_shipping') {
      throw AppException.validation(
        'A private drop-shipping profile only applies to drop-shipping orders.',
      );
    }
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
            where: { id: feeProfileId, agencyId: null }, // 128: agency profiles are never selectable
            select: {
              id: true,
              countryId: true,
              operation: true,
              public: true,
              inventory: true,
              payment: true,
              deductCost: true,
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

    let dropProfile = dropProfileId
      ? await this.vetDropProfile(dropProfileId, countryId)
      : null;

    // 128 — AGENCY SUBSTITUTION, the one choke point (every create / import /
    // intake / landing checkout comes through here). For a merchant of an ACTIVE
    // agency that owns a profile for this (country, operation), the agency's
    // profile REPLACES the public one:
    //   • non-drop order whose resolved profile is PUBLIC → the agency profile
    //     becomes `orders.fee_profile_id`;
    //   • drop-shipping order with NO explicit private profile → the agency's
    //     dropshipping profile becomes the order's drop profile (reusing the whole
    //     098 path);
    // A PRIVATE profile chosen explicitly (by staff) is never substituted. The
    // switch "Billing on agency" does NOT matter here — it only picks the payer.
    // The agency row is read inside the same flow; merchants of no agency pay
    // exactly one extra indexed lookup (users PK) and nothing else.
    let effectiveProfile = profile;
    const agency = await this.activeAgencyOf(merchantId);
    const agencyId = agency?.id ?? null;
    if (agencyId !== null && merchantId !== agencyId) {
      if (type !== 'drop_shipping') {
        if (profile && profile.public) {
          const ap = await this.agencyProfileFor(agencyId, countryId, type);
          if (ap) effectiveProfile = ap;
        }
      } else if (!dropProfile) {
        const ap = await this.agencyProfileFor(agencyId, countryId, 'dropshipping');
        if (ap) dropProfile = await this.vetDropProfile(ap.id, countryId, true);
      }
    }

    let shape: OrderShape;
    try {
      shape = orderShape(type, merchantId, effectiveProfile);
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
      feeProfileId: effectiveProfile?.id ?? null,
      // 130 — the payer is decided HERE, once, and frozen on the order: the
      // agency is ACTIVE, its "Billing on agency" switch is ON, and the merchant
      // is not the agency itself. Flipping the switch later never touches an
      // existing order.
      feePayerId: agency && agency.billing && merchantId !== agency.id ? agency.id : null,
      dropProfile,
      shape,
    };
  }

  /** 128 — the merchant's ACTIVE agency id, or null (one PK lookup + join). */
  private async activeAgencyOf(
    merchantId: bigint,
  ): Promise<{ id: bigint; billing: boolean } | null> {
    const rows = await this.db.$queryRaw<{ agency_id: bigint; billing: number }[]>`
      SELECT u.agency_id, a.billing_on_agency AS billing FROM users u
        JOIN agencies a ON a.user_id = u.agency_id AND a.active = 1
       WHERE u.id = ${merchantId} AND u.agency_id IS NOT NULL LIMIT 1`;
    return rows.length
      ? { id: BigInt(rows[0].agency_id), billing: Number(rows[0].billing) === 1 }
      : null;
  }

  /** 128 — the agency's own profile for (country, operation), rides uq_pfees_agency. */
  private async agencyProfileFor(
    agencyId: bigint,
    countryId: number,
    operation: 'call_center' | 'logistic' | 'full_operation' | 'dropshipping',
  ) {
    return this.db.profileFee.findFirst({
      where: { agencyId, countryId, operation },
      select: {
        id: true,
        countryId: true,
        operation: true,
        public: true,
        inventory: true,
        payment: true,
        deductCost: true,
      },
    });
  }

  /**
   * 098 — vet a private drop-shipping profile picked on an order.
   *
   * Only a profile that is PRIVATE, priced for `dropshipping`, and for THIS
   * country qualifies; the public default is never attached to an order (it
   * stays the price list the country legs come from). Logistics must stay ON for
   * now: a call-center-only drop-shipping order has no settled meaning for the
   * platform's goods and money yet, so it is refused rather than half-built.
   */
  private async vetDropProfile(
    id: number,
    countryId: number,
    /** 128 — ONLY the substitution step passes true; a client-supplied id never does. */
    allowAgency = false,
  ): Promise<DropProfileRef> {
    const p = await this.db.profileFee.findFirst({
      where: allowAgency ? { id } : { id, agencyId: null }, // 128: agency profiles are never selectable
      select: {
        id: true,
        countryId: true,
        operation: true,
        public: true,
        callCenterOn: true,
        logisticOn: true,
      },
    });
    if (!p) throw AppException.validation('That fee profile does not exist.');
    if (p.operation !== 'dropshipping' || p.public) {
      throw AppException.validation(
        'Only a private drop-shipping profile can be attached to a drop-shipping order.',
      );
    }
    if (p.countryId !== countryId) {
      throw AppException.validation(
        'That fee profile belongs to a different country.',
      );
    }
    const phases = { callCenterOn: p.callCenterOn, logisticOn: p.logisticOn };
    if (!phasesValid(phases)) {
      throw AppException.validation(
        'That fee profile has both phases switched off.',
      );
    }
    if (!p.logisticOn) {
      throw AppException.validation(
        'Call-center-only drop-shipping profiles are not supported yet.',
      );
    }
    return { id: p.id, ...phases };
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
    if (!needsFeeProfile(type)) {
      // 098 — drop-shipping offers ONLY private drop-shipping profiles. A
      // country with none returns [] (as it always did), so the picker stays
      // hidden and nothing changes for the default product.
      const rows = await this.db.profileFee.findMany({
        where: { countryId, operation: 'dropshipping', public: false, agencyId: null },
        select: { id: true, name: true, public: true, inventory: true, payment: true },
        orderBy: { name: 'asc' },
      });
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        isPublic: r.public,
        inventory: r.inventory,
        payment: r.payment,
      }));
    }
    // Deliberately uncached: profile_fees is tens of rows behind (country,
    // operation), and a saved profile must appear instantly — FinanceService
    // never invalidated the old `ord:fprof:*` key. Public and private both
    // returned; public first.
    const rows = await this.db.profileFee.findMany({
      where: { countryId, operation: type as ProfileOperation, agencyId: null },
      select: {
        id: true,
        name: true,
        public: true,
        inventory: true,
        payment: true,
      },
      orderBy: [{ public: 'desc' }, { name: 'asc' }],
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      isPublic: r.public,
      inventory: r.inventory,
      payment: r.payment,
    }));
  }

  /** Country + operation of one profile (primary-key read), or null. */
  async feeProfileScope(
    id: number,
  ): Promise<{ id: number; countryId: number; operation: string } | null> {
    return this.db.profileFee.findUnique({
      where: { id },
      select: { id: true, countryId: true, operation: true },
    });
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
   * Returns the new order's id. An in-house order carries no `reference` — that
   * column only ever holds an integration's own order number.
   */
  async create(
    input: CreateOrderInput,
    actorId: bigint,
  ): Promise<{ id: string }> {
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
        input.dropProfileId ?? null,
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

    const cold = await this.coldAssignment(ctx.merchantId, actorId);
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

      const free = (await this.grantFeeFree(tx, ctx.merchantId, 1)) > 0;
      return tx.order.create({
        data: {
          type: input.type,
          status: ctx.shape.status,
          dispatchStage: ctx.shape.dispatchStage,
          countryId: ctx.countryId,
          currencyCode: ctx.currencyCode,
          exchangeRate: ctx.exchangeRate,
          merchantId: ctx.merchantId,
          merchantKey: ctx.shape.merchantKey,
          ...cold,
          feeProfileId: ctx.feeProfileId,
          feePayerId: ctx.feePayerId ?? null,
          ...dropColumns(ctx.dropProfile),
          stockManaged: ctx.shape.stockManaged,
          financeManaged: ctx.shape.financeManaged,
          deductCost: ctx.shape.deductCost,
          feeFree: free,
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
        select: { id: true },
      });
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
    void noteOrderCountry(this.cache, ctx.countryId, ctx.merchantId);
    await bumpOrderViews(this.cache);
    void this.cache.bumpVersion(REPORTS_CACHE_NS);
    void this.cache.bumpVersion(INSIGHTS_CACHE_NS);
    void this.cache.bumpVersion(AGENT_PERF_CACHE_NS);
    this.rollup.touch([created.id]);

    // Cold order: the creator IS the agent who just spoke to the customer, so
    // the order is born with one ANSWERED phone call under their id, and that
    // call moves it pending → processing (logContact's own rule). Done through
    // the one call-flow path so the streak, fee accrual, activity row and cache
    // bumps stay identical to a hand-logged call. A failure here must not undo
    // a created order — the `orders:cold-call` CLI backfills any that missed.
    if ('agentId' in cold) {
      try {
        await this.mutations.logContact(
          { orderId: created.id, channel: 'phone', result: 'answered' },
          cold.agentId,
        );
      } catch (e) {
        this.logger.error(
          `Cold order ${created.id}: auto answered-call failed: ${(e as Error).message}`,
        );
      }
    }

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

    return { id: created.id.toString() };
  }
}
