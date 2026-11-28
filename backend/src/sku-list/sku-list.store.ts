import { Prisma } from '../prisma/catalog/generated';
import { AppException } from '../common/errors/app.exception';

/**
 * 073 — the ONE set of transaction helpers that touch `sku_list`. Every stock
 * writer calls these inside its own transaction, so a row and its physical
 * total can never commit apart. See sku-list.math.ts for the rules.
 *
 * Raw SQL on purpose where it matters: `stock = stock + ?` is a single atomic
 * statement under the row lock the caller's UPDATE of product_skus already
 * holds on the same physical SKU's rows — no read-modify-write window.
 */

type Tx = Prisma.TransactionClient;

/** Add `delta` to each physical total. Deltas of 0 are skipped. */
export async function moveTotals(
  tx: Tx,
  deltas: ReadonlyMap<bigint, number> | Array<[bigint, number]>,
): Promise<void> {
  const merged = new Map<bigint, number>();
  for (const [id, d] of deltas instanceof Map ? deltas.entries() : deltas) {
    merged.set(id, (merged.get(id) ?? 0) + d);
  }
  // Ascending id = the same lock order everywhere → no deadlock between two
  // transactions touching the same pair of SKUs.
  for (const id of [...merged.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    const d = merged.get(id)!;
    if (d === 0) continue;
    await tx.$executeRaw`UPDATE sku_list SET stock = stock + ${d} WHERE id = ${id}`;
  }
}

/**
 * Keep `product_country_offers.available_units` (what the Products list and the
 * storefront read) in step with a stock move on `product_skus`.
 *
 * A DELTA, not a re-SUM: under REPEATABLE READ two orders on different SKUs of
 * the same product would each aggregate a snapshot that misses the other's
 * commit and the last writer would store a stale total. An atomic
 * `available_units + d` is correct under any interleaving.
 *
 * Counts only what the rollup counts — platform stock (owner_key = 0), active,
 * not deleted. Offers are locked in ascending (product, country) order, after
 * the SKU rows and the sku_list totals (the same order `adjustStock` uses).
 */
export async function moveOfferUnits(
  tx: Tx,
  moves: ReadonlyArray<[bigint, number]>,
): Promise<void> {
  const skuIds = moves.filter(([, d]) => d !== 0).map(([id]) => id);
  if (skuIds.length === 0) return;
  const rows = await tx.productSku.findMany({
    where: { id: { in: skuIds }, ownerKey: 0, active: true, deletedAt: null },
    select: { id: true, productId: true, countryId: true },
  });
  const delta = new Map<string, { productId: number; countryId: number; d: number }>();
  const byId = new Map(moves);
  for (const r of rows) {
    const k = `${r.productId}:${r.countryId}`;
    const cur = delta.get(k) ?? { productId: r.productId, countryId: r.countryId, d: 0 };
    cur.d += byId.get(r.id) ?? 0;
    delta.set(k, cur);
  }
  const ordered = [...delta.values()].sort(
    (a, b) => a.productId - b.productId || a.countryId - b.countryId,
  );
  for (const { productId, countryId, d } of ordered) {
    if (d === 0) continue;
    await tx.$executeRaw`
      UPDATE product_country_offers
         SET available_units = CAST(GREATEST(CAST(available_units AS SIGNED) + ${d}, 0) AS UNSIGNED)
       WHERE product_id = ${productId} AND country_id = ${countryId}`;
  }
}

/** The sku_list ids of these product_skus rows, as a map row id → list id. */
export async function listIdsOf(
  tx: Tx,
  skuIds: readonly bigint[],
): Promise<Map<bigint, bigint>> {
  if (skuIds.length === 0) return new Map();
  const rows = await tx.productSku.findMany({
    where: { id: { in: [...skuIds] } },
    select: { id: true, skuListId: true },
  });
  return new Map(rows.map((r) => [r.id, r.skuListId]));
}

/**
 * Resolve (country, code) to its sku_list row, creating it when absent.
 *
 * Rules (the error text is what the admin reads):
 *   • a code belongs to ONE product — reusing another product's code is refused;
 *   • rows sharing a code are the same physical item, so they must be the same
 *     combination (variety) — checked against the code's live rows.
 */
export async function resolveOrCreate(
  tx: Tx,
  args: { countryId: number; code: string; productId: number; varietyKey: string },
): Promise<bigint> {
  const code = args.code.trim();
  if (!code) throw AppException.validation('A SKU code is required.');
  if (code.length > 64) {
    throw AppException.validation(`SKU "${code.slice(0, 20)}…" is longer than 64 characters.`);
  }
  const found = await tx.skuList.findUnique({
    where: { countryId_code: { countryId: args.countryId, code } },
    select: { id: true, productId: true },
  });
  if (found) {
    if (found.productId !== args.productId) {
      throw AppException.validation(
        `SKU "${code}" already belongs to product #${found.productId}. A code identifies one physical item — choose a different code.`,
      );
    }
    const other = await tx.productSku.findFirst({
      where: { skuListId: found.id, deletedAt: null, varietyKey: { not: args.varietyKey } },
      select: { varietyKey: true },
    });
    if (other) {
      throw AppException.validation(
        `SKU "${code}" is already used for a different variant (${other.varietyKey || 'no variant'}). Rows sharing a code must be the same item.`,
      );
    }
    return found.id;
  }
  try {
    const created = await tx.skuList.create({
      data: { countryId: args.countryId, code, productId: args.productId, stock: 0 },
      select: { id: true },
    });
    return created.id;
  } catch (e) {
    // Lost a create race on uq_sku_list_code — the other transaction's row is
    // the answer (re-checked for product ownership).
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return resolveOrCreate(tx, args);
    }
    throw e;
  }
}

/** Recompute the lane flags from the LIVE rows. */
export async function refreshFlags(tx: Tx, ids: Iterable<bigint>): Promise<void> {
  const list = [...new Set(ids)];
  if (list.length === 0) return;
  await tx.$executeRaw`
    UPDATE sku_list l
       SET l.is_dropshipping = EXISTS (SELECT 1 FROM product_skus s
             WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL AND s.sale_type = 'dropshipping'),
           l.is_services = EXISTS (SELECT 1 FROM product_skus s
             WHERE s.sku_list_id = l.id AND s.deleted_at IS NULL AND s.sale_type = 'wholesale')
     WHERE l.id IN (${Prisma.join(list)})`;
}

/**
 * A sku_list row left with NO product_skus rows at all (archived ones count —
 * they hold history and may be restored) is deleted, provided it holds nothing.
 * One still holding unallocated units is refused: those units would vanish.
 */
export async function dropOrphans(tx: Tx, ids: Iterable<bigint>): Promise<void> {
  const list = [...new Set(ids)];
  if (list.length === 0) return;
  const orphans = await tx.$queryRaw<{ id: bigint; code: string; stock: number }[]>`
    SELECT l.id, l.code, l.stock FROM sku_list l
     WHERE l.id IN (${Prisma.join(list)})
       AND NOT EXISTS (SELECT 1 FROM product_skus s WHERE s.sku_list_id = l.id)`;
  const holding = orphans.filter((o) => Number(o.stock) !== 0);
  if (holding.length > 0) {
    throw AppException.validation(
      `SKU "${holding[0].code}" would be left with ${holding[0].stock} unallocated units and no owner. Allocate them before changing its code.`,
    );
  }
  if (orphans.length > 0) {
    await tx.skuList.deleteMany({ where: { id: { in: orphans.map((o) => o.id) } } });
  }
}

/** Lock the owner rows, then the physical totals (ascending id); read both. */
export async function lockForAllocation(
  tx: Tx,
  skuListIds: readonly bigint[],
): Promise<
  Map<
    bigint,
    {
      code: string;
      productId: number;
      total: number;
      rows: Array<{ skuId: string; stock: number; ownerKey: bigint }>;
    }
  >
> {
  const out = new Map<
    bigint,
    { code: string; productId: number; total: number; rows: Array<{ skuId: string; stock: number; ownerKey: bigint }> }
  >();
  if (skuListIds.length === 0) return out;
  const ids = [...new Set(skuListIds)];
  // Lock order = every stock writer's: owner rows first, physical totals after.
  const rows = await tx.$queryRaw<{ id: bigint; sku_list_id: bigint; stock: number; owner_key: bigint }[]>`
    SELECT id, sku_list_id, stock, owner_key FROM product_skus
     WHERE sku_list_id IN (${Prisma.join(ids)}) AND deleted_at IS NULL
     ORDER BY id FOR UPDATE`;
  const lists = await tx.$queryRaw<{ id: bigint; code: string; product_id: number; stock: number }[]>`
    SELECT id, code, product_id, stock FROM sku_list
     WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE`;
  for (const l of lists) {
    out.set(l.id, { code: l.code, productId: Number(l.product_id), total: Number(l.stock), rows: [] });
  }
  for (const r of rows) {
    out.get(r.sku_list_id)?.rows.push({
      skuId: r.id.toString(),
      stock: Number(r.stock),
      ownerKey: BigInt(r.owner_key),
    });
  }
  return out;
}
