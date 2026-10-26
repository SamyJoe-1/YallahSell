import {
  describeProduct,
  listKey,
  planProduct,
  type ListSnap,
  type Op,
  type PlanResult,
  type ProductSnap,
  type RowSnap,
} from './sku-seeder.plan';

let seq = 0;
function row(over: Partial<RowSnap>): RowSnap {
  return {
    id: String(++seq),
    code: 'SA-X',
    saleType: 'dropshipping',
    merchantId: null,
    sellerOwned: false,
    countryId: 1,
    stock: 0,
    virtualStock: 0,
    onRequest: true,
    active: true,
    varietyKey: '',
    varietyJson: null,
    traderPrice: '10.00',
    traderId: null,
    shippingLaneId: null,
    showPrice: null,
    rowsOnCode: 1,
    orderCount: 0,
    ...over,
  };
}
const svc = (over: Partial<RowSnap>): RowSnap => row({ saleType: 'wholesale', merchantId: '132', traderPrice: null, ...over });

function snap(rows: RowSnap[], over: Partial<ProductSnap> = {}): ProductSnap {
  const lists: Record<string, ListSnap> = {};
  for (const r of rows) {
    const k = listKey(r.countryId, r.code);
    (lists[k] ??= { productId: 7, seats: [] }).seats.push({
      rowId: r.id,
      saleType: r.saleType,
      merchantId: r.merchantId,
      varietyKey: r.varietyKey,
    });
  }
  return { productId: 7, found: true, deleted: false, rows, productOrderCount: 0, lists, ...over };
}

const kinds = (p: PlanResult): string[] => (p.pass ? p.ops.map((o: Op) => `${o.kind}:${o.lane}`) : []);

describe('sku-seeder planner', () => {
  const csv = { mega: 50, clickshare: 20 };

  it('already shaped: only stock ops, and none when stock already matches', () => {
    const d = row({ code: 'SA-X' });
    const s = svc({ code: 'CS-SA-X' });
    expect(kinds(planProduct(snap([d, s]), csv))).toEqual(['stock:dropshipping', 'stock:services']);
    const ok = planProduct(
      snap([{ ...d, stock: 50, virtualStock: 50, onRequest: false }, { ...s, stock: 20, virtualStock: 20, onRequest: false }]),
      csv,
    );
    expect(ok.pass && ok.alreadyDone).toBe(true);
  });

  it('drop only, plain code → create services CS-<code>', () => {
    const p = planProduct(snap([row({ code: 'SA-ET006' })]), csv);
    expect(kinds(p)).toEqual(['create:services', 'stock:dropshipping', 'stock:services']);
    if (p.pass) {
      expect(p.final.svcCode).toBe('CS-SA-ET006');
      expect(p.notes).toEqual([]);
    }
  });

  it('drop only wearing CS- → rename drop (decision: rename row, create services)', () => {
    const p = planProduct(snap([row({ code: 'CS-SA-17-KC-791' })]), csv);
    expect(kinds(p).slice(0, 2)).toEqual(['rename:dropshipping', 'create:services']);
    if (p.pass) {
      expect(p.final).toMatchObject({ dropCode: 'SA-17-KC-791', svcCode: 'CS-SA-17-KC-791' });
    }
  });

  it('services only, no CS- → rename to CS-, create drop at 0.00 with show_price=false and a note', () => {
    const p = planProduct(snap([svc({ code: 'SA-HG1' })]), csv);
    expect(kinds(p).slice(0, 2)).toEqual(['rename:services', 'create:dropshipping']);
    if (p.pass) {
      const c = p.ops.find((o) => o.kind === 'create');
      expect(c).toMatchObject({ traderPrice: '0.00', showPrice: false, code: 'SA-HG1' });
      expect(p.notes[0]).toMatch(/NO TRADER PRICE/);
    }
  });

  it('services only already CS- → only creates the drop', () => {
    const p = planProduct(snap([svc({ code: 'CS-SA-HG1', traderPrice: '5.00' })]), csv);
    expect(kinds(p)[0]).toBe('create:dropshipping');
    if (p.pass) expect(p.ops[0]).toMatchObject({ traderPrice: '5.00', code: 'SA-HG1' });
  });

  it('two SKUs inside one type → variants, not passed', () => {
    const p = planProduct(snap([row({ code: 'A' }), row({ code: 'B' })]), csv);
    expect(p).toMatchObject({ pass: false });
    expect(!p.pass && p.reason).toMatch(/variants/i);
  });

  it('a wholesale row of another merchant is not counted', () => {
    const other = row({ saleType: 'wholesale', merchantId: '999', code: 'ZZ', traderPrice: null });
    const p = planProduct(snap([row({ code: 'SA-X' }), other]), csv);
    expect(p.pass).toBe(true);
    expect(describeProduct(snap([row({ code: 'SA-X' }), other])).skusCount).toBe(1);
  });

  it('only a foreign-merchant SKU → "no SKUs" (treated as having none)', () => {
    const p = planProduct(snap([row({ saleType: 'wholesale', merchantId: '999', code: 'ZZ', traderPrice: null })]), csv);
    expect(!p.pass && p.reason).toMatch(/no SKUs/i);
  });

  it('active orders, deleted or missing product, seller shares are refused', () => {
    expect(planProduct(snap([row({})], { productOrderCount: 2 }), csv)).toMatchObject({ pass: false });
    expect(planProduct(snap([row({})], { deleted: true }), csv)).toMatchObject({ pass: false });
    expect(planProduct(snap([], { found: false }), csv)).toMatchObject({ pass: false });
    expect(planProduct(snap([row({ sellerOwned: true })]), csv)).toMatchObject({ pass: false });
  });

  it('a target code owned by another product is refused', () => {
    const s = snap([row({ code: 'SA-X' })]);
    s.lists[listKey(1, 'CS-SA-X')] = { productId: 99, seats: [] };
    const p = planProduct(s, csv);
    expect(!p.pass && p.reason).toMatch(/product #99/);
  });

  it('swapped codes are refused, not improvised', () => {
    const p = planProduct(snap([row({ code: 'CS-SA-X' }), svc({ code: 'SA-X' })]), csv);
    expect(!p.pass && p.reason).toMatch(/swapped/i);
  });

  it('invalid CSV stock is refused', () => {
    expect(planProduct(snap([row({})]), { mega: -1, clickshare: 0 })).toMatchObject({ pass: false });
  });

  it('inactive rows are re-activated', () => {
    const p = planProduct(snap([row({ code: 'SA-X', active: false }), svc({ code: 'CS-SA-X' })]), csv);
    expect(kinds(p)).toContain('activate:dropshipping');
  });
});
