import { createHash } from 'node:crypto';
import { filterTag, NO_FILTERS, normaliseFilters, passesAvailability, tagHash } from './custom-platform.filters';

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');

describe('products feed filters', () => {
  it('reads nothing stored as "every drop-shipping product"', () => {
    expect(normaliseFilters(null)).toEqual(NO_FILTERS);
    expect(normaliseFilters({ type: 'x', availability: 1, countries: 'SA' })).toEqual(NO_FILTERS);
  });

  it('leaves the hashes of a store with no filter untouched', () => {
    expect(filterTag(NO_FILTERS)).toBe('');
    expect(tagHash('', sha('p'))).toBe(sha('p'));
  });

  it('gives the same choice the same tag, whatever the order', () => {
    const a = normaliseFilters({ countries: ['sa', 'AE', 'SA'], categoryIds: [5, 2] });
    const b = normaliseFilters({ countries: ['AE', 'SA'], categoryIds: [2, 5, 5] });
    expect(filterTag(a)).toBe(filterTag(b));
  });

  it('changes every hash when any filter changes, still 64 characters', () => {
    const picks = [
      { search: 'hair' },
      { type: 'services' },
      { type: 'all' },
      { countries: ['SA'] },
      { categoryIds: [1] },
      { availability: 'yes' },
    ].map((f) => tagHash(filterTag(normaliseFilters(f)), sha('p')));
    expect(new Set([...picks, sha('p')]).size).toBe(7);
    expect(picks.every((h) => h.length === 64)).toBe(true);
  });

  it('availability picks by stock', () => {
    const yes = normaliseFilters({ availability: 'yes' });
    const no = normaliseFilters({ availability: 'no' });
    expect([passesAvailability(3, yes, undefined), passesAvailability(0, yes, undefined)]).toEqual([true, false]);
    expect([passesAvailability(3, no, undefined), passesAvailability(0, no, undefined)]).toEqual([false, true]);
    expect(passesAvailability(0, NO_FILTERS, undefined)).toBe(true);
  });

  it('still updates a product that sold out after these filters sent it', () => {
    const yes = normaliseFilters({ availability: 'yes' });
    expect(passesAvailability(0, yes, tagHash(filterTag(yes), sha('p')))).toBe(true);
    // Sent before the filter was set: not part of the filtered list.
    expect(passesAvailability(0, yes, sha('p'))).toBe(false);
  });
});
