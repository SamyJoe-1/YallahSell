/**
 * ShopifyAppService (137) — the guarantees that matter: only a real, signed, fresh, single-use
 * callback becomes a grant; the connection is app-managed and gets BOTH webhook subscriptions; a
 * failure afterwards leaves nothing half-connected and puts the grant back.
 */
import { createHmac } from 'node:crypto';
import { ShopifyAppService, normalizeShop } from './shopify-app.service';
import { IntegrationMarket } from './integrations.models';
import { seal } from '../common/crypto/secret-box';

process.env.SECRETS_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.SHOPIFY_APP_CLIENT_ID = 'cid';
process.env.SHOPIFY_APP_CLIENT_SECRET = 'csecret';
process.env.SHOPIFY_APP_REDIRECT_URI = 'https://yallahsell.com/api/integrations/shopify-app/callback';

const SHOP = 'demo-store.myshopify.com';

function signed(params: Record<string, string>): string {
  const msg = Object.entries(params)
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join('&');
  const hmac = createHmac('sha256', 'csecret').update(msg).digest('hex');
  return `${new URLSearchParams(params).toString()}&hmac=${hmac}`;
}

function build(over: { getDel?: jest.Mock; taken?: unknown } = {}) {
  const cache = {
    getDel: over.getDel ?? jest.fn().mockResolvedValue(SHOP),
    setNx: jest.fn().mockResolvedValue(true),
    bumpVersion: jest.fn().mockResolvedValue(undefined),
  };
  const db = {
    integrationShopify: {
      findUnique: jest.fn().mockResolvedValue(over.taken ?? null),
      delete: jest.fn().mockResolvedValue({}),
    },
    integration: { findUnique: jest.fn().mockResolvedValue({ shopifyId: 9 }) },
  };
  const integrations = {
    save: jest.fn().mockResolvedValue({
      id: '1234567',
      webhookUrl: 'https://yallahsell.com/api/webhook/shopify/1234567?t=TOKEN',
    }),
  };
  return { svc: new ShopifyAppService(db as never, cache as never, integrations as never), cache, db, integrations };
}

const tokenOk = () => ({
  ok: true,
  status: 200,
  json: async () => ({
    access_token: 'shpat_x',
    scope: 'read_orders',
    expires_in: 3600,
    refresh_token: 'shprt_x',
    refresh_token_expires_in: 7776000,
  }),
});

describe('normalizeShop', () => {
  it('accepts only <name>.myshopify.com', () => {
    expect(normalizeShop(' Demo-Store.myshopify.com ')).toBe(SHOP);
    for (const bad of ['evil.com', 'a.myshopify.com.evil.com', '-x.myshopify.com', 'x.myshopify.com/..', '', 5, null]) {
      expect(normalizeShop(bad)).toBeNull();
    }
  });
});

describe('ShopifyAppService.handleCallback', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const fresh = () => String(Math.floor(Date.now() / 1000));

  it('rejects a callback whose hmac is wrong', async () => {
    const { svc } = build();
    const q = signed({ code: 'c', shop: SHOP, state: 's', timestamp: fresh() }).replace(/hmac=.*/, 'hmac=deadbeef');
    await expect(svc.handleCallback(q, Object.fromEntries(new URLSearchParams(q)))).rejects.toThrow();
  });

  it('rejects a stale timestamp and an unknown/mismatched state', async () => {
    const stale = signed({ code: 'c', shop: SHOP, state: 's', timestamp: '1000' });
    await expect(
      build().svc.handleCallback(stale, Object.fromEntries(new URLSearchParams(stale))),
    ).rejects.toThrow();
    const ok = signed({ code: 'c', shop: SHOP, state: 's', timestamp: fresh() });
    const other = build({ getDel: jest.fn().mockResolvedValue('other.myshopify.com') });
    await expect(other.svc.handleCallback(ok, Object.fromEntries(new URLSearchParams(ok)))).rejects.toThrow();
  });

  it('exchanges the code for an EXPIRING token and parks a sealed grant', async () => {
    const { svc, cache } = build();
    const fetchMock = jest.fn().mockResolvedValue(tokenOk());
    global.fetch = fetchMock as never;
    const q = signed({ code: 'c', shop: SHOP, state: 's', timestamp: fresh() });
    const grant = await svc.handleCallback(q, Object.fromEntries(new URLSearchParams(q)));

    expect(grant.length).toBeGreaterThan(20);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`https://${SHOP}/admin/oauth/access_token`);
    expect(String(init.body)).toContain('expiring=1');
    const [key, value] = cache.setNx.mock.calls[0];
    expect(key).toBe(`shopify:grant:${grant}`);
    expect(value).not.toContain('shpat_x'); // sealed, never plain
  });
});

describe('ShopifyAppService.connect', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });
  const grantJson = () =>
    seal(
      JSON.stringify({
        shop: SHOP,
        accessToken: 'shpat_x',
        refreshToken: 'shprt_x',
        expiresAt: Date.now() + 3600_000,
        refreshExpiresAt: Date.now() + 7776000_000,
        scope: 'read_orders',
      }),
    ).toString('base64');
  const ARGS = {
    grant: 'g'.repeat(32),
    storeName: 'Demo',
    countryId: 1,
    market: IntegrationMarket.dropshipping,
    feeProfileId: 3,
    skuIds: ['10'],
  };
  const gqlOk = () => ({ ok: true, status: 200, json: async () => ({ data: { webhookSubscriptionCreate: { userErrors: [] } } }) });
  const gqlErr = () => ({
    ok: true,
    status: 200,
    json: async () => ({ data: { webhookSubscriptionCreate: { userErrors: [{ message: 'nope' }] } } }),
  });

  it('creates an app-managed connection and subscribes ORDERS_CREATE + APP_UNINSTALLED', async () => {
    const { svc, integrations } = build({ getDel: jest.fn().mockResolvedValue(grantJson()) });
    const fetchMock = jest.fn().mockResolvedValue(gqlOk());
    global.fetch = fetchMock as never;

    expect(await svc.connect(ARGS, 5n)).toBe('1234567');
    const [, , opts] = integrations.save.mock.calls[0];
    expect(opts.shopifyApp.shopDomain).toBe(SHOP);
    const subs = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).variables);
    expect(subs).toEqual([
      { topic: 'ORDERS_CREATE', sub: { uri: 'https://yallahsell.com/api/webhook/shopify/1234567?t=TOKEN' } },
      { topic: 'APP_UNINSTALLED', sub: { uri: 'https://yallahsell.com/api/webhook/shopify/1234567?t=TOKEN&e=uninstall' } },
    ]);
  });

  it('on a subscription error deletes the new row and puts the grant back', async () => {
    const { svc, db, cache } = build({ getDel: jest.fn().mockResolvedValue(grantJson()) });
    global.fetch = jest.fn().mockResolvedValue(gqlErr()) as never;
    await expect(svc.connect(ARGS, 5n)).rejects.toThrow();
    expect(db.integrationShopify.delete).toHaveBeenCalledWith({ where: { id: 9 } });
    expect(cache.setNx).toHaveBeenCalledWith(`shopify:grant:${ARGS.grant}`, expect.any(String), expect.any(Number));
  });

  it('refuses a store that is already connected, without calling Shopify', async () => {
    const { svc, integrations } = build({ getDel: jest.fn().mockResolvedValue(grantJson()), taken: { id: 1 } });
    global.fetch = jest.fn() as never;
    await expect(svc.connect(ARGS, 5n)).rejects.toThrow(/already connected/);
    expect(integrations.save).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('fails closed on an expired grant', async () => {
    const { svc } = build({ getDel: jest.fn().mockResolvedValue(null) });
    await expect(svc.connect(ARGS, 5n)).rejects.toThrow(/expired/);
  });
});

describe('ShopifyAppService.verifyWebhookHmac', () => {
  it('accepts only the base64 HMAC of the raw body', () => {
    const { svc } = build();
    const raw = Buffer.from('{"shop_domain":"x"}');
    const good = createHmac('sha256', 'csecret').update(raw).digest('base64');
    expect(svc.verifyWebhookHmac(good, raw)).toBe(true);
    expect(svc.verifyWebhookHmac(good, Buffer.from('{"shop_domain":"y"}'))).toBe(false);
    expect(svc.verifyWebhookHmac(undefined, raw)).toBe(false);
  });
});
