/**
 * Lightfunnels intake — adapter reshaping plus the webhook door's Lightfunnels branch
 * (app-secret HMAC, order dedupe id, account claim, uninstall). The controller is exercised
 * with mocked collaborators: the behaviour under test is the funnel, not MySQL.
 */
import { createHmac } from 'node:crypto';
import { lightfunnelsAdapter } from './adapters/lightfunnels.adapter';
import { WebhookController } from './webhook.controller';

const APP_SECRET = 'lf-client-secret';
process.env.LIGHTFUNNELS_CLIENT_SECRET = APP_SECRET;

const order = {
  node: {
    id: 'order_T3JkZXI6MTgyNTE0',
    name: '#7799',
    test: false,
    email: 'a@b.co',
    phone: '',
    total: 299.5,
    currency: 'SAR',
    account_id: 'account_QWNjb3VudDox',
    items: [
      { sku: 'SA-SC-177', price: 100, title: 'Lamp' },
      { sku: 'SA-SC-178', price: 99.5, quantity: 3 },
      { sku: null, quantity: 'y' },
    ],
    customer: { full_name: 'Fallback Name' },
    billing_address: { first_name: 'B', last_name: 'Ill', line1: 'Bill St', city: 'Jeddah', phone: '+966500000000' },
    shipping_address: {
      first_name: 'Ahmed',
      last_name: 'Ali',
      line1: 'Building 5',
      line2: 'Floor 2',
      city: 'Riyadh',
      state: 'Riyadh Region',
      zip: '12211',
      area: 'Olaya',
      phone: '+966501234567',
    },
  },
};

describe('lightfunnelsAdapter', () => {
  const c = lightfunnelsAdapter(order, { storefrontUrl: 'https://shop.example' });

  it('reshapes customer, phone, address and money (ship-to wins over billing)', () => {
    expect(c.clientName).toBe('Ahmed Ali');
    expect(c.phone).toBe('+966501234567');
    expect(c.city).toBe('Riyadh');
    expect(c.area).toBe('Olaya');
    expect(c.address).toBe('Building 5, Floor 2, Olaya, Riyadh, Riyadh Region, 12211');
    expect(c.codAmount).toBe('299.50');
  });

  it('coerces lines defensively', () => {
    expect(c.lines).toEqual([
      { sku: 'SA-SC-177', quantity: 1, unitPrice: '100.00' },
      { sku: 'SA-SC-178', quantity: 3, unitPrice: '99.50' },
      { sku: null, quantity: 1, unitPrice: null },
    ]);
  });

  it('records provenance and extras', () => {
    expect(c.provenance).toEqual({
      source: 'lightfunnels',
      storeUrl: 'https://shop.example',
      utmSource: null,
      externalRef: '#7799',
    });
    expect(c.extras).toEqual({
      lightfunnels_order_id: 'order_T3JkZXI6MTgyNTE0',
      currency: 'SAR',
    });
  });

  it('falls back to billing + customer name when there is no shipping address', () => {
    const e = lightfunnelsAdapter(
      { node: { customer: { full_name: 'Only Name' }, billing_address: { city: 'Jeddah' } } },
      { storefrontUrl: null },
    );
    expect(e.clientName).toBe('Only Name');
    expect(e.city).toBe('Jeddah');
  });

  it('survives an empty body', () => {
    const e = lightfunnelsAdapter({}, { storefrontUrl: null });
    expect(e.lines).toEqual([]);
    expect(e.phone).toBeNull();
  });
});

describe('WebhookController — lightfunnels', () => {
  const TOKEN = 'x'.repeat(43);

  function build(lf: Record<string, unknown> = { id: 5, accountId: null }, over: Record<string, unknown> = {}) {
    const row = {
      id: '1234567',
      type: 'lightfunnels',
      status: true,
      verifiedAt: new Date(),
      lightfunnels: lf,
      ...over,
    };
    const db = {
      integration: {
        findFirst: jest.fn().mockResolvedValue(row),
        update: jest.fn().mockResolvedValue({}),
      },
      integrationLightfunnels: {
        update: jest.fn().mockResolvedValue({}),
        // Default: the account is held by a connection that is still LIVE.
        findUnique: jest.fn().mockResolvedValue({ id: 99, integrations: [{ id: 'live' }] }),
      },
      $transaction: jest.fn().mockResolvedValue([]),
    };
    const cache = {
      isUp: false,
      get: jest.fn().mockResolvedValue(null),
      setNx: jest.fn().mockResolvedValue(true),
      bumpVersion: jest.fn().mockResolvedValue(undefined),
    };
    const queue = { enqueue: jest.fn().mockResolvedValue('queued') };
    const ctl = new WebhookController(
      db as never,
      cache as never,
      { claimFromWebhook: jest.fn() } as never,
      queue as never,
      { kick: jest.fn() } as never,
      { markDead: jest.fn(), strike: jest.fn() } as never,
    );
    return { ctl, db, queue, cache };
  }

  const reqOf = (body: unknown, hmac?: string) => {
    const raw = Buffer.from(JSON.stringify(body));
    return {
      body: raw,
      get: (h: string) => (h.toLowerCase() === 'lightfunnels-hmac' ? hmac : undefined),
    };
  };
  const signed = (body: unknown, secret = APP_SECRET) =>
    reqOf(body, createHmac('sha256', secret).update(JSON.stringify(body)).digest('base64'));

  it('accepts a valid HMAC, claims the account and enqueues keyed by the order id', async () => {
    const { ctl, db, queue } = build();
    const out = await ctl.receive('lightfunnels', '1234567', TOKEN, signed(order) as never);
    expect(out.status).toBe('ok');
    expect(db.integrationLightfunnels.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { accountId: 'account_QWNjb3VudDox' },
    });
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'lightfunnels',
        eventId: 'order/confirmed:order_T3JkZXI6MTgyNTE0',
      }),
    );
  });

  it('accepts the HMAC computed over the re-serialised body when raw bytes differ', async () => {
    const { ctl, queue } = build();
    const pretty = Buffer.from(JSON.stringify(order, null, 2));
    const hmac = createHmac('sha256', APP_SECRET).update(JSON.stringify(order)).digest('base64');
    const out = await ctl.receive('lightfunnels', '1234567', TOKEN, {
      body: pretty,
      get: (h: string) => (h.toLowerCase() === 'lightfunnels-hmac' ? hmac : undefined),
    } as never);
    expect(out.status).toBe('ok');
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
  });

  it('rejects a wrong HMAC and a missing header without enqueueing', async () => {
    const { ctl, queue } = build();
    expect((await ctl.receive('lightfunnels', '1234567', TOKEN, signed(order, 'other') as never)).status).toBe('rejected');
    expect((await ctl.receive('lightfunnels', '1234567', TOKEN, reqOf(order) as never)).status).toBe('rejected');
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('fails closed when the app secret is not configured', async () => {
    const { ctl, queue } = build();
    delete process.env.LIGHTFUNNELS_CLIENT_SECRET;
    try {
      const out = await ctl.receive('lightfunnels', '1234567', TOKEN, signed(order) as never);
      expect(out.status).toBe('rejected');
      expect(queue.enqueue).not.toHaveBeenCalled();
    } finally {
      process.env.LIGHTFUNNELS_CLIENT_SECRET = APP_SECRET;
    }
  });

  it('rejects an order from a different account than the one claimed', async () => {
    const { ctl, queue } = build({ id: 5, accountId: 'account_OTHER' });
    const out = await ctl.receive('lightfunnels', '1234567', TOKEN, signed(order) as never);
    expect(out.status).toBe('rejected');
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('rejects when the account is already claimed by another connection (unique key)', async () => {
    const { ctl, db, queue } = build();
    db.integrationLightfunnels.update.mockRejectedValue(new Error('P2002'));
    const out = await ctl.receive('lightfunnels', '1234567', TOKEN, signed(order) as never);
    expect(out.status).toBe('rejected');
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('moves the account claim off a DELETED connection so a reinstall works', async () => {
    const { ctl, db, queue } = build();
    db.integrationLightfunnels.update.mockRejectedValueOnce(new Error('P2002'));
    db.integrationLightfunnels.findUnique.mockResolvedValue({ id: 99, integrations: [] });
    const out = await ctl.receive('lightfunnels', '1234567', TOKEN, signed(order) as never);
    expect(out.status).toBe('ok');
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.integrationLightfunnels.update).toHaveBeenCalledWith({ where: { id: 99 }, data: { accountId: null } });
    expect(db.integrationLightfunnels.update).toHaveBeenCalledWith({
      where: { id: 5 },
      data: { accountId: 'account_QWNjb3VudDox' },
    });
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
  });

  it('only looks for a LIVE holder (not deleted, not paused) — uninstall → reinstall works', async () => {
    const { ctl, db, queue } = build();
    db.integrationLightfunnels.update.mockRejectedValueOnce(new Error('P2002'));
    // The old connection was paused by app/uninstalled: the live-only filter finds nothing.
    db.integrationLightfunnels.findUnique.mockResolvedValue({ id: 99, integrations: [] });
    const out = await ctl.receive('lightfunnels', '1234567', TOKEN, signed(order) as never);
    expect(out.status).toBe('ok');
    expect(db.integrationLightfunnels.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          integrations: expect.objectContaining({ where: { deletedAt: null, status: true } }),
        }),
      }),
    );
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
  });

  it('explains the rejection when a LIVE connection still holds the account', async () => {
    const { ctl, db } = build();
    db.integrationLightfunnels.update.mockRejectedValueOnce(new Error('P2002'));
    const out = await ctl.receive('lightfunnels', '1234567', TOKEN, signed(order) as never);
    expect(out.status).toBe('rejected');
    expect(out.message).toMatch(/already connected to another live YallahSell integration/);
  });

  it('gives every pre-auth failure the SAME message (no oracle)', async () => {
    const bad = await build().ctl.receive('lightfunnels', '1234567', TOKEN, signed(order, 'other') as never);
    const none = await build().ctl.receive('lightfunnels', '1234567', undefined, signed(order) as never);
    expect(bad.status).toBe('rejected');
    expect(bad.message).toBe(WebhookController.NOT_AUTHENTICATED);
    expect(none.message).toBe(WebhookController.NOT_AUTHENTICATED);
  });

  it('pauses the integration on app/uninstalled and enqueues nothing', async () => {
    const { ctl, db, queue, cache } = build({ id: 5, accountId: 'account_QWNjb3VudDox' });
    const uninstall = { node: { id: 'account_QWNjb3VudDox' } };
    const out = await ctl.receive('lightfunnels', '1234567', TOKEN, signed(uninstall) as never, 'uninstall');
    expect(out).toEqual({ status: 'ok', message: 'uninstalled' });
    expect(db.integration.update).toHaveBeenCalledWith({ where: { id: '1234567' }, data: { status: false } });
    expect(cache.bumpVersion).toHaveBeenCalled();
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('ignores an uninstall that names a different account than the one claimed', async () => {
    const { ctl, db } = build({ id: 5, accountId: 'account_QWNjb3VudDox' });
    const out = await ctl.receive(
      'lightfunnels',
      '1234567',
      TOKEN,
      signed({ node: { id: 'account_OTHER' } }) as never,
      'uninstall',
    );
    expect(out.status).toBe('rejected');
    expect(db.integration.update).not.toHaveBeenCalled();
  });

  it('does not enqueue for a paused connection', async () => {
    const { ctl, queue } = build({ id: 5, accountId: 'account_QWNjb3VudDox' }, { status: false });
    const out = await ctl.receive('lightfunnels', '1234567', TOKEN, signed(order) as never);
    expect(out.status).toBe('ignored');
    expect(queue.enqueue).not.toHaveBeenCalled();
  });
});
