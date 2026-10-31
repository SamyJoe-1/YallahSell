import { createHmac } from 'node:crypto';
import { AbuseService } from './abuse.service';
import { checksumValid, hashKey } from './key-format';
import type { AppConfig } from '../config';
import type { RedisService } from './redis.service';

const SECRET = 's'.repeat(40);
const mk = (body: string, secret = SECRET) =>
  `ysk_${body}_${createHmac('sha256', secret).update(body).digest('hex').slice(0, 8)}`;
const BODY = 'a1b2c3d4e5f60718293a4b5c6d7e8f9012345678';

describe('key format', () => {
  it('accepts a correctly signed key', () => {
    expect(checksumValid(mk(BODY), SECRET)).toBe(true);
  });
  it('rejects a forged checksum, wrong secret, and malformed shapes — with no I/O', () => {
    expect(checksumValid(`ysk_${BODY}_00000000`, SECRET)).toBe(false);
    expect(checksumValid(mk(BODY, 'x'.repeat(40)), SECRET)).toBe(false);
    for (const bad of ['', 'ysk_', 'ysk_zz_zz', mk(BODY).toUpperCase(), `${mk(BODY)}x`, ` ${mk(BODY)}`]) {
      expect(checksumValid(bad, SECRET)).toBe(false);
    }
  });
  it('hashes deterministically to 64 hex chars', () => {
    expect(hashKey(mk(BODY))).toMatch(/^[0-9a-f]{64}$/);
    expect(hashKey(mk(BODY))).toBe(hashKey(mk(BODY)));
  });
});

class FakeRedis {
  store = new Map<string, string>();
  async incr(k: string): Promise<number> {
    const n = Number(this.store.get(k) ?? 0) + 1;
    this.store.set(k, String(n));
    return n;
  }
  async get(k: string): Promise<string | null> {
    return this.store.get(k) ?? null;
  }
  async set(k: string, v: string): Promise<void> {
    this.store.set(k, v);
  }
}

const cfg = {
  ipFailLimit: 3,
  ipFailWindowSec: 600,
  ipBanSec: 3600,
  ipFloodPerMin: 5,
  keyOverBlock: 3,
} as AppConfig;

describe('AbuseService', () => {
  const setup = () => {
    const r = new FakeRedis();
    return { r, svc: new AbuseService(cfg, r as unknown as RedisService) };
  };

  it('bans an IP after the failure limit', async () => {
    const { svc } = setup();
    await svc.fail('1.2.3.4');
    await svc.fail('1.2.3.4');
    expect(await svc.isBanned('1.2.3.4')).toBe(false);
    await svc.fail('1.2.3.4');
    expect(await svc.isBanned('1.2.3.4')).toBe(true);
    expect(await svc.isBanned('9.9.9.9')).toBe(false);
  });

  it('bans an IP that floods, valid or not', async () => {
    const { svc } = setup();
    for (let i = 0; i < 5; i++) expect(await svc.flooded('5.5.5.5')).toBe(false);
    expect(await svc.flooded('5.5.5.5')).toBe(true);
    expect(await svc.isBanned('5.5.5.5')).toBe(true);
  });

  it('counts a key within quota, goes over, then auto-blocks a hammering key', async () => {
    const { svc } = setup();
    expect(await svc.countKey('7', 2)).toBe('ok');
    expect(await svc.countKey('7', 2)).toBe('ok');
    expect(await svc.countKey('7', 2)).toBe('over');
    expect(await svc.countKey('7', 2)).toBe('over');
    expect(await svc.countKey('7', 2)).toBe('over'); // 3rd over-limit hit trips the block
    expect(await svc.countKey('7', 2)).toBe('blocked');
  });

  it('keeps one merchant’s quota independent of another’s', async () => {
    const { svc } = setup();
    await svc.countKey('1', 1);
    expect(await svc.countKey('1', 1)).toBe('over');
    expect(await svc.countKey('2', 1)).toBe('ok');
  });
});
