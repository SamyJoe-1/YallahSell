/**
 * `OrdersService.searchClause` — the free-text queue box.
 *
 * Pure and static, so the single-term rules (phone vs name) and the
 * bulk-paste rules (id / SKU-code lists) are checkable without a
 * database. The class is imported only to reach the private static.
 */

import { OrdersService } from './orders.service';

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- reaching a private static
const searchClause = (term: string | null | undefined): any =>
  (OrdersService as unknown as {
    searchClause(t?: string | null): unknown;
  }).searchClause(term);

describe('OrdersService.searchClause', () => {
  it('is empty for a blank term', () => {
    expect(searchClause('')).toEqual({});
    expect(searchClause('   ')).toEqual({});
    expect(searchClause(null)).toEqual({});
  });

  describe('single term', () => {
    it('matches a lone digit run against order id AND phone prefix', () => {
      expect(searchClause('90053')).toEqual({
        OR: [
          { id: 90053n },
          { clientPhone: { startsWith: '90053' } },
          { reference: '90053' },
        ],
      });
    });

    it('a national phone number still reaches the phone-prefix arm', () => {
      expect(searchClause('0501234567')).toEqual({
        OR: [
          { id: 501234567n },
          { clientPhone: { startsWith: '501234567' } },
          { reference: '0501234567' },
        ],
      });
    });

    it('a digit run longer than 15 chars drops the id arm', () => {
      expect(searchClause('1234567890123456')).toEqual({
        OR: [
          { clientPhone: { startsWith: '1234567890123456' } },
          { reference: '1234567890123456' },
        ],
      });
    });

    it('keeps a spaced +prefixed phone on the phone path', () => {
      expect(searchClause('+966 50 123 4567')).toEqual({
        OR: [
          { clientPhone: { startsWith: '501234567' } },
          { reference: '+966 50 123 4567' },
        ],
      });
    });

    it('matches client name for one plain word', () => {
      expect(searchClause('Ahmed')).toEqual({
        OR: [
          { clientName: { contains: 'Ahmed' } },
          { reference: 'Ahmed' },
        ],
      });
    });

    it('also searches SKU codes for one code-shaped token (contains, not exact)', () => {
      expect(searchClause('QT-BC1009-1154')).toEqual({
        OR: [
          { clientName: { contains: 'QT-BC1009-1154' } },
          { reference: 'QT-BC1009-1154' },
          { items: { some: { sku: { skuList: { code: { contains: 'QT-BC1009-1154' } } } } } },
        ],
      });
    });

    it('a CS- looking term is a name contains, an exact reference match, and a SKU contains', () => {
      expect(searchClause('CS-260901-ABCD1234')).toEqual({
        OR: [
          { clientName: { contains: 'CS-260901-ABCD1234' } },
          { reference: 'CS-260901-ABCD1234' },
          {
            items: {
              some: { sku: { skuList: { code: { contains: 'CS-260901-ABCD1234' } } } },
            },
          },
        ],
      });
    });
  });

  describe('bulk paste', () => {
    it('routes a list of pure-digit tokens to order id IN', () => {
      expect(searchClause('48213 48214 48215')).toEqual({
        OR: [
          { id: { in: [48213n, 48214n, 48215n] } },
          { reference: { in: ['48213', '48214', '48215'] } },
        ],
      });
    });

    it('routes anything else to a line whose SKU code is in the list', () => {
      expect(
        searchClause('SA-17-MR-1032 SA-17-NP-1033 SA-17-OI-1034'),
      ).toEqual({
        OR: [
          {
            items: {
              some: {
                sku: {
                  skuList: {
                    code: {
                      in: ['SA-17-MR-1032', 'SA-17-NP-1033', 'SA-17-OI-1034'],
                    },
                  },
                },
              },
            },
          },
          {
            reference: {
              in: ['SA-17-MR-1032', 'SA-17-NP-1033', 'SA-17-OI-1034'],
            },
          },
        ],
      });
    });

    it('OR-s mixed buckets and de-dupes tokens', () => {
      expect(
        searchClause('48213, 48213 , CS-260901-ABCD1234\nSA-17-MR-1032'),
      ).toEqual({
        OR: [
          { id: { in: [48213n] } },
          {
            items: {
              some: {
                sku: { skuList: { code: { in: ['CS-260901-ABCD1234', 'SA-17-MR-1032'] } } },
              },
            },
          },
          {
            reference: { in: ['48213', 'CS-260901-ABCD1234', 'SA-17-MR-1032'] },
          },
        ],
      });
    });

    it('splits on commas alone', () => {
      expect(searchClause('SA-1,SA-2')).toEqual({
        OR: [
          { items: { some: { sku: { skuList: { code: { in: ['SA-1', 'SA-2'] } } } } } },
          { reference: { in: ['SA-1', 'SA-2'] } },
        ],
      });
    });

    it('collapses a repeated token to the single-term path on the CLEAN token', () => {
      // "X X" de-dupes to one token — must match "X", not the raw "X X".
      expect(searchClause('QT-BC1010-1155 QT-BC1010-1155')).toEqual({
        OR: [
          { clientName: { contains: 'QT-BC1010-1155' } },
          { reference: 'QT-BC1010-1155' },
          { items: { some: { sku: { skuList: { code: { contains: 'QT-BC1010-1155' } } } } } },
        ],
      });
    });

    it('a repeated DIGIT token still resolves by id, not a name contains', () => {
      // Regression: "90053 90053" de-dupes to one digit token. It must stay on
      // the ambiguous-digit path (id / phone), exactly as the lone
      // "90053" does — not fall through to clientName `contains`,
      // which silently returned zero rows for a valid order id.
      const lone = searchClause('90053');
      expect(searchClause('90053 90053')).toEqual(lone);
      expect(searchClause('90053, 90053')).toEqual(lone);
      expect(searchClause('90053   90053  90053')).toEqual(lone);
      expect(lone).toEqual({
        OR: [
          { id: 90053n },
          { clientPhone: { startsWith: '90053' } },
          { reference: '90053' },
        ],
      });
    });

    it('keeps plain-word tokens out of the SKU bucket but tries them as references', () => {
      expect(searchClause('SA-17-MR-1032 gibberish')).toEqual({
        OR: [
          { items: { some: { sku: { skuList: { code: { in: ['SA-17-MR-1032'] } } } } } },
          { reference: { in: ['SA-17-MR-1032', 'gibberish'] } },
        ],
      });
    });
  });
});
