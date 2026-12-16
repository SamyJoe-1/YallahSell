import type { CatalogPrismaService } from '../../prisma/catalog-prisma.service';
import { Prisma } from '../../prisma/catalog/generated';

type Db = Prisma.TransactionClient | CatalogPrismaService;

/**
 * Live rate (units per 1 USD) of each currency, from `countries`. A currency
 * nobody has a usable rate for is simply absent. Omit `currencies` for all.
 */
export async function liveRates(
  db: Db,
  currencies?: readonly string[],
): Promise<Map<string, Prisma.Decimal>> {
  const out = new Map([['USD', new Prisma.Decimal(1)]]);
  const wanted = currencies
    ? [...new Set(currencies)].filter((c) => c !== 'USD')
    : null;
  if (wanted?.length === 0) return out;
  const rows = await db.country.findMany({
    where: {
      exchangeRate: { gt: 0 },
      // Asked for by name: an archived country's rate still converts old money.
      ...(wanted ? { currencyCode: { in: wanted } } : { deletedAt: null }),
    },
    select: {
      currencyCode: true,
      exchangeRate: true,
      active: true,
      deletedAt: true,
    },
    orderBy: { id: 'asc' },
  });
  // Several countries can share a currency: prefer a live, active one.
  const rank = (r: (typeof rows)[number]): number =>
    (r.deletedAt ? 2 : 0) + (r.active ? 0 : 1);
  rows.sort((a, b) => rank(a) - rank(b));
  for (const r of rows) {
    if (!out.has(r.currencyCode)) out.set(r.currencyCode, r.exchangeRate);
  }
  return out;
}
