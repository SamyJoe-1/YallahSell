import 'dotenv/config';
import mariadb from 'mariadb';

const conn = await mariadb.createConnection({
  host: 'localhost',
  port: 3306,
  user: 'root',
  password: '',
  database: 'clickshare-v2',
});

const tables = await conn.query(
  `SELECT TABLE_NAME AS name, TABLE_ROWS AS approx_rows
   FROM information_schema.TABLES
   WHERE TABLE_SCHEMA = 'clickshare-v2'
   ORDER BY TABLE_NAME`
);

console.log(`TOTAL TABLES: ${tables.length}\n`);
for (const t of tables) {
  console.log(`  ${t.name}  (~${t.approx_rows ?? 0} rows)`);
}

// Real counts for a few key tables (TABLE_ROWS is only an estimate)
const keys = ['users', 'orders', 'products', 'roles', 'permissions'];
console.log('\nEXACT COUNTS (key tables):');
for (const k of keys) {
  try {
    const r = await conn.query(`SELECT COUNT(*) AS c FROM \`${k}\``);
    console.log(`  ${k}: ${r[0].c}`);
  } catch {
    console.log(`  ${k}: (not present)`);
  }
}

await conn.end();
