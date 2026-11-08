/**
 * Disabled (112) + Shopify exclusivity — the whole chain, with the real WebhookShield,
 * IntegrationBlockService and WebhookController wired to in-memory fakes.
 */
import { createHash, createHmac } from 'node:crypto';
import { IntegrationBlockService } from './integration-block.service';
import { WebhookController } from './webhook.controller';
import { WebhookShield } from './webhook.shield';
import { seal } from '../common/crypto/secret-box';

process.env.SECRETS_KEY = Buffer.alloc(32, 9).toString('base64');

const TOKEN = 't'.repeat(43);
const HASH = createHash('sha256').update(TOKEN).digest('hex');
const SHOP_SECRET = 'shpss_store_a_secret';
const SHOP = 'store-a.myshopify.com';

/** In-memory CacheService stand-in (only what shield/controller/block use). */
function fakeCache() {
  const kv = new Map<string, unknown>();
  const counters = new Map<string, number>();
  return {
    kv,
    isUp: true,
    get: jest.fn(async (k: string) => (kv.has(k) ? kv.get(k) : null)),
    set: jest.fn(async (k: string, v: unknown) => void kv.set(k, v)),
    setNx: jest.fn(async () => true),
    del: jest.fn(async (...ks: string[]) => ks.forEach((k) => kv.delete(k))),
    bumpVersion: jest.fn(async () => undefined),
    incrWindow: jest.fn(async (k: string) => {
      const n = (counters.get(k) ?? 0) + 1;
      counters.set(k, n);
      return n;
    }),
  };
}

/** One mutable integration row, with just enough Prisma surface. */
function fakeDb(over: Record<string, unknown> = {}) {
  const row: Record<string, any> = {
    id: 'ABC1234',
    label: 'Acme',
    type: 'shopify',
    secretHash: HASH,
    status: true,
    verifiedAt: new Date(),
    blockedAt: null,
    blockedReason: null,
    deletedAt: null,
    signingSecretEnc: null,
    shopify: { shopDomain: SHOP, apiSecretEnc: new Uint8Array(seal(SHOP_SECRET)) },
    easyOrder: null,
    custom: null,
    salla: null,
    ...over,
  };
  const failed = { n: 0 };
  return {
    row,
    failed,
    integration: {
      findFirst: jest.fn(async (a: { where: Record<string, unknown> }) => {
        const w = a.where;
        if (w.secretHash && w.secretHash !== row.secretHash) return null;
        if (w.id && w.id !== row.id) return null;
        return row;
      }),
      findMany: jest.fn(async () => (row.blockedAt ? [{ secretHash: row.secretHash }] : [])),
      update: jest.fn(async (a: { data: Record<string, unknown> }) => Object.assign(row, a.data)),
      updateMany: jest.fn(async (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        if (a.where.blockedAt === null && row.blockedAt) return { count: 0 };
        Object.assign(row, a.data);
        return { count: 1 };
      }),
    },
    integrationIntakeJob: { count: jest.fn(async () => failed.n) },
  };
}

function build(dbOver: Record<string, unknown> = {}) {
  const db = fakeDb(dbOver);
  const cache = fakeCache();
  const shield = new WebhookShield(cache as never);
  const activity = { record: jest.fn() };
  const block = new IntegrationBlockService(db as never, cache as never, shield, activity as never);
  const queue = { enqueue: jest.fn().mockResolvedValue('queued') };
  const verify = { claimFromWebhook: jest.fn() };
  const ctl = new WebhookController(
    db as never,
    cache as never,
    verify as never,
    queue as never,
    { kick: jest.fn() } as never,
    shield,
  );
  return { db, cache, shield, block, activity, queue, verify, ctl };
}

/** Drive the REAL middleware like Express would. */
async function hit(shield: WebhookShield, ip = '45.1.1.1', token = TOKEN) {
  const out = { destroyed: false, status: 0, body: undefined as unknown, next: false };
  const req = {
    path: '/shopify/ABC1234',
    query: { t: token },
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
    },
    end() {},
  };
  await shield.middleware(req as never, res as never, () => (out.next = true));
  return out;
}

const body = JSON.stringify({ id: 1, line_items: [] });
const shopifyReq = (opts: { secret?: string; domain?: string; hmac?: boolean } = {}) => {
  const raw = Buffer.from(body);
  const h: Record<string, string> = {};
  if (opts.hmac !== false)
    h['x-shopify-hmac-sha256'] = createHmac('sha256', opts.secret ?? SHOP_SECRET).update(raw).digest('base64');
  if (opts.domain !== undefined) h['x-shopify-shop-domain'] = opts.domain;
  return { body: raw, get: (k: string) => h[k.toLowerCase()] } as never;
};
const call = (ctl: WebhookController, r: never) => ctl.receive('shopify', 'ABC1234', TOKEN, r);

describe('DISABLED — hard block at the door', () => {
  it('disable() blocks the token: the socket is destroyed, nothing is replied, no body/DB/log work', async () => {
    const { block, shield, db, queue } = build();
    expect(await block.disable('ABC1234', 'manual', 1n)).toBe(true);
    expect(db.row.blockedAt).not.toBeNull();
    expect(db.row.status).toBe(false);

    db.integration.findFirst.mockClear();
    const out = await hit(shield);
    expect(out.destroyed).toBe(true);
    expect(out.status).toBe(0); // no response was written
    expect(out.next).toBe(false); // never reaches the body parser / controller
    expect(db.integration.findFirst).not.toHaveBeenCalled(); // no MySQL
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('disable() is idempotent: the 2nd trigger changes nothing and audits nothing', async () => {
    const { block, activity } = build();
    expect(await block.disable('ABC1234', 'failures', null)).toBe(true);
    expect(await block.disable('ABC1234', 'flood', null)).toBe(false);
    expect(activity.record).toHaveBeenCalledTimes(1);
  });

  it('a blocked attacker is never counted as a strike (cannot be used to ban a shared IP)', async () => {
    const { block, shield, cache } = build();
    await block.disable('ABC1234', 'manual', 1n);
    for (let i = 0; i < 50; i++) await hit(shield, '45.9.9.9');
    const strikeCalls = cache.incrWindow.mock.calls.filter((c) => String(c[0]).startsWith('wh:strike:'));
    expect(strikeCalls).toHaveLength(0);
  });

  it('even if Redis was flushed, the controller refuses a blocked integration and re-warms the door', async () => {
    const { block, shield, cache, ctl, queue } = build();
    await block.disable('ABC1234', 'manual', 1n);
    cache.kv.clear(); // Redis flush
    const out = await call(ctl, shopifyReq({ domain: SHOP }));
    expect(out.status).toBe('rejected');
    expect(queue.enqueue).not.toHaveBeenCalled();
    await new Promise((r) => setImmediate(r));
    expect((await hit(shield)).destroyed).toBe(true); // door is shut again
  });

  it('boot re-seeds blocked tokens from the database', async () => {
    const { block, shield, db, cache } = build({ blockedAt: new Date(), status: false });
    await block.onApplicationBootstrap();
    expect(cache.kv.get(`int:dead:${HASH}`)).toBe('blocked');
    expect(db.integration.findMany).toHaveBeenCalled();
    expect((await hit(shield)).destroyed).toBe(true);
  });

  it('enable() lifts the block AND returns to unverified (must prove itself again)', async () => {
    const { block, shield, db } = build();
    await block.disable('ABC1234', 'manual', 1n);
    await block.enable('ABC1234', 1n);
    expect(db.row.blockedAt).toBeNull();
    expect(db.row.verifiedAt).toBeNull(); // unverified again
    expect(db.row.status).toBe(false); // not live until a fresh valid request
    expect((await hit(shield)).next).toBe(true); // the door is open again
  });

  it('enable() on an integration that is not disabled is refused', async () => {
    const { block } = build();
    await expect(block.enable('ABC1234', 1n)).rejects.toThrow(/not disabled/);
  });
});

describe('DISABLED — automatic triggers', () => {
  it('14 failures in 48h does NOT disable; 15 does', async () => {
    const { block, db } = build();
    db.failed.n = 14;
    await block.checkFailures('ABC1234');
    expect(db.row.blockedAt).toBeNull();
    db.failed.n = 15;
    await block.checkFailures('ABC1234');
    expect(db.row.blockedAt).not.toBeNull();
    expect(db.row.blockedReason).toBe('failures');
  });

  it('a request flood on one token: rate-limited first, disabled after 3 over-cap minutes', async () => {
    const { block, shield, db, cache } = build();
    await block.onApplicationBootstrap(); // wires shield.onFlood
    const bucket = Math.floor(Date.now() / 60_000);
    const over = WebhookShield.TOKEN_LIMIT_PER_MIN;

    // minute 1 & 2: over the cap → throttled, but not yet disabled
    for (const minute of [1, 2]) {
      cache.incrWindow.mockImplementation(async (k: string) =>
        String(k).startsWith('wh:tok:') ? over + 1 : String(k).startsWith('wh:floodmin:') ? minute : 1,
      );
      const out = await hit(shield);
      expect(out.body).toEqual({ status: 'rate_limited' });
      await new Promise((r) => setImmediate(r));
      expect(db.row.blockedAt).toBeNull();
    }
    // minute 3 → blocked
    cache.incrWindow.mockImplementation(async (k: string) =>
      String(k).startsWith('wh:tok:') ? over + 1 : String(k).startsWith('wh:floodmin:') ? 3 : 1,
    );
    await hit(shield);
    await new Promise((r) => setTimeout(r, 10));
    expect(db.row.blockedAt).not.toBeNull();
    expect(db.row.blockedReason).toBe('flood');
    void bucket;
  });

  it('traffic under the cap is untouched', async () => {
    const { shield } = build();
    expect((await hit(shield)).next).toBe(true);
  });
});

describe('SHOPIFY — exclusive to its store', () => {
  it('accepts a request signed by THAT store from THAT shop domain', async () => {
    const { ctl, queue } = build();
    const out = await call(ctl, shopifyReq({ domain: SHOP }));
    expect(out.status).toBe('ok');
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
  });

  it('rejects a request signed with ANOTHER store\'s secret', async () => {
    const { ctl, queue } = build();
    await call(ctl, shopifyReq({ domain: SHOP, secret: 'shpss_store_b_secret' }));
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('rejects a missing signature', async () => {
    const { ctl, queue } = build();
    await call(ctl, shopifyReq({ domain: SHOP, hmac: false }));
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('rejects a correct signature from a different shop domain', async () => {
    const { ctl, queue } = build();
    await call(ctl, shopifyReq({ domain: 'store-b.myshopify.com' }));
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('rejects a tampered body (valid HMAC of different bytes)', async () => {
    const { ctl, queue } = build();
    const r = shopifyReq({ domain: SHOP }) as unknown as { body: Buffer };
    r.body = Buffer.from(body + ' ');
    await call(ctl, r as never);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('an UNSIGNED caller holding only the URL can no longer verify an unverified integration', async () => {
    const { ctl, queue, verify } = build({
      verifiedAt: null,
      status: false,
      shopify: { shopDomain: null, apiSecretEnc: null },
    });
    const out = await call(ctl, shopifyReq({ hmac: false, domain: 'victim.myshopify.com' }));
    expect(out.status).toBe('rejected');
    expect(queue.enqueue).not.toHaveBeenCalled();
    expect(verify.claimFromWebhook).not.toHaveBeenCalled();
  });

  it('a first request, signed by the store, verifies the integration and claims its domain', async () => {
    const { ctl, queue, verify } = build({
      verifiedAt: null,
      status: false,
      shopify: { shopDomain: null, apiSecretEnc: new Uint8Array(seal(SHOP_SECRET)) },
    });
    const out = await call(ctl, shopifyReq({ domain: SHOP }));
    expect(out.status).toBe('ok');
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
    expect(verify.claimFromWebhook).toHaveBeenCalledWith('ABC1234', SHOP, null);
  });
});
