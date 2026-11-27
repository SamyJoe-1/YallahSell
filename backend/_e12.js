const ed=require('./_ed.js');
ed('src/admin/admin.args.ts',[[`@ArgsType()
export class AdminProductsArgs extends AdminListArgs {`,`@ArgsType()
export class AdminProductsArgs extends AdminListArgs {
  /**
   * SERVER-SET ONLY (127 agency): the agency's merchant ids (strings, sorted).
   * Deliberately NOT a GraphQL field; part of the cache key via \`args\`.
   */
  agencyMerchantIds?: string[];
`]]);
ed('src/admin/admin.catalog.service.ts',[
[`    let savedIds: Set<number> | null = null;
    if (args.merchantId && args.savedByMerchantId) {
      savedIds = await this.savedProductIds(BigInt(args.savedByMerchantId));
    }
    if (args.merchantId) {
      const own: Prisma.ProductWhereInput = {
        product_skus: {
          some: {
            merchantId: BigInt(args.merchantId),`,`    // 127 — an agency's explicit set. A picked merchant INTERSECTS it (never
    // replaces it): a merchant outside the set yields an empty owner list.
    const scopeIds = args.agencyMerchantIds?.map((s) => BigInt(s)) ?? null;
    let ownerIds: bigint[] | null = args.merchantId ? [BigInt(args.merchantId)] : null;
    if (scopeIds) {
      ownerIds = ownerIds
        ? ownerIds.filter((i) => scopeIds.some((s) => s === i))
        : scopeIds;
    }
    let savedIds: Set<number> | null = null;
    if (ownerIds && (args.savedByMerchantId || scopeIds)) {
      savedIds = await this.savedProductIds(ownerIds);
    }
    if (ownerIds) {
      const own: Prisma.ProductWhereInput = {
        product_skus: {
          some: {
            merchantId: { in: ownerIds },`],
[`  private async savedProductIds(merchantId: bigint): Promise<Set<number>> {
    try {
      const rows = await this.db.$queryRawUnsafe<Array<{ product_id: number }>>(
        'SELECT product_id FROM merchant_saved_products WHERE merchant_id = ? LIMIT 5000',
        merchantId,
      );`,`  private async savedProductIds(merchantIds: bigint[]): Promise<Set<number>> {
    if (merchantIds.length === 0) return new Set();
    try {
      const rows = await this.db.$queryRawUnsafe<Array<{ product_id: number }>>(
        \`SELECT DISTINCT product_id FROM merchant_saved_products WHERE merchant_id IN (\${merchantIds.map(() => '?').join(',')}) LIMIT 5000\`,
        ...merchantIds,
      );`]]);
ed('src/admin/admin.resolver.ts',[
[`    private readonly feeWaiver: FeeWaiverService,
  ) {}`,`    private readonly feeWaiver: FeeWaiverService,
    private readonly scope: MerchantScopeService,
  ) {}

  /**
   * 127 — the caller's agency merchant ids (sorted strings) when it holds
   * \`products.viewAgency\` AND its agency is active; otherwise null.
   */
  private async agencyProductScope(me: AuthContextUser): Promise<string[] | null> {
    const held = await this.authz.getEffectivePermissions(me.id);
    if (!held.has('products.viewAgency')) return null;
    const sc = await this.scope.resolve(
      me.id,
      { all: 'products.viewAll', agency: 'products.viewAgency', self: 'products.view' },
      held,
    );
    return sc.kind === 'agency' ? sc.ids.map(String).sort() : null;
  }`],
[`    if (await this.isMerchantCaller(me.id)) {
      args.merchantId = me.id.toString();
      // My Products also lists the Dropshipping products he picked.
      args.savedByMerchantId = me.id.toString();
    } else {
      args.savedByMerchantId = undefined;
    }
    const page = await this.catalog.products(args);`,`    // 127 — an agency sees its merchants' products (own-SKU owners + their
    // dropshipping picks). Never trusted from the client: always overwritten.
    args.agencyMerchantIds = (await this.agencyProductScope(me)) ?? undefined;
    if (args.agencyMerchantIds) {
      args.savedByMerchantId = undefined;
    } else if (await this.isMerchantCaller(me.id)) {
      args.merchantId = me.id.toString();
      // My Products also lists the Dropshipping products he picked.
      args.savedByMerchantId = me.id.toString();
    } else {
      args.savedByMerchantId = undefined;
    }
    const page = await this.catalog.products(args);`],
[`          const r = await this.catalog.products(
            withPage(base as AdminProductsArgs, page, perPage),
          );`,`          const agencyIds = await this.agencyProductScope(me);
          const r = await this.catalog.products({
            ...withPage(base as AdminProductsArgs, page, perPage),
            agencyMerchantIds: agencyIds ?? undefined,
          } as AdminProductsArgs);`]]);
