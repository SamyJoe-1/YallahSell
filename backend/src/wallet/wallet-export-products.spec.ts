import { WalletService } from './wallet.service';

const item = (
  orderId: bigint,
  titleEn: string | null,
  titleAr = '',
): object => ({
  orderId,
  sku: { products: { titleEn, titleAr } },
});

function service(items: object[]): { svc: WalletService; findMany: jest.Mock } {
  const findMany = jest.fn().mockResolvedValue(items);
  const svc = Object.create(WalletService.prototype) as WalletService;
  Object.assign(svc, { db: { orderItem: { findMany } } });
  return { svc, findMany };
}

describe('wallet export: Product column', () => {
  it('names each product of the order once, first line first', async () => {
    const { svc, findMany } = service([
      item(1n, 'Lamp'),
      item(1n, 'Bag'),
      item(1n, 'Lamp'),
      item(2n, '', 'مصباح'),
    ]);
    const out = await svc.productsByOrder([
      { orderId: '1' },
      { orderId: '1' },
      { orderId: '2' },
      { orderId: null },
    ]);
    expect(out.get('1')).toBe('Lamp, Bag');
    expect(out.get('2')).toBe('مصباح');
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it('reads nothing when no row belongs to an order', async () => {
    const { svc, findMany } = service([]);
    expect((await svc.productsByOrder([{ orderId: null }])).size).toBe(0);
    expect(findMany).not.toHaveBeenCalled();
  });
});
