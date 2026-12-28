import { AdminCatalogService } from './admin.catalog.service';

/** Export Center rows must obey the filters, not only the product list behind them. */
describe('shopifyProducts export scope', () => {
  const sku = (code: string, saleType: string, countryId: number, stock = 5) => ({
    countryId,
    saleType,
    varietyKey: '',
    stock,
    traderPrice: null,
    skuList: { code },
    country: { code: countryId === 1 ? 'EG' : 'SA', nameEn: 'x', currencyCode: 'x' },
  });
  const skus = [
    sku('DROP-EG', 'dropshipping', 1),
    sku('DROP-SA', 'dropshipping', 2),
    sku('SERVICE-EG', 'wholesale', 1),
    sku('EMPTY-EG', 'dropshipping', 1, 0),
    sku('OFF-COUNTRY', 'dropshipping', 3),
  ];

  /** Applies the `where` the service asks Prisma for. */
  const matches = (row: Record<string, unknown>, where: Record<string, unknown>): boolean =>
    Object.entries(where).every(([key, want]) => {
      if (key === 'deletedAt' || key === 'active') return true;
      if (want !== null && typeof want === 'object') {
        const w = want as { gt?: number; equals?: number };
        if (w.gt !== undefined) return (row[key] as number) > w.gt;
        if (w.equals !== undefined) return row[key] === w.equals;
        return matches(row[key] as Record<string, unknown>, want as Record<string, unknown>);
      }
      return row[key] === want;
    });

  const service = Object.create(AdminCatalogService.prototype) as AdminCatalogService;
  Object.assign(service, {
    db: {
      product: {
        findMany: ({ select }: { select: { product_skus: { where: Record<string, unknown> } } }) =>
          Promise.resolve([
            {
              id: 1,
              slug: 'p',
              titleEn: 'P',
              status: 'accepted_admin',
              availability: true,
              images: null,
              offers: [{ countryId: 1 }, { countryId: 2 }],
              product_skus: skus.filter((s) => matches(s, select.product_skus.where)),
            },
          ]),
      },
    },
  });

  const codes = async (filters: Parameters<AdminCatalogService['shopifyProducts']>[2]) =>
    (await service.shopifyProducts([1], undefined, filters))[0].variants.map((v) => v.sku);

  it('leaves Services SKUs out of a drop-shipping export', async () => {
    expect(await codes({ saleType: 'dropshipping' })).toEqual(['DROP-EG', 'DROP-SA', 'EMPTY-EG']);
  });

  it('keeps only Services SKUs in a Services export', async () => {
    expect(await codes({ saleType: 'wholesale' })).toEqual(['SERVICE-EG']);
  });

  it('keeps only the filtered country', async () => {
    expect(await codes({ countryCode: 'sa' })).toEqual(['DROP-SA']);
  });

  it('keeps only SKUs with stock when filtered to in stock', async () => {
    expect(await codes({ saleType: 'dropshipping', inStock: true })).toEqual(['DROP-EG', 'DROP-SA']);
  });

  it('never exports a country switched off on the product', async () => {
    expect(await codes({})).not.toContain('OFF-COUNTRY');
  });
});
