const ed=require('./_ed.js');
ed('src/qs-integration/qs-tracking.service.ts',[
[`  viewAll: boolean;
}`,`  viewAll: boolean;
  /** 127 — an active agency's merchant set (own + members). */
  agencyIds?: bigint[] | null;
}

const visibleTo = (v: Viewer, merchantId: bigint): boolean =>
  v.viewAll ||
  merchantId === v.userId ||
  (v.agencyIds?.some((i) => i === merchantId) ?? false);`],
[`if (!row || (!v.viewAll && BigInt(row.merchant_id) !== v.userId)) {`,`if (!row || !visibleTo(v, BigInt(row.merchant_id))) {`],
[`if (!r || (!v.viewAll && BigInt(r.merchant_id) !== v.userId)) {`,`if (!r || !visibleTo(v, BigInt(r.merchant_id))) {`]]);
ed('src/qs-integration/qs-tracking.resolver.ts',[
[`    private readonly authz: AuthzService,
  ) {}

  private async viewer(me: AuthContextUser) {
    return {
      userId: me.id,
      viewAll: await this.authz.hasAll(me.id, ['orders.viewAll']),
    };
  }`,`    private readonly authz: AuthzService,
    private readonly scope: MerchantScopeService,
  ) {}

  private async viewer(me: AuthContextUser) {
    const sc = await this.scope
      .resolve(me.id, { all: 'orders.viewAll', agency: 'orders.viewAgency', self: 'orders.view' })
      .catch(() => ({ kind: 'self', id: me.id }) as const);
    return {
      userId: me.id,
      viewAll: sc.kind === 'all',
      agencyIds: sc.kind === 'agency' ? sc.ids : null,
    };
  }`]]);
