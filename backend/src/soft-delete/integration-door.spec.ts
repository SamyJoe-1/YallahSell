import { SoftDeleteService } from './soft-delete.service';

/** Archiving an integration must close its webhook door immediately; restoring must re-open it. */
function make(rows: Array<{ secret_hash: string | null; deleted_at: Date | null }>) {
  const kv = new Map<string, unknown>();
  const svc = Object.create(SoftDeleteService.prototype) as {
    syncIntegrationDoor(id: string): Promise<void>;
  };
  Object.assign(svc, {
    catalog: { $queryRawUnsafe: jest.fn(async () => rows) },
    cache: {
      set: jest.fn(async (k: string, v: unknown) => void kv.set(k, v)),
      del: jest.fn(async (k: string) => void kv.delete(k)),
    },
  });
  return { svc, kv };
}
const HASH = 'a'.repeat(64);

describe('archived integration → webhook door', () => {
  it('archive: the token is marked blocked at once (shield will drop the connection)', async () => {
    const { svc, kv } = make([{ secret_hash: HASH, deleted_at: new Date() }]);
    await svc.syncIntegrationDoor('ABC1234');
    expect(kv.get(`int:dead:${HASH}`)).toBe('blocked');
  });

  it('restore: the block is lifted', async () => {
    const { svc, kv } = make([{ secret_hash: HASH, deleted_at: null }]);
    kv.set(`int:dead:${HASH}`, 'blocked');
    await svc.syncIntegrationDoor('ABC1234');
    expect(kv.has(`int:dead:${HASH}`)).toBe(false);
  });

  it('a pull integration (no token) is a no-op', async () => {
    const { svc, kv } = make([{ secret_hash: null, deleted_at: new Date() }]);
    await svc.syncIntegrationDoor('ABC1234');
    expect(kv.size).toBe(0);
  });

  it('a database error never breaks the archive', async () => {
    const { svc } = make([]);
    (svc as unknown as { catalog: { $queryRawUnsafe: jest.Mock } }).catalog.$queryRawUnsafe.mockRejectedValue(new Error('db down'));
    await expect(svc.syncIntegrationDoor('ABC1234')).resolves.toBeUndefined();
  });
});
