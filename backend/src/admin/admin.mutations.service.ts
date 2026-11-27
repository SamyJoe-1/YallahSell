import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { StorefrontPublisherService } from '../cache-admin/storefront-publisher.service';
import { SellRulesService } from '../pricing/sell-rules.service';
import { AppException } from '../common/errors/app.exception';
import { ActivityService } from '../activity/activity.service';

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
    private readonly activity: ActivityService,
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
    await this.cache.bumpVersion('lp');
    // Order product picker filters by category / country config (`ord:picker`).
    await this.cache.bumpVersion('sellcfg');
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
    actorId: bigint;
  }): Promise<void> {
    const rate = new Prisma.Decimal(input.exchangeRate).toDecimalPlaces(6);
    // A zero or negative rate makes every converted price either infinite or
    // negative. Rejected here rather than rendered as "—" forever.
    if (rate.lessThanOrEqualTo(0)) {
      throw AppException.validation('Exchange rate must be greater than zero.');
    }
    const currencyCode = input.currencyCode.toUpperCase();

    // Read + write + history row in ONE transaction: a history row that can be
    // missing when the rate changed is not a history.
    await this.db.$transaction(async (tx) => {
      const found = await tx.country.findUnique({
        where: { id: input.id },
        select: { exchangeRate: true },
      });
      if (!found) throw AppException.notFound('Country not found.');

      const moved = !found.exchangeRate.equals(rate);
      await tx.country.update({
        where: { id: input.id },
        data: {
          currencyCode,
          currencySymbol: input.currencySymbol ?? null,
          exchangeRate: rate,
          // Only a real change moves "Last Update"; re-saving the same rate
          // (e.g. fixing the symbol) must not claim the rate was refreshed.
          ...(moved ? { rateUpdatedAt: new Date() } : {}),
        },
      });
      if (moved) {
        await tx.exchangeRateHistory.create({
          data: {
            countryId: input.id,
            currencyCode,
            oldRate: found.exchangeRate,
            newRate: rate,
            source: 'manual',
            changedBy: input.actorId,
          },
        });
      }
    });

    await this.invalidateCatalog();
  }

  /**
   * The single write path for AUTOMATIC rate changes (the twice-daily job and
   * the "Sync rates" button). Per country: an optimistic conditional update
   * (`WHERE exchange_rate = <what we read>`), so a manual edit or a concurrent
   * sync that landed in between makes this one skip that country instead of
   * overwriting a newer value. The history row is written in the same
   * transaction as the change.
   *
   * Returns only the countries that actually moved.
   */
  async applyRateChanges(
    changes: Array<{ countryId: number; currencyCode: string; newRate: Prisma.Decimal }>,
    source: 'auto' | 'sync',
    provider: string,
    actorId: bigint | null,
  ): Promise<Array<{ countryId: number; oldRate: string; newRate: string }>> {
    const applied: Array<{ countryId: number; oldRate: string; newRate: string }> = [];
    if (changes.length === 0) return applied;

    await this.db.$transaction(async (tx) => {
      for (const c of changes) {
        const cur = await tx.country.findUnique({
          where: { id: c.countryId },
          select: { exchangeRate: true },
        });
        if (!cur || cur.exchangeRate.equals(c.newRate)) continue;
        const res = await tx.country.updateMany({
          where: { id: c.countryId, exchangeRate: cur.exchangeRate },
          data: { exchangeRate: c.newRate, rateUpdatedAt: new Date() },
        });
        if (res.count !== 1) continue;
        await tx.exchangeRateHistory.create({
          data: {
            countryId: c.countryId,
            currencyCode: c.currencyCode,
            oldRate: cur.exchangeRate,
            newRate: c.newRate,
            source,
            provider,
            changedBy: actorId,
          },
        });
        applied.push({
          countryId: c.countryId,
          oldRate: cur.exchangeRate.toFixed(6),
          newRate: c.newRate.toFixed(6),
        });
      }
    });

    if (applied.length > 0) await this.invalidateCatalog();
    return applied;
  }

  /**
   * Delivery + call-center fee — the Shipping Lanes screen's own write.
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
    actorId: bigint;
  }): Promise<void> {
    const { id, actorId } = input;
    if (
      input.deliveryFee === undefined &&
      input.rtoFee === undefined &&
      input.callcenterFee === undefined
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

      const minBp = current.fees?.markupMinBp ?? 22000;
      const maxBp = current.fees?.markupMaxBp ?? 27000;

      await tx.countryFee.upsert({
        where: { countryId: id },
        create: {
          countryId: id,
          deliveryFee: delivery,
          rtoFee: rto,
          callcenterFee: callcenter,
          markupMinBp: minBp,
          markupMaxBp: maxBp,
        },
        update: {
          deliveryFee: delivery,
          rtoFee: rto,
          callcenterFee: callcenter,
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
          markupMinBp: minBp,
          markupMaxBp: maxBp,
          changedBy: actorId,
        },
      });
    });

    await this.invalidateCatalog();
    // `delivery + call-center` is the `operation` half of the PRIMARY base
    // (043), carried in SellRulesService's own fixed-key document — the catalog
    // version bump above does not reach it.
    await this.sellRules.invalidate();
  }

  // ── Services Requests ──────────────────────────────────────────────────────

  /**
   * The only write the "Services Requests" screen makes: move a lead through
   * `new → contacted → closed`, attach an internal follow-up note, or both.
   *
   * `service_requests` is append-only on the PUBLIC side (catalog write path)
   * and nothing renders it on a storefront page, so there is no `catalog`
   * version or storefront publish to do here — only `admincount`, which is what
   * every admin list and count is keyed under.
   */
  async updateServiceRequest(input: {
    id: string;
    status?: string;
    note?: string;
  }): Promise<void> {
    if (input.status === undefined && input.note === undefined) return;

    const id = BigInt(input.id);
    const found = await this.db.serviceRequest.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!found) {
      throw AppException.notFound('That service request no longer exists.');
    }

    await this.db.serviceRequest.update({
      where: { id },
      data: {
        ...(input.status !== undefined && {
          status: input.status as Prisma.ServiceRequestUpdateInput['status'],
        }),
        // Empty string clears the note; `undefined` leaves it untouched.
        ...(input.note !== undefined && { note: input.note.trim() || null }),
      },
    });

    await this.cache.bumpVersion('admincount');
  }

  // ── Traders / Sellers ──────────────────────────────────────────────────────

  /**
   * Create or update a trader.
   *
   * `code` is uppercased and truncated to 3 chars before the write — accepting
   * "xyz" and "XYZ" as different traders is how the SKU prefix picker ends up
   * generating two rows for the same supplier. The DB's `uq_traders_code`
   * unique index is the authority; this normalisation prevents the duplicate
   * from ever reaching it.
   */
  async saveTrader(input: {
    id?: number;
    name: string;
    code: string;
    active: boolean;
  }): Promise<number> {
    const code = input.code.toUpperCase().slice(0, 3);

    let id: number;
    if (input.id) {
      const found = await this.db.trader.findUnique({
        where: { id: input.id },
        select: { id: true },
      });
      if (!found) throw AppException.notFound('That trader does not exist.');

      const row = await this.db.trader.update({
        where: { id: input.id },
        data: { name: input.name.trim(), code, active: input.active },
        select: { id: true },
      });
      id = row.id;
    } else {
      // Duplicate-code check before the insert so the user gets a sentence
      // instead of a driver error naming an index. The UNIQUE constraint is still
      // the authority — this makes it friendly, not replaces it.
      const clash = await this.db.trader.findFirst({
        where: { code },
        select: { id: true },
      });
      if (clash) {
        throw AppException.validation(
          `A trader with code "${code}" already exists.`,
        );
      }
      const row = await this.db.trader.create({
        data: { name: input.name.trim(), code, active: input.active },
        select: { id: true },
      });
      id = row.id;
    }

    await this.invalidateCatalog();
    return id;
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

  async deleteRole(id: bigint, actorId: bigint | null): Promise<void> {
    const role = await this.prisma.role.findUnique({
      where: { id },
      select: { key: true, name: true, isSystem: true, _count: { select: { members: true } } },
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
    // The Roles table / role picker are cached under `admincount` for 24h. The
    // authz bump above only protects PERMISSION checks; without this one the
    // deleted role kept rendering in the list (saveRole already does both).
    await this.cache.bumpVersion('admincount');

    // recordCritical — see ActivityService.recordCritical. Deleting a role is
    // as security-relevant as editing one; the audit trail for "who can see
    // what" must not skip the removal half of that story.
    // `.purged`, not `.deleted` — there is no soft-delete/archive step for a
    // role (see `role._count.members > 0` guard above), this is a hard
    // `DELETE`, and `.purged` is the vocabulary's verb for "irreversible,
    // this row is the only surviving evidence it existed."
    await this.activity.recordCritical({
      action: 'role.purged',
      entityType: 'role',
      entityId: String(id),
      entityLabel: role.name,
      summary: `Deleted role ${role.name} (${role.key})`,
      actorId,
    });
  }

  async deletePermission(id: bigint, actorId: bigint | null): Promise<void> {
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
    // Same as deleteRole: the Permissions table is an `admincount` read.
    await this.cache.bumpVersion('admincount');

    await this.activity.recordCritical({
      action: 'permission.purged',
      entityType: 'permission',
      entityId: String(id),
      entityLabel: perm.key,
      summary: `Deleted permission ${perm.key}`,
      actorId,
    });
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

    // Snapshot for the audit row — keys, not just ids, so the log reads
    // without a join. Taken before the write so a diff of "before vs after"
    // is possible even though the write itself replaces the set wholesale.
    const [target, before] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, username: true } }),
      this.prisma.userRole.findMany({
        where: { userId },
        select: { role: { select: { key: true } } },
      }),
    ]);
    const beforeKeys = before.map((r) => r.role.key);

    await this.prisma.$transaction(async (tx) => {
      const found = await tx.role.count({ where: { id: { in: unique } } });
      if (found !== unique.length) {
        throw AppException.validation('One or more roles no longer exist.');
      }

      // The agency role only works with an `agencies` row — keep them in step.
      const haveNow = (await tx.userRole.findMany({ where: { userId }, select: { roleId: true } })).map((r) => r.roleId);
      const agencyIds = (await tx.role.findMany({ where: { scope: 'agency' }, select: { id: true } })).map((r) => r.id);
      const had = haveNow.some((r) => agencyIds.includes(r));
      const wants = unique.some((r) => agencyIds.includes(r));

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
      if (wants) {
        await tx.agency.upsert({
          where: { userId },
          create: { userId, active: true, createdBy: actorId },
          update: { active: true },
        });
      } else if (had) {
        await tx.agency.updateMany({ where: { userId }, data: { active: false } });
      }
    });

    await this.authz.invalidateUserPerms(userId);

    // recordCritical — see ActivityService.recordCritical. This is the
    // single mutation that decides which permissions a user actually holds;
    // it is the audit row this whole hardening pass exists to guarantee.
    const afterRoles = await this.prisma.role.findMany({
      where: { id: { in: unique } },
      select: { key: true },
    });
    // `user.roles_changed` — existed in the vocabulary unused; see the note
    // on `role.permissions_changed` in admin.crud.service.ts.
    await this.activity.recordCritical({
      action: 'user.roles_changed',
      entityType: 'user',
      entityId: String(userId),
      entityLabel: target?.email ?? target?.username ?? String(userId),
      summary: `Set roles for ${target?.email ?? `user #${userId}`}: [${beforeKeys.join(', ')}] → [${afterRoles.map((r) => r.key).join(', ')}]`,
      actorId,
      diff: { roles: [beforeKeys, afterRoles.map((r) => r.key)] },
    });

    // me() embeds roleKey and permissions with a 24h TTL. A role change must
    // be visible on the next page load, not the next day. The key shares the
    // authz version so we build it the same way AuthService does.
    const v = await this.cache.version('authz');
    await this.cache.del(`auth:v${v}:me:u${userId}`);

    // The Orders "Assign" picker caches the operator directory for 24h under
    // this key (see orders.cache.ts ORDER_AGENTS_KEY). A role change can add or
    // remove someone from that list, so drop it here rather than make a newly
    // promoted agent wait out the TTL before they can be assigned work. Bare
    // literal on purpose — one 12-char string is not worth importing the orders
    // module into admin.
    await this.cache.del('ord:agents:all');
    // Same story for the Users list's account-manager picker (adm:acctmgr:all).
    await this.cache.del('adm:acctmgr:all');
  }
}
