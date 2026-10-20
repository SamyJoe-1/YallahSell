/**
 * Small shared helpers for the demo-data generator: a seeded PRNG (so the same
 * seed always produces the same dataset), SQL literal formatting and a chunked
 * multi-row INSERT. Nothing here touches a real database.
 */

/** mulberry32 — tiny, fast, good enough for fake data, fully deterministic. */
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)); // inclusive
  const pick = (arr) => arr[Math.floor(next() * arr.length)];
  const chance = (p) => next() < p;
  const between = (lo, hi) => lo + next() * (hi - lo);
  const wpick = (pairs) => {
    let total = 0;
    for (const [, w] of pairs) total += w;
    let r = next() * total;
    for (const [v, w] of pairs) {
      r -= w;
      if (r <= 0) return v;
    }
    return pairs[pairs.length - 1][0];
  };
  /** Box–Muller, mean 0 sd 1. */
  const gauss = () => {
    let u = 0;
    while (u === 0) u = next();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * next());
  };
  const shuffle = (arr) => {
    const out = [...arr];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return { next, int, pick, chance, between, wpick, gauss, shuffle };
}

export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const HOUR = 3600_000;
export const DAY = 24 * HOUR;
export const addMs = (d, ms) => new Date(d.getTime() + ms);

const pad = (n, w = 2) => String(n).padStart(w, '0');
export function fmtDate(d) {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}
export function fmtTs(d) {
  return `${fmtDate(d)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

/** SQL literal. Dates are written as UTC wall-clock (the session runs at +00:00). */
export function lit(v) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new Error(`non-finite number in SQL literal: ${v}`);
    return String(v);
  }
  if (typeof v === 'bigint') return v.toString();
  if (v instanceof Date) return `'${fmtTs(v)}'`;
  const s = String(v)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/\0/g, '\\0')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
  return `'${s}'`;
}

/** Multi-row INSERT in chunks. Columns are explicit so schema column order never matters. */
export async function insertMany(conn, table, cols, rows, chunk = 300) {
  for (let i = 0; i < rows.length; i += chunk) {
    const part = rows.slice(i, i + chunk);
    const values = part.map((r) => {
      if (r.length !== cols.length) {
        throw new Error(`${table}: row has ${r.length} values for ${cols.length} columns: ${JSON.stringify(r).slice(0, 200)}`);
      }
      return `(${r.map(lit).join(',')})`;
    });
    await conn.query(
      `INSERT INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(',')}) VALUES ${values.join(',')}`,
    );
  }
}

/** Deterministic UUID-shaped string from the rng (activity_log.event_id is CHAR(36)). */
export function uuid(rng) {
  const h = () => Math.floor(rng.next() * 65536).toString(16).padStart(4, '0');
  return `${h()}${h()}-${h()}-4${h().slice(1)}-a${h().slice(1)}-${h()}${h()}${h()}`;
}
