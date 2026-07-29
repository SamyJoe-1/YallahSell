/* eslint-disable no-console */
/**
 * The product approval workflow, checked against the rules as stated.
 *
 *   npm run status:verify
 *
 * These are pure-function checks on `allowedTransitions`, so they run in
 * milliseconds and cover the combinations a manual click-through never would —
 * particularly rule 4, where holding two gates collapses them.
 *
 * The rules, restated from the specification:
 *   1. You may only act on a product sitting in YOUR stage.
 *   2. Approving moves it forward, out of your scope.
 *   3. Your own rejection stays in your scope, so a mis-click is reversible.
 *   4. Holding two gates lets you skip straight past both.
 */
import {
  allowedTransitions,
  LABELS,
  STAGE_PERMISSION,
  type ProductStatus,
} from '../catalog/product-status';

let pass = 0;
let fail = 0;

function check(label: string, actual: unknown, expected: unknown): void {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    console.log(
      `  ✗ ${label}\n      expected ${JSON.stringify(expected)}\n      got      ${JSON.stringify(actual)}`,
    );
  }
}

const MOD = new Set([STAGE_PERMISSION.moderator]);
const CC = new Set([STAGE_PERMISSION.callcenter]);
const ADMIN = new Set([STAGE_PERMISSION.admin]);
const MOD_CC = new Set([STAGE_PERMISSION.moderator, STAGE_PERMISSION.callcenter]);
const ALL = new Set(Object.values(STAGE_PERMISSION));

const tos = (from: ProductStatus, held: Set<string>): string[] =>
  allowedTransitions(from, held).map((t) => t.to);

console.log('\nRule 1 — you may only act on your OWN stage:');
check('call centre cannot touch a product at Moderator Approval',
  tos('moderator_approval', CC), []);
check('moderator cannot touch a product at Call Center Approval',
  tos('callcenter_approval', MOD), []);
check('moderator cannot touch a product at Admin Approval',
  tos('admin_approval', MOD), []);
check('nobody without a gate can do anything',
  tos('moderator_approval', new Set()), []);

console.log('\nRule 2 — approving moves it forward, out of your scope:');
check('moderator approves → Call Center Approval',
  tos('moderator_approval', MOD), ['rejected_moderator', 'callcenter_approval']);
check('…and then it is out of the moderator’s hands',
  tos('callcenter_approval', MOD), []);
check('call centre approves → Admin Approval',
  tos('callcenter_approval', CC), ['rejected_callcenter', 'admin_approval']);
check('admin approves → Accepted',
  tos('admin_approval', ADMIN), ['rejected_admin', 'accepted_admin']);

console.log('\nRule 3 — your own rejection stays reversible:');
check('moderator can reopen its own rejection',
  tos('rejected_moderator', MOD), ['moderator_approval']);
check('call centre can reopen its own rejection',
  tos('rejected_callcenter', CC), ['callcenter_approval']);
check('but the moderator CANNOT reopen a call-centre rejection',
  tos('rejected_callcenter', MOD), []);
check('admin can pull an approved product back down',
  tos('accepted_admin', ADMIN), ['admin_approval', 'rejected_admin']);
check('a moderator cannot touch an approved product',
  tos('accepted_admin', MOD), []);

console.log('\nRule 4 — holding two gates collapses them:');
check('moderator+callcenter at Moderator Approval can jump to Admin Approval',
  tos('moderator_approval', MOD_CC),
  ['rejected_moderator', 'callcenter_approval', 'admin_approval']);
check('…but NOT to Accepted, which is a gate they do not hold',
  tos('moderator_approval', MOD_CC).includes('accepted_admin'), false);
check('holding all three gates reaches Accepted in one move',
  tos('moderator_approval', ALL),
  ['rejected_moderator', 'callcenter_approval', 'admin_approval', 'accepted_admin']);
check('the intermediate stops stay available for a second reviewer',
  tos('moderator_approval', ALL).includes('callcenter_approval'), true);

console.log('\nEvery status has a label:');
const missing = (Object.keys(LABELS) as ProductStatus[]).filter((k) => !LABELS[k]);
check('no unlabelled status', missing, []);

console.log(`\n${pass} passed, ${fail} failed.`);
process.exit(fail === 0 ? 0 : 1);
