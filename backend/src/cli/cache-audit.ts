/* eslint-disable no-console */
/**
 * Cache audit - the check that makes "Clear Everything" provably complete.
 *
 *   npm run cache:audit
 *
 * SCANs the REAL Redis (the one in REDIS_URL - run it against production's to
 * audit production) and classifies every key against the registry:
 *
 *   group    reachable by a registered flush group
 *   state    deliberately NOT a cache (locks, rate limits, version counters...)
 *            and listed in NON_CACHE_KEYS with the reason
 *   UNKNOWN  neither. Either a cache nobody registered (so "Clear Everything"
 *            silently leaves it stale - the bug this exists to catch) or state
 *            nobody classified.
 *
 * Exit code 1 when anything is UNKNOWN, so it can gate a deploy. Read-only: it
 * only SCANs, never deletes.
 */
import { config as loadEnv } from 'dotenv';
import { join } from 'node:path';
import Redis from 'ioredis';
import { classifyKey, type KeyContext } from '../cache-admin/cache-registry';

// override: an empty REDIS_URL inherited from the shell must not mask the file.
loadEnv({ path: join(__dirname, '..', '..', '.env'), quiet: true, override: true });

/** Mask ids / versions / hashes so thousands of keys collapse to a few families. */
function family(key: string): string {
  return key
    .split(':')
    .slice(0, 4)
    .map((s) =>
      /^v\d+$/.test(s) ? 'v{N}' : /^[uU]?\d+$/.test(s) || /^[0-9a-f]{12,}$/i.test(s) ? '{id}' : s,
    )
    .join(':');
}

async function main(): Promise<void> {
  // Same fallback CacheService uses, so this audits the Redis the app really talks to.
  const url = process.env.REDIS_URL || 'redis://localhost:6379';
  const redis = new Redis(url);
  const ctx: KeyContext = {
    version: async (ns) => Number((await redis.get(`ver:${ns}`)) ?? 0),
  };

  const byGroup = new Map<string, number>();
  const byState = new Map<string, number>();
  const unknown = new Map<string, { n: number; sample: string }>();
  let total = 0;

  let cursor = '0';
  do {
    const [next, keys] = await redis.scan(cursor, 'COUNT', 2000);
    cursor = next;
    for (const key of keys) {
      total += 1;
      const c = await classifyKey(key, ctx);
      if (c.kind === 'group') byGroup.set(c.id, (byGroup.get(c.id) ?? 0) + 1);
      else if (c.kind === 'state') byState.set(c.why, (byState.get(c.why) ?? 0) + 1);
      else {
        const f = family(key);
        const cur = unknown.get(f) ?? { n: 0, sample: key };
        cur.n += 1;
        unknown.set(f, cur);
      }
    }
  } while (cursor !== '0');
  await redis.quit();

  console.log(`\nScanned ${total} keys.\n`);
  console.log('Reached by a flush group:');
  for (const [id, n] of [...byGroup].sort()) console.log(`  ${String(n).padStart(6)}  ${id}`);
  console.log('\nDeliberately NOT flushed (state, not cache):');
  for (const [why, n] of [...byState].sort((a, b) => b[1] - a[1]))
    console.log(`  ${String(n).padStart(6)}  ${why}`);

  if (unknown.size === 0) {
    console.log('\nOK - every key is either flushable or deliberately state. Nothing is missing.');
    return;
  }
  console.log('\nUNKNOWN - neither registered nor classified as state:');
  for (const [f, v] of [...unknown].sort())
    console.log(`  ${String(v.n).padStart(6)}  ${f}    e.g. ${v.sample.slice(0, 90)}`);
  console.log(
    '\nAdd a group to cache-registry.ts (it is a cache) or a NON_CACHE_KEYS entry (it is state).',
  );
  process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
