import { Injectable } from '@nestjs/common';
import { Prisma } from '../prisma/catalog/generated';
import { Prisma as MainPrisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import type {
  AffiliateProfileModel,
  AffiliateRateInput,
} from './affiliate.models';

const CODE_RE = /^[A-Za-z0-9]{3,32}$/;
const DUPLICATE_KEY = 'P2002';

/**
 * Affiliate (099): one referral code per user, and the per-country commission
 * he earns on DELIVERED orders of the merchants registered through it.
 *
 * CACHE POLICY (doctrine §5.1): none. Staff-only screen, a handful of reads a
 * day, every query below is a PK / unique-index / indexed-prefix lookup
 * (`referral_codes.owner_user_id` FK index, rate PK prefix, `users_referred_by_idx`).
 * The money path (`WalletWriteService.onCommission`) reads the rate inside the
 * settlement transaction on purpose — a cached rate there would be a cache
 * deciding a money mutation, which §5.1 forbids.
 */
@Injectable()
export class AffiliateService {
  constructor(
    private readonly main: PrismaService,
    private readonly catalog: CatalogPrismaService,
    private readonly activity: ActivityService,
  ) {}

  async profile(userId: bigint): Promise<AffiliateProfileModel> {
    await this.assertUser(userId);
    const [codeRow, referredCount, countries, rates] = await Promise.all([
      this.main.referralCode.findFirst({
        where: { ownerUserId: userId },
        select: { code: true },
      }),
      this.main.user.count({
        where: { referredBy: userId, deletedAt: null },
      }),
      this.catalog.country.findMany({
        where: { active: true },
        select: { id: true, code: true, nameEn: true, currencyCode: true },
        orderBy: { nameEn: 'asc' },
      }),
      this.catalog.affiliateCommissionRate.findMany({
        where: { affiliateUserId: userId },
        select: { countryId: true, amount: true },
      }),
    ]);
    const byCountry = new Map(rates.map((r) => [r.countryId, r.amount]));
    return {
      userId: userId.toString(),
      code: codeRow?.code ?? null,
      referredCount,
      rates: countries.map((c) => ({
        countryId: c.id,
        countryCode: c.code,
        countryName: c.nameEn,
        currencyCode: c.currencyCode,
        amount: byCountry.get(c.id)?.toFixed(2) ?? null,
      })),
    };
  }

  /**
   * Set (or replace) THE user's code. One per user: the owner row is locked so
   * two concurrent clicks cannot both insert. Users already registered through
   * the old code keep their `referred_by` (it stores the owner, not the code).
   */
  async generateCode(
    userId: bigint,
    rawCode: string,
    actorId: bigint,
  ): Promise<string> {
    const code = rawCode.trim();
    if (!CODE_RE.test(code)) {
      throw AppException.validation(
        'The code must be 3–32 letters or digits — no spaces or symbols.',
        { field: 'code' },
      );
    }
    await this.assertUser(userId);
    try {
      await this.main.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`;
        const existing = await tx.referralCode.findFirst({
          where: { ownerUserId: userId },
          select: { id: true },
        });
        if (existing) {
          await tx.referralCode.update({
            where: { id: existing.id },
            data: { code },
          });
        } else {
          await tx.referralCode.create({ data: { code, ownerUserId: userId } });
        }
      });
    } catch (e) {
      if (
        e instanceof MainPrisma.PrismaClientKnownRequestError &&
        e.code === DUPLICATE_KEY
      ) {
        throw AppException.conflict('That code is already taken.', {
          field: 'code',
        });
      }
      throw e;
    }
    this.activity.record({
      action: 'affiliate.code_set',
      entityType: 'user',
      entityId: userId,
      summary: `Referral code set to "${code}" for user #${userId}`,
      diff: { code: [null, code] },
      actorId,
    });
    return code;
  }

  /** Upsert positive amounts, delete blank/zero ones — in one transaction. */
  async setRates(
    userId: bigint,
    rates: AffiliateRateInput[],
    actorId: bigint,
  ): Promise<number> {
    await this.assertUser(userId);
    const seen = new Set<number>();
    for (const r of rates) {
      if (seen.has(r.countryId)) {
        throw AppException.validation('A country appears twice.');
      }
      seen.add(r.countryId);
    }
    const known = await this.catalog.country.findMany({
      where: { id: { in: [...seen] } },
      select: { id: true },
    });
    if (known.length !== seen.size) {
      throw AppException.validation('Unknown country.');
    }

    await this.catalog.$transaction(async (tx) => {
      for (const r of rates) {
        const amount = r.amount ? new Prisma.Decimal(r.amount) : null;
        if (!amount || amount.lte(0)) {
          await tx.affiliateCommissionRate.deleteMany({
            where: { affiliateUserId: userId, countryId: r.countryId },
          });
        } else {
          await tx.affiliateCommissionRate.upsert({
            where: {
              affiliateUserId_countryId: {
                affiliateUserId: userId,
                countryId: r.countryId,
              },
            },
            create: {
              affiliateUserId: userId,
              countryId: r.countryId,
              amount,
              updatedBy: actorId,
            },
            update: { amount, updatedBy: actorId },
          });
        }
      }
    });
    this.activity.record({
      action: 'affiliate.rates_set',
      entityType: 'user',
      entityId: userId,
      summary: `Affiliate commission rates updated for user #${userId} (${rates.length} countries)`,
      diff: { countries: [null, rates.length] },
      actorId,
    });
    return rates.length;
  }

  private async assertUser(userId: bigint): Promise<void> {
    const u = await this.main.user.findFirst({
      where: { id: userId, deletedAt: null },
      select: { id: true },
    });
    if (!u) throw AppException.notFound('That user no longer exists.');
  }
}
