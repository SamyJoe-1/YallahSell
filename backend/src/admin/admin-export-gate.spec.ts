import 'reflect-metadata';
import { AdminResolver } from './admin.resolver';
import { PERMISSIONS_KEY } from '../authz/permissions.decorator';
import type { AuthContextUser } from '../auth/auth.types';

/**
 * The export gate: `exports.create` opens every admin list; `wallet.export`
 * (what a merchant holds) opens ONLY the wallet sheet.
 */
describe('adminExportJob (poll)', () => {
  it('is open to whoever started the job — no grant, the owner check decides', () => {
    const required = Reflect.getMetadata(
      PERMISSIONS_KEY,
      AdminResolver.prototype.adminExportJob,
    ) as string[] | undefined;
    expect(required ?? []).toEqual([]);
  });

  it('hands the caller id to the owner-checked read', async () => {
    const get = jest.fn().mockResolvedValue({ id: 'job-1' });
    const resolver = Object.create(AdminResolver.prototype) as unknown as {
      exports: unknown;
      adminExportJob: AdminResolver['adminExportJob'];
    };
    resolver.exports = { get };
    await resolver.adminExportJob('job-1', { id: BigInt(7) } as never);
    expect(get).toHaveBeenCalledWith('job-1', BigInt(7));
  });
});

describe('adminStartExport permission gate', () => {
  const me = { id: BigInt(7) } as unknown as AuthContextUser;

  function build(grants: string[]) {
    const start = jest.fn().mockResolvedValue({ id: 'job-1' });
    const resolver = Object.create(AdminResolver.prototype) as unknown as {
      authz: unknown;
      exports: unknown;
      wallet: unknown;
      adminStartExport: AdminResolver['adminStartExport'];
    };
    resolver.authz = {
      hasAll: (_id: bigint, keys: string[]) =>
        Promise.resolve(keys.every((k) => grants.includes(k))),
    };
    resolver.exports = { start };
    resolver.wallet = {};
    return { resolver, start };
  }
  const args = (kind: string) =>
    ({ kind, page: 1, perPage: 25 }) as unknown as Parameters<
      AdminResolver['adminStartExport']
    >[0];

  it('merchant (wallet.export only) may export the wallet sheet', async () => {
    const { resolver, start } = build(['wallet.export']);
    await resolver.adminStartExport(args('wallet-txn'), me);
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('merchant (wallet.export only) is refused every other sheet', async () => {
    for (const kind of ['users', 'invoices', 'bank-accounts', 'products']) {
      const { resolver, start } = build(['wallet.export']);
      await expect(resolver.adminStartExport(args(kind), me)).rejects.toThrow();
      expect(start).not.toHaveBeenCalled();
    }
  });

  it('no grant at all is refused, even for the wallet sheet', async () => {
    const { resolver, start } = build([]);
    await expect(
      resolver.adminStartExport(args('wallet-txn'), me),
    ).rejects.toThrow();
    expect(start).not.toHaveBeenCalled();
  });

  it('exports.create still opens everything (unchanged for staff)', async () => {
    for (const kind of ['wallet-txn', 'users', 'invoices']) {
      const { resolver, start } = build(['exports.create']);
      await resolver.adminStartExport(args(kind), me);
      expect(start).toHaveBeenCalledTimes(1);
    }
  });
});
