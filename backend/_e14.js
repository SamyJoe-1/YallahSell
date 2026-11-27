const ed=require('./_ed.js');
ed('src/landing/landing.service.ts',[
[`    private readonly sellRules: SellRulesService,
  ) {}`,`    private readonly sellRules: SellRulesService,
    private readonly scope: MerchantScopeService,
  ) {}

  /** 127 — an ACTIVE agency's merchant set (members + itself), else null (staff use viewAll). */
  private async agencyIds(actorId: bigint): Promise<bigint[] | null> {
    const held = await this.authz.getEffectivePermissions(actorId);
    if (held.has('landing-pages.viewAll') || !held.has('landing-pages.viewAgency')) return null;
    const sc = await this.scope.resolve(
      actorId,
      { all: 'landing-pages.viewAll', agency: 'landing-pages.viewAgency', self: 'landing-pages.view' },
      held,
    );
    return sc.kind === 'agency' ? sc.ids : null;
  }`],
[`    const isStaff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
    if (!isStaff) return actorId;
    if (requestedUserId) {`,`    const isStaff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
    if (!isStaff) {
      if (requestedUserId && /^\d+$/.test(requestedUserId)) {
        const ag = await this.agencyIds(actorId);
        if (ag) {
          const want = BigInt(requestedUserId);
          if (!ag.some((i) => i === want)) {
            throw AppException.notFound('That merchant no longer exists.');
          }
          return want;
        }
      }
      return actorId;
    }
    if (requestedUserId) {`],
[`    const isStaff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
    if (!isStaff) return actorId;
    if (!requested) {`,`    const isStaff = await this.authz.hasAny(actorId, ['landing-pages.viewAll']);
    if (!isStaff) {
      // 127 — an agency may create for one of ITS merchants; otherwise "mine".
      if (requested && /^\d+$/.test(requested)) {
        const ag = await this.agencyIds(actorId);
        if (ag) {
          const want = BigInt(requested);
          if (!ag.some((i) => i === want)) {
            throw AppException.notFound('That merchant no longer exists.');
          }
          return want;
        }
      }
      return actorId;
    }
    if (!requested) {`],
[`    const owner = await this.scopeFor(actorId, args.userId);

    // A seller's own list`,`    const owner = await this.scopeFor(actorId, args.userId);

    // 127 — an agency with no merchant picked: every row of its set, in SQL.
    if (owner === actorId && !args.userId) {
      const ag = await this.agencyIds(actorId);
      if (ag) {
        const list = await this.listFromDb(
          args,
          ag,
          await this.authz.hasAll(actorId, ['users.viewPii']),
        );
        list.rows = await this.withStats(list.rows, list.rows.map((r) => r.id), null);
        return list;
      }
    }

    // A seller's own list`],
[`    owner: bigint | null,
    canViewPii: boolean,
  ): Promise<LandingPageListModel> {
    const needle = args.search?.trim();
    const where: Prisma.LandingPageWhereInput = {
      deletedAt: null,
      ...(owner !== null ? { merchantId: owner } : {}),`,`    owner: bigint | bigint[] | null,
    canViewPii: boolean,
  ): Promise<LandingPageListModel> {
    const needle = args.search?.trim();
    const where: Prisma.LandingPageWhereInput = {
      deletedAt: null,
      ...(owner !== null
        ? { merchantId: Array.isArray(owner) ? { in: owner } : owner }
        : {}),`],
[`    if (rowOwner === actorId) return;
    if (await this.authz.hasAny(actorId, ['landing-pages.viewAll'])) return;
    throw AppException.notFound('That landing page no longer exists.');`,`    if (rowOwner === actorId) return;
    if (await this.authz.hasAny(actorId, ['landing-pages.viewAll'])) return;
    const ag = await this.agencyIds(actorId);
    if (ag?.some((i) => i === rowOwner)) return;
    throw AppException.notFound('That landing page no longer exists.');`]]);
ed('src/landing/landing.store.service.ts',[[`    if (!requested) return actorId;
    if (!(await this.authz.hasAny(actorId, ['landing-pages.viewAll']))) return actorId;
    return this.landing.ownerFor(actorId, requested);`,`    if (!requested) return actorId;
    // Staff (any merchant) and an active agency (its merchants only — validated
    // inside ownerFor) both route through the one owner check.
    return this.landing.ownerFor(actorId, requested);`]]);
