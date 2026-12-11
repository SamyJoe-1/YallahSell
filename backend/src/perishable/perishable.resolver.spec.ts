import 'reflect-metadata';
import { Reflector } from '@nestjs/core';
import type { ExecutionContext } from '@nestjs/common';
import { PerishableResolver } from './perishable.resolver';
import { PerishableService } from './perishable.service';
import { PermissionsGuard } from '../authz/permissions.guard';
import { AppException } from '../common/errors/app.exception';
import type { AuthContextUser } from '../auth/auth.types';

jest.mock('@nestjs/graphql', () => {
  const actual = jest.requireActual<typeof import('@nestjs/graphql')>('@nestjs/graphql');
  return {
    ...actual,
    GqlExecutionContext: {
      create: (ctx: { __user: unknown }) => ({ getContext: () => ({ req: { user: ctx.__user } }) }),
    },
  };
});

const me = { id: 7n } as unknown as AuthContextUser;

/** Run the REAL guard against a handler with a fixed grant set. */
async function guard(handler: keyof PerishableResolver, grants: string[]): Promise<boolean> {
  const authz = {
    hasAll: (_id: bigint, keys: string[]): Promise<boolean> =>
      Promise.resolve(keys.every((k) => grants.includes(k))),
  };
  const g = new PermissionsGuard(new Reflector(), authz as never);
  const ctx = {
    getHandler: () => PerishableResolver.prototype[handler],
    getClass: () => PerishableResolver,
    __user: me,
  } as unknown as ExecutionContext;
  return g.canActivate(ctx);
}

const view = {
  id: '1', skuId: '11', skuCode: 'A-1', qty: 5, remaining: 5,
  expiresAt: '2030-01-01T00:00:00.000Z', source: 'manual' as const,
  closedAt: null, closedReason: null, expiredQty: null,
};

function build() {
  const svc = {
    batchesFor: jest.fn().mockResolvedValue([view]),
    reset: jest.fn().mockResolvedValue(undefined),
    split: jest.fn().mockResolvedValue(undefined),
    setPerishable: jest.fn().mockResolvedValue(undefined),
    statusFor: jest.fn().mockResolvedValue([]),
    setExpiredStock: jest.fn().mockResolvedValue({ skuId: '11', expiredStock: 3 }),
  };
  return { svc, resolver: new PerishableResolver(svc as unknown as PerishableService) };
}

describe('PerishableResolver authz', () => {
  const cases: Array<[keyof PerishableResolver, string[], string[]]> = [
    ['perishableBatches', ['products.view', 'products.stock'], ['products.view']],
    ['perishableStatus', ['products.view', 'products.stock'], ['products.view']],
    ['productsSetPerishable', ['products.bulk', 'products.manage'], ['products.bulk']],
    ['perishableReset', ['products.stock'], ['products.view', 'products.bulk']],
    ['perishableSplit', ['products.stock'], ['products.view']],
    ['skuSetExpiredStock', ['products.stock'], ['products.manage']],
  ];
  it.each(cases)('%s: allowed with its grants, refused without', async (h, ok, bad) => {
    await expect(guard(h, ok)).resolves.toBe(true);
    await expect(guard(h, bad)).rejects.toBeInstanceOf(AppException);
  });
});

describe('PerishableResolver', () => {
  it('perishableBatches maps the cached view', async () => {
    const { resolver, svc } = build();
    const out = await resolver.perishableBatches(5);
    expect(svc.batchesFor).toHaveBeenCalledWith(5);
    expect(out[0]).toMatchObject({ skuCode: 'A-1', closedAt: null, closedReason: null, expiredQty: null });
    expect(out[0].expiresAt).toEqual(new Date(view.expiresAt));
  });

  it('maps closed/expired fields from the view', async () => {
    const { resolver, svc } = build();
    svc.batchesFor.mockResolvedValue([
      { ...view, closedAt: '2030-01-02T00:00:00.000Z', closedReason: 'expired', expiredQty: 3 },
    ]);
    const [b] = await resolver.perishableBatches(5);
    expect(b).toMatchObject({ closedReason: 'expired', expiredQty: 3 });
    expect(b.closedAt).toEqual(new Date('2030-01-02T00:00:00.000Z'));
  });

  it('perishableReset rejects bad ids as a validation error', async () => {
    const { resolver, svc } = build();
    await expect(resolver.perishableReset(5, 'abc', me)).rejects.toBeInstanceOf(AppException);
    await expect(resolver.perishableReset(0, '11', me)).rejects.toBeInstanceOf(AppException);
    expect(svc.reset).not.toHaveBeenCalled();
  });

  it('perishableStatus forwards valid ids and refuses >100 / non-positive', async () => {
    const { resolver, svc } = build();
    await resolver.perishableStatus([1, 2]);
    expect(svc.statusFor).toHaveBeenCalledWith([1, 2]);
    await expect(resolver.perishableStatus(Array.from({ length: 101 }, (_, i) => i + 1))).rejects.toBeInstanceOf(AppException);
    await expect(resolver.perishableStatus([0])).rejects.toBeInstanceOf(AppException);
  });

  it('productsSetPerishable passes ids/on/actor and counts distinct ids', async () => {
    const { resolver, svc } = build();
    await expect(resolver.productsSetPerishable({ ids: [1, 1, 2], on: true }, me)).resolves.toBe(2);
    expect(svc.setPerishable).toHaveBeenCalledWith([1, 1, 2], true, 7n);
  });

  it('perishableReset resets then returns the fresh batches', async () => {
    const { resolver, svc } = build();
    const out = await resolver.perishableReset(5, '11', me);
    expect(svc.reset).toHaveBeenCalledWith(5, 11n, 7n);
    expect(out).toHaveLength(1);
  });

  it('perishableSplit forwards parts and returns batches', async () => {
    const { resolver, svc } = build();
    const parts = [{ qty: 2, expiresAt: new Date('2030-01-01') }];
    await resolver.perishableSplit({ productId: 5, skuId: '11', parts }, me);
    expect(svc.split).toHaveBeenCalledWith(5, 11n, parts, 7n);
  });

  it('skuSetExpiredStock forwards value + expectedValue', async () => {
    const { resolver, svc } = build();
    await expect(
      resolver.skuSetExpiredStock({ skuId: '11', value: 3, expectedValue: 1 }, me),
    ).resolves.toEqual({ skuId: '11', expiredStock: 3 });
    expect(svc.setExpiredStock).toHaveBeenCalledWith(11n, 3, 1, 7n);
  });
});
