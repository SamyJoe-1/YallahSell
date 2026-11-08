import { createServer } from 'node:http';
import {
  assertPublicHttpsUrl,
  guardedLookup,
  isBlockedIp,
  safeRequest,
  signBody,
  verifySignature,
} from './outbound';

describe('isBlockedIp', () => {
  it.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.5', '172.31.255.255', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '0.0.0.0', '::1', 'fc00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', 'garbage',
  ])('blocks %s', (ip) => expect(isBlockedIp(ip)).toBe(true));

  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])('allows %s', (ip) =>
    expect(isBlockedIp(ip)).toBe(false),
  );
});

describe('assertPublicHttpsUrl', () => {
  it('accepts a public https URL', () => {
    expect(assertPublicHttpsUrl('https://api.example.com/v1').hostname).toBe('api.example.com');
  });
  it.each([
    'http://api.example.com',
    'ftp://api.example.com',
    'https://user:pw@api.example.com',
    'https://localhost/x',
    'https://app.localhost',
    'https://127.0.0.1/x',
    'https://[::1]/x',
    'https://169.254.169.254/latest/meta-data',
    'https://10.0.0.8',
    'https://db.internal',
    'not a url',
  ])('rejects %s', (u) => expect(() => assertPublicHttpsUrl(u)).toThrow());
});

describe('safeRequest', () => {
  it('refuses plain http without opening a socket', async () => {
    await expect(safeRequest('http://example.com', { method: 'POST', headers: {}, body: '{}' })).rejects.toThrow(/https/);
  });

  it('refuses a private IP literal', async () => {
    await expect(safeRequest('https://127.0.0.1:1/', { method: 'POST', headers: {}, body: '{}' })).rejects.toThrow();
  });

  it('refuses a hostname that RESOLVES to an internal address (DNS-level SSRF)', async () => {
    // `localhost` passes a naive hostname regex on some forms; the connect-time lookup must still refuse.
    const err = await new Promise<Error | null>((res) =>
      guardedLookup('localhost', {}, (e) => res(e)),
    );
    expect(err?.message).toMatch(/internal/);
  });

  it('never reaches a local server even if one is listening', async () => {
    let hit = false;
    const srv = createServer((_q, r) => {
      hit = true;
      r.end('x');
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    const port = (srv.address() as { port: number }).port;
    await expect(
      safeRequest(`https://localhost:${port}/`, { method: 'POST', headers: {}, body: '{}' }),
    ).rejects.toThrow();
    srv.close();
    expect(hit).toBe(false);
  });
});

describe('request signing', () => {
  const secret = 'whsec_test';
  const body = '{"a":1}';
  const ts = '1700000000';
  const now = 1700000000_000;

  it('is deterministic and verifiable', () => {
    const sig = signBody(secret, ts, body);
    expect(sig).toMatch(/^v1=[0-9a-f]{64}$/);
    expect(signBody(secret, ts, body)).toBe(sig);
    expect(verifySignature(secret, ts, body, sig, now)).toBe(true);
  });

  it('fails on a tampered body, wrong secret or wrong timestamp', () => {
    const sig = signBody(secret, ts, body);
    expect(verifySignature(secret, ts, '{"a":2}', sig, now)).toBe(false);
    expect(verifySignature('other', ts, body, sig, now)).toBe(false);
    expect(verifySignature(secret, '1700000001', body, sig, now)).toBe(false);
  });

  it('rejects a replay outside the 5-minute window', () => {
    const sig = signBody(secret, ts, body);
    expect(verifySignature(secret, ts, body, sig, now + 301_000)).toBe(false);
    expect(verifySignature(secret, ts, body, sig, now + 299_000)).toBe(true);
  });
});
