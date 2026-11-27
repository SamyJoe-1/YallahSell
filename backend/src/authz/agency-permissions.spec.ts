import { readFileSync } from 'fs';
import { join } from 'path';
import {
  AGENCY_SCOPE_ALLOWED_PERMISSIONS,
  isForbiddenForAgency,
} from './agency-scope-permissions';

/**
 * The seed is .mjs (cannot be imported into this CJS jest build), so read it as
 * text: vocabulary = every ['key', 'group'] tuple; AGENCY_PERMS = the quoted
 * keys inside its array literal.
 */
function loadSeed(): { PERMISSIONS: string[]; AGENCY_PERMS: string[] } {
  const src = readFileSync(join(__dirname, '../../prisma/permissions.mjs'), 'utf8');
  const tuple = /\[\s*'([a-zA-Z0-9_.-]+)'\s*,\s*'[a-z-]+'\s*\]/g;
  const PERMISSIONS = [...src.matchAll(tuple)].map((m) => m[1]);
  const block = /export const AGENCY_PERMS = \[([\s\S]*?)\n\];/.exec(src)?.[1] ?? '';
  const AGENCY_PERMS = [...block.matchAll(/'([a-zA-Z0-9_.-]+)'/g)].map((m) => m[1]);
  return { PERMISSIONS, AGENCY_PERMS };
}

describe('agency permissions', () => {
  it('seed AGENCY_PERMS equals the TS allow-list (kept in sync by hand)', () => {
    const { AGENCY_PERMS } = loadSeed();
    expect(AGENCY_PERMS.length).toBeGreaterThan(10);
    expect(new Set(AGENCY_PERMS)).toEqual(new Set(AGENCY_SCOPE_ALLOWED_PERMISSIONS));
  });

  it('every agency permission exists in the vocabulary', () => {
    const { PERMISSIONS, AGENCY_PERMS } = loadSeed();
    const all = new Set(PERMISSIONS);
    for (const k of AGENCY_PERMS) expect(all.has(k)).toBe(true);
  });

  it('holds none of the forbidden keys', () => {
    for (const k of AGENCY_SCOPE_ALLOWED_PERMISSIONS) {
      expect(isForbiddenForAgency(k)).toBe(false);
    }
  });

  it('forbidden matcher catches families and exact keys', () => {
    expect(isForbiddenForAgency('orders.viewAll')).toBe(true);
    expect(isForbiddenForAgency('users.view')).toBe(true);
    expect(isForbiddenForAgency('orders.status.cancel')).toBe(true);
    expect(isForbiddenForAgency('orders.view')).toBe(false);
  });
});
