/* eslint-disable no-console */
/**
 * Cache flush CLI — a thin client over the same guarded GraphQL mutation the
 * dashboard uses.
 *
 *   npm run cache:ls                       # what's cached right now
 *   npm run cache:flush -- catalog         # flush a group
 *   npm run cache:flush -- catalog.home
 *   npm run cache:flush -- user 42         # flush one item
 *   npm run cache:flush -- catalog --dry   # show blast radius, change nothing
 *   npm run cache:flush -- all --yes       # everything, no prompt
 *
 * WHY IT GOES THROUGH THE API AND NOT STRAIGHT TO REDIS
 * -----------------------------------------------------
 * A direct ioredis connection would be simpler and would duplicate every key
 * name in a second place that silently rots. More importantly it could only do
 * step 1 of 3: it cannot re-warm the running backend's caches and it cannot
 * revalidate the storefront, so a "successful" direct flush would leave the
 * public site stale and the next visitor paying a cold rebuild against MySQL.
 * One code path, one permission check, one audit log.
 *
 * AUTH
 * ----
 * Reads CACHE_ADMIN_TOKEN (an access token for a user holding `cache.flush`)
 * from the environment. No credentials are ever passed as CLI arguments —
 * argv lands in shell history and `ps` output.
 */
import 'dotenv/config';
import { CACHE_GROUPS } from '../cache-admin/cache-registry';

interface GqlResponse<T> {
  data?: T;
  errors?: Array<{ message: string; extensions?: { code?: string } }>;
}

const API = process.env.CACHE_ADMIN_API ?? 'http://localhost:4000/graphql';
const TOKEN = process.env.CACHE_ADMIN_TOKEN ?? '';

async function gql<T>(
  query: string,
  variables: Record<string, unknown>,
): Promise<T> {
  const res = await fetch(API, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
    },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await res.json()) as GqlResponse<T>;
  if (body.errors?.length) {
    throw new Error(
      body.errors
        .map((e) => `${e.message}${e.extensions?.code ? ` (${e.extensions.code})` : ''}`)
        .join('; '),
    );
  }
  if (!body.data) throw new Error(`Empty response from ${API} (HTTP ${res.status})`);
  return body.data;
}

const PLAN_FIELDS = `
  target itemId rewarm nextTags warnings
  steps { groupId label action patterns keys }
`;

function usage(): void {
  console.log(`
Cache flush — YallahSell

  npm run cache:ls                        List every cache group + live key counts
  npm run cache:flush -- <target> [id]    Flush a group, optionally one item
  npm run cache:flush -- <target> --dry   Preview the blast radius only

Options
  --dry     Plan only; nothing is flushed.
  --yes,-y  Skip the confirmation prompt (for scripts/CI).

Targets`);
  const width = Math.max(...CACHE_GROUPS.map((g) => g.id.length));
  for (const g of CACHE_GROUPS) {
    const item = g.itemKeys ? '  [accepts an id]' : '';
    console.log(`  ${g.id.padEnd(width)}  ${g.label}${item}`);
  }
  console.log(`  ${'all'.padEnd(width)}  Everything (catalog + permissions + profiles)\n`);
}

async function list(): Promise<void> {
  const data = await gql<{
    redisStats: { up: boolean; totalKeys: number; usedMemory: string };
    cacheGroups: Array<{
      id: string;
      label: string;
      keyCount: number | null;
      countTruncated: boolean;
      impact: string;
    }>;
  }>(
    `query { redisStats { up totalKeys usedMemory }
             cacheGroups { id label keyCount countTruncated impact } }`,
    {},
  );

  const { up, totalKeys, usedMemory } = data.redisStats;
  console.log(
    `\nRedis: ${up ? 'connected' : 'DOWN — API is reading straight from MySQL'} · ` +
      `${totalKeys} keys · ${usedMemory}\n`,
  );
  const width = Math.max(...data.cacheGroups.map((g) => g.id.length));
  for (const g of data.cacheGroups) {
    const count =
      g.keyCount === null ? '    —' : String(g.keyCount).padStart(5);
    const trunc = g.countTruncated ? '+' : ' ';
    console.log(`  ${g.id.padEnd(width)}  ${count}${trunc} keys   ${g.label}`);
  }
  console.log();
}

function printPlan(plan: {
  steps: Array<{ label: string; action: string; patterns: string[]; keys: string[] }>;
  nextTags: string[];
  rewarm: boolean;
  warnings: string[];
}): void {
  console.log('\nThis will:');
  for (const s of plan.steps) {
    console.log(`  · ${s.label} — ${s.action}`);
    for (const p of s.patterns) console.log(`      pattern: ${p}`);
    for (const k of s.keys) console.log(`      key:     ${k}`);
  }
  if (plan.rewarm) console.log('  · re-warm the homepage documents (awaited)');
  if (plan.nextTags.length > 0) {
    console.log(`  · revalidate storefront tags: ${plan.nextTags.join(', ')}`);
  }
  for (const w of plan.warnings) console.log(`\n  ⚠ ${w}`);
}

async function confirm(question: string): Promise<boolean> {
  // Non-interactive (piped/CI) shells must not hang waiting on a TTY.
  if (!process.stdin.isTTY) {
    console.error('Not a TTY — pass --yes to run non-interactively.');
    return false;
  }
  process.stdout.write(`\n${question} [y/N] `);
  return new Promise((resolve) => {
    process.stdin.resume();
    process.stdin.once('data', (d) => {
      process.stdin.pause();
      resolve(/^y(es)?$/i.test(d.toString().trim()));
    });
  });
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const flags = new Set(argv.filter((a) => a.startsWith('-')));
  const positional = argv.filter((a) => !a.startsWith('-'));
  if (flags.has('--ls')) return list();
  if (positional.length === 0 || flags.has('--help') || flags.has('-h')) {
    usage();
    return;
  }

  const [target, itemId] = positional;
  const dry = flags.has('--dry');
  const yes = flags.has('--yes') || flags.has('-y');

  if (!TOKEN) {
    console.error(
      'CACHE_ADMIN_TOKEN is not set. Put an access token for a user holding `cache.flush` in backend/.env.',
    );
    process.exitCode = 1;
    return;
  }

  const input = { target, ...(itemId ? { itemId } : {}) };

  const { cacheFlushPlan } = await gql<{ cacheFlushPlan: Parameters<typeof printPlan>[0] }>(
    `query Plan($input: FlushCacheInput!) { cacheFlushPlan(input: $input) { ${PLAN_FIELDS} } }`,
    { input },
  );
  console.log(`\nTarget: ${target}${itemId ? ` · item ${itemId}` : ''}`);
  printPlan(cacheFlushPlan);

  if (dry) {
    console.log('\n(--dry: nothing was flushed)\n');
    return;
  }
  if (!yes && !(await confirm('Proceed?'))) {
    console.log('Aborted.\n');
    return;
  }

  const { flushCache } = await gql<{
    flushCache: {
      keysDeleted: number;
      versionsBumped: string[];
      rewarmed: boolean;
      storefront: string;
      durationMs: number;
      warnings: string[];
      ok: boolean;
    };
  }>(
    `mutation Flush($input: FlushCacheInput!) {
       flushCache(input: $input) {
         ok keysDeleted versionsBumped rewarmed storefront durationMs warnings
       }
     }`,
    { input },
  );

  console.log(
    `\n${flushCache.ok ? '✓' : '✗'} ${flushCache.keysDeleted} keys deleted` +
      (flushCache.versionsBumped.length
        ? `, namespaces bumped: ${flushCache.versionsBumped.join(', ')}`
        : '') +
      `${flushCache.rewarmed ? ', homepage re-warmed' : ''} · ${flushCache.durationMs}ms`,
  );
  console.log(`  storefront: ${flushCache.storefront}`);
  for (const w of flushCache.warnings) console.log(`  ⚠ ${w}`);
  console.log();
  if (!flushCache.ok) process.exitCode = 1;
}

main().catch((e: Error) => {
  console.error(`\n✗ ${e.message}\n`);
  process.exitCode = 1;
});
