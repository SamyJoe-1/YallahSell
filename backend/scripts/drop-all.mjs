import 'dotenv/config';
import mariadb from 'mariadb';

const conn = await mariadb.createConnection({
  host: 'localhost', port: 3306, user: 'root', password: '', database: 'clickshare-v2',
});

const rows = await conn.query(
  `SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA='clickshare-v2'`
);
await conn.query('SET FOREIGN_KEY_CHECKS=0');
for (const r of rows) {
  await conn.query(`DROP TABLE IF EXISTS \`${r.name}\``);
  console.log('dropped', r.name);
}
await conn.query('SET FOREIGN_KEY_CHECKS=1');
const left = await conn.query(
  `SELECT COUNT(*) AS c FROM information_schema.TABLES WHERE TABLE_SCHEMA='clickshare-v2'`
);
console.log('remaining tables:', left[0].c);
await conn.end();
