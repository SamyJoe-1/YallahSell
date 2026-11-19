#!/usr/bin/env node
/**
 * Reads a mysqldump .sql and writes a second .sql of UPDATE statements that
 * restore ONLY stock: sku_list.stock (matched by country_id+code) and the
 * product_skus mirrors stock / virtual_stock / stock_band (matched by id).
 * Nothing else is touched. Never connects to a DB.
 *
 *   node scripts/restore-stock-from-dump.js "<dump.sql>" ["<out.sql>"]
 */
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const [, , inPath, outArg] = process.argv;
if (!inPath || !fs.existsSync(inPath)) {
  console.error('Usage: restore-stock-from-dump.js <dump.sql> [out.sql]');
  process.exit(1);
}
const outPath =
  outArg || path.join(path.dirname(inPath), path.basename(inPath, '.sql') + '.stock-restore.sql');

const esc = (s) => "'" + s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";

/** Parses the VALUES part of one INSERT into arrays of raw values. */
function* tuples(s) {
  let i = s.indexOf('VALUES') + 6;
  const n = s.length;
  while (i < n) {
    while (i < n && s[i] !== '(' && s[i] !== ';') i++;
    if (i >= n || s[i] === ';') return;
    i++;
    const row = [];
    for (;;) {
      while (s[i] === ' ') i++;
      let v;
      if (s[i] === "'") {
        i++;
        let b = '';
        while (s[i] !== "'") {
          if (s[i] === '\\') { b += s[i + 1]; i += 2; }
          else if (s[i] === "'" && s[i + 1] === "'") { b += "'"; i += 2; }
          else b += s[i++];
        }
        i++;
        v = b;
      } else {
        let b = '';
        while (s[i] !== ',' && s[i] !== ')') b += s[i++];
        v = b === 'NULL' ? null : b;
      }
      row.push(v);
      if (s[i] === ',') { i++; continue; }
      i++; // ')'
      break;
    }
    yield row;
  }
}

const band = (n) => (n <= 0 ? 'out' : n <= 15 ? 'critical' : n <= 30 ? 'low' : 'ok');

(async () => {
  const out = fs.createWriteStream(outPath);
  out.write('-- Stock-only restore generated from ' + path.basename(inPath) + '\n');
  out.write('SET NAMES utf8mb4;\nSTART TRANSACTION;\n');
  let nList = 0, nSku = 0;
  const rl = readline.createInterface({ input: fs.createReadStream(inPath, { encoding: 'utf8' }), crlfDelay: Infinity });
  for await (const line of rl) {
    if (line.startsWith('INSERT INTO `sku_list` VALUES')) {
      for (const r of tuples(line)) {
        // 0 id, 1 country_id, 2 code, 6 stock
        out.write(`UPDATE sku_list SET stock=${Number(r[6])} WHERE country_id=${Number(r[1])} AND code=${esc(r[2])};\n`);
        nList++;
      }
    } else if (line.startsWith('INSERT INTO `product_skus` VALUES')) {
      for (const r of tuples(line)) {
        // 0 id, 16 stock, 17 virtual_stock, 18 stock_band
        const st = Number(r[16]);
        out.write(`UPDATE product_skus SET stock=${st}, virtual_stock=${Number(r[17])}, stock_band=${esc(r[18] || band(st))} WHERE id=${Number(r[0])};\n`);
        nSku++;
      }
    }
  }
  out.write('COMMIT;\n');
  out.end();
  await new Promise((r) => out.on('finish', r));
  console.log(`sku_list updates: ${nList}\nproduct_skus updates: ${nSku}\nWritten: ${outPath}`);
})();
