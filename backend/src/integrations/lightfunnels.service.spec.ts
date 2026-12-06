/**
 * LightfunnelsService — the install flow's guarantees: the grant is single-use, the connection is
 * created through IntegrationsService, BOTH webhooks are registered with the right URLs, and any
 * failure afterwards leaves no half-connected integration and puts the grant back for a retry.
 */
import { LightfunnelsService } from './lightfunnels.service';
import { IntegrationMarket } from './integrations.models';
import { seal } from '../common/crypto/secret-box';

process.env.SECRETS_KEY = Buffer.alloc(32, 7).toString('base64');
process.env.LIGHTFUNNELS_CLIENT_ID = 'cid';
process.env.LIGHTFUNNELS_CLIENT_SECRET = 'csecret';
process.env.LIGHTFUNNELS_REDIRECT_URI = 'https://yallahsell.com/api/integrations/lightfunnels/callback';

const ARGS = {
  grant: 'g'.repeat(32),
  storeName: 'My LF Store',
  countryId: 1,
  market: IntegrationMarket.dropshipping,
  feeProfileId: 3,
  skuIds: ['10', '11'],
};

function build() {
  const stored = seal('app_v3_token').toString('base64');
  const cache = {
    getDel: jest.fn().mockResolvedValue(stored),
    setNx: jest.fn().mockResolvedValue(true),
    bumpVersion: jest.fn().mockResolvedValue(undefined),
  };
  const db = {
    integration: { findUnique: jest.fn().mockResolvedValue({ lightfunnelsId: 9 }) },
    integrationLightfunnels: { delete: jest.fn().mockResolvedValue({}) },
  };
  const integrations = {
    save: jest.fn().mockResolvedValue({
      id: '1234567',
      webhookUrl: 'https://yallahsell.com/api/webhook/lightfunnels/1234567?t=TOKEN',
    }),
  };
  const svc = new LightfunnelsService(db as never, cache as never, integrations as never);
  return { svc, cache, db, integrations };
}

const ok = () => ({ ok: true, status: 200, json: async () => ({ data: { createWebhook: {} } }) });
const gqlError = () => ({ ok: true, status: 200, json: async () => ({ errors: [{ message: 'scope' }] }) });

describe('LightfunnelsService.connect', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('creates the connection and registers order/confirmed + app/uninstalled', async () => {
    const { svc, integrations } = build();
    const fetchMock = jest.fn().mockResolvedValue(ok());
    global.fetch = fetchMock as never;

    const id = await svc.connect(ARGS, 5n);

    expect(id).toBe('1234567');
    expect(integrations.save).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'lightfunnels', storeName: 'My LF Store', countryId: 1, feeProfileId: 3, skuIds: ['10', '11'] }),
      5n,
      { lightfunnelsInstall: true },
    );
    const sent = fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body).variables.node);
    expect(sent).toEqual([
      { type: 'order/confirmed', url: 'https://yallahsell.com/api/webhook/lightfunnels/1234567?t=TOKEN', settings: {} },
      { type: 'app/uninstalled', url: 'https://yallahsell.com/api/webhook/lightfunnels/1234567?t=TOKEN&e=uninstall', settings: {} },
    ]);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer app_v3_token');
  });

  it('refuses an expired / already-used grant without touching anything', async () => {
    const { svc, cache, integrations } = build();
    cache.getDel.mockResolvedValue(null);
    await expect(svc.connect(ARGS, 5n)).rejects.toThrow(/expired/i);
    expect(integrations.save).not.toHaveBeenCalled();
  });

  it('rolls the integration back and returns the grant when Lightfunnels refuses the webhook', async () => {
    const { svc, cache, db } = build();
    global.fetch = jest.fn().mockResolvedValue(gqlError()) as never;

    await expect(svc.connect(ARGS, 5n)).rejects.toThrow(/subscribe to your orders/i);

    expect(db.integrationLightfunnels.delete).toHaveBeenCalledWith({ where: { id: 9 } });
    expect(cache.bumpVersion).toHaveBeenCalled();
    expect(cache.setNx).toHaveBeenCalledWith(`lf:grant:${ARGS.grant}`, expect.any(String), 1800);
  });

  it('puts the grant back (and deletes nothing) when the form itself is refused', async () => {
    const { svc, cache, db, integrations } = build();
    integrations.save.mockRejectedValue(new Error('duplicate combo'));
    global.fetch = jest.fn() as never;

    await expect(svc.connect(ARGS, 5n)).rejects.toThrow('duplicate combo');

    expect(db.integrationLightfunnels.delete).not.toHaveBeenCalled();
    expect(cache.setNx).toHaveBeenCalledTimes(1);
    expect(global.fetch).not.toHaveBeenCalled();
  });
});

describe('LightfunnelsService.handleCallback', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('exchanges the code (form-encoded, whitelisted redirect) and parks a sealed grant', async () => {
    const { svc, cache } = build();
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ access_token: 'app_v3_x', refresh_token: 'rt_x' }),
    });
    global.fetch = fetchMock as never;

    const grant = await svc.handleCallback('the-code');

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.lightfunnels.com/api/v3/access_token');
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    const body = new URLSearchParams(init.body);
    expect(body.get('grant_type')).toBe('authorization_code');
    expect(body.get('code')).toBe('the-code');
    expect(body.get('redirect_uri')).toBe(process.env.LIGHTFUNNELS_REDIRECT_URI);
    expect(body.get('client_secret')).toBe('csecret');
    expect(cache.setNx).toHaveBeenCalledWith(`lf:grant:${grant}`, expect.any(String), 1800);
    // The access token is sealed at rest in Redis, never stored in the clear.
    expect(cache.setNx.mock.calls[0][1]).not.toContain('app_v3_x');
    // Only the access token is parked — the refresh token is deliberately dropped.
    expect(JSON.stringify(cache.setNx.mock.calls)).not.toContain('rt_x');
  });

  it('rejects when Lightfunnels refuses the code', async () => {
    const { svc, cache } = build();
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 400, json: async () => ({}) }) as never;
    await expect(svc.handleCallback('bad')).rejects.toThrow(/rejected the authorization/i);
    expect(cache.setNx).not.toHaveBeenCalled();
  });
});
