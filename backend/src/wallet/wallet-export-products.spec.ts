import { WalletService } from './wallet.service';

const item = (
  orderId: bigint,
  qty: number,
  titleEn: string | null,
  titleAr = '',
): object => ({
  orderId,
  qty,
  sku: { products: { titleEn, titleAr } },
});

function service(items: object[]): { svc: WalletService; findMany: jest.Mock } {
  const findMany = jest.fn().mockResolvedValue(items);
  const svc = Object.create(WalletService.prototype) as WalletService;
  Object.assign(svc, { db: { orderItem: { findMany } } });
  return { svc, findMany };
}

describe('wallet export: Product column', () => {
  it('merges the products of an order into one value, adding up repeats', async () => {
    const { svc, findMany } = service([
      item(1n, 2, 'Lamp'),
      item(1n, 1, 'Bag'),
      item(1n, 1, 'Lamp'),
      item(2n, 1, '', 'مصباح'),
    ]);
    const out = await svc.productsByOrder([
      { orderId: '1' },
      { orderId: '1' },
      { orderId: '2' },
      { orderId: null },
    ]);
    expect(out.get('1')).toBe('x3 Lamp / x1 Bag');
    expect(out.get('2')).toBe('x1 مصباح');
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('reads nothing when no row belongs to an order', async () => {
    const { svc, findMany } = service([]);
    expect((await svc.productsByOrder([{ orderId: null }])).size).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });
});
