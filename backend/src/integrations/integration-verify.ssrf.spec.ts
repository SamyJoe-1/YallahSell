import { createServer } from 'node:http';
import { IntegrationVerifyService } from './integration-verify.service';
import { imageSize } from '../landing/image-size';

/** shopHost is private; the SSRF/claim rule lives there, so test it directly. */
const shopHost = (raw: string | null): string | null =>
  (Object.create(IntegrationVerifyService.prototype) as { shopHost(r: string | null): string | null }).shopHost(raw);

describe('Shopify verify host rule', () => {
  it.each([
    ['https://acme.myshopify.com', 'acme.myshopify.com'],
    ['ACME-2.myshopify.com/admin', 'acme-2.myshopify.com'],
    ['acme.myshopify.com', 'acme.myshopify.com'],
  ])('accepts %s', (raw, want) => expect(shopHost(raw)).toBe(want));

  it.each([
    'https://evil.example.com',
    'https://acme.myshopify.com.evil.com',
    'https://evil.com/acme.myshopify.com',
    'https://myshopify.com',
    'https://169.254.169.254',
    'https://127.0.0.1',
    'https://localhost',
    'https://user:pw@evil.com@acme.myshopify.com.attacker.io',
    '',
    null,
  ])('rejects %s', (raw) => expect(shopHost(raw)).toBeNull());
});

describe('landing imageSize egress', () => {
  it('does not fetch an internal image URL (no SSRF through a seller-supplied URL)', async () => {
    let hit = false;
    const srv = createServer((_q, r) => {
      hit = true;
      r.end('x');
    });
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    const port = (srv.address() as { port: number }).port;
    expect(await imageSize(`https://localhost:${port}/a.png`)).toBeNull();
    expect(await imageSize(`http://127.0.0.1:${port}/a.png`)).toBeNull();
    expect(await imageSize('https://169.254.169.254/latest/meta-data/')).toBeNull();
    srv.close();
    expect(hit).toBe(false);
  });
});
