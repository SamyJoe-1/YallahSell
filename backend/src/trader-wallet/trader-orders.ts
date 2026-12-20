import type { Prisma } from '../prisma/catalog/generated';
import type { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { resolveTrader } from './trader-wallet.calc';

/**
 * "Whose line is this?" for the orders screens (the Trader filter and the
 * export's Trader column), by the same rule the wallet pays by
 * (`resolveTrader`). Read from the links as they are now.
 */

/** Live trader links and saved due traders of these products. */
async function attribution(db: CatalogPrismaService, productIds: number[]) {
  const [links, dues] = await Promise.all([
    db.productTrader.findMany({
      where: { productId: { in: productIds }, trader: { deletedAt: null } },
      select: {
        productId: true,
        traderId: true,
        trader: { select: { name: true } },
      },
    }),
    db.traderDue.findMany({
      where: { productId: { in: productIds } },
      select: { productId: true, countryId: true, traderId: true },
    }),
  ]);
  const linked = new Map<number, number[]>();
  for (const l of links) {
    linked.set(l.productId, [...(linked.get(l.productId) ?? []), l.traderId]);
  }
  return { linked, dues, names: links };
}

/** The `order_items` that are this trader's. Null = he has none. */
export async function traderItemsWhere(
  db: CatalogPrismaService,
  traderId: number,
): Promise<Prisma.OrderItemWhereInput | null> {
  const mine = await db.productTrader.findMany({
    where: { traderId, trader: { deletedAt: null } },
    select: { productId: true },
  });
  if (mine.length === 0) return null;
  const { linked, dues } = await attribution(
    db,
    mine.map((m) => m.productId),
  );

  const or: Prisma.OrderItemWhereInput[] = [];
  const only: number[] = [];
  const bySku: number[] = [];
  for (const { productId } of mine) {
    const on = linked.get(productId) ?? [];
    // Countries where the saved due trader decides, whatever the SKU says.
    const decided = dues.filter(
      (d) =>
        d.productId === productId &&
        d.traderId !== null &&
        on.includes(d.traderId),
    );
    const paidHere = decided
      .filter((d) => d.traderId === traderId)
      .map((d) => d.countryId);
    if (paidHere.length) {
      or.push({ productId, sku: { countryId: { in: paidHere } } });
    }
    const elsewhere = decided.map((d) => d.countryId);
    if (elsewhere.length === 0) {
      (on.length === 1 ? only : bySku).push(productId);
    } else {
      or.push({
        productId,
        sku: {
          countryId: { notIn: elsewhere },
          ...(on.length === 1 ? {} : { traderId }),
        },
      });
    }
  }
  if (only.length) or.push({ productId: { in: only } });
  if (bySku.length)
    or.push({ productId: { in: bySku }, sku: { traderId } });
  return or.length ? { OR: or } : null;
}

export interface TraderLine {
  productId: number;
  countryId: number;
  skuTraderId: number | null;
}

/** Names the trader of each line; '' when nobody is. */
export async function traderNames(
  db: CatalogPrismaService,
  lines: readonly TraderLine[],
): Promise<(line: TraderLine) => string> {
  const ids = [...new Set(lines.map((l) => l.productId))];
  if (ids.length === 0) return () => '';
  const { linked, dues, names } = await attribution(db, ids);
  const name = new Map(names.map((n) => [n.traderId, n.trader.name]));
  const due = new Map(
    dues.map((d) => [`${d.productId}:${d.countryId}`, d.traderId]),
  );
  return (l) => {
    const id = resolveTrader(
      linked.get(l.productId) ?? [],
      due.get(`${l.productId}:${l.countryId}`) ?? null,
      l.skuTraderId,
    );
    return id === null ? '' : (name.get(id) ?? '');
  };
}
