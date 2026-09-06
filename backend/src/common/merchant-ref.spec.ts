import { merchantRef } from './merchant-ref';

describe('merchantRef', () => {
  it('appends the username when the viewer holds users.viewPii', () => {
    expect(merchantRef(123, 'johndoe', true)).toBe('#123 johndoe');
  });

  it('emits the id alone without users.viewPii', () => {
    expect(merchantRef(123, 'johndoe', false)).toBe('#123');
  });

  it('emits the id alone when the username is missing, even with the perm', () => {
    expect(merchantRef(123, null, true)).toBe('#123');
    expect(merchantRef(123, undefined, true)).toBe('#123');
    expect(merchantRef(123, '', true)).toBe('#123');
  });

  it('accepts a bigint id', () => {
    expect(merchantRef(456n, 'seller', true)).toBe('#456 seller');
    expect(merchantRef(456n, 'seller', false)).toBe('#456');
  });

  it('accepts a string id unchanged', () => {
    expect(merchantRef('789', 'x', true)).toBe('#789 x');
  });
});
