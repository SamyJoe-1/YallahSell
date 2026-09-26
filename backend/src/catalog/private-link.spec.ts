import {
  mintPrivateLinkToken,
  verifyPrivateLinkToken,
} from './private-link';

describe('private link token', () => {
  const OLD = process.env.PRIVATE_LINK_SECRET;
  beforeEach(() => {
    process.env.PRIVATE_LINK_SECRET = 'x'.repeat(48);
  });
  afterAll(() => {
    process.env.PRIVATE_LINK_SECRET = OLD;
  });

  it('is short and round-trips merchant id + slug', () => {
    const t = mintPrivateLinkToken({ merchantId: '42', slug: 'smart-watch' })!;
    expect(t.length).toBeLessThanOrEqual(12);
    expect(verifyPrivateLinkToken(t, 'smart-watch')).toEqual({
      merchantId: '42',
      slug: 'smart-watch',
    });
  });

  it('handles admin (0) and large BIGINT merchant ids', () => {
    for (const merchantId of ['0', '9007199254740993']) {
      const t = mintPrivateLinkToken({ merchantId, slug: 'a' })!;
      expect(verifyPrivateLinkToken(t, 'a')?.merchantId).toBe(merchantId);
    }
  });

  it('cannot be moved onto another slug', () => {
    const t = mintPrivateLinkToken({ merchantId: '42', slug: 'a' })!;
    expect(verifyPrivateLinkToken(t, 'b')).toBeNull();
  });

  it('rejects a swapped merchant id', () => {
    const t = mintPrivateLinkToken({ merchantId: '42', slug: 'a' })!;
    const forged = (43).toString(36) + t.slice(-8);
    expect(verifyPrivateLinkToken(forged, 'a')).toBeNull();
  });

  it('rejects a token minted under another secret', () => {
    const t = mintPrivateLinkToken({ merchantId: '1', slug: 'a' })!;
    process.env.PRIVATE_LINK_SECRET = 'y'.repeat(48);
    expect(verifyPrivateLinkToken(t, 'a')).toBeNull();
  });

  it('fails closed with no / short secret', () => {
    process.env.PRIVATE_LINK_SECRET = 'short';
    expect(mintPrivateLinkToken({ merchantId: '1', slug: 'a' })).toBeNull();
    expect(verifyPrivateLinkToken('0abcdefgh', 'a')).toBeNull();
  });

  it.each(['', 'a', '12345678', 'ABCDEFGH1', '0!!!!!!!!', 'x'.repeat(40)])(
    'rejects garbage %#',
    (g) => {
      expect(verifyPrivateLinkToken(g, 'a')).toBeNull();
    },
  );
});
