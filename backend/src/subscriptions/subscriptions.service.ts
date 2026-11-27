import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { CacheService } from '../cache/cache.service';
import { ActivityService } from '../activity/activity.service';
import { NotificationsService } from '../notifications/notifications.service';
import { AppException } from '../common/errors/app.exception';
import { paginate } from '../admin/admin.util';
import {
  addPeriod,
  canMove,
  canPay,
  daysLeft,
  nextExpiry,
  parseYmd,
  stageFor,
  toBase,
  toYmd,
  type SubPeriod,
} from './subscription-status';
import type {
  AgencySubscriptionModel,
  AgencySubscriptionPage,
  AgencySubscriptionsArgs,
  DecideSubscriptionChargeInput,
  SaveAgencySubscriptionInput,
  SubmitSubscriptionPaymentInput,
  SubscriptionChargeModel,
  SubscriptionChargePage,
} from './subscriptions.models';

type Tx = Prisma.TransactionClient;
type SubRow = Prisma.AgencySubscriptionGetPayload<{ include: { charges: true } }>;
type ChargeRow = Prisma.AgencySubscriptionChargeGetPayload<object>;

/** The namespace every write bumps. */
export const SUBS_NS = 'subs';

/**
 * Agency subscriptions (131): what an agency pays US for the service.
 *
 * ── CACHE POLICY (CLAUDE.md §5.1) ───────────────────────────────────────────
 *   subs:v{N}:admin:{sig}      the staff list rows        6h  (combinatorial tier)
 *   subs:v{N}:mine:{agencyId}  an agency's own rows       24h (identity tier)
 *   Invalidation: EVERY write bumps `subs` (versioned namespace, no wildcard
 *   scans). Freshness is the bump, not the TTL.
 *   CLOCK-DERIVED fields — `daysLeft`, `expired`, `canPay` — are computed per
 *   request OUTSIDE the cache: they were true when written and are false when
 *   read, which is the one thing a cache must never serve.
 *
 * ── MONEY ───────────────────────────────────────────────────────────────────
 *   Received outside the platform. Approving a claim touches NO wallet. The
 *   country supplies currency + exchange rate server-side (never the client);
 *   USD and the rate are frozen on the subscription and on every charge.
 *
 * ── CONCURRENCY ─────────────────────────────────────────────────────────────
 *   One ACTIVE subscription per agency and one OPEN charge per subscription are
 *   enforced by unique keys on generated columns (uq_asub_open, uq_asc_open);
 *   every transition is a conditional UPDATE inside a transaction that holds the
 *   subscription row FOR UPDATE, so two staff deciding the same claim cannot
 *   both win (the loser gets 409).
 *
 * Expiry is a WARNING only (banner + notification). No guard anywhere reads it.
 */
@Injectable()
export class SubscriptionsService {
  private static readonly ADMIN_TTL = 21_600;
  private static readonly MINE_TTL = 86_400;

  constructor(
    private readonly db: CatalogPrismaService,
    private readonly auth: PrismaService,
    private readonly cache: CacheService,
    private readonly activity: ActivityService,
    private readonly notifications: NotificationsService,
  ) {}

  /** Today as a UTC calendar date. Injected for tests. */
  today(): string {
    return toYmd(new Date());
  }

  // ── mapping ────────────────────────────────────────────────────────────────

  private static charge(c: ChargeRow): SubscriptionChargeModel {
    return {
      id: c.id.toString(),
      subscriptionId: c.subscriptionId.toString(),
      periodFrom: toYmd(c.periodFrom),
      periodTo: toYmd(c.periodTo),
      amountSrc: c.amountSrc.toFixed(2),
      currencyCode: c.currencyCode,
      amountBase: c.amountBase.toFixed(2),
      status: c.status,
      payNote: c.payNote,
      proofPath: c.proofPath,
      submittedAt: c.submittedAt?.toISOString() ?? null,
      decisionNote: c.decisionNote,
      decidedAt: c.decidedAt?.toISOString() ?? null,
    };
  }

  /** The cacheable part of a subscription (no clock-derived field). */
  private static base(s: SubRow, agencyLabel: string | null) {
    const open = s.charges.find((c) => c.status === 'due' || c.status === 'submitted') ?? null;
    return {
      id: s.id.toString(),
      agencyId: s.agencyId.toString(),
      agencyLabel,
      label: s.label,
      period: s.period,
      amountSrc: s.amountSrc.toFixed(2),
      currencyCode: s.currencyCode,
      countryId: s.countryId,
      amountBase: s.amountBase.toFixed(2),
      startsAt: toYmd(s.startsAt),
      expiresAt: toYmd(s.expiresAt),
      status: s.status,
      closeNote: s.closeNote,
      openCharge: open ? SubscriptionsService.charge(open) : null,
    };
  }

  /** Adds `daysLeft` / `expired` / `canPay` — per request, after the cache. */
  private derive(
    b: ReturnType<typeof SubscriptionsService.base>,
    today: string,
  ): AgencySubscriptionModel {
    const left = daysLeft(b.expiresAt, today);
    const active = b.status === 'active';
    return {
      ...b,
      daysLeft: left,
      expired: active && left < 0,
      canPay: active && canPay((b.openCharge?.status as never) ?? null, left),
    };
  }

  private async labels(ids: bigint[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.auth.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, firstName: true, lastName: true, username: true },
    });
    return new Map(
      rows.map((u) => [
        u.id.toString(),
        `#${u.id} ${`${u.firstName} ${u.lastName}`.trim() || u.username}`,
      ]),
    );
  }

  // ── staff reads ────────────────────────────────────────────────────────────

  async list(args: AgencySubscriptionsArgs): Promise<AgencySubscriptionPage> {
    const ver = await this.cache.version(SUBS_NS);
    const sig = [args.page, args.perPage, args.agencyId ?? '', args.status ?? '', args.awaitingDecision ? 'a' : ''].join('|');
    const today = this.today();
    // `expiring` is clock-derived, so it filters AFTER the cache: it is applied
    // on top of a bounded superset (see below), never baked into a key.
    const doc = await this.cache.getOrLoad(
      `subs:v${ver}:admin:${sig}:${args.expiring ? 'x' : ''}${args.expiring ? today : ''}`,
      args.expiring ? 600 : SubscriptionsService.ADMIN_TTL,
      async () => {
        const where: Prisma.AgencySubscriptionWhereInput = {
          ...(args.agencyId ? { agencyId: BigInt(args.agencyId) } : {}),
          ...(args.status ? { status: args.status as 'active' | 'closed' } : {}),
          ...(args.awaitingDecision ? { charges: { some: { status: 'submitted' } } } : {}),
          ...(args.expiring
            ? { status: 'active' as const, expiresAt: { lte: parseYmd(addDays(today, 7)) } }
            : {}),
        };
        const total = await this.db.agencySubscription.count({ where });
        const { skip, take, info } = paginate(args, total);
        const rows = await this.db.agencySubscription.findMany({
          where,
          include: { charges: { where: { status: { in: ['due', 'submitted'] } } } },
          orderBy: [{ status: 'asc' }, { expiresAt: 'asc' }, { id: 'desc' }],
          skip,
          take,
        });
        const labels = await this.labels(rows.map((r) => r.agencyId));
        return {
          pageInfo: info,
          rows: rows.map((r) => SubscriptionsService.base(r, labels.get(r.agencyId.toString()) ?? null)),
        };
      },
    );
    return { pageInfo: doc.pageInfo, rows: doc.rows.map((b) => this.derive(b, today)) };
  }

  async history(subscriptionId: bigint, page: number, perPage: number, agencyOnly: bigint | null): Promise<SubscriptionChargePage> {
    const sub = await this.db.agencySubscription.findUnique({ where: { id: subscriptionId }, select: { agencyId: true } });
    // Not-found, never forbidden, for somebody else's subscription.
    if (!sub || (agencyOnly !== null && sub.agencyId !== agencyOnly)) {
      throw AppException.notFound('That subscription does not exist.');
    }
    const take = Math.min(Math.max(perPage, 1), 100);
    const where = { subscriptionId };
    const [total, rows] = await Promise.all([
      this.db.agencySubscriptionCharge.count({ where }),
      this.db.agencySubscriptionCharge.findMany({
        where,
        orderBy: { id: 'desc' },
        skip: (Math.max(page, 1) - 1) * take,
        take,
      }),
    ]);
    return { total, rows: rows.map((c) => SubscriptionsService.charge(c)) };
  }

  // ── agency reads ───────────────────────────────────────────────────────────

  /** The caller's ACTIVE subscription, or null. Own rows only, by construction. */
  async mine(agencyId: bigint): Promise<AgencySubscriptionModel | null> {
    const ver = await this.cache.version(SUBS_NS);
    const today = this.today();
    const b = await this.cache.getOrLoad(
      `subs:v${ver}:mine:${agencyId}`,
      SubscriptionsService.MINE_TTL,
      async () => {
        const s = await this.db.agencySubscription.findFirst({
          where: { agencyId, status: 'active' },
          include: { charges: { where: { status: { in: ['due', 'submitted'] } } } },
        });
        return s ? SubscriptionsService.base(s, null) : null;
      },
    );
    return b ? this.derive(b, today) : null;
  }

  // ── staff writes ───────────────────────────────────────────────────────────

  async save(input: SaveAgencySubscriptionInput, actorId: bigint): Promise<string> {
    const agencyId = BigInt(input.agencyId);
    const ag = await this.auth.agency.findUnique({ where: { userId: agencyId }, select: { userId: true } });
    if (!ag) throw AppException.validation('Pick an agency that exists.');

    const amount = new Prisma.Decimal(input.amountSrc);
    if (amount.lte(0)) throw AppException.validation('The amount must be greater than zero.');

    // Currency + rate come from the COUNTRY, never from the client (S7).
    const country = await this.db.country.findFirst({
      where: { id: input.countryId, deletedAt: null },
      select: { id: true, currencyCode: true, exchangeRate: true },
    });
    if (!country) throw AppException.validation('Pick a country that still exists.');
    const rate = country.exchangeRate;
    const base = toBase(amount, rate);

    const period = input.period as SubPeriod;
    let startsAt: string;
    try {
      startsAt = toYmd(parseYmd(input.startsAt));
    } catch {
      throw AppException.validation('Start date is not valid.');
    }
    let expiresAt: string;
    if (input.expiresAt) {
      try {
        expiresAt = toYmd(parseYmd(input.expiresAt));
      } catch {
        throw AppException.validation('Expiry date is not valid.');
      }
    } else if (period === 'manual') {
      throw AppException.validation('A manual subscription needs an expiry date.');
    } else {
      expiresAt = addPeriod(startsAt, period);
    }
    if (daysLeft(expiresAt, startsAt) <= 0) {
      throw AppException.validation('The expiry date must be after the start date.');
    }

    const id = input.id ? BigInt(input.id) : null;
    let savedId: bigint;
    try {
      savedId = await this.db.$transaction(async (tx) => {
        if (id) {
          await this.lockSub(tx, id);
          const cur = await tx.agencySubscription.findUnique({ where: { id } });
          if (!cur || cur.status !== 'active') {
            throw AppException.validation('Only an active subscription can be edited.');
          }
          if (cur.agencyId !== agencyId) {
            throw AppException.validation('The agency of a subscription cannot be changed.');
          }
          await tx.agencySubscription.update({
            where: { id },
            data: {
              label: input.label.trim(),
              period,
              amountSrc: amount,
              currencyCode: country.currencyCode,
              countryId: country.id,
              exchangeRate: rate,
              amountBase: base,
              startsAt: parseYmd(startsAt),
              expiresAt: parseYmd(expiresAt),
              // An edited expiry restarts the warning ladder.
              notifiedStage: 0,
            },
          });
          // The not-yet-claimed charge follows the edited price; a SUBMITTED one
          // is a claim about the old price and is left alone.
          await tx.agencySubscriptionCharge.updateMany({
            where: { subscriptionId: id, status: 'due' },
            data: {
              amountSrc: amount,
              currencyCode: country.currencyCode,
              exchangeRate: rate,
              amountBase: base,
              periodTo: parseYmd(expiresAt),
            },
          });
          return id;
        }
        const created = await tx.agencySubscription.create({
          data: {
            agencyId,
            label: input.label.trim(),
            period,
            amountSrc: amount,
            currencyCode: country.currencyCode,
            countryId: country.id,
            exchangeRate: rate,
            amountBase: base,
            startsAt: parseYmd(startsAt),
            expiresAt: parseYmd(expiresAt),
            createdBy: actorId,
          },
          select: { id: true },
        });
        // The first charge is due right away; the agency may only PAY it inside
        // the 7-day window (canPay).
        await tx.agencySubscriptionCharge.create({
          data: {
            subscriptionId: created.id,
            agencyId,
            periodFrom: parseYmd(startsAt),
            periodTo: parseYmd(expiresAt),
            amountSrc: amount,
            currencyCode: country.currencyCode,
            exchangeRate: rate,
            amountBase: base,
            status: 'due',
          },
        });
        return created.id;
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw AppException.conflict('This agency already has an active subscription. Close it first.');
      }
      throw e;
    }
    await this.afterWrite();
    this.activity.record({
      action: id ? 'agency.subscription_updated' : 'agency.subscription_created',
      entityType: 'user',
      entityId: agencyId,
      summary: `${id ? 'Updated' : 'Created'} subscription "${input.label.trim()}" for agency #${agencyId} (${amount.toFixed(2)} ${country.currencyCode}, expires ${expiresAt})`,
      actorId,
    });
    return savedId.toString();
  }

  async close(id: bigint, note: string | null, actorId: bigint): Promise<boolean> {
    await this.db.$transaction(async (tx) => {
      await this.lockSub(tx, id);
      const s = await tx.agencySubscription.findUnique({ where: { id } });
      if (!s) throw AppException.notFound('That subscription does not exist.');
      if (s.status === 'closed') return; // idempotent
      await tx.agencySubscription.update({
        where: { id },
        data: { status: 'closed', closedAt: new Date(), closedBy: actorId, closeNote: note?.trim() || null },
      });
      // Open charges can no longer be claimed or decided.
      await tx.agencySubscriptionCharge.updateMany({
        where: { subscriptionId: id, status: { in: ['due', 'submitted'] } },
        data: { status: 'void' },
      });
    });
    await this.afterWrite();
    this.activity.record({
      action: 'agency.subscription_closed',
      entityType: 'agency-subscription',
      entityId: id,
      summary: `Closed agency subscription #${id}`,
      actorId,
    });
    return true;
  }

  /** Approve / reject a submitted claim. 409 when it is no longer `submitted`. */
  async decide(input: DecideSubscriptionChargeInput, actorId: bigint): Promise<SubscriptionChargeModel> {
    const chargeId = BigInt(input.chargeId);
    const note = input.note?.trim() || null;
    if (!input.approve && !note) throw AppException.validation('Say why the payment was rejected.');
    const today = this.today();

    const out = await this.db.$transaction(async (tx) => {
      const c0 = await tx.agencySubscriptionCharge.findUnique({ where: { id: chargeId }, select: { subscriptionId: true } });
      if (!c0) throw AppException.notFound('That payment no longer exists.');
      await this.lockSub(tx, c0.subscriptionId);
      const sub = await tx.agencySubscription.findUniqueOrThrow({ where: { id: c0.subscriptionId } });
      const to = input.approve ? 'paid' : 'rejected';
      if (!canMove('submitted', to)) throw AppException.conflict('Illegal transition.');
      // THE guard: only a still-submitted claim moves, and only once.
      const moved = await tx.agencySubscriptionCharge.updateMany({
        where: { id: chargeId, status: 'submitted' },
        data: { status: to, decisionNote: note, decidedBy: actorId, decidedAt: new Date() },
      });
      if (moved.count === 0) {
        throw AppException.conflict('This payment was already decided.', { rule: 'already_decided' });
      }
      const charge = await tx.agencySubscriptionCharge.findUniqueOrThrow({ where: { id: chargeId } });

      if (input.approve) {
        const old = toYmd(sub.expiresAt);
        let newExpiry: string;
        if (sub.period === 'manual') {
          if (!input.newExpiresAt) throw AppException.validation('Set the new expiry date for a manual subscription.');
          newExpiry = toYmd(parseYmd(input.newExpiresAt));
          if (daysLeft(newExpiry, old) <= 0) throw AppException.validation('The new expiry must be after the current one.');
        } else {
          newExpiry = nextExpiry(old, today, sub.period as SubPeriod);
        }
        await tx.agencySubscription.update({
          where: { id: sub.id },
          data: { expiresAt: parseYmd(newExpiry), notifiedStage: 0 },
        });
      } else {
        // A fresh `due` for the same period so the agency can try again.
        await tx.agencySubscriptionCharge.create({
          data: {
            subscriptionId: sub.id,
            agencyId: sub.agencyId,
            periodFrom: charge.periodFrom,
            periodTo: charge.periodTo,
            amountSrc: charge.amountSrc,
            currencyCode: charge.currencyCode,
            exchangeRate: charge.exchangeRate,
            amountBase: charge.amountBase,
            status: 'due',
          },
        });
      }
      return { charge, agencyId: sub.agencyId, label: sub.label };
    });

    await this.afterWrite();
    void this.notifications.emit({
      type: input.approve ? 'invoice.subscription_approved' : 'invoice.subscription_rejected',
      entityType: 'agency-subscription',
      entityId: out.charge.subscriptionId.toString(),
      title: input.approve ? 'Subscription payment approved' : 'Subscription payment rejected',
      body: input.approve
        ? `Your payment for "${out.label}" was approved.`
        : `Your payment for "${out.label}" was rejected: ${note}`,
      data: { subscriptionId: out.charge.subscriptionId.toString() },
      targets: [out.agencyId],
      actorId,
    });
    this.activity.record({
      action: input.approve ? 'agency.subscription_approved' : 'agency.subscription_rejected',
      entityType: 'agency-subscription',
      entityId: out.charge.subscriptionId,
      summary: `${input.approve ? 'Approved' : 'Rejected'} subscription payment #${chargeId}${note ? `: ${note}` : ''}`,
      actorId,
    });
    return SubscriptionsService.charge(out.charge);
  }

  /** Staff record a payment received outside the claim flow: open charge → paid, expiry extended. */
  async recordPayment(subscriptionId: bigint, note: string | null, newExpiresAt: string | null, actorId: bigint): Promise<boolean> {
    const today = this.today();
    await this.db.$transaction(async (tx) => {
      await this.lockSub(tx, subscriptionId);
      const sub = await tx.agencySubscription.findUnique({ where: { id: subscriptionId } });
      if (!sub || sub.status !== 'active') throw AppException.validation('Only an active subscription can be paid.');
      const open = await tx.agencySubscriptionCharge.findFirst({ where: { subscriptionId, status: { in: ['due', 'submitted'] } } });
      if (!open) throw AppException.validation('There is no open payment on this subscription.');
      const moved = await tx.agencySubscriptionCharge.updateMany({
        where: { id: open.id, status: { in: ['due', 'submitted'] } },
        data: { status: 'paid', decisionNote: note?.trim() || 'Recorded by staff', decidedBy: actorId, decidedAt: new Date() },
      });
      if (moved.count === 0) throw AppException.conflict('This payment was already decided.');
      const old = toYmd(sub.expiresAt);
      let newExpiry: string;
      if (sub.period === 'manual') {
        if (!newExpiresAt) throw AppException.validation('Set the new expiry date for a manual subscription.');
        newExpiry = toYmd(parseYmd(newExpiresAt));
        if (daysLeft(newExpiry, old) <= 0) throw AppException.validation('The new expiry must be after the current one.');
      } else {
        newExpiry = nextExpiry(old, today, sub.period as SubPeriod);
      }
      await tx.agencySubscription.update({ where: { id: sub.id }, data: { expiresAt: parseYmd(newExpiry), notifiedStage: 0 } });
    });
    await this.afterWrite();
    this.activity.record({
      action: 'agency.subscription_approved',
      entityType: 'agency-subscription',
      entityId: subscriptionId,
      summary: `Recorded a payment for subscription #${subscriptionId}`,
      actorId,
    });
    return true;
  }

  // ── agency write ───────────────────────────────────────────────────────────

  /**
   * The agency claims it paid. Own ACTIVE subscription only, only while the open
   * charge is `due` and expiry is within 7 days (or past). Idempotent: a retry of
   * a claim that already went through returns the current state, never an error
   * and never a second claim.
   */
  async submit(agencyId: bigint, input: SubmitSubscriptionPaymentInput): Promise<SubscriptionChargeModel> {
    const today = this.today();
    const res = await this.db.$transaction(async (tx) => {
      const sub = await tx.agencySubscription.findFirst({ where: { agencyId, status: 'active' }, select: { id: true } });
      if (!sub) throw AppException.notFound('You have no active subscription.');
      await this.lockSub(tx, sub.id);
      const s = await tx.agencySubscription.findUniqueOrThrow({ where: { id: sub.id } });
      const open = await tx.agencySubscriptionCharge.findFirst({ where: { subscriptionId: s.id, status: { in: ['due', 'submitted'] } } });
      if (!open) throw AppException.validation('There is nothing to pay right now.');
      if (open.status === 'submitted') return { charge: open, fresh: false, label: s.label };
      if (!canPay('due', daysLeft(toYmd(s.expiresAt), today))) {
        throw AppException.validation('Payment opens 7 days before the subscription expires.', { rule: 'too_early' });
      }
      if (!canMove('due', 'submitted')) throw AppException.conflict('Illegal transition.');
      const moved = await tx.agencySubscriptionCharge.updateMany({
        where: { id: open.id, status: 'due' },
        data: {
          status: 'submitted',
          payNote: input.note?.trim() || null,
          proofPath: input.proofPath ?? null,
          submittedAt: new Date(),
        },
      });
      const charge = await tx.agencySubscriptionCharge.findUniqueOrThrow({ where: { id: open.id } });
      return { charge, fresh: moved.count === 1, label: s.label };
    });
    if (res.fresh) {
      await this.afterWrite();
      void this.notifications.emit({
        type: 'invoice.subscription_submitted',
        entityType: 'agency-subscription',
        entityId: res.charge.subscriptionId.toString(),
        title: 'Agency subscription payment',
        body: `Agency #${agencyId} says it paid "${res.label}" (${res.charge.amountSrc.toFixed(2)} ${res.charge.currencyCode}).`,
        data: { subscriptionId: res.charge.subscriptionId.toString(), agencyId: agencyId.toString() },
        actorId: agencyId,
      });
    }
    return SubscriptionsService.charge(res.charge);
  }

  // ── daily job ──────────────────────────────────────────────────────────────

  /**
   * (a) For every active subscription within 7 days of expiry with no open
   * charge, open the next `due` charge (uq_asc_open makes a double run a no-op);
   * (b) notify once per stage (7d / 3d / today / expired) — `notified_stage`
   * advances with a conditional UPDATE so two instances cannot both announce.
   * Cold path: one scan over `idx_asub_expiry`.
   */
  async runDaily(): Promise<{ charges: number; notified: number }> {
    const today = this.today();
    const horizon = parseYmd(addDays(today, 7));
    const subs = await this.db.agencySubscription.findMany({
      where: { status: 'active', expiresAt: { lte: horizon } },
      include: { charges: { where: { status: { in: ['due', 'submitted'] } }, select: { id: true } } },
      take: 2000,
    });
    let charges = 0;
    let notified = 0;
    for (const s of subs) {
      if (s.charges.length === 0) {
        const from = toYmd(s.expiresAt);
        let to = from;
        if (s.period !== 'manual') to = addPeriod(from, s.period as SubPeriod);
        try {
          await this.db.agencySubscriptionCharge.create({
            data: {
              subscriptionId: s.id,
              agencyId: s.agencyId,
              periodFrom: parseYmd(from),
              periodTo: parseYmd(to),
              amountSrc: s.amountSrc,
              currencyCode: s.currencyCode,
              exchangeRate: s.exchangeRate,
              amountBase: s.amountBase,
              status: 'due',
            },
          });
          charges++;
        } catch (e) {
          if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
        }
      }
      const stage = stageFor(daysLeft(toYmd(s.expiresAt), today));
      if (stage > s.notifiedStage) {
        const won = await this.db.agencySubscription.updateMany({
          where: { id: s.id, notifiedStage: { lt: stage } },
          data: { notifiedStage: stage },
        });
        if (won.count === 1) {
          const left = daysLeft(toYmd(s.expiresAt), today);
          await this.notifications.emit({
            type: left < 0 ? 'invoice.subscription_expired' : 'invoice.subscription_due',
            entityType: 'agency-subscription',
            entityId: s.id.toString(),
            title: left < 0 ? 'Subscription expired' : 'Subscription due soon',
            body:
              left < 0
                ? `Your subscription "${s.label}" expired ${-left} day(s) ago.`
                : left === 0
                  ? `Your subscription "${s.label}" expires today.`
                  : `Your subscription "${s.label}" expires in ${left} day(s).`,
            data: { subscriptionId: s.id.toString() },
            targets: [s.agencyId],
          });
          notified++;
        }
      }
    }
    if (charges || notified) await this.afterWrite();
    return { charges, notified };
  }

  // ── internals ──────────────────────────────────────────────────────────────

  private async lockSub(tx: Tx, id: bigint): Promise<void> {
    await tx.$queryRaw`SELECT id FROM agency_subscriptions WHERE id = ${id} FOR UPDATE`;
  }

  private async afterWrite(): Promise<void> {
    await this.cache.bumpVersion(SUBS_NS);
  }
}

function addDays(ymd: string, n: number): string {
  return toYmd(new Date(parseYmd(ymd).getTime() + n * 86_400_000));
}
