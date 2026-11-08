/** Custom Platform request signing (107) — the webhook door's Custom branch. */
import { createHmac } from 'node:crypto';
import { WebhookController } from './webhook.controller';
import { seal } from '../common/crypto/secret-box';

process.env.SECRETS_KEY = Buffer.alloc(32, 7).toString('base64');

describe('WebhookController — custom signing', () => {
  const TOKEN = 'y'.repeat(43);
  const SECRET = 'custom-signing-secret';
  const body = { name: 'Ali', phone: '0501234567' };

  function build(signingSecretEnc: Uint8Array | null) {
    const row = {
      id: '7654321',
      type: 'custom',
      status: true,
      verifiedAt: new Date(),
      signingSecretEnc,
    };
    const db = { integration: { findFirst: jest.fn().mockResolvedValue(row) } };
    const cache = { isUp: false, setNx: jest.fn().mockResolvedValue(true) };
    const queue = { enqueue: jest.fn().mockResolvedValue('queued') };
    const ctl = new WebhookController(
      db as never,
      cache as never,
      { claimFromWebhook: jest.fn() } as never,
      queue as never,
      { kick: jest.fn() } as never,
      { markDead: jest.fn(), strike: jest.fn() } as never,
    );
    return { ctl, queue };
  }

  function req(headers: Record<string, string>) {
    const raw = Buffer.from(JSON.stringify(body));
    const lower = Object.fromEntries(
      Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]),
    );
    return { raw, r: { body: raw, get: (h: string) => lower[h.toLowerCase()] } };
  }
  const sig = (ts: string, raw: Buffer) =>
    createHmac('sha256', SECRET).update(`${ts}.`).update(raw).digest('hex');
  const call = (ctl: WebhookController, r: unknown) =>
    ctl.receive('custom', '7654321', TOKEN, r as never);
  const now = () => String(Math.floor(Date.now() / 1000));

  it('accepts a fresh, correctly signed request', async () => {
    const { ctl, queue } = build(new Uint8Array(seal(SECRET)));
    const ts = now();
    const { raw, r } = req({});
    const signed = req({ 'X-Timestamp': ts, 'X-Signature': sig(ts, raw) });
    const out = await call(ctl, signed.r);
    expect(out.status).toBe('ok');
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
    void r;
  });

  it('rejects a missing signature once a secret is set', async () => {
    const { ctl, queue } = build(new Uint8Array(seal(SECRET)));
    await call(ctl, req({}).r);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('rejects a tampered body / wrong secret', async () => {
    const { ctl, queue } = build(new Uint8Array(seal(SECRET)));
    const ts = now();
    const bad = createHmac('sha256', 'other').update(`${ts}.`).update('x').digest('hex');
    await call(ctl, req({ 'X-Timestamp': ts, 'X-Signature': bad }).r);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('rejects a stale timestamp even with a valid MAC (replay)', async () => {
    const { ctl, queue } = build(new Uint8Array(seal(SECRET)));
    const ts = String(Math.floor(Date.now() / 1000) - 3600);
    const { raw } = req({});
    await call(ctl, req({ 'X-Timestamp': ts, 'X-Signature': sig(ts, raw) }).r);
    expect(queue.enqueue).not.toHaveBeenCalled();
  });

  it('legacy mode (no secret) still accepts the URL token alone', async () => {
    const { ctl, queue } = build(null);
    await call(ctl, req({}).r);
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
  });
});
