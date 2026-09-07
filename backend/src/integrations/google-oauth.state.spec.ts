/**
 * The OAuth `state` is the ONLY thing that identifies the user at the
 * unauthenticated callback. If it can be forged, anyone can bind their Google
 * account to someone else's connection; if a stale one is accepted, a captured
 * callback URL is a replay. Both failure modes are silent, so they are pinned
 * here.
 */
import { GoogleOAuthService } from './google-oauth.service';

const KEY = Buffer.alloc(32, 7).toString('base64');

function svc(now?: number) {
  process.env.SECRETS_KEY = KEY;
  const cache = {
    setNx: jest.fn().mockResolvedValue(true),
  };
  const config = { get: jest.fn().mockReturnValue('x') };
  const s = new GoogleOAuthService(
    config as never,
    {} as never,
    cache as never,
  );
  if (now) jest.spyOn(Date, 'now').mockReturnValue(now);
  // reach the privates through a typed hole — they are the unit under test
  return s as unknown as {
    signState(u: bigint, r: string | null): string;
    verifyState(
      s: string,
    ): Promise<{ userId: bigint; returnTo: string | null }>;
  };
}

afterEach(() => jest.restoreAllMocks());

describe('GoogleOAuthService state', () => {
  it('round-trips the user id and returnTo', async () => {
    const s = svc();
    const state = s.signState(42n, '/dashboard/x');
    await expect(s.verifyState(state)).resolves.toEqual({
      userId: 42n,
      returnTo: '/dashboard/x',
    });
  });

  it('rejects a tampered body', async () => {
    const s = svc();
    const [body, mac] = s.signState(42n, null).split('.');
    const forged = `${Buffer.from(
      JSON.stringify({ u: '999', r: null, n: 'x', x: Date.now() + 1e6 }),
    ).toString('base64url')}.${mac}`;
    void body;
    await expect(s.verifyState(forged)).rejects.toThrow();
  });

  it('rejects an expired state', async () => {
    const signed = svc(1_000_000).signState(1n, null);
    const later = svc(1_000_000 + 11 * 60_000);
    await expect(later.verifyState(signed)).rejects.toThrow(/expired/i);
  });

  it('rejects a malformed state', async () => {
    await expect(svc().verifyState('nonsense')).rejects.toThrow();
  });
});
