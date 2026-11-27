const ed=require('./_ed.js');
ed('src/stock-report/stock-report.sql.ts',[
[`  merchantId?: bigint;
  productId?: bigint;`,`  merchantId?: bigint;
  /** 127 — an agency's merchant set; ANDed with \`merchantId\`. */
  agencyScope?: { ids: bigint[]; token: string };
  productId?: bigint;`],
[`    merchantId: input.merchantId ? BigInt(input.merchantId) : undefined,
    productId:`,`    merchantId: input.merchantId ? BigInt(input.merchantId) : undefined,
    agencyScope: input.agencyScope,
    productId:`],
[`  if (scope.merchantId != null) {
    const direct = Prisma.sql\`s.merchant_id = \${scope.merchantId} OR s.owner_seller_id = \${scope.merchantId}\`;
    if (opts.merchantBroaden === 'viaOrders') {
      parts.push(
        Prisma.sql\`(\${direct} OR EXISTS (
           SELECT 1 FROM order_stock_moves osm
             JOIN orders oo ON oo.id = osm.order_id
            WHERE osm.sku_id = s.id AND oo.merchant_id = \${scope.merchantId}
        ))\`,
      );
    } else if (opts.merchantBroaden === 'viaMyProducts') {
      parts.push(
        Prisma.sql\`(\${direct} OR EXISTS (
           SELECT 1 FROM my_products_skus mps
            WHERE mps.merchant_id = \${scope.merchantId}
              AND mps.sku = \${SKU_CODE_EXPR} AND mps.product_id = s.product_id
        ))\`,
      );
    } else {
      parts.push(Prisma.sql\`(\${direct})\`);
    }
  }`,`  // Each owner set (the single picked merchant; the agency's whole set) is
  // ANDed — a picked merchant outside the agency yields nothing.
  const ownerSets: bigint[][] = [
    ...(scope.merchantId != null ? [[scope.merchantId]] : []),
    ...(scope.agencyScope ? [scope.agencyScope.ids] : []),
  ];
  for (const ids of ownerSets) {
    if (ids.length === 0) {
      parts.push(Prisma.sql\`1 = 0\`);
      continue;
    }
    const list = Prisma.join(ids);
    const direct = Prisma.sql\`s.merchant_id IN (\${list}) OR s.owner_seller_id IN (\${list})\`;
    if (opts.merchantBroaden === 'viaOrders') {
      parts.push(
        Prisma.sql\`(\${direct} OR EXISTS (
           SELECT 1 FROM order_stock_moves osm
             JOIN orders oo ON oo.id = osm.order_id
            WHERE osm.sku_id = s.id AND oo.merchant_id IN (\${list})
        ))\`,
      );
    } else if (opts.merchantBroaden === 'viaMyProducts') {
      parts.push(
        Prisma.sql\`(\${direct} OR EXISTS (
           SELECT 1 FROM my_products_skus mps
            WHERE mps.merchant_id IN (\${list})
              AND mps.sku = \${SKU_CODE_EXPR} AND mps.product_id = s.product_id
        ))\`,
      );
    } else {
      parts.push(Prisma.sql\`(\${direct})\`);
    }
  }`]]);
ed('src/stock-report/stock-report.service.ts',[
[`    const merchantGuard =
      scope.merchantId != null
        ? Prisma.sql\`AND (
             (u.src = 0 AND u.order_merchant_id = \${scope.merchantId})
             OR (u.src = 1 AND (s.merchant_id = \${scope.merchantId} OR s.owner_seller_id = \${scope.merchantId}))
           )\`
        : Prisma.empty;`,`    const guardFor = (ids: bigint[]): Prisma.Sql => {
      if (ids.length === 0) return Prisma.sql\`AND 1 = 0\`;
      const l = Prisma.join(ids);
      return Prisma.sql\`AND (
             (u.src = 0 AND u.order_merchant_id IN (\${l}))
             OR (u.src = 1 AND (s.merchant_id IN (\${l}) OR s.owner_seller_id IN (\${l})))
           )\`;
    };
    const merchantGuard = Prisma.join(
      [
        ...(scope.merchantId != null ? [guardFor([scope.merchantId])] : []),
        ...(scope.agencyScope ? [guardFor(scope.agencyScope.ids)] : []),
      ],
      ' ',
    );`],
[`          m: scope.merchantId?.toString() ?? null,
          p: scope.productId`,`          m: scope.merchantId?.toString() ?? null,
          ag: scope.agencyScope?.token ?? null,
          p: scope.productId`],
// pickers
[`  async searchSkus(
    q: string,
    merchantId?: string,
  )`,`  async searchSkus(
    q: string,
    merchantId?: string,
    agencyIds?: bigint[],
  )`],
[`    const scopeSql =
      merchantId != null
        ? Prisma.sql\`AND (s.merchant_id = \${BigInt(merchantId)} OR s.owner_seller_id = \${BigInt(merchantId)})\`
        : Prisma.empty;`,`    const ownIds = agencyIds ?? (merchantId != null ? [BigInt(merchantId)] : null);
    const scopeSql = ownIds
      ? Prisma.sql\`AND (s.merchant_id IN (\${Prisma.join(ownIds)}) OR s.owner_seller_id IN (\${Prisma.join(ownIds)}))\`
      : Prisma.empty;`],
[`  async searchProducts(
    q: string,
    merchantId?: string,
  )`,`  async searchProducts(
    q: string,
    merchantId?: string,
    agencyIds?: bigint[],
  )`],
[`    const scopeSql =
      merchantId != null
        ? Prisma.sql\`AND EXISTS (
             SELECT 1 FROM product_skus s
              WHERE s.product_id = p.id
                AND s.deleted_at IS NULL
                AND (
                  s.merchant_id = \${BigInt(merchantId)}
                  OR s.owner_seller_id = \${BigInt(merchantId)}
                  OR (s.owner_key = 0 AND s.sale_type = 'dropshipping')
                ))\`
        : Prisma.empty;`,`    const ownIds = agencyIds ?? (merchantId != null ? [BigInt(merchantId)] : null);
    const scopeSql = ownIds
      ? Prisma.sql\`AND EXISTS (
             SELECT 1 FROM product_skus s
              WHERE s.product_id = p.id
                AND s.deleted_at IS NULL
                AND (
                  s.merchant_id IN (\${Prisma.join(ownIds)})
                  OR s.owner_seller_id IN (\${Prisma.join(ownIds)})
                  OR (s.owner_key = 0 AND s.sale_type = 'dropshipping')
                ))\`
      : Prisma.empty;`]]);
ed('src/stock-report/stock-report.resolver.ts',[
[`    if (!perms.has('reports.view') && !perms.has('reports.viewOwn')) {
      throw AppException.forbidden();
    }
    const merchantId = perms.has('reports.view') ? undefined : String(me.id);
    return this.stock.searchSkus(q, merchantId);`,`    if (!perms.has('reports.view') && !perms.has('reports.viewOwn') && !perms.has('reports.viewAgency')) {
      throw AppException.forbidden();
    }
    const f = perms.has('reports.view')
      ? null
      : await this.scope.scopeReportFilter(me, {} as StockReportFilterInput);
    const merchantId = perms.has('reports.view') || f?.agencyScope ? undefined : String(me.id);
    return this.stock.searchSkus(q, merchantId, f?.agencyScope?.ids);`],
[`    if (!perms.has('reports.view') && !perms.has('reports.viewOwn')) {
      throw AppException.forbidden();
    }
    const merchantId = perms.has('reports.view') ? undefined : String(me.id);
    return this.stock.searchProducts(q, merchantId);`,`    if (!perms.has('reports.view') && !perms.has('reports.viewOwn') && !perms.has('reports.viewAgency')) {
      throw AppException.forbidden();
    }
    const f = perms.has('reports.view')
      ? null
      : await this.scope.scopeReportFilter(me, {} as StockReportFilterInput);
    const merchantId = perms.has('reports.view') || f?.agencyScope ? undefined : String(me.id);
    return this.stock.searchProducts(q, merchantId, f?.agencyScope?.ids);`]]);
