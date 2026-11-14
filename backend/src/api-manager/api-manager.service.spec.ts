import { ApiManagerService } from './api-manager.service';

function build(opts: { staff?: boolean; ownsPlatform?: boolean; lock?: boolean } = {}) {
  const db = {
    $queryRaw: jest.fn(() => Promise.resolve(opts.ownsPlatform ? [{ id: 7 }] : [])),
  };
  const cache = { setNx: jest.fn(() => Promise.resolve(opts.lock ?? true)) };
  const authz = { hasAll: jest.fn(() => Promise.resolve(Boolean(opts.staff))) };
  const platforms = { test: jest.fn(() => Promise.resolve({ run: {}, feed: {} })), remove: jest.fn(), feed: jest.fn() };
  const hooks = { test: jest.fn(() => Promise.resolve({})) };
  const svc = new ApiManagerService(
    db as never,
    cache as never,
    authz as never,
    {} as never,
    platforms as never,
    hooks as never,
    {} as never,
  );
  return { svc, cache, platforms, hooks };
}

describe('ApiManagerService scope', () => {
  it("answers NOT FOUND for a platform that is not the caller's, and never calls the platform service", async () => {
    const { svc, platforms } = build({ ownsPlatform: false });
    await expect(svc.testProducts(1n, 9)).rejects.toThrow('Platform not found');
    await expect(svc.deleteStore(1n, 9)).rejects.toThrow('Platform not found');
    expect(platforms.test).not.toHaveBeenCalled();
    expect(platforms.remove).not.toHaveBeenCalled();
  });
});

describe('ApiManagerService test cooldown', () => {
  it('lets the first merchant test through and blocks a second inside the minute', async () => {
    const ok = build({ ownsPlatform: true, lock: true });
    await expect(ok.svc.testProducts(1n, 7)).resolves.toBeDefined();
    expect(ok.cache.setNx).toHaveBeenCalledWith('apimgr:test:products:7', '1', 60);

    const blocked = build({ ownsPlatform: true, lock: false });
    await expect(blocked.svc.testHook(1n, 7)).rejects.toThrow('one test request per minute');
    expect(blocked.hooks.test).not.toHaveBeenCalled();
  });

  it('never rate-limits staff', async () => {
    const { svc, cache } = build({ staff: true, ownsPlatform: true, lock: false });
    await expect(svc.testProducts(1n, 7)).resolves.toBeDefined();
    expect(cache.setNx).not.toHaveBeenCalled();
  });
});
