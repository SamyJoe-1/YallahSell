import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { AuthzService } from '../authz/authz.service';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import { merchantRef } from '../common/merchant-ref';
import { LandingPublicService } from './landing.public.service';
import { landingStatsKey } from './landing.service';
import {
  LandingLeadArgs,
  LandingLeadListModel,
  LandingLeadModel,
  LandingLeadStatusGql,
} from './landing.models';

/**
 * 083 — abandoned checkouts, the seller's side.
 *
 * Scope follows the landing pages exactly: a merchant sees his own leads
 * (`landing-pages.view`), staff with `landing-pages.viewAll` see everybody's.
 * NOT cached: a lead list is worked through by a person making calls, and a
 * row he converted must not reappear on his next refresh. Paged in SQL on
 * `idx_lead_owner` / `idx_lead_status`, newest first.
 *
 * 103 — RETENTION. A lead is a stranger's name, phone and address captured
 * BEFORE he chose to order. We keep it LEAD_RETENTION_DAYS (default 180), then
 * delete it — data we no longer need is data that can no longer leak. Daily,
 * in batches of 1000 on `idx_lead_status` (one status at a time so the index
 * prefix is used), idempotent across replicas.
 */
@Injectable()
export class LandingLeadsService implements OnModuleInit, OnModuleDestroy {
  private static readonly logger = new Logger(LandingLeadsService.name);
  private purgeTimer?: NodeJS.Timeout;

  onModuleInit(): void {
    this.purgeTimer = setInterval(() => void this.purgeOld(), 86_400_000);
    this.purgeTimer.unref();
    setTimeout(() => void this.purgeOld(), 60_000).unref();
  }

  onModuleDestroy(): void {
    if (this.purgeTimer) clearInterval(this.purgeTimer);
  }

  async purgeOld(): Promise<number> {
    const days = Number(process.env.LEAD_RETENTION_DAYS);
    const keep = Number.isFinite(days) && days >= 30 ? days : 180;
    const before = new Date(Date.now() - keep * 86_400_000);
    let total = 0;
    try {
      for (const status of ['open', 'converted', 'dismissed'] as const) {
        for (;;) {
          const n = await this.db.$executeRaw`
            DELETE FROM landing_leads WHERE status = ${status} AND created_at < ${before} LIMIT 1000`;
          total += n;
          if (n < 1000) break;
        }
      }
      if (total) LandingLeadsService.logger.log(`Retention: deleted ${total} leads older than ${keep} days`);
    } catch (e) {
      LandingLeadsService.logger.error(`Lead retention purge failed: ${(e as Error).message}`);
    }
    return total;
  }

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly auth: PrismaService,
    private readonly cache: CacheService,
    private readonly authz: AuthzService,
    private readonly activity: ActivityService,
    private readonly pub: LandingPublicService,
  ) {}

  async list(args: LandingLeadArgs, actorId: bigint): Promise<LandingLeadListModel> {
    const staff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
    const where: Prisma.LandingLeadWhereInput = {
      ...(staff
        ? args.merchantId && /^\d+$/.test(args.merchantId)
          ? { merchantId: BigInt(args.merchantId) }
          : {}
        : { merchantId: actorId }),
      ...(args.status ? { status: args.status as never } : {}),
      ...(args.landingPageId ? { landingPageId: args.landingPageId } : {}),
    };
    const total = await this.db.landingLead.count({ where });
    const totalPages = Math.max(1, Math.ceil(total / args.perPage));
    const page = Math.min(Math.max(1, args.page), totalPages);
    const rows = await this.db.landingLead.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * args.perPage,
      take: args.perPage,
      include: { page: { select: { title: true, slug: true } } },
    });

    // Variety codes, in one query for the page of rows.
    const skuIds = [...new Set(rows.map((r) => r.skuId).filter((x): x is bigint => x !== null))];
    const skus = skuIds.length
      ? await this.db.productSku.findMany({
          where: { id: { in: skuIds } },
          select: { id: true, skuList: { select: { code: true } } },
        })
      : [];
    const codeById = new Map(skus.map((s) => [s.id.toString(), s.skuList.code]));

    let names = new Map<string, string | null>();
    let canViewPii = false;
    if (staff) {
      canViewPii = await this.authz.hasAll(actorId, ['users.viewPii']);
      const ids = [...new Set(rows.map((r) => r.merchantId))];
      const users = ids.length
        ? await this.auth.user.findMany({
            where: { id: { in: ids } },
            select: { id: true, username: true },
          })
        : [];
      names = new Map(users.map((u) => [u.id.toString(), u.username]));
    }

    const from = total === 0 ? 0 : (page - 1) * args.perPage + 1;
    return {
      rows: rows.map((r) => this.toModel(r, codeById, staff ? names : null, canViewPii)),
      pageInfo: {
        page,
        perPage: args.perPage,
        total,
        totalPages,
        from,
        to: total === 0 ? 0 : from + rows.length - 1,
        clamped: page !== args.page,
      },
    };
  }

  async dismiss(id: string, actorId: bigint): Promise<boolean> {
    const lead = await this.owned(id, actorId);
    if (lead.status !== 'open') {
      throw AppException.validation('Only an open lead can be dismissed.');
    }
    await this.db.landingLead.updateMany({
      where: { id: lead.id, status: 'open' },
      data: { status: 'dismissed' },
    });
    await this.cache.del(landingStatsKey(lead.merchantId));
    return true;
  }

  /**
   * Turn an abandoned checkout into a real order, after the seller has called
   * the customer.
   *
   * Through the SAME write path as the public form (`placeOrder`): same price
   * derivation, same quantity ladder, same city resolution, same phone
   * normaliser. And with the lead's own session key as the idempotency key —
   * so if the customer comes back and finishes that very form, he gets THIS
   * order back, not a second one.
   */
  async convert(id: string, actorId: bigint): Promise<{ orderId: string }> {
    const lead = await this.owned(id, actorId);
    if (lead.status === 'converted' && lead.orderId) {
      return { orderId: lead.orderId.toString() };
    }
    if (lead.status !== 'open') {
      throw AppException.validation('This lead was dismissed.');
    }
    const missing = [
      !lead.fullName && 'name',
      !lead.city && 'city',
      !lead.address && 'address',
    ].filter(Boolean);
    if (missing.length) {
      throw AppException.validation(
        `The customer left before typing their ${missing.join(', ')}. Call them, then create the order from the Orders page.`,
      );
    }

    // The variety the customer had picked, else the page's first.
    let code: string | null = null;
    if (lead.skuId) {
      const sku = await this.db.productSku.findUnique({
        where: { id: lead.skuId },
        select: { skuList: { select: { code: true } } },
      });
      code = sku?.skuList.code ?? null;
    }
    if (!code) {
      const first = await this.db.landingPageSku.findFirst({
        where: { landingPageId: lead.landingPageId },
        orderBy: { sortOrder: 'asc' },
        select: { skuId: true },
      });
      const sku = first
        ? await this.db.productSku.findUnique({
            where: { id: first.skuId },
            select: { skuList: { select: { code: true } } },
          })
        : null;
      code = sku?.skuList.code ?? null;
    }
    if (!code) throw AppException.validation('This offer is no longer available.');

    const utm = lead.utm && typeof lead.utm === 'object'
      ? Object.entries(lead.utm as Record<string, unknown>).map(([key, value]) => ({
          key,
          value: String(value),
        }))
      : undefined;

    const res = await this.pub.placeOrder({
      landingPageId: lead.landingPageId,
      skuCode: code,
      quantity: lead.quantity,
      fullName: lead.fullName!,
      phoneCode: lead.phoneCode,
      phone: lead.phone,
      city: lead.city!,
      address: lead.address!,
      paymentMethod: 'cod',
      idempotencyKey: lead.sessionKey,
      utm,
    });
    // `placeOrder` already flips it on a fresh order; a duplicate (the form
    // had in fact placed this order) skips that, so close it here either way.
    await this.db.landingLead.updateMany({
      where: { id: lead.id },
      data: { status: 'converted', orderId: BigInt(res.id) },
    });
    this.activity.record({
      action: 'landing_lead.converted',
      entityType: 'order',
      entityId: res.id,
      entityLabel: res.id,
      summary: `Converted abandoned checkout #${lead.id} into order ${res.id}`,
      actorId,
    });
    return { orderId: res.id };
  }

  /** Not found, never forbidden — same oracle rule as the pages. */
  private async owned(id: string, actorId: bigint) {
    let leadId: bigint;
    try {
      leadId = BigInt(id);
    } catch {
      throw AppException.notFound('That lead no longer exists.');
    }
    const lead = await this.db.landingLead.findUnique({ where: { id: leadId } });
    if (!lead) throw AppException.notFound('That lead no longer exists.');
    if (
      lead.merchantId !== actorId &&
      !(await this.authz.hasAny(actorId, ['landing-pages.viewAll']))
    ) {
      throw AppException.notFound('That lead no longer exists.');
    }
    return lead;
  }

  private toModel(
    r: Prisma.LandingLeadGetPayload<{ include: { page: { select: { title: true; slug: true } } } }>,
    codeById: Map<string, string>,
    names: Map<string, string | null> | null,
    canViewPii: boolean,
  ): LandingLeadModel {
    return {
      id: r.id.toString(),
      landingPageId: r.landingPageId,
      pageTitle: r.page.title,
      pageSlug: r.page.slug,
      fullName: r.fullName,
      phone: `${r.phoneCode.startsWith('+') ? r.phoneCode : `+${r.phoneCode}`} ${r.phone}`,
      city: r.city,
      address: r.address,
      quantity: r.quantity,
      varietyCode: r.skuId ? (codeById.get(r.skuId.toString()) ?? null) : null,
      status: r.status as unknown as LandingLeadStatusGql,
      orderId: r.orderId ? r.orderId.toString() : null,
      merchantName: names
        ? merchantRef(r.merchantId, names.get(r.merchantId.toString()), canViewPii)
        : null,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }
}
