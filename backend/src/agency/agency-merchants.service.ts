import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import { timezoneForCountry } from '../common/datetime/country-timezone';
import { searchWhere } from '../common/search-query';
import { absoluteMediaUrl } from '../common/public-urls';
import { AdminReadCacheService } from '../admin/admin.read-cache.service';
import { AdminCrudService } from '../admin/admin.crud.service';
import { orderBy, paginate, resolveDateWindow } from '../admin/admin.util';
import type { AdminAgentPageModel, AdminAgentRowModel } from '../admin/admin.agents.dto';
import { AGENCY_MAX_MEMBERS, MerchantScopeService } from '../scope/merchant-scope.service';
import type {
  AgencyMerchantsArgs,
  CreateAgencyMerchantInput,
  UpdateAgencyMerchantInput,
} from './agency-merchants.dto';

const DEFAULT_COUNTRY = 'EG';

const ROW_SELECT = {
  id: true,
  username: true,
  firstName: true,
  lastName: true,
  email: true,
  phone: true,
  avatar: true,
  countryCode: true,
  status: true,
  active: true,
  createdAt: true,
  updatedAt: true,
  roleId: true,
  roles: { select: { roleId: true, role: { select: { key: true, name: true } } } },
} satisfies Prisma.UserSelect;

type Row = Prisma.UserGetPayload<{ select: typeof ROW_SELECT }>;

/**
 * The agency `/merchants` page (127) — a copy of `/agents` scoped to
 * `users.agency_id = me`, WITHOUT set-password and WITHOUT email change (R1).
 *
 * THREAT MODEL: an attacker holds an agency token. Every by-id read/write goes
 * through `assertTarget` (`agency_id = me AND role = merchant AND live`); a miss
 * answers the same "does not exist" as a malformed id. No input carries a role,
 * status, agency or permission; new accounts are always plain merchants of THIS
 * agency, decided here.
 *
 * CACHE POLICY (§5.1): `admin:v{admincount}:read:agency.merchants.list|one`
 * via AdminReadCacheService (24h, freshness = `bumpVersion('admincount')` which
 * every write calls). The AGENCY ID IS IN THE KEY (inside `where`/args) so one
 * agency can never be served another's page. `isSelf` is computed per request.
 */
@Injectable()
export class AgencyMerchantsService {
  private static readonly SORTS: Record<
    string,
    (dir: 'asc' | 'desc') => Prisma.UserOrderByWithRelationInput
  > = {
    createdAt: (dir) => ({ createdAt: dir }),
    id: (dir) => ({ id: dir }),
    name: (dir) => ({ firstName: dir }),
    email: (dir) => ({ email: dir }),
    status: (dir) => ({ status: dir }),
  };

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly reads: AdminReadCacheService,
    private readonly crud: AdminCrudService,
    private readonly activity: ActivityService,
    private readonly scope: MerchantScopeService,
  ) {}

  /** Members only: this agency, plain merchant role, live. */
  private memberWhere(agencyId: bigint): Prisma.UserWhereInput {
    return {
      agencyId,
      deletedAt: null,
      roles: { some: { role: { key: 'merchant' } } },
    };
  }

  async list(args: AgencyMerchantsArgs, agencyId: bigint): Promise<AdminAgentPageModel> {
    const where = this.buildWhere(args, agencyId);
    return this.reads.read(
      'agency.merchants.list',
      { agencyId: String(agencyId), where, sort: args.sort, dir: args.dir, page: args.page, perPage: args.perPage },
      [],
      async () => {
        const total = await this.prisma.user.count({ where });
        const { skip, take, info } = paginate(args, total);
        const rows = await this.prisma.user.findMany({
          where,
          orderBy: orderBy(AgencyMerchantsService.SORTS, args.sort, args.dir, 'createdAt'),
          skip,
          take,
          select: ROW_SELECT,
        });
        return { rows: rows.map((u) => this.toRow(u)), pageInfo: info };
      },
    );
  }

  async one(id: bigint, agencyId: bigint): Promise<AdminAgentRowModel> {
    return this.reads.read(
      'agency.merchants.one',
      { agencyId: String(agencyId), id: String(id) },
      [],
      async () => {
        const u = await this.prisma.user.findFirst({
          where: { id, ...this.memberWhere(agencyId) },
          select: ROW_SELECT,
        });
        if (!u) throw AppException.notFound('That account does not exist.');
        return this.toRow(u);
      },
    );
  }

  async create(input: CreateAgencyMerchantInput, agencyId: bigint): Promise<string> {
    const email = input.email.trim().toLowerCase();
    const clash = await this.prisma.user.findFirst({ where: { email }, select: { id: true } });
    if (clash) throw AppException.conflict(`${email} is already registered.`);

    const role = await this.prisma.role.findUnique({ where: { key: 'merchant' }, select: { id: true } });
    if (!role) throw new Error('Role "merchant" is missing — run the role seed.');

    const username = input.username?.trim()
      ? this.crud.normalizeUsername(input.username)
      : await this.crud.deriveUsername(email);
    const countryCode = input.countryCode ?? DEFAULT_COUNTRY;
    const argon2 = await import('argon2');
    const password = await argon2.hash(input.password);

    let userId: bigint;
    try {
      userId = await this.crud.withUniqueHandle(username, () =>
        this.prisma.$transaction(async (tx) => {
          // Lock the agency row: two concurrent creates cannot both pass the cap.
          let lock = await tx.$queryRaw<{ active: number }[]>`SELECT active FROM agencies WHERE user_id = ${agencyId} FOR UPDATE`;
          if (lock.length === 0) {
            // Holds the agency role but was never given its row (role assigned
            // by hand): the role is the intent, so complete the setup.
            const holds = await tx.userRole.count({ where: { userId: agencyId, role: { key: 'agency' } } });
            if (holds > 0) {
              await tx.agency.create({ data: { userId: agencyId, active: true, createdBy: agencyId } });
              lock = await tx.$queryRaw<{ active: number }[]>`SELECT active FROM agencies WHERE user_id = ${agencyId} FOR UPDATE`;
            }
          }
          if (lock.length === 0 || !lock[0].active) {
            throw AppException.forbidden('Your agency is not active.');
          }
          const count = await tx.user.count({ where: { agencyId, deletedAt: null } });
          if (count >= AGENCY_MAX_MEMBERS) {
            throw AppException.validation(
              `An agency can have at most ${AGENCY_MAX_MEMBERS} merchants.`,
            );
          }
          const u = await tx.user.create({
            data: {
              firstName: input.firstName,
              lastName: input.lastName,
              username,
              email,
              phone: input.phone ?? null,
              countryCode,
              password,
              status: 'active',
              emailVerifiedAt: new Date(),
              roleId: role.id,
              timezone: timezoneForCountry(countryCode),
              agencyId,
              // Same as link registration: an agency that also has commission
              // rates earns them on its merchants' delivered orders.
              referredBy: agencyId,
            },
            select: { id: true },
          });
          await tx.userRole.create({ data: { userId: u.id, roleId: role.id } });
          return u.id;
        }),
      );
    } catch (e) {
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002' &&
        String(e.meta?.target ?? '').includes('email')
      ) {
        throw AppException.conflict(`${email} is already registered.`);
      }
      throw e;
    }

    await this.afterWrite(userId);
    await this.activity.recordCritical({
      action: 'user.created',
      entityType: 'user',
      entityId: String(userId),
      entityLabel: email,
      summary: `Agency #${agencyId} created merchant ${email}`,
      actorId: agencyId,
      diff: { role: [null, 'merchant'], agency: [null, String(agencyId)] },
    });
    return String(userId);
  }

  /** Information only. Never email, role, status, agency or password. */
  async update(input: UpdateAgencyMerchantInput, agencyId: bigint): Promise<string> {
    const target = await this.assertTarget(input.id, agencyId);
    const username = input.username?.trim()
      ? this.crud.normalizeUsername(input.username)
      : target.username;
    const data = {
      firstName: input.firstName,
      lastName: input.lastName,
      username,
      phone: input.phone ?? null,
      countryCode: input.countryCode ?? target.countryCode,
    };
    await this.crud.withUniqueHandle(username, () =>
      this.prisma.user.update({ where: { id: target.id }, data, select: { id: true } }),
    );
    await this.afterWrite(target.id, true);
    this.activity.record({
      action: 'user.updated',
      entityType: 'user',
      entityId: String(target.id),
      entityLabel: target.email,
      summary: `Agency #${agencyId} updated merchant ${target.email}`,
      actorId: agencyId,
      diff: {
        firstName: [target.firstName, data.firstName],
        lastName: [target.lastName, data.lastName],
        username: [target.username, data.username],
        phone: [target.phone, data.phone],
        countryCode: [target.countryCode, data.countryCode],
      },
    });
    return String(target.id);
  }

  async setActive(id: string, active: boolean, agencyId: bigint): Promise<boolean> {
    const target = await this.assertTarget(id, agencyId);
    // Refuses self, revokes sessions, writes the guard flag.
    const ok = await this.crud.setUserActive(String(target.id), active, agencyId);
    await this.afterWrite(target.id, true);
    return ok;
  }

  // ── internals ──────────────────────────────────────────────────────────────

  private async assertTarget(rawId: string, agencyId: bigint) {
    const gone = AppException.notFound('That account does not exist.');
    if (!/^[1-9]\d{0,17}$/.test(rawId)) throw gone;
    const target = await this.prisma.user.findFirst({
      where: { id: BigInt(rawId), ...this.memberWhere(agencyId) },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        username: true,
        email: true,
        phone: true,
        countryCode: true,
      },
    });
    if (!target) throw gone;
    return target;
  }

  private async afterWrite(userId: bigint, snapshots = false): Promise<void> {
    if (snapshots) {
      const v = await this.cache.version('authz');
      await this.cache.del(
        `auth:v${v}:me:u${userId}`,
        `auth:v${v}:profile:u${userId}`,
        `user:label:${userId}`,
        `user:uname:${userId}`,
      );
    }
    await this.cache.bumpVersion('admincount');
    await this.scope.bump(); // member list (create / archive changes the scope)
  }

  private buildWhere(args: AgencyMerchantsArgs, agencyId: bigint): Prisma.UserWhereInput {
    const where: Prisma.UserWhereInput = { ...this.memberWhere(agencyId) };
    const w = resolveDateWindow(args.datePreset, args.dateFrom, args.dateTo);
    if (w.gte || w.lt) {
      where.createdAt = { ...(w.gte && { gte: w.gte }), ...(w.lt && { lt: w.lt }) };
    }
    const found = searchWhere<Prisma.UserWhereInput>(
      args.search,
      (q) => [
        { username: { contains: q } },
        { firstName: { contains: q } },
        { lastName: { contains: q } },
        { email: { contains: q } },
        { phone: { contains: q } },
      ],
      (id) => ({ id }),
    );
    if (found) where.AND = 'AND' in found ? (found.AND as Prisma.UserWhereInput[]) : [found];
    if (args.active !== undefined) where.active = args.active;
    return where;
  }

  private toRow(u: Row): AdminAgentRowModel {
    const primary = u.roles.find((r) => r.roleId === u.roleId) ?? u.roles[0];
    return {
      id: String(u.id),
      username: u.username,
      firstName: u.firstName,
      lastName: u.lastName,
      email: u.email,
      phone: u.phone ?? undefined,
      avatar: absoluteMediaUrl(u.avatar) ?? undefined,
      countryCode: u.countryCode ?? undefined,
      accountRoleKey: primary?.role.key,
      accountRoleName: primary?.role.name,
      status: u.status,
      active: u.active,
      createdAt: u.createdAt.toISOString(),
      updatedAt: u.updatedAt.toISOString(),
      isSelf: false,
    };
  }
}
