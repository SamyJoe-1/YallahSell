import { AppException } from '../common/errors/app.exception';

/**
 * "You cannot act on someone more privileged than you."
 *
 * There is no numeric role rank in the schema, so privilege is read off role
 * SCOPE plus the two top-tier keys:
 *   • a TOP-TIER target (`developer` or `super-admin`) may only be touched by a
 *     top-tier actor;
 *   • any admin-scoped target may only be touched by an actor who themselves
 *     hold at least one admin-scoped role.
 *
 * A `null` actor (system / CLI) bypasses the check.
 *
 * Pure — takes the two role lists, throws or returns. Both `AdminCrudService`
 * (the account kill-switch) and the Access Link mint apply it, so the rule has
 * one home. `developer` is in `TOP_TIER` because the `super-admin` -> `developer`
 * rename made `developer` the "holds everything" role; `super-admin` stays
 * top-tier too (still admin-scoped, still the second-highest grant set).
 */

export interface RoleRef {
  role: { key: string; scope: string };
}

const TOP_TIER_KEYS = new Set(['developer', 'super-admin']);

const isTopTier = (roles: RoleRef[]): boolean =>
  roles.some((r) => TOP_TIER_KEYS.has(r.role.key));

const isAdminScoped = (roles: RoleRef[]): boolean =>
  roles.some((r) => r.role.scope === 'admin');

export function assertActorOutranksTarget(
  actorId: bigint | null,
  actorRoles: RoleRef[],
  targetRoles: RoleRef[],
): void {
  if (actorId === null) return;

  if (isTopTier(targetRoles) && !isTopTier(actorRoles)) {
    throw AppException.forbidden(
      'Only a developer or super-admin can act on another top-tier account.',
    );
  }
  if (isAdminScoped(targetRoles) && !isAdminScoped(actorRoles)) {
    throw AppException.forbidden(
      'You cannot act on an account whose role outranks yours.',
    );
  }
}
