import { CatalogSearchService } from './catalog.search.service';
import { Locale } from './catalog.models';

/**
 * Regression test for the crash seen in production logs:
 *
 *   TypeError: Cannot mix BigInt and other types, use explicit conversions
 *     at CatalogSearchService.rank
 *
 * `run()`'s second raw query (the one that fetches full rows for SKU-matched
 * ids not already found by title) selects a literal `0 AS score` — mysql2
 * returns that as a BigInt, not a Number, while the title query's real
 * `MATCH…AGAINST` score is a float. `rank()` does float arithmetic on
 * whatever `score` it's handed (`+= 100`, `+= 20 - …`), so a BigInt score
 * threw the moment a search matched a product ONLY by SKU code (not also by
 * title) — which used to be rare (SKU search was filtered to `dropshipping`
 * only) and became common once that filter was removed to let Services
 * products be found by their SKU code too.
 */
describe('CatalogSearchService.suggest — SKU-only match with a BigInt score', () => {
  function makeService(skuOnlyScore: unknown) {
    const titleQueryResult: unknown[] = []; // no title match at all
    const skuRowQueryResult = [
      {
        id: 7,
        slug: 'services-only-product',
        title_ar: 'منتج',
        title_en: 'Services Only Product',
        title_ru: 'Продукт',
        thumbnail: null,
        cat_ar: null,
        cat_en: null,
        cat_ru: null,
        score: skuOnlyScore, // the field under test: BigInt vs Number
      },
    ];
    const skuIdQueryResult = [{ product_id: 7 }];

    // `$queryRaw` is called as a tagged template three times inside one
    // `run()`: title FULLTEXT (empty here since expr matches nothing for our
    // query), the SKU product-id lookup, and the SKU rows fetch. Order
    // matches the source: title query first, then `skuProductIds` (called in
    // parallel but awaited via Promise.all so it resolves after/independent
    // of the title call), then the extra-ids row fetch.
    let call = 0;
    const queryRaw = jest.fn().mockImplementation(() => {
      call += 1;
      if (call === 1) return Promise.resolve(titleQueryResult); // title FULLTEXT
      if (call === 2) return Promise.resolve(skuIdQueryResult); // skuProductIds
      return Promise.resolve(skuRowQueryResult); // extraIds row fetch
    });

    const db = { $queryRaw: queryRaw } as unknown as ConstructorParameters<
      typeof CatalogSearchService
    >[0];

    const cache = {
      version: jest.fn().mockResolvedValue(1),
      // Bypass caching entirely — call the loader directly, same contract
      // `CacheService.getOrLoad` promises.
      getOrLoad: jest.fn((_key: string, _ttl: number, loader: () => unknown) =>
        loader(),
      ),
    } as unknown as ConstructorParameters<typeof CatalogSearchService>[1];

    return new CatalogSearchService(db, cache);
  }

  it('does not throw, and returns the SKU-only match, when the row score is a BigInt', async () => {
    const service = makeService(0n);
    const results = await service.suggest('sa-17-ds-115', Locale.en, 8);
    expect(results).toHaveLength(1);
    expect(results[0].slug).toBe('services-only-product');
  });

  it('behaves identically when the row score is a plain Number (defends the non-BigInt path too)', async () => {
    const service = makeService(0);
    const results = await service.suggest('sa-17-ds-115', Locale.en, 8);
    expect(results).toHaveLength(1);
    expect(results[0].slug).toBe('services-only-product');
  });
});
