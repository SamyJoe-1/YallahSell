/**
 * Uniform merchant identity for every dashboard / export / activity surface.
 *
 * The wholesale merchant (owner of wholesale stock, owner of a non-dropshipping
 * order) is named the SAME way everywhere:
 *
 *   • `#123 johndoe`  — when the viewer holds `users.viewPii`
 *   • `#123`          — when they do not
 *
 * The id is never hidden: it is an opaque handle the dashboard already ships on
 * every row. Only the `username` half is gated, and it is the literal
 * `users.username` column — not a computed "first last" display name.
 *
 * `canViewPii` MUST be resolved once per request by the caller
 * (`authz.hasAll(viewerId, ['users.viewPii'])`), never per row, and — on any
 * cached payload — folded into the cache key, exactly as `users.list` does.
 */
export function merchantRef(
  id: bigint | number | string,
  username: string | null | undefined,
  canViewPii: boolean,
): string {
  const tag = `#${id}`;
  return canViewPii && username ? `${tag} ${username}` : tag;
}
