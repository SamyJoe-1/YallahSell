import path from 'node:path';
import dotenv from 'dotenv';
import mariadb from 'mariadb';
dotenv.config({ path: path.join(process.cwd(), '.env') });
const url = new URL(process.env.DATABASE_URL);
const conn = await mariadb.createConnection({
  host: url.hostname === 'localhost' ? '127.0.0.1' : url.hostname,
  port: Number(url.port || 3306),
  user: decodeURIComponent(url.username),
  password: decodeURIComponent(url.password),
  database: decodeURIComponent(url.pathname.replace(/^\//, '')),
});
const roles = await conn.query("SELECT id, name FROM roles");
console.log('roles:', roles);
const rp = await conn.query(`
  SELECT r.name as role, p.name as perm FROM role_permissions rp
  JOIN roles r ON r.id = rp.role_id
  JOIN permissions p ON p.id = rp.permission_id
  WHERE p.name LIKE 'traders%'
`);
console.log('traders perms granted to roles:', rp);
await conn.end();
