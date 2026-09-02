import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { AppException } from '../common/errors/app.exception';
import { SellRulesService } from '../pricing/sell-rules.service';

/**
 * Admin writes.
 *
 * THE RULE THIS FILE EXISTS TO ENFORCE (doctrine §5.1): every mutation ends by
 * invalidating what it changed, in the same flow as the write. The failure mode
 * it prevents is the one that is invisible in development and obvious in
 * production — an admin edits a country's fee, the write succeeds, and the
 * public product page keeps serving the old number from a cached document until
 * the TTL happens to expire. "It saved but the site didn't change" is not a
 * caching bug people find quickly; it is one they stop trusting the admin over.
 *
 * So: no write method here returns without either bumping the catalog version
 * or invalidating the specific permission keys it affected. Reviewers should
 * treat a missing `bump*` at the end of a method as a defect, not a style note.
 */
@Injectable()
export class AdminMutationsService {
  private readonly logger = new Logger(AdminMutationsService.name);

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
    private readonly storefront: StorefrontPublisherService,
    private readonly sellRules: SellRulesService,
  ) {}

  /**
   * Everything the public catalog caches lives under one version namespace, so
   * one bump orphans every stale document at once — no wildcard key scan, which
   * on a production Redis is the command that stalls every other client.
   *
   * Counts are versioned separately: a country edit must not throw away every
   * cached list total in the product.
   */
  private async invalidateCatalog(): Promise<void> {
    await this.cache.bumpVersion('catalog');
    await this.cache.bumpVersion('admincount');
    // Tier two. Bumping our own version makes the API correct instantly; the
    // storefront caches the API's answers as well, so it has to be told
    // separately or it keeps serving the pre-edit page until its own window
    // elapses. Fire-and-forget — see StorefrontPublisherService.
    this.storefront.publish(['catalog']);
  }

  // ── Countries ──────────────────────────────────────────────────────────────

  /**
   * Currency, symbol and exchange rate — the Exchange Rates screen's own
   * write, and nothing else's. Split out of what used to be one combined
   * "update country" mutation because the owner's instruction was explicit:
   * currency/exchange gets its own short form, separate from fees and from
   * identity (`saveCountry`).
   */
  async updateCountryCurrency(input: {
    id: number;
    currencyCode: string;
    currencySymbol?: string;
    exchangeRate: string;
  }): Promise<void> {
    const rate = new Prisma.Decimal(input.exchangeRate);
    // A zero or negative rate makes every converted price either infinite or
    // negative. Rejected here rather than rendered as "—" forever.
    if (rate.lessThanOrEqualTo(0)) {
      throw AppException.validation('Exchange rate must be greater than zero.');
    }

    const found = await this.db.country.findUnique({
      where: { id: input.id },
      select: { id: true },
    });
    if (!found) throw AppException.notFound('Country not found.');

    await this.db.country.update({
      where: { id: input.id },
      data: {
        currencyCode: input.currencyCode.toUpperCase(),
        currencySymbol: input.currencySymbol ?? null,
        exchangeRate: rate,
      },
    });

    await this.invalidateCatalog();
  }

  /**
   * Delivery + call-centre fee — the Shipping Lanes screen's own write.
   *
   * Fees live in a separate table (`country_fees`) with its own history row,
   * written in the SAME transaction: a fee change whose history row failed to
   * write would leave an edit nobody can account for later.
   */
  async updateCountryFees(input: {
    id: number;
    deliveryFee?: string;
    rtoFee?: string;
    callcenterFee?: string;
    /**
     * The three 035 amounts. Empty string means CLEAR — "this country is not
     * configured" is a real, storable state and the one every unconfigured
     * country starts in; `undefined` means the caller did not touch the field.
     */
    sellMerchantProfit?: string;
    sellSystemFee?: string;
    sellAutoUplift?: string;
    actorId: bigint;
  }): Promise<void> {
    const { id, actorId } = input;
    if (
      input.deliveryFee === undefined &&
      input.rtoFee === undefined &&
      input.callcenterFee === undefined &&
      input.sellMerchantProfit === undefined &&
      input.sellSystemFee === undefined &&
      input.sellAutoUplift === undefined
    ) {
      return;
    }

    await this.db.$transaction(async (tx) => {
      const current = await tx.country.findUnique({
        where: { id },
        select: { id: true, fees: true },
      });
      if (!current) throw AppException.notFound('Country not found.');

      const delivery = new Prisma.Decimal(
        input.deliveryFee ?? current.fees?.deliveryFee?.toFixed(2) ?? '0.00',
      );
      const rto = new Prisma.Decimal(
        input.rtoFee ?? current.fees?.rtoFee?.toFixed(2) ?? '0.00',
      );
      const callcenter = new Prisma.Decimal(
        input.callcenterFee ?? current.fees?.callcenterFee?.toFixed(2) ?? '0.00',
      );
      if (delivery.isNegative() || rto.isNegative() || callcenter.isNegative()) {
        throw AppException.validation('Fees cannot be negative.');
      }

      // ── The three sell amounts (035) ────────────────────────────────────
      //
      // NULLABLE ALL THE WAY THROUGH, and that is the feature. `?? '0.00'` here
      // — the shape every fee above uses — would turn "nobody has configured
      // this country" into "the floor is cost and the uplift is nothing", which
      // prices every up-sell at cost with no error anywhere. See
      // SellRulesService.
      const sellAmount = (
        raw: string | undefined,
        currentValue: Prisma.Decimal | null | undefined,
        label: string,
      ): Prisma.Decimal | null => {
        if (raw === undefined) return currentValue ?? null;
        if (raw.trim() === '') return null;
        let d: Prisma.Decimal;
        try {
          d = new Prisma.Decimal(raw.trim());
        } catch {
          throw AppException.validation(`${label} is not a number.`);
        }
        if (!d.isFinite() || d.isNegative()) {
          throw AppException.validation(`${label} cannot be negative.`);
        }
        return d.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      };

      const merchantProfit = sellAmount(
        input.sellMerchantProfit,
        current.fees?.sellMerchantProfit,
        'Merchant profit',
      );
      const systemFee = sellAmount(
        input.sellSystemFee,
        current.fees?.sellSystemFee,
        'System fee',
      );
      const autoUplift = sellAmount(
        input.sellAutoUplift,
        current.fees?.sellAutoUplift,
        'Auto up-sell amount',
      );

      // An auto-fill under its own floor would hand every agent a pre-filled
      // number the save then refuses. Caught here as a sentence rather than
      // left as a CHECK — the two amounts answer different questions and a
      // constraint coupling them would block a legitimate mid-edit state.
      if (merchantProfit !== null && systemFee !== null && autoUplift !== null) {
        const floor = merchantProfit.add(systemFee);
        if (autoUplift.lessThan(floor)) {
          throw AppException.validation(
            `The auto up-sell amount (${autoUplift.toFixed(2)}) cannot be below the minimum (${floor.toFixed(2)}).`,
          );
        }
      }

      const minBp = current.fees?.markupMinBp ?? 22000;
      const maxBp = current.fees?.markupMaxBp ?? 27000;

      await tx.countryFee.upsert({
        where: { countryId: id },
        create: {
          countryId: id,
          deliveryFee: delivery,
          rtoFee: rto,
          callcenterFee: callcenter,
          sellMerchantProfit: merchantProfit,
          sellSystemFee: systemFee,
          sellAutoUplift: autoUplift,
          markupMinBp: minBp,
          markupMaxBp: maxBp,
        },
        update: {
          deliveryFee: delivery,
          rtoFee: rto,
          callcenterFee: callcenter,
          sellMerchantProfit: merchantProfit,
          sellSystemFee: systemFee,
          sellAutoUplift: autoUplift,
        },
      });

      // Fee history is written INSIDE the transaction. An audit row that can
      // be missing when the change succeeded is not an audit trail.
      await tx.countryFeeHistory.create({
        data: {
          countryId: id,
          deliveryFee: delivery,
          rtoFee: rto,
          callcenterFee: callcenter,
          sellMerchantProfit: merchantProfit,
          sellSystemFee: systemFee,
          sellAutoUplift: autoUplift,
          markupMinBp: minBp,
          markupMaxBp: maxBp,
          changedBy: actorId,
        },
      });
    });

    await this.invalidateCatalog();
    // ▲ A THIRD CACHE. `invalidateCatalog` moves the storefront's and the
    // catalog's; these three columns are also the input to every up-sell floor
    // and auto-fill, held in its own document. Missing this is a country whose
    // new amounts do not reach the order page for up to thirty days.
    await this.sellRules.invalidate();
  }

  // ── Shipping lanes ─────────────────────────────────────────────────────────

  async upsertLane(input: {
    id?: number;
    fromCountryId: number;
    toCountryId: number;
    dispatchMinDays: number;
    dispatchMaxDays: number;
    deliveryMinDays: number;
    deliveryMaxDays: number;
    active: boolean;
  }): Promise<number> {
    // Mirrors the DB CHECK constraints so the user gets a sentence instead of a
    // driver error. The CHECKs remain the authority — this is the friendly
    // half, not the enforcing half (§7).
    if (input.dispatchMaxDays < input.dispatchMinDays) {
      throw AppException.validation('Dispatch max cannot be less than min.');
    }
    if (input.deliveryMaxDays < input.deliveryMinDays) {
      throw AppException.validation('Delivery max cannot be less than min.');
    }

    const data = {
      dispatchMinDays: input.dispatchMinDays,
      dispatchMaxDays: input.dispatchMaxDays,
      deliveryMinDays: input.deliveryMinDays,
      deliveryMaxDays: input.deliveryMaxDays,
      active: input.active,
    };

    // Keyed on the ROUTE, not the id: the route is the natural key
    // (uq_lane_route), so re-adding an existing route updates it instead of
    // failing on a duplicate the admin cannot see.
    const lane = await this.db.shippingLane.upsert({
      where: {
        fromCountryId_toCountryId: {
          fromCountryId: input.fromCountryId,
          toCountryId: input.toCountryId,
        },
      },
      create: {
        fromCountryId: input.fromCountryId,
        toCountryId: input.toCountryId,
        ...data,
      },
      update: data,
      select: { id: true },
    });

    await this.invalidateCatalog();
    return lane.id;
  }

  /**
   * Deleting a lane is refused by `fk_sku_lane` (ON DELETE RESTRICT) while SKUs
   * are pinned to it. The count is checked first only so the user gets "12 SKUs
   * still use this lane" instead of a foreign-key violation — the FK is still
   * what guarantees it.
   */
  async deleteLane(id: number): Promise<void> {
    // Live SKUs only. An archived SKU is not a reason to refuse deleting a
    // lane — it is already out of service, and counting it would make lanes
    // undeletable forever after any product archive.
    const used = await this.db.productSku.count({
      where: { shippingLaneId: id, deletedAt: null },
    });
    if (used > 0) {
      throw AppException.validation(
        `This lane is still used by ${used} SKU${used === 1 ? '' : 's'}. Deactivate it instead.`,
      );
    }
    await this.db.shippingLane.delete({ where: { id } });
    await this.invalidateCatalog();
  }

  // ── Access control ─────────────────────────────────────────────────────────

  async deleteRole(id: bigint): Promise<void> {
    const role = await this.prisma.role.findUnique({
      where: { id },
      select: { isSystem: true, _count: { select: { members: true } } },
    });
    if (!role) throw AppException.notFound('Role not found.');
    if (role.isSystem) {
      throw AppException.validation('System roles cannot be deleted.');
    }
    if (role._count.members > 0) {
      throw AppException.validation(
        `${role._count.members} user${role._count.members === 1 ? ' still holds' : 's still hold'} this role. Reassign them first.`,
      );
    }

    await this.prisma.role.delete({ where: { id } });
    // A role change can alter ANY user's effective permissions, so this is the
    // versioned bump rather than a per-user delete — there is no bounded list
    // of affected users to iterate.
    await this.authz.invalidateAllPerms();
  }

  async deletePermission(id: bigint): Promise<void> {
    const perm = await this.prisma.permission.findUnique({
      where: { id },
      select: {
        key: true,
        _count: { select: { roles: true, users: true } },
      },
    });
    if (!perm) throw AppException.notFound('Permission not found.');
    const refs = perm._count.roles + perm._count.users;
    if (refs > 0) {
      throw AppException.validation(
        `"${perm.key}" is still referenced by ${refs} role/user assignment${refs === 1 ? '' : 's'}.`,
      );
    }
    await this.prisma.permission.delete({ where: { id } });
    await this.authz.invalidateAllPerms();
  }

  /**
   * Set a user's roles as a SET, not one at a time.
   *
   * Two invariants hold together or not at all: the membership list matches
   * exactly what was submitted, and `users.role_id` (the primary-role pointer
   * carried in the JWT) still names one of them. Doing this as separate
   * add/remove calls leaves a window where a user has no primary role, or one
   * that is no longer in their set — and the token minted in that window is
   * wrong for as long as it lives.
   */
  async setUserRoles(input: {
    userId: bigint;
    roleIds: bigint[];
    primaryRoleId?: bigint;
    actorId: bigint;
  }): Promise<void> {
    const { userId, roleIds, actorId } = input;
    const unique = [...new Set(roleIds.map((r) => r.toString()))].map((r) => BigInt(r));

    const primary = input.primaryRoleId ?? unique[0];
    if (primary !== undefined && !unique.some((r) => r === primary)) {
      throw AppException.validation(
        'The primary role must be one of the assigned roles.',
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const found = await tx.role.count({ where: { id: { in: unique } } });
      if (found !== unique.length) {
        throw AppException.validation('One or more roles no longer exist.');
      }

      await tx.userRole.deleteMany({ where: { userId } });
      if (unique.length > 0) {
        await tx.userRole.createMany({
          data: unique.map((roleId) => ({ userId, roleId, assignedBy: actorId })),
        });
      }
      await tx.user.update({
        where: { id: userId },
        data: { roleId: primary ?? null },
      });
    });

    await this.authz.invalidateUserPerms(userId);
  }
}
