import { mergeOrderTypes } from './order-status';

describe('mergeOrderTypes', () => {
  it('returns undefined when no type is constrained', () => {
    expect(mergeOrderTypes(undefined, undefined)).toBeUndefined();
    expect(mergeOrderTypes(null, [])).toBeUndefined();
  });
  it('keeps a single type', () => {
    expect(mergeOrderTypes('drop_shipping', undefined)).toEqual(['drop_shipping']);
  });
  it('unions, de-duplicates and sorts (stable cache key)', () => {
    expect(
      mergeOrderTypes('logistic', ['full_operation', 'call_center', 'logistic']),
    ).toEqual(['call_center', 'full_operation', 'logistic']);
  });
});
