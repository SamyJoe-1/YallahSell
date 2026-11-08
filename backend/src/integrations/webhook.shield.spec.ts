import { WebhookShield } from './webhook.shield';

/** In-memory stand-in for CacheService — only what the shield uses. */
function fakeCache(up = true) {
  const kv = new Map<string, unknown>();
  const counters = new Map<string, number>();
  return {
    kv,
    isUp: up,
    get: jest.fn(async (k: string) => (kv.has(k) ? kv.get(k) : null)),
    set: jest.fn(async (k: string, v: unknown) => void kv.set(k, v)),
    del: jest.fn(async (...ks: string[]) => ks.forEach((k) => kv.delete(k))),
    incrWindow: jest.fn(async (k: string) => {
      const n = (counters.get(k) ?? 0) + 1;
      counters.set(k, n);
      return n;
    }),
  };
}

function run(shield: WebhookShield, path: string, t?: string, ip = '45.1.1.1') {
  const out = { status: 0, body: undefined as unknown, ended: false, destroyed: false, next: false };
  const req = {
    path,
    query: t === undefined ? {} : { t },
    ip,
    headers: {},
    socket: { destroy: () => (out.destroyed = true), remoteAddress: ip },
  };
  const res = {
    status(c: number) {
      out.status = c;
      return res;
    },
    set: () => res,
    json(b: unknown) {
      out.body = b;
      out.ended = true;
    },
    end() {
      out.ended = true;
    },
  };
  return shield.middleware(req as never, res as never, () => (out.next = true)).then(() => out);
}

const GOOD = 'a'.repeat(40);

describe('WebhookShield', () => {
  it('lets an unknown-but-well-formed token through to the controller (it decides)', async () => {
    const out = await run(new WebhookShield(fakeCache() as never), '/shopify/123', GOOD);
    expect(out.next).toBe(true);
  });

  it('answers a dead (deleted/rotated) token from Redis without reaching the controller', async () => {
    const cache = fakeCache();
    const shield = new WebhookShield(cache as never);
    await shield.markDead(WebhookShield.tokenHash(GOOD), 'rejected', 60);
    const out = await run(shield, '/shopify/123', GOOD);
    expect(out.next).toBe(false);
    expect(out.status).toBe(200);
    expect(out.body).toEqual({ status: 'rejected' });
  });

  it('answers a paused integration with "ignored" and resumes after clearDead', async () => {
    const cache = fakeCache();
    const shield = new WebhookShield(cache as never);
    const h = WebhookShield.tokenHash(GOOD);
    await shield.markDead(h, 'ignored', 60);
    expect((await run(shield, '/custom/9', GOOD)).body).toEqual({ status: 'ignored' });
    await shield.clearDead(h);
    expect((await run(shield, '/custom/9', GOOD)).next).toBe(true);
  });

  it('drops a malformed / missing token before any body is read', async () => {
    const shield = new WebhookShield(fakeCache() as never);
    for (const t of [undefined, 'short', 'x'.repeat(201)]) {
      const out = await run(shield, '/shopify/123', t);
      expect(out.next).toBe(false);
      expect(out.body).toEqual({ status: 'rejected' });
    }
  });

  it('does not require a token on the Salla app route', async () => {
    const out = await run(new WebhookShield(fakeCache() as never), '/salla');
    expect(out.next).toBe(true);
  });

  it('rate-limits per client IP no matter how the id in the URL changes', async () => {
    const shield = new WebhookShield(fakeCache() as never);
    let blocked = 0;
    for (let i = 0; i < WebhookShield.IP_LIMIT_PER_MIN + 5; i++) {
      const out = await run(shield, `/shopify/id-${i}`, GOOD, '45.2.2.2');
      if (out.status === 429) blocked++;
    }
    expect(blocked).toBe(5);
    expect((await run(shield, '/shopify/x', GOOD, '45.9.9.9')).status).not.toBe(429); // other IP unaffected
  });

  it('bans an IP that keeps hammering dead tokens: the socket is destroyed, nothing is sent', async () => {
    const cache = fakeCache();
    const shield = new WebhookShield(cache as never);
    await shield.markDead(WebhookShield.tokenHash(GOOD), 'rejected', 60);
    for (let i = 0; i < WebhookShield.STRIKE_LIMIT; i++) await run(shield, '/shopify/1', GOOD, '66.6.6.6');
    const out = await run(shield, '/shopify/1', GOOD, '66.6.6.6');
    expect(out.destroyed).toBe(true);
    expect(out.ended).toBe(false);
    expect(out.next).toBe(false);
  });

  it('a legitimate paused sender is never banned (paused is not a strike)', async () => {
    const shield = new WebhookShield(fakeCache() as never);
    await shield.markDead(WebhookShield.tokenHash(GOOD), 'ignored', 60);
    for (let i = 0; i < WebhookShield.STRIKE_LIMIT + 50; i++) await run(shield, '/shopify/1', GOOD, '77.7.7.7');
    expect((await run(shield, '/shopify/1', GOOD, '77.7.7.7')).destroyed).toBe(false);
  });

  it('fails open when Redis is down (old safe path still runs)', async () => {
    const out = await run(new WebhookShield(fakeCache(false) as never), '/shopify/123', 'short');
    expect(out.next).toBe(true);
  });
});
