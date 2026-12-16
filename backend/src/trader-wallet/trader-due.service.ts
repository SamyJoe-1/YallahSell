import { Injectable } from '@nestjs/common';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { Prisma } from '../prisma/catalog/generated';
import { ActivityService } from '../activity/activity.service';
import { AppException } from '../common/errors/app.exception';
import { liveRates } from '../common/db/live-rates';
import { TraderWalletWriteService } from './trader-wallet-write.service';
import type {
  ProductTraderDuesModel,
  SaveProductTraderDuesInput,
} from './trader-wallet.models';

interface ProductCountry {
  id: number;
  code: string;
  nameEn: string;
  nameAr: string;
  currencyCode: string;
}

/**
 * "Due Trader" on a product (140): what one sold piece pays the trader, per
 * country. Not cached, because the dialog edits exactly what it shows. No public
 * page reads it, so nothing is published to the storefront.
 */
@Injectable()
export class TraderDueService {
  constructor(
    private readonly db: CatalogPrismaService,
    private readonly wallet: TraderWalletWriteService,
    private readonly activity: ActivityService,
  ) {}

  async get(productId: number): Promise<ProductTraderDuesModel> {
    await this.assertProduct(productId);
    const [countries, dues, rates, traders] = await Promise.all([
      this.productCountries(productId),
      this.db.traderDue.findMany({ where: { productId } }),
      liveRates(this.db),
      this.db.productTrader.findMany({
        where: { productId, trader: { deletedAt: null } },
        select: { trader: { select: { name: true } } },
        orderBy: { traderId: 'asc' },
      }),
    ]);
    const due = new Map(dues.map((d) => [d.countryId, d]));
    return {
      rows: countries.map((c) => ({
        countryId: c.id,
        countryCode: c.code,
        nameEn: c.nameEn,
        nameAr: c.nameAr,
        amount: due.get(c.id)?.amount.toFixed(2) ?? null,
        currencyCode: due.get(c.id)?.currencyCode ?? c.currencyCode,
      })),
      currencies: [...rates]
        .map(([code, rate]) => ({ code, rate: rate.toFixed(6) }))
        .sort((a, b) => a.code.localeCompare(b.code)),
      traders: traders.map((t) => t.trader.name),
    };
  }

  /** All rows or none. A null amount clears the country. */
  async save(
    input: SaveProductTraderDuesInput,
    actorId: bigint,
  ): Promise<boolean> {
    const { productId, rows } = input;
    await this.assertProduct(productId);
    const countries = new Map(
      (await this.productCountries(productId)).map((c) => [c.id, c]),
    );
    const rates = await liveRates(
      this.db,
      rows.map((r) => r.currencyCode),
    );
    const seen = new Set<number>();
    for (const r of rows) {
      if (!countries.has(r.countryId) || seen.has(r.countryId)) {
        throw AppException.validation(
          'This product is not sold in one of these countries. Reload and try again.',
        );
      }
      seen.add(r.countryId);
      if (r.amount != null && !rates.has(r.currencyCode)) {
        throw AppException.validation(
          `There is no exchange rate for ${r.currencyCode}.`,
        );
      }
    }

    const before = await this.db.traderDue.findMany({ where: { productId } });
    await this.db.$transaction(
      rows.map((r) => {
        const key = { productId, countryId: r.countryId };
        if (r.amount == null)
          return this.db.traderDue.deleteMany({ where: key });
        const value = {
          amount: r.amount,
          currencyCode: r.currencyCode,
          updatedBy: actorId,
        };
        return this.db.traderDue.upsert({
          where: { productId_countryId: key },
          create: { ...key, ...value },
          update: value,
        });
      }),
    );
    await this.wallet.invalidate();

    const old = new Map(
      before.map((d) => [
        d.countryId,
        `${d.amount.toFixed(2)} ${d.currencyCode}`,
      ]),
    );
    const diff: Record<string, [string | null, string | null]> = {};
    for (const r of rows) {
      const was = old.get(r.countryId) ?? null;
      const now =
        r.amount == null
          ? null
          : `${new Prisma.Decimal(r.amount).toFixed(2)} ${r.currencyCode}`;
      if (was !== now) {
        diff[countries.get(r.countryId)?.code ?? r.countryId] = [was, now];
      }
    }
    if (Object.keys(diff).length > 0) {
      this.activity.record({
        action: 'product.trader_due_changed',
        entityType: 'product',
        entityId: productId,
        summary: `Trader due amounts changed for product #${productId}`,
        diff,
        actorId,
      });
    }
    return true;
  }

  private async assertProduct(id: number): Promise<void> {
    const p = await this.db.product.findFirst({
      where: { id, deletedAt: null },
      select: { id: true },
    });
    if (!p) throw AppException.notFound('That product does not exist.');
  }

  /** One row per country, however many SKUs the product has in it. */
  private productCountries(productId: number): Promise<ProductCountry[]> {
    return this.db.country.findMany({
      where: {
        deletedAt: null,
        skus: { some: { productId, deletedAt: null } },
      },
      select: {
        id: true,
        code: true,
        nameEn: true,
        nameAr: true,
        currencyCode: true,
      },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
    });
  }
}
