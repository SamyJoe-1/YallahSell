import 'dotenv/config';
import mariadb from 'mariadb';

const conn = await mariadb.createConnection({
  host: 'localhost', port: 3306, user: 'root', password: '', database: 'clickshare-v2',
});

for (const t of ['users', 'roles', 'permissions']) {
  const cols = await conn.query(
    `SELECT COLUMN_NAME AS name, COLUMN_TYPE AS type, IS_NULLABLE AS nullable, COLUMN_KEY AS ckey
     FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA='clickshare-v2' AND TABLE_NAME=? ORDER BY ORDINAL_POSITION`, [t]);
  console.log(`\n=== ${t} ===`);
  for (const c of cols) console.log(`  ${c.name}: ${c.type}${c.nullable==='YES'?' NULL':''}${c.ckey?' ['+c.ckey+']':''}`);
}
await conn.end();
