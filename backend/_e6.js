const ed=require('./_ed.js');
ed('src/scope/merchant-scope.ts',[[`/** The permission keys that decide`,`/**
 * Carried on a report-style filter (reports / insights / operation-performance
 * / stock) by the RESOLVER only. It is a plain TS property — never a GraphQL
 * field — so a client cannot send it. SQL ANDs it with any single-merchant
 * filter (intersection, never replacement); the cache signature includes
 * \`token\` so an agency never reads a staff-keyed entry (risk S1).
 */
export interface AgencyScopeArg {
  ids: bigint[];
  token: string;
}

/** The permission keys that decide`]]);
ed('src/scope/merchant-scope.service.ts',[
[`import { decideKind, MerchantScope, ScopeKeys } from './merchant-scope';`,`import {
  AgencyScopeArg,
  cacheToken,
  decideKind,
  MerchantScope,
  ScopeKeys,
} from './merchant-scope';
import type { AuthContextUser } from '../auth/auth.types';
import { AppException as _AE } from '../common/errors/app.exception';`],
[`  /**
   * Resolve the caller's scope:`,`  /**
   * The ONE replacement for the five hand-written \`scopeFilter\`s (reports,
   * insights, operation-performance, stock, agents-performance).
   *   reports.view       → untouched (staff, free merchant filter)
   *   reports.viewAgency → AND-scoped to the agency's set (+ \`agencyScope\`)
   *   reports.viewOwn    → merchantId forced to the caller
   *   else               → 403
   * A client-supplied \`agencyScope\` is always discarded first.
   */
  async scopeReportFilter<F extends { merchantId?: string | null; agencyScope?: AgencyScopeArg }>(
    me: AuthContextUser,
    filter: F,
  ): Promise<F> {
    const clean: F = { ...filter, agencyScope: undefined };
    const perms = await this.authz.getEffectivePermissions(me.id);
    if (perms.has('reports.view')) return clean;
    if (perms.has('reports.viewAgency')) {
      const m = await this.members(me.id);
      if (m.active) {
        const sc: MerchantScope = {
          kind: 'agency',
          agencyId: me.id,
          ids: m.ids.map((i) => BigInt(i)),
          ver: m.ver,
        };
        return { ...clean, agencyScope: { ids: sc.ids, token: cacheToken(sc) } };
      }
    }
    if (perms.has('reports.viewOwn')) return { ...clean, merchantId: String(me.id) };
    throw AppException.forbidden();
  }

  /**
   * Resolve the caller's scope:`]]);
