/**
 * `OrdersService.searchClause` — the free-text queue box.
 *
 * Pure and static, so the single-term rules (phone vs reference/name) and the
 * bulk-paste rules (id / reference / SKU-code lists) are checkable without a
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
    it('treats a lone digit run as a national-phone prefix', () => {
      expect(searchClause('0501234567')).toEqual({
        clientPhone: { startsWith: '501234567' },
      });
    });

    it('keeps a spaced +prefixed phone on the phone path', () => {
      expect(searchClause('+966 50 123 4567')).toEqual({
        clientPhone: { startsWith: '501234567' },
      });
    });

    it('matches reference or client name for one plain word', () => {
      expect(searchClause('Ahmed')).toEqual({
        OR: [
          { reference: { contains: 'Ahmed' } },
          { clientName: { contains: 'Ahmed' } },
        ],
      });
    });

    it('also searches SKU codes for one code-shaped token (contains, not exact)', () => {
      expect(searchClause('QT-BC1009-1154')).toEqual({
        OR: [
          { reference: { contains: 'QT-BC1009-1154' } },
          { clientName: { contains: 'QT-BC1009-1154' } },
          { items: { some: { sku: { code: { contains: 'QT-BC1009-1154' } } } } },
        ],
      });
    });

    it('a code-shaped reference term still falls through contains + SKU arms', () => {
      expect(searchClause('CS-260901-ABCD1234')).toEqual({
        OR: [
          { reference: { contains: 'CS-260901-ABCD1234' } },
          { clientName: { contains: 'CS-260901-ABCD1234' } },
          {
            items: {
              some: { sku: { code: { contains: 'CS-260901-ABCD1234' } } },
            },
          },
        ],
      });
    });
  });

  describe('bulk paste', () => {
    it('routes a list of pure-digit tokens to order id IN', () => {
      expect(searchClause('48213 48214 48215')).toEqual({
        OR: [{ id: { in: [48213n, 48214n, 48215n] } }],
      });
    });

    it('routes CS- tokens to reference IN, upper-cased', () => {
      expect(searchClause('cs-260901-aaaa1111 CS-260901-BBBB2222')).toEqual({
        OR: [
          {
            reference: {
              in: ['CS-260901-AAAA1111', 'CS-260901-BBBB2222'],
            },
          },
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
                  code: {
                    in: ['SA-17-MR-1032', 'SA-17-NP-1033', 'SA-17-OI-1034'],
                  },
                },
              },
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
          { reference: { in: ['CS-260901-ABCD1234'] } },
          { items: { some: { sku: { code: { in: ['SA-17-MR-1032'] } } } } },
        ],
      });
    });

    it('splits on commas alone', () => {
      expect(searchClause('SA-1,SA-2')).toEqual({
        OR: [{ items: { some: { sku: { code: { in: ['SA-1', 'SA-2'] } } } } }],
      });
    });

    it('collapses a repeated token to the single-term path on the CLEAN token', () => {
      // "X X" de-dupes to one token — must match "X", not the raw "X X".
      expect(searchClause('QT-BC1010-1155 QT-BC1010-1155')).toEqual({
        OR: [
          { reference: { contains: 'QT-BC1010-1155' } },
          { clientName: { contains: 'QT-BC1010-1155' } },
          { items: { some: { sku: { code: { contains: 'QT-BC1010-1155' } } } } },
        ],
      });
    });

    it('drops plain-word tokens from the bulk SKU bucket', () => {
      expect(searchClause('SA-17-MR-1032 gibberish')).toEqual({
        OR: [{ items: { some: { sku: { code: { in: ['SA-17-MR-1032'] } } } } }],
      });
    });
  });
});
