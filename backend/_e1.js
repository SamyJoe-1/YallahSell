const ed=require('./_ed.js');
ed('src/orders/orders.service.ts',[
[`export interface Viewer {
  id: bigint;
  canViewAll: boolean;`,`export interface Viewer {
  id: bigint;
  canViewAll: boolean;
  /**
   * Agency scope (127): when set the viewer sees exactly orders whose merchant
   * is in \`ids\` (its merchants + itself). \`token\` is the cache-key fragment
   * (\`cacheToken(scope)\`) — it MUST be in every key that keys staff as 'all'.
   */
  agency?: { ids: bigint[]; token: string } | null;`],
[`    if (viewer.canViewAll) return {};
    // Without`,`    if (viewer.canViewAll) return {};
    if (viewer.agency) return { merchantId: { in: viewer.agency.ids } };
    // Without`],
[`    return {
      deletedAt: null,
      ...this.scopeFor(viewer),
      ...(and.length ? { AND: and } : {}),`,`    // Agency scope rides the AND list: the Marketer filter below also writes
    // \`merchantId\`, and a spread would let a picked merchant override the
    // scope — the two must INTERSECT, never replace.
    if (viewer.agency) and.unshift({ merchantId: { in: viewer.agency.ids } });
    return {
      deletedAt: null,
      ...(viewer.agency ? {} : this.scopeFor(viewer)),
      ...(and.length ? { AND: and } : {}),`],
[`    const scope = viewer.canViewAll
      ? c && (c.mode === 'only' || c.ids.length)`,`    const scope = viewer.agency
      ? viewer.agency.token
      : viewer.canViewAll
      ? c && (c.mode === 'only' || c.ids.length)`],
[`      viewerId: viewer.canViewAll ? null : viewer.id,`,`      viewerId: viewer.canViewAll || viewer.agency ? null : viewer.id,`],
[`      merchantIn:
        viewer.cold?.mode === 'only'
          ? viewer.cold.ids
          : null,`,`      merchantIn: viewer.agency
        ? viewer.agency.ids
        : viewer.cold?.mode === 'only'
          ? viewer.cold.ids
          : null,`],
[`    const scope = viewer.canViewAll ? 'all' : \`u:\${viewer.id}\`;`,`    const scope = viewer.agency
      ? viewer.agency.token
      : viewer.canViewAll
        ? 'all'
        : \`u:\${viewer.id}\`;`],
[`    const scope = viewer.canViewAll ? 'all' : \`u\${viewer.id}\`;
    // The \`admincount\``,`    const scope = viewer.agency
      ? viewer.agency.token
      : viewer.canViewAll
        ? 'all'
        : \`u\${viewer.id}\`;
    // The \`admincount\``],
[`    if (
      !viewer.canViewAll &&
      doc.merchantId !== viewer.id &&
      doc.agentId !== viewer.id
    ) {
      throw AppException.forbidden();
    }`,`    if (viewer.agency) {
      // Not-found, never forbidden: do not reveal that the id exists.
      if (!viewer.agency.ids.some((i) => i === doc.merchantId)) {
        throw AppException.notFound('Order not found');
      }
    } else if (
      !viewer.canViewAll &&
      doc.merchantId !== viewer.id &&
      doc.agentId !== viewer.id
    ) {
      throw AppException.forbidden();
    }`],
[`    canViewPii = false,
  ): Promise<Array<{ id: string; label: string }>> {`,`    canViewPii = false,
    /** 127 — restrict to this agency's merchants (+ the agency itself). */
    agency: { id: bigint; token: string } | null = null,
  ): Promise<Array<{ id: string; label: string }>> {`],
[`        \`\${canViewPii ? 'pii' : 'nopii'}:\${q.toLowerCase()}:\${take}\`,`,`        \`\${agency ? agency.token : 'all'}:\${canViewPii ? 'pii' : 'nopii'}:\${q.toLowerCase()}:\${take}\`,`],
[`        const rows = await this.db.users.findMany({
          where: {
            deleted_at: null,
            user_roles: { some: { roles: { key: 'merchant' } } },
            ...(found ?? {}),
          },`,`        const rows = await this.db.users.findMany({
          where: {
            deleted_at: null,
            ...(agency
              ? {
                  // Members + the agency itself (I4); the agency's role is
                  // \`agency\`, not \`merchant\`, so no role filter here.
                  AND: [{ OR: [{ agency_id: agency.id }, { id: agency.id }] }, ...(found ? [found] : [])],
                }
              : {
                  user_roles: { some: { roles: { key: 'merchant' } } },
                  ...(found ?? {}),
                }),
          },`],
]);
