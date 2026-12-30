import { PERMISSIONS_KEY } from '../authz/permissions.decorator';
import { PurchasesMoneyResolver } from './purchases-money.resolver';
import { PurchasesResolver } from './purchases.resolver';

/** A query or mutation added without a permission would be open to any login. */
describe('Order Purchases endpoints', () => {
  const RESOLVER_NAME = 'graphql:resolver_name';
  const endpoints = [PurchasesResolver, PurchasesMoneyResolver].flatMap((c) =>
    Object.getOwnPropertyNames(c.prototype)
      .map(
        (k) =>
          [k, (c.prototype as unknown as Record<string, unknown>)[k]] as const,
      )
      .filter(
        ([k, fn]) =>
          k !== 'constructor' &&
          typeof fn === 'function' &&
          Reflect.hasMetadata(RESOLVER_NAME, fn),
      )
      .map(([k, fn]): [string, string[]] => [
        k,
        (Reflect.getMetadata(PERMISSIONS_KEY, fn as object) as string[]) ?? [],
      ]),
  );

  it('finds them', () => expect(endpoints.length).toBeGreaterThan(30));

  it.each(endpoints)('%s needs a purchases permission', (_name, keys) => {
    expect(keys.length).toBeGreaterThan(0);
    for (const k of keys) expect(k).toMatch(/^purchases\./);
  });

  // The global pipe refuses unknown properties, and a class given by `@Args()`
  // is checked against ALL arguments of the call: a second `@Args('x')` beside
  // it makes every call fail.
  it.each(endpoints)('%s takes one class or single arguments', (name) => {
    const owner = [PurchasesResolver, PurchasesMoneyResolver].find(
      (c) => name in c.prototype,
    );
    const params = Reflect.getMetadata(
      '__routeArguments__',
      owner as object,
      name,
    ) as Record<string, { data?: unknown }>;
    const args = Object.entries(params)
      .filter(([k]) => k.startsWith('3:'))
      .map(([, p]) => p.data);
    if (args.includes(undefined)) expect(args).toHaveLength(1);
  });
});
