// One-off: pull only the CREATE TABLE statements (no rows) out of the pre-073 backup,
// skipping the bak_* scratch tables. Output: schema-base.sql (state as of migration 072).
import { readFileSync, writeFileSync } from 'node:fs';
const src = readFileSync(new URL('../../backups/before-073-sku-list-2026-10-12.sql', import.meta.url), 'utf8').split('\n');
const out = ['SET NAMES utf8mb4;', 'SET FOREIGN_KEY_CHECKS=0;', ''];
let inCreate = false, skip = false, n = 0;
for (const line of src) {
  if (line.startsWith('CREATE TABLE ')) {
    inCreate = true; skip = /CREATE TABLE `bak_/.test(line);
    if (!skip) { out.push(line.replace('CREATE TABLE', 'CREATE TABLE IF NOT EXISTS')); n++; }
    continue;
  }
  if (inCreate) {
    if (!skip) out.push(line);
    if (line.endsWith(';')) { inCreate = false; if (!skip) out.push(''); }
  }
}
out.push('SET FOREIGN_KEY_CHECKS=1;');
writeFileSync(new URL('./schema-base.sql', import.meta.url), out.join('\n'));
console.log('tables:', n);
