import { FeeWaiverService } from './fee-waiver.service';

/** In-memory stand-in for the single user_fee_waiver row + the Redis flag. */
function setup(row: { enabled: number; free_left: number } | null, flagOn = true) {
  const state = { row, updates: [] as number[], flagDeleted: 0, selects: 0 };
  const tx = {
    $queryRaw: jest.fn().mockImplementation(() => {
      state.selects++;
      return Promise.resolve(state.row ? [state.row] : []);
    }),
    $executeRaw: jest.fn().mockImplementation((_s: TemplateStringsArray, left: number) => {
      state.updates.push(left);
      state.row = { enabled: left > 0 ? 1 : 0, free_left: left };
      return Promise.resolve(1);
    }),
  };
  const cache = {
    getOrLoad: jest.fn().mockImplementation(() => Promise.resolve(flagOn)),
    del: jest.fn().mockImplementation(() => {
      state.flagDeleted++;
      return Promise.resolve();
    }),
  };
  const svc = new FeeWaiverService({} as never, cache as never, { record: jest.fn() } as never);
  return { svc, tx: tx as never, state, cache };
}

describe('FeeWaiverService.grant', () => {
  test('account off → 0 and NO SQL', async () => {
    const { svc, tx, state } = setup(null, false);
    expect(await svc.grant(tx, 5n, 300)).toBe(0);
    expect(state.selects).toBe(0);
  });

  test('bulk +300 with 100 left → 100 free, then auto-off', async () => {
    const { svc, tx, state } = setup({ enabled: 1, free_left: 100 });
    expect(await svc.grant(tx, 5n, 300)).toBe(100);
    expect(state.updates).toEqual([0]);
    expect(state.row).toEqual({ enabled: 0, free_left: 0 });
    expect(state.flagDeleted).toBe(1);
  });

  test('partial use keeps it on and keeps the cached flag', async () => {
    const { svc, tx, state } = setup({ enabled: 1, free_left: 50 });
    expect(await svc.grant(tx, 5n, 1)).toBe(1);
    expect(state.row).toEqual({ enabled: 1, free_left: 49 });
    expect(state.flagDeleted).toBe(0);
  });

  test('stale cache says on but nothing is left → 0, flag dropped, no update', async () => {
    const { svc, tx, state } = setup({ enabled: 0, free_left: 0 });
    expect(await svc.grant(tx, 5n, 10)).toBe(0);
    expect(state.updates).toEqual([]);
    expect(state.flagDeleted).toBe(1);
  });
});
