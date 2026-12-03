import { Injectable, Logger } from '@nestjs/common';
import { AppException } from '../common/errors/app.exception';
import { CacheService } from '../cache/cache.service';
import { PrismaService } from '../prisma/prisma.service';
import { AuthzService } from '../authz/authz.service';
import {
  AgencyScopeArg,
  cacheToken,
  decideKind,
  MerchantScope,
  ScopeKeys,
} from './merchant-scope';
import type { AuthContextUser } from '../auth/auth.types';

/** Spec 3.2: scope is applied as `IN (…)`; unbounded is not acceptable. */
export const AGENCY_MAX_MEMBERS = 2000;

interface AgencyMembers {
  active: boolean;
  ids: string[]; // bigint as string for JSON; includes the agency itself
}

@Injectable()
export class MerchantScopeService {
  private readonly log = new Logger(MerchantScopeService.name);
  static readonly NS = 'agency';
  /** Identity tier (CLAUDE.md §5.1): 24h; freshness comes from bumpVersion. */
  private static readonly TTL_SEC = 86_400;

  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
  ) {}

  /** Namespace version — bump on attach/detach/enable/disable/create/register. */
  version(): Promise<number> {
    return this.cache.version(MerchantScopeService.NS);
  }

  async bump(): Promise<void> {
    await this.cache.bumpVersion(MerchantScopeService.NS);
    // 128 — a merchant's effective margin rules depend on his agency.
    await this.cache.bumpVersion('sellrules-private');
  }

  /**
   * Cached member list for an agency. Key `agency:members:v{ver}:{agencyId}` —
   * one Redis GET per request, never a query. Redis down → getOrLoad falls
   * through to the loader (fail fast to DB, per §5.1).
   */
  async members(agencyId: bigint): Promise<AgencyMembers & { ver: number }> {
    const ver = await this.version();
    const doc = await this.cache.getOrLoad<AgencyMembers>(
      `agency:members:v${ver}:${agencyId}`,
      MerchantScopeService.TTL_SEC,
      () => this.loadMembers(agencyId),
    );
    return { ...doc, ver };
  }

  private async loadMembers(agencyId: bigint): Promise<AgencyMembers> {
    const [row, rows] = await Promise.all([
      this.prisma.agency.findUnique({ where: { userId: agencyId }, select: { active: true } }),
      // Rides idx_users_agency (agency_id, id).
      this.prisma.user.findMany({
        where: { agencyId, deletedAt: null },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: AGENCY_MAX_MEMBERS + 1,
      }),
    ]);
    if (rows.length > AGENCY_MAX_MEMBERS) {
      this.log.error(
        `agency ${agencyId} exceeds AGENCY_MAX_MEMBERS=${AGENCY_MAX_MEMBERS}; scope truncated`,
      );
    }
    const ids = rows.slice(0, AGENCY_MAX_MEMBERS).map((r) => r.id.toString());
    ids.push(agencyId.toString()); // I4: the agency is in its own scope
    return { active: row?.active === true, ids };
  }

  /**
   * The ONE replacement for the five hand-written `scopeFilter`s (reports,
   * insights, operation-performance, stock, agents-performance).
   *   reports.view       → untouched (staff, free merchant filter)
   *   reports.viewAgency → AND-scoped to the agency's set (+ `agencyScope`)
   *   reports.viewOwn    → merchantId forced to the caller
   *   else               → 403
   * A client-supplied `agencyScope` is always discarded first.
   */
  async scopeReportFilter<F extends { merchantId?: string | null; agencyId?: string | null; agencyScope?: AgencyScopeArg }>(
    me: AuthContextUser,
    filter: F,
  ): Promise<F> {
    const clean: F = { ...filter, agencyScope: undefined };
    const perms = await this.authz.getEffectivePermissions(me.id);
    if (perms.has('reports.view')) {
      // STAFF "Agency" filter: that agency's merchants + itself, ANDed with any
      // single-merchant filter in SQL. An unknown/inactive id yields an empty set.
      if (filter.agencyId && /^\d{1,18}$/.test(filter.agencyId)) {
        const m = await this.members(BigInt(filter.agencyId));
        const ids = m.ids.map((i) => BigInt(i));
        return { ...clean, agencyScope: { ids, token: `sf${filter.agencyId}v${m.ver}` } };
      }
      return clean;
    }
    if (perms.has('reports.viewAgency')) {
      const m = await this.members(me.id);
      if (m.active) {
        const sc: MerchantScope = {
          kind: 'agency',
          agencyId: me.id,
          ids: m.ids.map((i) => BigInt(i)),
          ver: m.ver,
        };
        return { ...clean, agencyScope: { ids: sc.ids, token: cacheToken(sc) } };
      }
    }
    if (perms.has('reports.viewOwn')) return { ...clean, merchantId: String(me.id) };
    throw AppException.forbidden();
  }

  /** Members + the agency itself, for the staff Agency filter. */
  async idsOfAgency(agencyId: bigint): Promise<{ ids: bigint[]; token: string }> {
    const m = await this.members(agencyId);
    return { ids: m.ids.map((i) => BigInt(i)), token: `sf${agencyId}v${m.ver}` };
  }

  /**
   * Resolve the caller's scope: `all` key → staff; `agency` key AND an active
   * agencies row → agency; `self` key → self; else forbidden.
   */
  async resolve(
    userId: bigint,
    keys: ScopeKeys,
    perms?: ReadonlySet<string>,
  ): Promise<MerchantScope> {
    const held = perms ?? (await this.authz.getEffectivePermissions(userId));
    if (decideKind(held, keys, false) === 'all') return { kind: 'all' };

    if (held.has(keys.agency)) {
      const m = await this.members(userId);
      if (decideKind(held, keys, m.active) === 'agency') {
        return { kind: 'agency', agencyId: userId, ids: m.ids.map((i) => BigInt(i)), ver: m.ver };
      }
    }
    if (decideKind(held, keys, false) === 'self') return { kind: 'self', id: userId };
    throw AppException.forbidden();
  }
}
