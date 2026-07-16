import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import pkg from '@prisma/client';
const { PrismaClient } = pkg;

const adapter = new PrismaMariaDb({
  host: 'localhost', port: 3306, user: 'root', password: '', database: 'clickshare-v2',
});
const prisma = new PrismaClient({ adapter });

const tables = await prisma.$queryRawUnsafe(
  `SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA='clickshare-v2' ORDER BY TABLE_NAME`
);
console.log('Tables (' + tables.length + '):', tables.map(t => t.name).join(', '));

const users = await prisma.user.count();
const roles = await prisma.role.count();
console.log(`user.count=${users}  role.count=${roles}`);
console.log('Prisma 7 client + MariaDB adapter: OK');
await prisma.$disconnect();
