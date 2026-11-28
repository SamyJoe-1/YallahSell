/* eslint-disable no-console */
import 'dotenv/config';
import * as fs from 'fs';
import * as crypto from 'crypto';
import * as argon2 from 'argon2';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { MerchantScopeService } from '../scope/merchant-scope.service';
const OUT = process.argv[3];
(async () => {
  const mode = process.argv[2];
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const auth = app.get(PrismaService);
  const cat = app.get(CatalogPrismaService);
  const scope = app.get(MerchantScopeService);
  if (mode === 'up') {
    const top = await cat.$queryRawUnsafe<{ m: bigint }[]>('SELECT merchant_id m FROM orders WHERE deleted_at IS NULL GROUP BY merchant_id ORDER BY COUNT(*) DESC LIMIT 2');
    const ids = top.map((t) => BigInt(t.m));
    const prev: Record<string, string | null> = {};
    for (const id of ids) prev[String(id)] = (await auth.user.findUniqueOrThrow({ where: { id }, select: { agencyId: true } })).agencyId?.toString() ?? null;
    const pw = 'Ag' + crypto.randomBytes(9).toString('hex') + '!9';
    const role = await auth.role.findFirstOrThrow({ where: { key: 'agency' } });
    const tag = 'zzwalk' + Date.now();
    const u = await auth.user.create({ data: { firstName: 'Zz', lastName: 'Walkthrough', username: tag, email: tag + '@example.invalid', password: await argon2.hash(pw), status: 'active', emailVerifiedAt: new Date(), roleId: role.id, roles: { create: { roleId: role.id } } }, select: { id: true } });
    await auth.agency.create({ data: { userId: u.id, active: true, createdBy: u.id } });
    await auth.user.updateMany({ where: { id: { in: ids } }, data: { agencyId: u.id } });
    await scope.bump();
    fs.writeFileSync(OUT, JSON.stringify({ id: u.id.toString(), email: tag + '@example.invalid', pw, members: ids.map(String), prev }));
    console.log('fixture up, agency id', u.id.toString(), 'members', ids.map(String).join(','));
  } else {
    const f = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    for (const [id, p] of Object.entries<string | null>(f.prev)) await auth.user.update({ where: { id: BigInt(id) }, data: { agencyId: p ? BigInt(p) : null } });
    await auth.agency.deleteMany({ where: { userId: BigInt(f.id) } });
    await auth.userRole.deleteMany({ where: { userId: BigInt(f.id) } }).catch(() => undefined);
    await auth.user.delete({ where: { id: BigInt(f.id) } });
    await scope.bump();
    console.log('fixture removed');
  }
  await app.close(); process.exit(0);
})();
