import { Injectable } from '@nestjs/common';
import { ActivityService } from '../activity/activity.service';
import { CacheService } from '../cache/cache.service';
import { AppException } from '../common/errors/app.exception';
import { Prisma } from '../prisma/catalog/generated';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import type { SetWalletHoldInput } from './wallet-hold';
import { walletOverviewKey } from './wallet.cache';
import { WalletService } from './wallet.service';

const D = Prisma.Decimal;

/** Set, change or remove the hold on one wallet (143). Moves no money. */
@Injectable()
export class WalletHoldService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly cache: CacheService,
    private readonly wallet: WalletService,
    private readonly activity: ActivityService,
  ) {}

  /**
   * The amount REPLACES the old hold, so pressing the button twice is harmless.
   * It takes the same rollup row lock as every withdrawal: an approval running at
   * the same moment sees either the old hold or the new one, never neither.
   */
  async set(input: SetWalletHoldInput, actorId: bigint): Promise<void> {
    const userId = BigInt(input.userId);
    const amountSrc = new D(input.amount);
    const currencyCode = input.currencyCode;
    const note = input.note || null;
    const view = await this.wallet.balanceView(userId);
    if (!amountSrc.isZero() && view.currency !== currencyCode) {
      throw AppException.conflict(
        `This wallet is now shown in ${view.currency}. Reload the page and set the hold again.`,
      );
    }

    const old = await this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ withdrawn_base: string }[]>`
        SELECT withdrawn_base FROM wallet_rollup WHERE user_id = ${userId} FOR UPDATE`;
      const before = await tx.walletHold.findUnique({ where: { userId } });
      if (amountSrc.isZero()) {
        await tx.walletHold.deleteMany({ where: { userId } });
        return before;
      }
      const balance = new D(locked[0]?.withdrawn_base ?? 0);
      if (balance.lte(0)) {
        throw AppException.validation(
          'This wallet has no available balance to hold.',
        );
      }
      const amountBase = view.src.isZero()
        ? amountSrc
        : amountSrc.mul(view.base.div(view.src)).toDecimalPlaces(2);
      // Checked in the currency on screen, and again in USD against the locked
      // balance: a payment may have gone out since `view` was read.
      if (amountSrc.gt(view.src) || amountBase.sub(balance).gt('0.01')) {
        throw AppException.validation(
          `That is more than the ${view.src.toFixed(2)} ${view.currency} in this wallet.`,
        );
      }
      const data = { amountSrc, currencyCode, amountBase, note, setBy: actorId };
      await tx.walletHold.upsert({
        where: { userId },
        create: { userId, ...data },
        update: data,
      });
      return before;
    });

    await this.cache.del(walletOverviewKey(userId));
    await this.wallet.invalidateLists();
    const text = (amount: Prisma.Decimal, code: string, why: string | null) =>
      `${amount.toFixed(2)} ${code}${why ? ` (${why})` : ''}`;
    const was = old
      ? text(old.amountSrc, old.currencyCode, old.note)
      : 'no hold';
    const now = amountSrc.isZero()
      ? 'no hold'
      : text(amountSrc, currencyCode, note);
    if (was === now) return;
    this.activity.record({
      action: 'wallet.hold_changed',
      entityType: 'wallet',
      entityId: userId.toString(),
      summary: `Hold on user #${userId}'s wallet: ${was} → ${now}`,
      actorId,
    });
  }
}
