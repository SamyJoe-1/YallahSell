/**
 * Pure decision logic of the SKU seeder — no I/O, so every rule is unit-tested
 * (sku-seeder.plan.spec.ts) and the dry-run and the real run cannot disagree:
 * both call exactly this on a fresh snapshot.
 *
 * Vocabulary: "drop" = sale_type 'dropshipping' (fed by the Mega Deal stock),
 * "services" = sale_type 'wholesale' owned by merchant #132 (fed by ClickShare).
 * A wholesale row of any OTHER merchant is invisible here — not counted, not
 * touched — exactly as the owner specified.
 */

export const SERVICES_MERCHANT_ID = '132';
export const SKU_CODE_MAX = 64;

export type Lane = 'dropshipping' | 'services';

export interface RowSnap {
  id: string;
  code: string;
  saleType: 'dropshipping' | 'wholesale';
  merchantId: string | null;
  /** ownerKey != 0 — a seller's private share of our stock. Never ours to edit. */
  sellerOwned: boolean;
  countryId: number;
  stock: number;
  virtualStock: number;
  onRequest: boolean;
  active: boolean;
  varietyKey: string;
  varietyJson: string | null;
  traderPrice: string | null;
  traderId: number | null;
  shippingLaneId: number | null;
  showPrice: boolean | null;
  /** Live rows sharing this row's code (any lane) — the report's SKU "count". */
  rowsOnCode: number;
  /** Orders that are neither cancelled nor archived and carry this row. */
  orderCount: number;
}

export interface ListSeat {
  rowId: string;
  saleType: 'dropshipping' | 'wholesale';
  merchantId: string | null;
  varietyKey: string;
}

export interface ListSnap {
  productId: number;
  seats: ListSeat[];
}

export interface ProductSnap {
  productId: number;
  found: boolean;
  deleted: boolean;
  /** Live rows only (deleted_at IS NULL). */
  rows: RowSnap[];
  /** Orders (non-cancelled, non-archived) on ANY row of the product, deleted rows included. */
  productOrderCount: number;
  /** sku_list entries by `${countryId}|${code.toLowerCase()}` — MySQL compares codes case-insensitively. */
  lists: Record<string, ListSnap>;
}

export const listKey = (countryId: number, code: string): string => `${countryId}|${code.toLowerCase()}`;

export function laneOf(r: RowSnap): Lane | null {
  if (r.saleType === 'dropshipping') return 'dropshipping';
  if (r.merchantId === SERVICES_MERCHANT_ID) return 'services';
  return null;
}

export const stripCs = (code: string): string => code.replace(/^cs-/i, '');

// ── Stage 1: what exists ────────────────────────────────────────────────────

export interface SkuInfo {
  sku: string;
  stock: number;
  type: Lane;
  count: number;
  orders: boolean;
}

export interface ProductInfo {
  productId: number;
  /** true = the product exists and is NOT deleted. */
  status: boolean;
  type: 'dropshipping' | 'services' | 'both' | 'none';
  skusCount: number;
  /** More than one SKU inside a single type. */
  variants: boolean;
  skus: SkuInfo[];
}

export function describeProduct(snap: ProductSnap): ProductInfo {
  const counted = snap.rows.filter((r) => laneOf(r) !== null);
  const drop = counted.filter((r) => laneOf(r) === 'dropshipping');
  const svc = counted.filter((r) => laneOf(r) === 'services');
  return {
    productId: snap.productId,
    status: snap.found && !snap.deleted,
    type: drop.length > 0 && svc.length > 0 ? 'both' : drop.length > 0 ? 'dropshipping' : svc.length > 0 ? 'services' : 'none',
    skusCount: counted.length,
    variants: drop.length > 1 || svc.length > 1,
    skus: counted.map((r) => ({
      sku: r.code,
      stock: r.stock,
      type: laneOf(r) as Lane,
      count: r.rowsOnCode,
      orders: r.orderCount > 0,
    })),
  };
}

// ── Stage 2: what to do ─────────────────────────────────────────────────────

export type Op =
  | { kind: 'rename'; lane: Lane; rowId: string; from: string; to: string }
  | { kind: 'create'; lane: Lane; code: string; template: RowSnap; traderPrice: string | null; showPrice: boolean | null }
  | { kind: 'activate'; lane: Lane }
  | { kind: 'stock'; lane: Lane; target: number };

export type PlanResult =
  | { pass: false; reason: string }
  | {
      pass: true;
      ops: Op[];
      final: { dropCode: string; svcCode: string; dropStock: number; svcStock: number };
      notes: string[];
      /** Nothing to change — already in the target shape. */
      alreadyDone: boolean;
    };

const fail = (reason: string): PlanResult => ({ pass: false, reason });

/** Why a target code cannot be taken by `rowId` (null = a row about to be created). */
function codeProblem(
  snap: ProductSnap,
  countryId: number,
  code: string,
  rowId: string | null,
  varietyKey: string,
  /** Rows already scheduled to leave their current code earlier in this plan. */
  leaving: ReadonlySet<string>,
): string | null {
  if (!code) return 'a target SKU code would be empty';
  if (code.length > SKU_CODE_MAX) return `target SKU "${code}" is longer than ${SKU_CODE_MAX} characters`;
  const list = snap.lists[listKey(countryId, code)];
  if (!list) return null;
  if (list.productId !== snap.productId) return `target SKU "${code}" already belongs to product #${list.productId}`;
  const others = list.seats.filter((s) => s.rowId !== rowId && !leaving.has(s.rowId));
  if (others.length > 0) return `target SKU "${code}" is already used by another row of this product`;
  if (list.seats.some((s) => s.varietyKey !== varietyKey)) return `target SKU "${code}" is used for a different variant`;
  return null;
}

export function planProduct(snap: ProductSnap, csv: { mega: number; clickshare: number }): PlanResult {
  if (!snap.found) return fail('Product does not exist');
  if (snap.deleted) return fail('Product is deleted');
  if (!Number.isInteger(csv.mega) || csv.mega < 0 || !Number.isInteger(csv.clickshare) || csv.clickshare < 0) {
    return fail('CSV stock is not a non-negative integer');
  }
  if (snap.rows.some((r) => r.sellerOwned)) return fail('Product has seller-owned share rows');

  const drops = snap.rows.filter((r) => laneOf(r) === 'dropshipping');
  const svcs = snap.rows.filter((r) => laneOf(r) === 'services');
  const total = drops.length + svcs.length;
  if (total === 0) return fail('Product has no SKUs');
  if (drops.length > 1 || svcs.length > 1) {
    return fail(`Has variants (${drops.length} drop-shipping + ${svcs.length} services SKUs; max 1 per type)`);
  }
  if (snap.productOrderCount > 0) return fail(`Linked to ${snap.productOrderCount} active order(s)`);

  const drop = drops[0] ?? null;
  const svc = svcs[0] ?? null;
  const counted = [drop, svc].filter((r): r is RowSnap => r !== null);
  if (new Set(counted.map((r) => r.countryId)).size > 1) return fail('SKUs sit in different countries');
  const countryId = counted[0].countryId;
  if (new Set(counted.map((r) => r.varietyKey)).size > 1) return fail('The two SKUs are different variants');

  // The base code is the drop code without any CS- prefix; services = CS- + base.
  const base = stripCs((drop ?? svc)!.code.trim());
  const dropTarget = base;
  const svcTarget = `CS-${base}`;
  const varietyKey = counted[0].varietyKey;

  // A true swap (drop wears the CS- code, services wears the plain one) cannot be
  // done as two renames without a temporary code — refuse rather than improvise.
  if (
    drop && svc &&
    drop.code.toLowerCase() !== dropTarget.toLowerCase() &&
    svc.code.toLowerCase() === dropTarget.toLowerCase() &&
    drop.code.toLowerCase() === svcTarget.toLowerCase()
  ) {
    return fail('Drop and services codes are swapped — needs a manual fix');
  }

  const ops: Op[] = [];
  const notes: string[] = [];
  const leaving = new Set<string>();

  // Renames first (drop before services: the services target may be the drop's old code).
  if (drop && drop.code !== dropTarget) {
    const p = codeProblem(snap, countryId, dropTarget, drop.id, varietyKey, leaving);
    if (p) return fail(p);
    ops.push({ kind: 'rename', lane: 'dropshipping', rowId: drop.id, from: drop.code, to: dropTarget });
    leaving.add(drop.id);
  }
  if (svc && svc.code !== svcTarget) {
    const p = codeProblem(snap, countryId, svcTarget, svc.id, varietyKey, leaving);
    if (p) return fail(p);
    ops.push({ kind: 'rename', lane: 'services', rowId: svc.id, from: svc.code, to: svcTarget });
    leaving.add(svc.id);
  }

  // Creates: the missing lane is cloned from the only row that exists.
  if (!svc) {
    const p = codeProblem(snap, countryId, svcTarget, null, varietyKey, leaving);
    if (p) return fail(p);
    const price = drop!.traderPrice;
    if (price === null) notes.push('NO TRADER PRICE on the source row: services SKU created without price, show_price=false');
    ops.push({ kind: 'create', lane: 'services', code: svcTarget, template: drop!, traderPrice: price, showPrice: price === null ? false : drop!.showPrice });
  }
  if (!drop) {
    const p = codeProblem(snap, countryId, dropTarget, null, varietyKey, leaving);
    if (p) return fail(p);
    const price = svc!.traderPrice;
    if (price === null) notes.push('NO TRADER PRICE: drop-shipping SKU created at 0.00 (DB requires one), show_price=false — price it');
    ops.push({ kind: 'create', lane: 'dropshipping', code: dropTarget, template: svc!, traderPrice: price ?? '0.00', showPrice: price === null ? false : svc!.showPrice });
  }

  // Visibility + stock on the final pair.
  for (const [lane, row, target] of [
    ['dropshipping', drop, csv.mega],
    ['services', svc, csv.clickshare],
  ] as const) {
    if (row && !row.active) ops.push({ kind: 'activate', lane });
    if (!row || row.stock !== target || row.virtualStock !== target || row.onRequest) {
      ops.push({ kind: 'stock', lane, target });
    }
  }

  return {
    pass: true,
    ops,
    final: { dropCode: dropTarget, svcCode: svcTarget, dropStock: csv.mega, svcStock: csv.clickshare },
    notes,
    alreadyDone: ops.length === 0,
  };
}
