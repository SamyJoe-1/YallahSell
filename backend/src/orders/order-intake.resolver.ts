/**
 * Order INTAKE, GraphQL surface — the create form and the bulk-import wizard.
 *
 * Its own resolver rather than five more methods on `orders.resolver.ts`, which
 * is already 550 lines describing orders that EXIST. Bringing one into being is
 * a different job with a different permission set, and keeping the two apart is
 * what stops either file from becoming the place everything lands.
 *
 * ═════════════════════════════════════════════════════════════════════════════
 * ▲ TWO PERMISSIONS, NOT ONE
 * ═════════════════════════════════════════════════════════════════════════════
 *   orders.create   type one order. Any call-center agent taking a phone lead.
 *   orders.import   push a file of two thousand at once, for any merchant.
 *
 * These are not the same risk and must not be the same grant. The second is a
 * supervisory act: a single mis-picked merchant on the wizard's step 5 writes
 * 2,000 rows against the wrong account, and no amount of care on the form
 * prevents it. So it is granted deliberately, to fewer people.
 */

import { Args, Int, Mutation, Query, Resolver } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { PermissionsGuard } from '../authz/permissions.guard';
import { Permissions } from '../authz/permissions.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthContextUser } from '../auth/auth.types';
import { OrderCreateService } from './order-create.service';
import { OrderImportService, type ImportScope } from './order-import.service';
import { SHEET_FIELDS } from './order-import.constants';
import { OrderMarketerOptionModel, OrderTypeGql } from './orders.models';
import { OrdersService } from './orders.service';
import { InHouseMerchantsService } from '../settings/in-house-merchants.service';
import {
  CreateOrderInputGql,
  CreatedOrderModel,
  ImportOrdersInput,
  OrderFeeProfileOptionModel,
  OrderFeeProfileScopeModel,
  OrderImportColumnModel,
  OrderImportResultModel,
  OrderImportScopeInput,
  OrderPlanModel,
  PlanOrderImportInput,
} from './order-intake.models';
import type { OrderType } from './order-status';

@Resolver()
@UseGuards(GqlAuthGuard, PermissionsGuard)
export class OrderIntakeResolver {
  constructor(
    private readonly creates: OrderCreateService,
    private readonly imports: OrderImportService,
    private readonly orders: OrdersService,
    private readonly inHouse: InHouseMerchantsService,
  ) {}

  /**
   * The merchant Cold Orders pre-selects: the FIRST in-house account. Its own
   * query under `orders.create` because the two existing sources are gated on
   * `settings.manage` / `orders.viewAll`, which a cold-sale agent doesn't hold —
   * the form silently arrived with an empty merchant. Cache: both reads are
   * cache-first (settings.inHouse + admin marketer list); no new key.
   */
  @Query(() => OrderMarketerOptionModel, { nullable: true })
  @Permissions('orders.create')
  async coldOrderMerchant(): Promise<OrderMarketerOptionModel | null> {
    const first = (await this.inHouse.ids())[0];
    if (first === undefined) return null;
    const id = String(first);
    const hit = (await this.orders.marketerOptions(id, 5, false)).find(
      (m) => m.id === id,
    );
    return hit ?? { id, label: `#${id}` };
  }

  /* ══════════════════════════════════════════════════════════════════════
   * PICKERS
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * Fee profiles for a (country, type) pair.
   *
   * Deliberately NOT the existing `profileFees` query, which is gated on
   * `profile-fees.view` — an administrative grant for the people who WRITE
   * price lists. An agent creating a call-center order has to be able to pick
   * one without also being able to read every contract in the platform, so this
   * returns the four fields the picker renders and nothing else. No `details`
   * JSON, no fee amounts.
   */
  @Query(() => [OrderFeeProfileOptionModel], {
    description:
      'Fee profiles that may be attached to a new order of this type in this country. Empty for drop_shipping, which takes none. Reference tier, cached 30d.',
  })
  @Permissions('orders.create')
  orderFeeProfiles(
    @Args('type', { type: () => OrderTypeGql }) type: OrderTypeGql,
    @Args('countryId', { type: () => Int }) countryId: number,
  ): Promise<OrderFeeProfileOptionModel[]> {
    return this.creates.feeProfiles(type as OrderType, countryId);
  }

  /**
   * The fee profile Cold Orders pre-selects, named by env (read server-side so
   * the browser never needs the variable): COLD_FEE_PROFILE_ID, or the
   * NEXT_PUBLIC_-prefixed spelling. Null when unset or the id doesn't exist.
   */
  @Query(() => OrderFeeProfileScopeModel, { nullable: true })
  @Permissions('orders.create')
  coldOrderFeeProfile(): Promise<OrderFeeProfileScopeModel | null> {
    const raw = (
      process.env.COLD_FEE_PROFILE_ID ??
      process.env.NEXT_PUBLIC_COLD_FEE_PROFILE_ID ??
      ''
    ).trim();
    const id = Number(raw);
    if (!Number.isInteger(id) || id <= 0) return Promise.resolve(null);
    return this.creates.feeProfileScope(id).then((s) =>
      s
        ? { ...s, coldName: (process.env.COLD_FEE_PROFILE_NAME ?? '').trim() || 'Cold Sales' }
        : null,
    );
  }

  /** Country + operation of one fee profile (for the Cold Orders preset). */
  @Query(() => OrderFeeProfileScopeModel, { nullable: true })
  @Permissions('orders.create')
  orderFeeProfileScope(
    @Args('id', { type: () => Int }) id: number,
  ): Promise<OrderFeeProfileScopeModel | null> {
    return this.creates.feeProfileScope(id);
  }

  /**
   * The import template's columns, published so the wizard's auto-mapper and
   * its legend read the SAME list the validator does.
   *
   * A second copy of this list in the frontend is how a template stops matching
   * the parser it was made for — and the operator finds out two thousand rows
   * later.
   */
  @Query(() => [OrderImportColumnModel], {
    description:
      'The import sheet’s columns, their aliases (for auto-mapping the operator’s own headers) and their hints. Static.',
  })
  @Permissions('orders.import')
  orderImportColumns(): OrderImportColumnModel[] {
    return SHEET_FIELDS.map((f) => ({
      key: f.key,
      label: f.label,
      required: f.required,
      hint: f.hint,
      aliases: [...f.aliases],
    }));
  }

  /* ══════════════════════════════════════════════════════════════════════
   * SINGLE ORDER
   * ══════════════════════════════════════════════════════════════════════ */

  @Mutation(() => CreatedOrderModel, {
    description:
      'Create one order from the form. It is born with NO product lines and moves NO stock — the agent adds lines on the view page, where the pricing and scope rules already live.',
  })
  @Permissions('orders.create')
  createOrder(
    @Args('input') input: CreateOrderInputGql,
    @CurrentUser() me: AuthContextUser,
  ): Promise<CreatedOrderModel> {
    return this.creates.create(
      {
        type: input.type as OrderType,
        merchantId: BigInt(input.merchantId),
        countryId: input.countryId,
        feeProfileId: input.feeProfileId ?? null,
        dropProfileId: input.dropProfileId ?? null,
        clientName: input.clientName,
        phoneCode: input.phoneCode,
        phone: input.phone,
        cityId: input.cityId ? BigInt(input.cityId) : null,
        areaId: input.areaId ? BigInt(input.areaId) : null,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
        address: input.address ?? null,
        nationalAddress: input.nationalAddress ?? null,
      },
      me.id,
    );
  }

  /* ══════════════════════════════════════════════════════════════════════
   * BULK IMPORT
   * ══════════════════════════════════════════════════════════════════════ */

  /**
   * PHASE 1. Normalise every phone in the file and say which order each row
   * belongs to — so the client can chunk on group boundaries and never split
   * one order across two requests.
   *
   * It also validates the whole type / merchant / country / fee-profile
   * combination before a single row of customer data is uploaded. Discovering
   * at row 1,900 that the fee profile was for the wrong country is not a thing
   * to discover at row 1,900.
   */
  @Mutation(() => OrderPlanModel, {
    description:
      'Phase 1 of a bulk import: group the sheet’s rows into orders (server-side phone normalisation) and validate the scope. Writes nothing.',
  })
  @Permissions('orders.import')
  planOrderImport(
    @Args('input') input: PlanOrderImportInput,
  ): Promise<OrderPlanModel> {
    return this.imports.plan(
      OrderIntakeResolver.scope(input.scope),
      input.rows.map((r) => ({
        row: r.row,
        mobile: r.mobile,
        reference: r.reference ?? null,
      })),
    );
  }

  /**
   * PHASE 2. Validate and write one chunk of whole groups.
   *
   * ▲ PARTIAL SUCCESS IS THE CONTRACT. Each chunk is its own transaction: if
   *   chunk 3 fails, chunks 1–2 are imported and the client reports exactly
   *   that. An importer that rolls back 1,500 good orders because row 1,847 had
   *   a typo is an importer nobody can use.
   */
  @Mutation(() => OrderImportResultModel, {
    description:
      'Phase 2: import one chunk of grouped rows. Eight statements regardless of chunk size. Each chunk is its own transaction — partial success is intended.',
  })
  @Permissions('orders.import')
  importOrders(
    @Args('input') input: ImportOrdersInput,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderImportResultModel> {
    return this.imports.importChunk(
      OrderIntakeResolver.scope(input.scope),
      input.groups.map((g) => ({
        key: g.key,
        rows: g.rows.map((r) => ({
          row: r.row,
          product: r.product,
          name: r.name,
          mobile: r.mobile,
          address: r.address,
          quantity: r.quantity,
          codAmount: r.codAmount,
          reference: r.reference ?? null,
          city: r.city ?? null,
          area: r.area ?? null,
          note: r.note ?? null,
          lat: r.lat ?? null,
          lng: r.lng ?? null,
          nationalAddress: r.nationalAddress ?? null,
        })),
      })),
      input.seenPhones ?? [],
      me.id,
    );
  }

  private static scope(s: OrderImportScopeInput): ImportScope {
    return {
      type: s.type as OrderType,
      merchantId: BigInt(s.merchantId),
      countryId: s.countryId,
      feeProfileId: s.feeProfileId ?? null,
      dropProfileId: s.dropProfileId ?? null,
    };
  }
}
