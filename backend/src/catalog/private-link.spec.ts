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

  it('round-trips merchant id and slug', () => {
    const t = mintPrivateLinkToken({ merchantId: '42', slug: 'smart-watch-x' });
    expect(t).not.toBeNull();
    expect(verifyPrivateLinkToken(t!)).toEqual({
      merchantId: '42',
      slug: 'smart-watch-x',
    });
  });

  it('rejects a tampered payload (swapped merchant)', () => {
    const t = mintPrivateLinkToken({ merchantId: '42', slug: 'a' })!;
    const forged = mintPrivateLinkToken({ merchantId: '43', slug: 'a' })!;
    const [p2] = forged.split('.');
    const [, sig1] = t.split('.');
    expect(verifyPrivateLinkToken(`${p2}.${sig1}`)).toBeNull();
  });

  it('rejects a token minted under another secret', () => {
    const t = mintPrivateLinkToken({ merchantId: '1', slug: 'a' })!;
    process.env.PRIVATE_LINK_SECRET = 'y'.repeat(48);
    expect(verifyPrivateLinkToken(t)).toBeNull();
  });

  it('fails closed with no / short secret', () => {
    process.env.PRIVATE_LINK_SECRET = 'short';
    expect(mintPrivateLinkToken({ merchantId: '1', slug: 'a' })).toBeNull();
    expect(verifyPrivateLinkToken('a.b')).toBeNull();
  });

  it.each(['', '.', 'a', 'a.b.c', 'abc.', '.abc', 'x'.repeat(600)])(
    'rejects garbage %#',
    (g) => {
      expect(verifyPrivateLinkToken(g)).toBeNull();
    },
  );
});
