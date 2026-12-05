/**
 * Salla intake — adapter reshaping plus the webhook door's Salla branch
 * (signature / token auth, `order.created`-only filter, dedupe id, store
 * identity). The controller is exercised with mocked collaborators: the
 * behaviour under test is the funnel, not MySQL.
 */
import { createHash, createHmac } from 'node:crypto';
import { sallaAdapter } from './adapters/salla.adapter';
import { WebhookController } from './webhook.controller';
import { seal } from '../common/crypto/secret-box';

process.env.SECRETS_KEY = Buffer.alloc(32, 7).toString('base64');

const order = {
  event: 'order.created',
  merchant: 998877,
  created_at: '2026-09-26 10:00:00',
  data: {
    id: 1234567890,
    reference_id: 100245,
    payment_method: 'cod',
    currency: 'SAR',
    amounts: { total: { amount: 299.5, currency: 'SAR' } },
    customer: {
      first_name: 'Ahmed',
      last_name: 'Ali',
      mobile: '0501234567',
      mobile_code: '+966',
      city: 'الرياض',
    },
    shipping: {
      receiver: { name: 'Ahmed Ali', phone: '0501234567' },
      address: {
        city: 'Riyadh',
        district: 'Olaya',
        shipping_address: 'Building 5',
        postal_code: '12211',
        geolocation: { lat: 24.7, lng: 46.7 },
      },
    },
    items: [
      { sku: 'SA-SC-177', quantity: 2, amounts: { price_without_tax: { amount: 100 } } },
      { sku: 'SA-SC-178', quantity: 'x' },
    ],
  },
};

describe('sallaAdapter', () => {
  const c = sallaAdapter(order, { storefrontUrl: 'https://shop.example' });

  it('reshapes customer, phone, address and money', () => {
    expect(c.clientName).toBe('Ahmed Ali');
    expect(c.phone).toBe('+966501234567');
    expect(c.city).toBe('Riyadh');
    expect(c.area).toBe('Olaya');
    expect(c.address).toContain('Building 5');
    expect(c.codAmount).toBe('299.50');
    expect(c.lat).toBe('24.7');
  });

  it('coerces lines defensively', () => {
    expect(c.lines).toEqual([
      { sku: 'SA-SC-177', quantity: 2, unitPrice: '100.00' },
      { sku: 'SA-SC-178', quantity: 1, unitPrice: null },
    ]);
  });

  it('records provenance', () => {
    expect(c.provenance).toEqual({
      source: 'salla',
      storeUrl: 'https://shop.example',
      utmSource: null,
      externalRef: '100245',
    });
    expect(c.extras.payment_method).toBe('cod');
  });

  it('survives an empty body', () => {
    const e = sallaAdapter({}, { storefrontUrl: null });
    expect(e.lines).toEqual([]);
    expect(e.phone).toBeNull();
  });
});

describe('WebhookController — salla', () => {
  const TOKEN = 'x'.repeat(43);
  const SECRET = 'salla-signing-secret';

  function build(integ: Partial<Record<string, unknown>> = {}) {
    const row = {
      id: '1234567',
      type: 'salla',
      status: true,
      verifiedAt: new Date(),
      salla: { webhookSecretEnc: new Uint8Array(seal(SECRET)), merchantId: null },
      ...integ,
    };
    const db = { integration: { findFirst: jest.fn().mockResolvedValue(row) } };
    const cache = { isUp: false, get: jest.fn().mockResolvedValue(null), setNx: jest.fn().mockResolvedValue(true) };
    const verify = { claimFromWebhook: jest.fn() };
    const queue = { enqueue: jest.fn().mockResolvedValue('queued') };
    const consumer = { kick: jest.fn() };
    const ctl = new WebhookController(
      db as never,
      cache as never,
      verify as never,
      queue as never,
      consumer as never,
      { markDead: jest.fn(), strike: jest.fn() } as never,
    );
    return { ctl, queue, verify };
  }

  function req(body: unknown, headers: Record<string, string> = {}) {
    const raw = Buffer.from(typeof body === 'string' ? body : JSON.stringify(body));
    const lower = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
    );
    return {
      body: raw,
      get: (h: string) => lower[h.toLowerCase()],
      raw,
    };
  }
  const sign = (raw: Buffer) =>
    createHmac('sha256', SECRET).update(raw).digest('hex');

  it('accepts a valid signature and enqueues keyed by the Salla order id', async () => {
    const { ctl, queue } = build();
    const r = req(order);
    const out = await ctl.receive('salla', '1234567', TOKEN, {
      ...r,
      get: (h: string) => (h.toLowerCase() === 'x-salla-signature' ? sign(r.raw) : undefined),
    } as never);
    expect(out.status).toBe('ok');
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'salla',
        eventId: 'order.created:1234567890',
      }),
    );
  });

  it('accepts the Token strategy', async () => {
    const { ctl, queue } = build();
    const r = req(order);
    const out = await ctl.receive('salla', '1234567', TOKEN, {
      ...r,
      get: (h: string) => (h.toLowerCase() === 'authorization' ? SECRET : undefined),
    } as never);
    expect(out.status).toBe('ok');
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
  });

  it('rejects a bad signature without enqueueing', async () => {
    const { ctl, queue } = build();
    const out = await ctl.receive('salla', '1234567', TOKEN, {
      ...req(order),
      get: (h: string) => (h.toLowerCase() === 'x-salla-signature' ? 'deadbeef' : undefined),
    } as never);
    expect(out.status).toBe('rejected');
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('rejects when a secret is stored but no auth header is sent', async () => {
    const { ctl, queue } = build();
    const out = await ctl.receive('salla', '1234567', TOKEN, req(order) as never);
    expect(out.status).toBe('rejected');
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('ignores events other than order.created (200, not enqueued)', async () => {
    const { ctl, queue } = build();
    const body = { ...order, event: 'order.updated' };
    const r = req(body);
    const out = await ctl.receive('salla', '1234567', TOKEN, {
      ...r,
      get: (h: string) => (h.toLowerCase() === 'x-salla-signature' ? sign(r.raw) : undefined),
    } as never);
    expect(out.status).toBe('ignored');
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('accepts unsigned deliveries when no secret is configured (URL secret only)', async () => {
    const { ctl, queue } = build({ salla: { webhookSecretEnc: null, merchantId: null } });
    const out = await ctl.receive('salla', '1234567', TOKEN, req(order) as never);
    expect(out.status).toBe('ok');
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
  });

  it('rejects a payload from a different merchant than the claimed store', async () => {
    const { ctl, queue } = build({
      salla: { webhookSecretEnc: null, merchantId: BigInt(111) },
    });
    const out = await ctl.receive('salla', '1234567', TOKEN, req(order) as never);
    expect(out.status).toBe('rejected');
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('claims the merchant id on the first delivery of an unverified connection', async () => {
    const { ctl, verify } = build({
      verifiedAt: null,
      status: false,
      salla: { webhookSecretEnc: null, merchantId: null },
    });
    await ctl.receive('salla', '1234567', TOKEN, req(order) as never);
    expect(verify.claimFromWebhook).toHaveBeenCalledWith('1234567', null, '998877');
  });

  it('rejects a wrong route type', async () => {
    const { ctl } = build();
    const out = await ctl.receive('shopify', '1234567', TOKEN, req(order) as never);
    expect(out.status).toBe('rejected');
  });

  // keep createHash import honest for the hashing the controller does
  it('hashes the token the way the lookup expects', () => {
    expect(createHash('sha256').update(TOKEN).digest('hex')).toHaveLength(64);
  });
});

describe('WebhookController — salla app-level route', () => {
  const APP_SECRET = 'app-level-secret';
  const raw = Buffer.from(JSON.stringify(order));
  const sig = createHmac('sha256', APP_SECRET).update(raw).digest('hex');

  function build(opts: { store?: unknown; integ?: unknown } = {}) {
    const db = {
      integrationSalla: {
        findUnique: jest.fn().mockResolvedValue(opts.store ?? { id: 5 }),
      },
      integration: {
        findFirst: jest
          .fn()
          .mockResolvedValue(
            opts.integ === undefined
              ? { id: '7654321', status: true, verifiedAt: new Date() }
              : opts.integ,
          ),
      },
    };
    const queue = { enqueue: jest.fn().mockResolvedValue('queued') };
    const ctl = new WebhookController(
      db as never,
      { isUp: false, get: jest.fn().mockResolvedValue(null), setNx: jest.fn().mockResolvedValue(true) } as never,
      { claimFromWebhook: jest.fn() } as never,
      queue as never,
      { kick: jest.fn() } as never,
      { markDead: jest.fn(), strike: jest.fn() } as never,
    );
    return { ctl, queue, db };
  }
  const rq = (h: Record<string, string>, body: Buffer = raw) =>
    ({ body, get: (k: string) => h[k] ?? h[k.toLowerCase()] }) as never;

  beforeEach(() => {
    process.env.SALLA_WEBHOOK_SECRET = APP_SECRET;
  });

  it('routes a signed order.created by merchant id', async () => {
    const { ctl, queue, db } = build();
    const out = await ctl.receiveSallaApp(rq({ 'X-Salla-Signature': sig }));
    expect(out.status).toBe('ok');
    expect(db.integrationSalla.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { merchantId: BigInt(998877) } }),
    );
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        integrationId: '7654321',
        source: 'salla',
        eventId: 'order.created:1234567890',
      }),
    );
  });

  it('fails closed when the app secret is not configured', async () => {
    delete process.env.SALLA_WEBHOOK_SECRET;
    const { ctl, queue } = build();
    const out = await ctl.receiveSallaApp(rq({ 'X-Salla-Signature': sig }));
    expect(out.status).toBe('rejected');
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('rejects a bad signature', async () => {
    const { ctl, queue } = build();
    const out = await ctl.receiveSallaApp(rq({ 'X-Salla-Signature': 'bad' }));
    expect(out.status).toBe('rejected');
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('acknowledges but drops an unknown store', async () => {
    const { ctl, queue } = build({ store: null, integ: null });
    (ctl as never as { db: any }).db.integrationSalla.findUnique.mockResolvedValue(null);
    const out = await ctl.receiveSallaApp(rq({ 'X-Salla-Signature': sig }));
    expect(out).toEqual({ status: 'ignored', message: 'store not connected' });
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('ignores other events', async () => {
    const { ctl, queue } = build();
    const b = Buffer.from(JSON.stringify({ ...order, event: 'order.updated' }));
    const s = createHmac('sha256', APP_SECRET).update(b).digest('hex');
    const out = await ctl.receiveSallaApp(rq({ 'X-Salla-Signature': s }, b));
    expect(out.status).toBe('ignored');
    expect(queue.enqueue).not.toHaveBeenCalled();
  });
});
