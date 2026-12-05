/** 134 — the live check of a new Shopify connection: token, signature, domain, window. */
import { createHash, createHmac } from 'node:crypto';
import { seal } from '../common/crypto/secret-box';
import { IntegrationVerifyService } from './integration-verify.service';
import { listenKey } from './integration-listen';

process.env.SECRETS_KEY = Buffer.alloc(32, 9).toString('base64');

const ID = '1234567';
const TOKEN = 't'.repeat(43);
const SECRET = 'a'.repeat(64);
const SHOP = 'store-a.myshopify.com';
const BODY = Buffer.from('{"id":1}');
const sign = (secret: string): string => createHmac('sha256', secret).update(BODY).digest('base64');

function build() {
  const kv = new Map<string, unknown>();
  const cache = {
    get: jest.fn(async (k: string) => kv.get(k) ?? null),
    set: jest.fn(async (k: string, v: unknown) => void kv.set(k, v)),
    del: jest.fn(async (k: string) => void kv.delete(k)),
    bumpVersion: jest.fn(async () => undefined),
  };
  const db = {
    integration: {
      findFirst: jest.fn(async () => ({
        id: ID,
        label: 'Acme',
        userId: 5n,
        secretHash: createHash('sha256').update(TOKEN).digest('hex'),
        shopify: { id: 1, apiSecretEnc: new Uint8Array(seal(SECRET)) },
      })),
      updateMany: jest.fn(async () => ({ count: 1 })),
    },
    integrationShopify: { update: jest.fn(async () => ({})) },
  };
  const none = {} as never;
  const svc = new IntegrationVerifyService(
    db as never,
    cache as never,
    { record: jest.fn() } as never,
    none,
    none,
    none,
    none,
  );
  return { svc, db, kv };
}

describe('Shopify live check', () => {
  it.each([
    ['token', 'x'.repeat(43), sign(SECRET), SHOP],
    ['unsigned', TOKEN, undefined, SHOP],
    ['secret', TOKEN, sign('b'.repeat(64)), SHOP],
    ['domain_missing', TOKEN, sign(SECRET), null],
  ])('reports %s and keeps listening', async (error, token, hmac, shop) => {
    const { svc, db } = build();
    await svc.startListen(ID);
    expect(await svc.capture(ID, token, hmac, shop, BODY)).toBe(true);
    expect(await svc.listenState(ID)).toMatchObject({ state: 'waiting', error });
    expect(db.integration.updateMany).not.toHaveBeenCalled();
  });

  it('verifies a correct token and signature', async () => {
    const { svc, db } = build();
    await svc.startListen(ID);
    await svc.capture(ID, TOKEN, sign(SECRET), SHOP, BODY);
    expect((await svc.listenState(ID)).state).toBe('verified');
    expect(db.integration.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ verifyPending: false, status: true }) }),
    );
  });

  it('reports a store already connected elsewhere', async () => {
    const { svc, db } = build();
    db.integrationShopify.update.mockRejectedValue({ code: 'P2002' });
    Object.assign(db.integrationShopify, { findFirst: jest.fn(async () => null) });
    await svc.startListen(ID);
    await svc.capture(ID, TOKEN, sign(SECRET), SHOP, BODY);
    expect((await svc.listenState(ID)).error).toBe('domain_taken');
  });

  it('ignores everything once the window has closed', async () => {
    const { svc, db, kv } = build();
    kv.set(listenKey(ID), { until: Date.now() - 1, error: null, verified: false });
    expect(await svc.capture(ID, TOKEN, sign(SECRET), SHOP, BODY)).toBe(false);
    expect((await svc.listenState(ID)).state).toBe('expired');
    expect(db.integration.updateMany).not.toHaveBeenCalled();
  });
});
