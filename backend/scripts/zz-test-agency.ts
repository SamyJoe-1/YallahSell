import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import * as argon2 from 'argon2';
import { writeFileSync } from 'fs';

async function main(): Promise<void> {
  const u = new URL(process.env.DATABASE_URL as string);
  if (!['localhost', '127.0.0.1'].includes(u.hostname)) throw new Error('DB is not local: ' + u.hostname);
  const db = new PrismaClient({ adapter: new PrismaMariaDb({ host: '127.0.0.1', port: u.port ? Number(u.port) : 3306, user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: u.pathname.slice(1), allowPublicKeyRetrieval: true }) });
  const agencyRole = await db.role.findFirstOrThrow({ where: { key: 'agency' } });
  const merchantRole = await db.role.findFirstOrThrow({ where: { key: 'merchant' } });
  const pw = 'Zt' + Math.random().toString(36).slice(2, 10) + '!9';
  const hash = await argon2.hash(pw);
  const stamp = Date.now();
  const mk = (first: string, username: string, roleId: bigint, extra: object = {}) =>
    db.user.create({
      data: {
        firstName: first, lastName: 'Test', username, email: `${username}@example.invalid`,
        password: hash, status: 'active', roleId, roles: { create: { roleId } }, ...extra,
      },
    });
  const ag = await mk('ZzAgency', `zzag${stamp}`, agencyRole.id);
  await db.agency.create({ data: { userId: ag.id, active: true, billingOnAgency: false, createdBy: ag.id } });
  const m = await mk('ZzMerchant', `zzmer${stamp}`, merchantRole.id, { agencyId: ag.id });
  writeFileSync(process.argv[2], JSON.stringify({ email: ag.email, pw, agencyId: String(ag.id), merchantId: String(m.id) }));
  console.log('created', String(ag.id), String(m.id));
  await db.$disconnect();
}
main().catch((e) => { console.error(e.message.split('\n').slice(-4).join('\n')); process.exit(1); });
