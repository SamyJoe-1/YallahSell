const ed=require('./_ed.js');
ed('src/integrations/integrations.service.ts',[
[`    private readonly shield: WebhookShield,
  ) {}`,`    private readonly shield: WebhookShield,
    private readonly scope: MerchantScopeService,
  ) {}

  /**
   * 127 — the merchant set of an ACTIVE agency caller (members + itself), or
   * null for anyone else (including staff, who use \`viewAll\`). One cached read.
   */
  private async agencyIds(actorId: bigint): Promise<bigint[] | null> {
    const held = await this.authz.getEffectivePermissions(actorId);
    if (held.has('integrations.viewAll') || !held.has('integrations.viewAgency')) return null;
    const sc = await this.scope.resolve(
      actorId,
      { all: 'integrations.viewAll', agency: 'integrations.viewAgency', self: 'integrations.view' },
      held,
    );
    return sc.kind === 'agency' ? sc.ids : null;
  }`],
[`    const isOperator = await this.authz.hasAny(actorId, [
      'integrations.viewAll',
    ]);
    if (!isOperator) return actorId;`,`    const isOperator = await this.authz.hasAny(actorId, [
      'integrations.viewAll',
    ]);
    if (!isOperator) {
      // 127 — an agency may name one of ITS merchants; anything else is "mine".
      const ag = requestedUserId ? await this.agencyIds(actorId) : null;
      if (ag && /^\d+$/.test(requestedUserId as string)) {
        const want = BigInt(requestedUserId as string);
        if (!ag.some((i) => i === want)) {
          throw AppException.notFound('That merchant no longer exists.');
        }
        return want;
      }
      return actorId;
    }`],
[`    const owner = await this.scopeFor(actorId, args.userId);
    const canViewPii = await this.authz.hasAll(actorId, ['users.viewPii']);
`,`    const owner = await this.scopeFor(actorId, args.userId);
    const canViewPii = await this.authz.hasAll(actorId, ['users.viewPii']);

    // 127 — an agency with no merchant picked sees every row of its set
    // (paged in SQL like the staff list; never the per-owner cached document).
    if (owner === actorId && !args.userId) {
      const ag = await this.agencyIds(actorId);
      if (ag) {
        return this.withFailedCounts(await this.listFromDb(args, ag, canViewPii));
      }
    }
`],
[`    if (rowUserId === actorId) return;
    if (await this.authz.hasAny(actorId, ['integrations.viewAll'])) return;`,`    if (rowUserId === actorId) return;
    if (await this.authz.hasAny(actorId, ['integrations.viewAll'])) return;
    // 127 — a member of the caller's agency.
    const ag = await this.agencyIds(actorId);
    if (ag?.some((i) => i === rowUserId)) return;`],
[`    if (row.userId === actorId) return row.id;
    if (await this.authz.hasAny(actorId, ['integrations.viewAll'])) return row.id;
    return null;`,`    if (row.userId === actorId) return row.id;
    if (await this.authz.hasAny(actorId, ['integrations.viewAll'])) return row.id;
    const ag = await this.agencyIds(actorId);
    if (ag?.some((i) => i === row.userId)) return row.id;
    return null;`],
[`      ...(owner !== null ? { userId: owner } : {}),`,`      ...(owner !== null
        ? { userId: Array.isArray(owner) ? { in: owner } : owner }
        : {}),`],
[`    owner: bigint | null,`,`    owner: bigint | bigint[] | null,`]]);
