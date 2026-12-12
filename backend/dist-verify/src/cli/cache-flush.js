"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const cache_registry_1 = require("../cache-admin/cache-registry");
const API = process.env.CACHE_ADMIN_API ?? 'http://localhost:4000/graphql';
const TOKEN = process.env.CACHE_ADMIN_TOKEN ?? '';
async function gql(query, variables) {
    const res = await fetch(API, {
        method: 'POST',
        headers: {
            'content-type': 'application/json',
            ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
        },
        body: JSON.stringify({ query, variables }),
    });
    const body = (await res.json());
    if (body.errors?.length) {
        throw new Error(body.errors
            .map((e) => `${e.message}${e.extensions?.code ? ` (${e.extensions.code})` : ''}`)
            .join('; '));
    }
    if (!body.data)
        throw new Error(`Empty response from ${API} (HTTP ${res.status})`);
    return body.data;
}
const PLAN_FIELDS = `
  target itemId rewarm nextTags warnings
  steps { groupId label action patterns keys }
`;
function usage() {
    console.log(`
Cache flush — YallahSell

  npm run cache:ls                        List every cache group + live key counts
  npm run cache:flush -- <target> [id]    Flush a group, optionally one item
  npm run cache:flush -- <target> --dry   Preview the blast radius only

Options
  --dry     Plan only; nothing is flushed.
  --yes,-y  Skip the confirmation prompt (for scripts/CI).

Targets`);
    const width = Math.max(...cache_registry_1.CACHE_GROUPS.map((g) => g.id.length));
    for (const g of cache_registry_1.CACHE_GROUPS) {
        const item = g.itemKeys ? '  [accepts an id]' : '';
        console.log(`  ${g.id.padEnd(width)}  ${g.label}${item}`);
    }
    console.log(`  ${'all'.padEnd(width)}  Everything (catalog + permissions + profiles)\n`);
}
async function list() {
    const data = await gql(`query { redisStats { up totalKeys usedMemory }
             cacheGroups { id label keyCount countTruncated impact } }`, {});
    const { up, totalKeys, usedMemory } = data.redisStats;
    console.log(`\nRedis: ${up ? 'connected' : 'DOWN — API is reading straight from MySQL'} · ` +
        `${totalKeys} keys · ${usedMemory}\n`);
    const width = Math.max(...data.cacheGroups.map((g) => g.id.length));
    for (const g of data.cacheGroups) {
        const count = g.keyCount === null ? '    —' : String(g.keyCount).padStart(5);
        const trunc = g.countTruncated ? '+' : ' ';
        console.log(`  ${g.id.padEnd(width)}  ${count}${trunc} keys   ${g.label}`);
    }
    console.log();
}
function printPlan(plan) {
    console.log('\nThis will:');
    for (const s of plan.steps) {
        console.log(`  · ${s.label} — ${s.action}`);
        for (const p of s.patterns)
            console.log(`      pattern: ${p}`);
        for (const k of s.keys)
            console.log(`      key:     ${k}`);
    }
    if (plan.rewarm)
        console.log('  · re-warm the homepage documents (awaited)');
    if (plan.nextTags.length > 0) {
        console.log(`  · revalidate storefront tags: ${plan.nextTags.join(', ')}`);
    }
    for (const w of plan.warnings)
        console.log(`\n  ⚠ ${w}`);
}
async function confirm(question) {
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
async function main() {
    const argv = process.argv.slice(2);
    const flags = new Set(argv.filter((a) => a.startsWith('-')));
    const positional = argv.filter((a) => !a.startsWith('-'));
    if (flags.has('--ls'))
        return list();
    if (positional.length === 0 || flags.has('--help') || flags.has('-h')) {
        usage();
        return;
    }
    const [target, itemId] = positional;
    const dry = flags.has('--dry');
    const yes = flags.has('--yes') || flags.has('-y');
    if (!TOKEN) {
        console.error('CACHE_ADMIN_TOKEN is not set. Put an access token for a user holding `cache.flush` in backend/.env.');
        process.exitCode = 1;
        return;
    }
    const input = { target, ...(itemId ? { itemId } : {}) };
    const { cacheFlushPlan } = await gql(`query Plan($input: FlushCacheInput!) { cacheFlushPlan(input: $input) { ${PLAN_FIELDS} } }`, { input });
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
    const { flushCache } = await gql(`mutation Flush($input: FlushCacheInput!) {
       flushCache(input: $input) {
         ok keysDeleted versionsBumped rewarmed storefront durationMs warnings
       }
     }`, { input });
    console.log(`\n${flushCache.ok ? '✓' : '✗'} ${flushCache.keysDeleted} keys deleted` +
        (flushCache.versionsBumped.length
            ? `, namespaces bumped: ${flushCache.versionsBumped.join(', ')}`
            : '') +
        `${flushCache.rewarmed ? ', homepage re-warmed' : ''} · ${flushCache.durationMs}ms`);
    console.log(`  storefront: ${flushCache.storefront}`);
    for (const w of flushCache.warnings)
        console.log(`  ⚠ ${w}`);
    console.log();
    if (!flushCache.ok)
        process.exitCode = 1;
}
main().catch((e) => {
    console.error(`\n✗ ${e.message}\n`);
    process.exitCode = 1;
});
//# sourceMappingURL=cache-flush.js.map