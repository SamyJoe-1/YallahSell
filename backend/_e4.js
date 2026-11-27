const ed=require('./_ed.js');
ed('src/orders/orders.resolver.ts',[
[`import { AuthzService } from '../authz/authz.service';`,`import { AuthzService } from '../authz/authz.service';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import { cacheToken } from '../scope/merchant-scope';`],
[`  @Permissions('orders.viewAll')
  async orderMarketers(
    @Args() args: OrderFilterOptionArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderMarketerOptionModel[]> {
    return this.orders.marketerOptions(
      args.search ?? null,
      args.limit ?? null,
      await this.authz.hasAll(me.id, ['users.viewPii']),
    );
  }`,`  // 127 — staff (\`viewAll\`) see every merchant; an active agency only its own.
  // The key is resolved INSIDE, so this one query feeds every merchant picker.
  @Permissions('orders.view')
  async orderMarketers(
    @Args() args: OrderFilterOptionArgs,
    @CurrentUser() me: AuthContextUser,
  ): Promise<OrderMarketerOptionModel[]> {
    const sc = await this.scope.resolve(me.id, {
      all: 'orders.viewAll',
      agency: 'orders.viewAgency',
    });
    if (sc.kind === 'self') throw AppException.forbidden();
    return this.orders.marketerOptions(
      args.search ?? null,
      args.limit ?? null,
      await this.authz.hasAll(me.id, ['users.viewPii']),
      sc.kind === 'agency' ? { id: sc.agencyId, token: cacheToken(sc) } : null,
    );
  }`]]);
