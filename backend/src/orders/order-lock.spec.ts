import { FinalPriceRequestsService } from './final-price-requests.service';
import { OrderItemsService } from './order-items.service';
import { OrderMutationsService } from './order-mutations.service';

/** Products and prices are locked by the row read under the lock, and a price
 *  request nobody answered is closed the moment the price locks. */
/* eslint-disable @typescript-eslint/no-explicit-any */
function world(o: { status: string; type?: string; parcel?: boolean; total?: number }) {
  const cancelled: any[] = [];
  const sql: string[] = [];
  const amount = { lessThanOrEqualTo: (n: number) => (o.total ?? 100) <= n };
  const tx = {
    $queryRaw: async (q: TemplateStringsArray) => {
      const text = q.join('?');
      sql.push(text);
      if (text.includes('qs_shipments')) return o.parcel ? [{ id: 1n }] : [];
      return [{ status: o.status, type: o.type ?? 'full_operation', call_center_on: 1, logistic_on: 1 }];
    },
    order: {
      findFirst: async () => ({ id: 1n, merchantKey: 0n, countryId: 1 }),
      findUniqueOrThrow: async () => ({ finalTotal: null, grandTotal: amount }),
      updateMany: async () => ({ count: 1 }),
    },
    orderFinalPriceRequest: {
      updateMany: async (a: any) => (cancelled.push(a), { count: 1 }),
    },
  };
  return { tx, cancelled, sql };
}
const items = Object.create(OrderItemsService.prototype) as any;
const mutations = Object.create(OrderMutationsService.prototype) as any;

describe('product edits', () => {
  it('lock the order row before deciding', async () => {
    const w = world({ status: 'confirmed' });
    await expect(items.openOrder(w.tx, 1n)).resolves.toMatchObject({ status: 'confirmed' });
    expect(w.sql[0]).toContain('FOR UPDATE');
  });

  it.each([
    [{ status: 'confirmed', type: 'call_center' }, /Reset/],
    [{ status: 'dip' }, /Reset/],
    [{ status: 'pending', parcel: true }, /QS parcel/],
  ])('are refused on %j', async (o, message) => {
    await expect(items.openOrder(world(o).tx, 1n)).rejects.toThrow(message);
  });

  it('cannot bring a confirmed order down to 0, a pending one can', async () => {
    const { tx } = world({ status: 'confirmed', total: 0 });
    await expect(items.assertStillPriced(tx, { id: 1n, status: 'confirmed' })).rejects.toThrow(/price of 0/);
    await expect(items.assertStillPriced(tx, { id: 1n, status: 'pending' })).resolves.toBeUndefined();
  });
});

describe('a waiting price request', () => {
  const move = async (type: string, from: string, to: string) => {
    const w = world({ status: from, type });
    await mutations.moveStatus(
      { ...w.tx, order: w.tx.order },
      { id: 1n, status: from, epoch: 0, type, callCenterOn: true, logisticOn: true },
      to,
    );
    return w.cancelled;
  };

  it.each([
    ['full_operation', 'wfd', 'dip'],
    ['full_operation', 'wfd', 'cancelled'],
    ['call_center', 'processing', 'confirmed'],
  ])('%s %s to %s cancels it', async (type, from, to) => {
    const [call] = await move(type, from, to);
    expect(call.where).toEqual({ orderId: 1n, status: 'pending' });
    expect(call.data).toMatchObject({ status: 'rejected' });
    expect(call.data.rejectReason).toMatch(/^Cancelled automatically/);
  });

  it.each([
    ['full_operation', 'processing', 'confirmed'],
    ['full_operation', 'confirmed', 'wfd'],
  ])('%s %s to %s keeps it', async (type, from, to) => {
    expect(await move(type, from, to)).toHaveLength(0);
  });

  it('cannot be filed in DIP', async () => {
    const w = world({ status: 'dip' });
    const svc = Object.create(FinalPriceRequestsService.prototype) as any;
    svc.items = items;
    svc.actorLabels = { labelFor: async () => 'x' };
    svc.db = { $transaction: (cb: any) => cb(w.tx) };
    await expect(svc.request(1n, '150', 1n)).rejects.toThrow(/DIP/);
  });
});
