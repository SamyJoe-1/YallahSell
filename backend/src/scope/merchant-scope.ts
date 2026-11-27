import { Prisma } from '@prisma/client';
import { AppException } from '../common/errors/app.exception';

/**
 * Whose merchants a caller may see. The ONE abstraction every scoped read goes
 * through (spec docs/agency/ Part 3.2) — it replaces six hand-written
 * "all or me" patterns that could not express a third outcome.
 *
 *   all     staff: no predicate.
 *   agency  an ACTIVE agency: `ids` = its merchants + itself (I4), `ver` = the
 *           `agency` cache-namespace version it was resolved under.
 *   self    a plain merchant: exactly its own rows.
 */
export type MerchantScope =
  | { kind: 'all' }
  | { kind: 'agency'; agencyId: bigint; ids: bigint[]; ver: number }
  | { kind: 'self'; id: bigint };

/**
 * Carried on a report-style filter (reports / insights / operation-performance
 * / stock) by the RESOLVER only. It is a plain TS property — never a GraphQL
 * field — so a client cannot send it. SQL ANDs it with any single-merchant
 * filter (intersection, never replacement); the cache signature includes
 * `token` so an agency never reads a staff-keyed entry (risk S1).
 */
export interface AgencyScopeArg {
  ids: bigint[];
  token: string;
}

/** The permission keys that decide the scope for one surface. */
export interface ScopeKeys {
  all: string;
  agency: string;
  /** Omit when the surface has no "own only" tier (caller then gets forbidden). */
  self?: string;
}

/**
 * Cache-key fragment. Every cached read that keys staff scope as 'all' MUST put
 * this in its key whenever the scope is not `all` — an agency reading a
 * staff-keyed entry would see every merchant's data (risk S1).
 */
export function cacheToken(scope: MerchantScope): string {
  switch (scope.kind) {
    case 'all':
      return 'all';
    case 'agency':
      return `ag${scope.agencyId}v${scope.ver}`;
    case 'self':
      return `u${scope.id}`;
  }
}

/**
 * Intersect an explicit merchant filter with the scope. `'empty'` means the
 * request can match nothing — never fall back to the unfiltered scope: a
 * disjoint filter returning everything is the leak. For staff (`all`) the
 * scope is returned unchanged; the caller applies its own filter.
 */
export function narrow(
  scope: MerchantScope,
  requested?: readonly bigint[] | null,
): MerchantScope | 'empty' {
  if (!requested || requested.length === 0) return scope;
  if (scope.kind === 'all') return scope;
  const want = new Set(requested.map((r) => r.toString()));
  if (scope.kind === 'self') return want.has(scope.id.toString()) ? scope : 'empty';
  const ids = scope.ids.filter((i) => want.has(i.toString()));
  return ids.length === 0 ? 'empty' : { ...scope, ids };
}

/** True when `merchantId` is inside the scope. */
export function inScope(scope: MerchantScope, merchantId: bigint | null | undefined): boolean {
  if (merchantId === null || merchantId === undefined) return false;
  switch (scope.kind) {
    case 'all':
      return true;
    case 'self':
      return scope.id === merchantId;
    case 'agency':
      return scope.ids.some((i) => i === merchantId);
  }
}

/**
 * By-id guard. Not-found, never forbidden: a caller must not learn that an id
 * exists but belongs to someone else.
 */
export function assertMember(
  scope: MerchantScope,
  merchantId: bigint | null | undefined,
  what = 'Resource',
): void {
  if (!inScope(scope, merchantId)) throw AppException.notFound(`${what} not found`);
}

/** Prisma where-fragment: `{}` | `{ [field]: id }` | `{ [field]: { in: ids } }`. */
export function prismaIn(scope: MerchantScope, field: string): Record<string, unknown> {
  switch (scope.kind) {
    case 'all':
      return {};
    case 'self':
      return { [field]: scope.id };
    case 'agency':
      return { [field]: { in: scope.ids } };
  }
}

/** Raw-SQL fragment for `column` (a trusted literal): `1 = 1` | `= id` | `IN (…)`. */
export function sqlIn(scope: MerchantScope, column: string): Prisma.Sql {
  const col = Prisma.raw(column);
  switch (scope.kind) {
    case 'all':
      return Prisma.sql`1 = 1`;
    case 'self':
      return Prisma.sql`${col} = ${scope.id}`;
    case 'agency':
      return Prisma.sql`${col} IN (${Prisma.join(scope.ids)})`;
  }
}

/**
 * Pure decision from held permissions. `agencyActive` is the result of the
 * `agencies.active` lookup (only consulted when the agency key is held).
 */
export function decideKind(
  perms: ReadonlySet<string>,
  keys: ScopeKeys,
  agencyActive: boolean,
): 'all' | 'agency' | 'self' | 'forbidden' {
  if (perms.has(keys.all)) return 'all';
  if (perms.has(keys.agency) && agencyActive) return 'agency';
  if (keys.self !== undefined && perms.has(keys.self)) return 'self';
  return 'forbidden';
}
