import type { ConfigService } from '@nestjs/config';
import { Locale } from '../catalog/catalog.models';
import type { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { NO_FILTERS } from './custom-platform.filters';
import { CustomPlatformSource } from './custom-platform.source';

describe('products feed source', () => {
  it('never sends a product whose SKUs were switched off between the two reads', async () => {
    const row = { title_ar: 'x', title_en: 'x', title_ru: 'x', details: null, images: null, thumbnail: null };
    const sku = { product_id: 2, code: 'A', trader_price: '5', stock: 1, country: 'SA', currency: 'SAR', variety_key: '' };
    const db = {
      $queryRaw: (q: TemplateStringsArray): Promise<unknown[]> =>
        Promise.resolve(q.join('?').includes('trader_price') ? [sku] : [{ id: 1, ...row }, { id: 2, ...row }]),
    };
    const source = new CustomPlatformSource(
      db as unknown as CatalogPrismaService,
      { get: () => '' } as unknown as ConfigService,
    );
    const scope = { locale: Locale.en, merchantId: null, filters: NO_FILTERS };
    expect((await source.all(scope)).map((p) => p.id)).toEqual(['2']);
    expect((await source.sample(scope, 10)).map((p) => p.id)).toEqual(['2']);
  });
});
