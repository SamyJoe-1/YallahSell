const ed=require('./_ed.js');
ed('src/orders/orders.resolver.ts',[
[`    private readonly inHouse: InHouseMerchantsService,
  ) {}`,`    private readonly inHouse: InHouseMerchantsService,
    private readonly scope: MerchantScopeService,
  ) {}`],
[`  private async viewer(me: AuthContextUser): Promise<Viewer> {
    return {
      id: me.id,
      canViewAll: await this.authz.hasAll(me.id, ['orders.viewAll']),
    };
  }`,`  private async viewer(me: AuthContextUser): Promise<Viewer> {
    const canViewAll = await this.authz.hasAll(me.id, ['orders.viewAll']);
    if (canViewAll) return { id: me.id, canViewAll };
    // 127 — an active agency sees its merchants' orders (read-only: it holds
    // no order action key). An INACTIVE agency falls through to "mine".
    const held = await this.authz.getEffectivePermissions(me.id);
    if (held.has('orders.viewAgency')) {
      const sc = await this.scope.resolve(me.id, {
        all: 'orders.viewAll',
        agency: 'orders.viewAgency',
        self: 'orders.view',
      }, held);
      if (sc.kind === 'agency') {
        return { id: me.id, canViewAll: false, agency: { ids: sc.ids, token: cacheToken(sc) } };
      }
    }
    return { id: me.id, canViewAll };
  }`],
[`    const base = await this.viewer(me);
    // An agent`,`    const base = await this.viewer(me);
    // An agency has no in-house partition (spec 4): its set is explicit.
    if (base.agency) return base;
    // An agent`],
[`      viewMerchant: has('orders.viewAll'),`,`      viewMerchant: has('orders.viewAll') || has('orders.viewAgency'),`],
]);
