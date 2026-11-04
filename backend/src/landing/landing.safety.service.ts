import { Injectable, Logger } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import { LandingService } from './landing.service';
import {
  LandingGuardService,
  phoneKey,
  type Visitor,
} from './landing.guard.service';
import type {
  AbuseBlockArgs,
  AbuseBlockListModel,
  BlockPhoneInput,
  BlockedPhoneArgs,
  BlockedPhoneListModel,
  ReportStoreInput,
  StoreAbuseReportArgs,
  StoreAbuseReportListModel,
  StoreAbuseStatusGql,
} from './landing.safety.models';

/**
 * 103 — the seller- and staff-facing half of store safety:
 *   • the phone blocklist (`blocked_phones`) that `LandingGuardService` reads;
 *   • public abuse reports (`store_abuse_reports`) and the staff triage list.
 *
 * CACHE POLICY (§5.1): none, on purpose.
 *   blocklist  read inside the order MUTATION (a decision → MySQL only); the
 *              management list is a cold dashboard screen, paged in SQL.
 *   reports    staff triage, read a few times a day, must show a report the
 *              moment it lands.
 *
 * SCOPE: a merchant only ever touches his own list (`ownerFor` returns his own
 * id whatever he sends). The platform-wide list (merchant_id NULL) needs
 * `landing-pages.review` — the same trust as taking a store off the web.
 */
@Injectable()
export class LandingSafetyService {
  private static readonly logger = new Logger(LandingSafetyService.name);
  private static readonly REPORTS_PER_IP_HOUR = 5;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
    private readonly activity: ActivityService,
    private readonly landing: LandingService,
    private readonly guard: LandingGuardService,
  ) {}

  /* ── blocklist ─────────────────────────────────────────────────────────── */

  private async scope(
    actorId: bigint,
    merchantId: string | undefined,
    platform: boolean,
  ): Promise<bigint | null> {
    if (platform) {
      const ok = await this.authz.hasAny(actorId, ['landing-pages.review']);
      if (!ok)
        throw AppException.forbidden(
          'Only reviewers can manage the platform-wide list.',
        );
      return null;
    }
    return this.landing.ownerFor(actorId, merchantId);
  }

  async blockedPhones(
    args: BlockedPhoneArgs,
    actorId: bigint,
  ): Promise<BlockedPhoneListModel> {
    const owner = await this.scope(actorId, args.merchantId, args.platform);
    const digits = (args.search ?? '').replace(/\D/g, '');
    const where: Prisma.BlockedPhoneWhereInput = {
      scopeKey: owner ?? 0n,
      ...(digits ? { phone: { contains: digits } } : {}),
    };
    const total = await this.db.blockedPhone.count({ where });
    const info = pageInfo(total, args.page, args.perPage);
    const rows = await this.db.blockedPhone.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (info.page - 1) * args.perPage,
      take: args.perPage,
    });
    return {
      rows: rows.map((r) => ({
        id: r.id.toString(),
        merchantId: r.merchantId?.toString() ?? null,
        phone: r.phone,
        reason: r.reason,
        createdAt: r.createdAt.toISOString(),
      })),
      pageInfo: { ...info, to: total === 0 ? 0 : info.from + rows.length - 1 },
    };
  }

  async block(input: BlockPhoneInput, actorId: bigint): Promise<boolean> {
    const owner = await this.scope(actorId, input.merchantId, input.platform);
    const phone = phoneKey(input.phoneCode, input.phone);
    if (!phone) throw AppException.validation('Enter a valid phone number.');
    try {
      await this.db.blockedPhone.create({
        data: {
          merchantId: owner,
          phone,
          reason: input.reason?.trim() || null,
          createdBy: actorId,
        },
      });
    } catch (e) {
      // `uq_bp_phone_scope` is the authority — already blocked is success.
      if (
        e instanceof Prisma.PrismaClientKnownRequestError &&
        e.code === 'P2002'
      )
        return true;
      throw e;
    }
    this.activity.record({
      action: 'store.phone.blocked',
      entityType: 'store',
      entityId: owner?.toString() ?? 'platform',
      entityLabel: `${phone.slice(0, 4)}…${phone.slice(-2)}`,
      summary: `Blocked a phone number ${owner ? `for merchant ${owner}` : 'platform-wide'}`,
      actorId,
    });
    return true;
  }

  async unblock(id: string, actorId: bigint): Promise<boolean> {
    let rowId: bigint;
    try {
      rowId = BigInt(id);
    } catch {
      throw AppException.validation('That entry is not valid.');
    }
    const row = await this.db.blockedPhone.findUnique({
      where: { id: rowId },
      select: { merchantId: true },
    });
    if (!row) return true;
    // Re-derive scope from the ROW, never from the request: a merchant can only
    // delete an entry whose owner is himself; platform rows need a reviewer.
    const owner = await this.scope(
      actorId,
      row.merchantId?.toString(),
      row.merchantId === null,
    );
    if (owner !== null && owner !== row.merchantId) {
      throw AppException.forbidden('That entry is not yours.');
    }
    await this.db.blockedPhone.deleteMany({ where: { id: rowId } });
    this.activity.record({
      action: 'store.phone.unblocked',
      entityType: 'store',
      entityId: row.merchantId?.toString() ?? 'platform',
      entityLabel: id,
      summary: 'Removed a blocked phone number',
      actorId,
    });
    return true;
  }

  /* ── 104 — automatic abuse blocks ──────────────────────────────────────── */

  /**
   * ACTIVE blocks only (not lifted, not expired), newest first, paged in SQL
   * on `idx_ab_list`. Merchant: his store's blocks. Staff: a merchant's, or
   * `all` = every block on the platform (incl. platform-wide permanents).
   */
  async abuseBlocks(
    args: AbuseBlockArgs,
    actorId: bigint,
  ): Promise<AbuseBlockListModel> {
    const isStaff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
    const all = isStaff && args.all;
    const owner = all
      ? null
      : await this.landing.ownerFor(actorId, args.merchantId);
    const where: Prisma.AbuseBlockWhereInput = {
      liftedAt: null,
      OR: [{ until: null }, { until: { gt: new Date() } }],
      ...(owner !== null ? { scopeKey: { in: [owner, 0n] } } : {}),
    };
    const total = await this.db.abuseBlock.count({ where });
    const info = pageInfo(total, args.page, args.perPage);
    const rows = await this.db.abuseBlock.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (info.page - 1) * args.perPage,
      take: args.perPage,
    });
    return {
      rows: rows.map((r) => ({
        id: r.id.toString(),
        kind: r.kind,
        value: r.value,
        mode: r.mode,
        reason: r.reason,
        strike: r.strike,
        until: r.until?.toISOString() ?? null,
        merchantId: r.merchantId?.toString() ?? null,
        createdAt: r.createdAt.toISOString(),
      })),
      pageInfo: { ...info, to: total === 0 ? 0 : info.from + rows.length - 1 },
    };
  }

  /**
   * Lift a block. A merchant may lift only his store's own; platform-wide
   * (permanent) blocks need `landing-pages.review`. Kept as a row (audit).
   * The strike COUNT is not reset: a lifted abuser who reoffends still
   * escalates — lifting is mercy, not amnesia.
   */
  async liftAbuseBlock(id: string, actorId: bigint): Promise<boolean> {
    let rowId: bigint;
    try {
      rowId = BigInt(id);
    } catch {
      throw AppException.validation('That block is not valid.');
    }
    const row = await this.db.abuseBlock.findUnique({
      where: { id: rowId },
      select: { merchantId: true, kind: true },
    });
    if (!row) return true;
    if (row.merchantId === null) {
      if (!(await this.authz.hasAny(actorId, ['landing-pages.review']))) {
        throw AppException.forbidden(
          'Only reviewers can lift a platform-wide block.',
        );
      }
    } else {
      const owner = await this.landing.ownerFor(
        actorId,
        row.merchantId.toString(),
      );
      if (owner !== row.merchantId)
        throw AppException.forbidden('That block is not yours.');
    }
    await this.db.abuseBlock.updateMany({
      where: { id: rowId, liftedAt: null },
      data: { liftedAt: new Date(), liftedBy: actorId },
    });
    this.activity.record({
      action: 'store.phone.unblocked',
      entityType: 'store',
      entityId: row.merchantId?.toString() ?? 'platform',
      entityLabel: `${row.kind} #${id}`,
      summary: `Lifted an automatic ${row.kind} block`,
      actorId,
    });
    return true;
  }

  /* ── abuse reports ─────────────────────────────────────────────────────── */

  /**
   * PUBLIC. Answers `true` for unknown and switched-off stores alike, so the
   * form cannot probe which slugs exist. Bot-checked and 5/hour/IP.
   */
  async report(input: ReportStoreInput, visitor: Visitor): Promise<boolean> {
    const ip = visitor.ip;
    const bucket = Math.floor(Date.now() / 3_600_000);
    if (ip) {
      const n = await this.cache.incrWindow(
        `rl:store-report:${ip}:${bucket}`,
        3600,
      );
      if (n > LandingSafetyService.REPORTS_PER_IP_HOUR) {
        throw AppException.validation(
          'You have sent several reports already. Please try later.',
        );
      }
    }
    const store = await this.db.merchantStore.findFirst({
      where: { slug: input.storeSlug.trim().toLowerCase(), active: true },
      select: {
        id: true,
        slug: true,
        merchantId: true,
        allowedCountries: true,
      },
    });
    if (!store) return true;
    // 104 — same engine as the order doors: a report is an attempt too.
    await this.guard.preflight(
      {
        ...visitor,
        captchaToken: input.captchaToken,
        deviceId: input.deviceId,
        fingerprint: input.fingerprint,
      },
      {
        merchantId: store.merchantId,
        allowedCountries: store.allowedCountries,
      },
    );
    await this.db.storeAbuseReport.create({
      data: {
        storeId: store.id,
        reason: input.reason,
        details: input.details?.trim() || null,
        contact: input.contact?.trim() || null,
        ip,
      },
    });
    LandingSafetyService.logger.warn(
      `Abuse report on store ${store.slug}: ${input.reason}`,
    );
    return true;
  }

  async reports(
    args: StoreAbuseReportArgs,
  ): Promise<StoreAbuseReportListModel> {
    let merchantId: bigint | undefined;
    if (args.merchantId) merchantId = BigInt(args.merchantId);
    const where: Prisma.StoreAbuseReportWhereInput = {
      ...(args.status ? { status: args.status } : {}),
      ...(merchantId !== undefined ? { store: { merchantId } } : {}),
    };
    const total = await this.db.storeAbuseReport.count({ where });
    const info = pageInfo(total, args.page, args.perPage);
    const rows = await this.db.storeAbuseReport.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (info.page - 1) * args.perPage,
      take: args.perPage,
      include: {
        store: { select: { slug: true, name: true, merchantId: true } },
      },
    });
    return {
      rows: rows.map((r) => ({
        id: r.id.toString(),
        storeSlug: r.store.slug,
        storeName: r.store.name,
        merchantId: r.store.merchantId.toString(),
        reason: r.reason,
        details: r.details,
        contact: r.contact,
        status: r.status as unknown as StoreAbuseStatusGql,
        createdAt: r.createdAt.toISOString(),
      })),
      pageInfo: { ...info, to: total === 0 ? 0 : info.from + rows.length - 1 },
    };
  }

  async closeReport(id: string, actorId: bigint): Promise<boolean> {
    let rowId: bigint;
    try {
      rowId = BigInt(id);
    } catch {
      throw AppException.validation('That report is not valid.');
    }
    const res = await this.db.storeAbuseReport.updateMany({
      where: { id: rowId },
      data: { status: 'closed' },
    });
    if (res.count) {
      this.activity.record({
        action: 'store.report.closed',
        entityType: 'store',
        entityId: id,
        entityLabel: id,
        summary: 'Closed a store abuse report',
        actorId,
      });
    }
    return true;
  }
}

function pageInfo(total: number, requested: number, perPage: number) {
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const page = Math.min(Math.max(1, requested), totalPages);
  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  return {
    page,
    perPage,
    total,
    totalPages,
    from,
    to: 0,
    clamped: page !== requested,
  };
}
