"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const prisma_service_1 = require("../prisma/prisma.service");
const agency_admin_service_1 = require("./../agency/agency-admin.service");
const agency_merchants_service_1 = require("../agency/agency-merchants.service");
const admin_mutations_service_1 = require("../admin/admin.mutations.service");
const TAG = `zzagencye2e${Date.now()}`;
let pass = 0;
let fail = 0;
const check = (label, ok, extra = '') => {
    ok ? pass++ : fail++;
    console.log(`  ${ok ? '✓' : '✗'} ${label} ${ok ? '' : extra}`);
};
const rejects = async (fn) => {
    try {
        await fn();
        return null;
    }
    catch (e) {
        return e.message;
    }
};
async function main() {
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error'] });
    const prisma = app.get(prisma_service_1.PrismaService);
    const admin = app.get(agency_admin_service_1.AgencyAdminService);
    const merchants = app.get(agency_merchants_service_1.AgencyMerchantsService);
    const mut = app.get(admin_mutations_service_1.AdminMutationsService);
    const ids = [];
    try {
        const merchantRole = await prisma.role.findUniqueOrThrow({ where: { key: 'merchant' } });
        const agencyRole = await prisma.role.findUniqueOrThrow({ where: { key: 'agency' } });
        const staff = await prisma.user.findFirstOrThrow({ where: { roles: { some: { role: { scope: 'admin' } } } }, select: { id: true } });
        const mk = async (email) => {
            const u = await prisma.user.create({
                data: { firstName: 'Z', lastName: TAG, username: email.split('@')[0], email, password: 'x', status: 'active', roleId: merchantRole.id },
            });
            await prisma.userRole.create({ data: { userId: u.id, roleId: merchantRole.id } });
            ids.push(u.id);
            return u.id;
        };
        const agencyId = await mk(`${TAG}-agency@example.com`);
        console.log('1. Enable agency (staff action)');
        await prisma.referralCode.create({ data: { code: TAG, ownerUserId: agencyId } });
        const prof = await admin.enable(agencyId, staff.id);
        check('profile.isAgency && active', prof.isAgency && prof.active);
        console.log('2. Agency creates a merchant (the first thing)');
        const newId = await merchants.create({ firstName: 'test', lastName: 'test222', email: `${TAG}-m@example.com`, phone: '+201515656555', countryCode: 'EG', password: 'Test@!#20402' }, agencyId);
        ids.push(BigInt(newId));
        check('create returned an id', !!newId);
        const row = await prisma.user.findUniqueOrThrow({ where: { id: BigInt(newId) }, include: { roles: { include: { role: true } } } });
        check('merchant is in this agency', row.agencyId === agencyId);
        check('merchant has merchant role only', row.roles.length === 1 && row.roles[0].role.key === 'merchant');
        check('merchant is active + verified', row.status === 'active' && row.emailVerifiedAt !== null);
        console.log('3. Agency sees it');
        const page = await merchants.list({ page: 1, perPage: 20, datePreset: 'all' }, agencyId);
        check('list contains the new merchant', page.rows.some((r) => String(r.id) === newId));
        const one = await merchants.one(BigInt(newId), agencyId);
        check('one() returns it', String(one.id) === newId);
        console.log('4. Duplicate email is refused');
        const dup = await rejects(() => merchants.create({ firstName: 'a', lastName: 'b', email: `${TAG}-m@example.com`, password: 'Test@!#20402' }, agencyId));
        check('duplicate rejected', !!dup, 'it was accepted');
        console.log('5. Dashboard flow: just give a user the agency role, then Add merchant');
        const viaRole = await mk(`${TAG}-viarole@example.com`);
        await mut.setUserRoles({ userId: viaRole, roleIds: [agencyRole.id], primaryRoleId: agencyRole.id, actorId: staff.id });
        const mid = await merchants.create({ firstName: 'a', lastName: 'b', email: `${TAG}-m3@example.com`, password: 'Test@!#20402' }, viaRole);
        ids.push(BigInt(mid));
        check('role-assigned agency can add a merchant immediately', !!mid);
        console.log('5b. Already-broken account (role, no agencies row) heals itself');
        const broken = await mk(`${TAG}-broken@example.com`);
        await prisma.userRole.create({ data: { userId: broken, roleId: agencyRole.id } });
        const mid2 = await merchants.create({ firstName: 'a', lastName: 'b', email: `${TAG}-m4@example.com`, password: 'Test@!#20402' }, broken);
        ids.push(BigInt(mid2));
        check('broken agency can add a merchant', !!mid2);
        console.log('6. Disable agency blocks creation');
        await admin.disable(agencyId, staff.id);
        const blocked = await rejects(() => merchants.create({ firstName: 'a', lastName: 'b', email: `${TAG}-m2@example.com`, password: 'Test@!#20402' }, agencyId));
        check('create blocked after disable', !!blocked && /not active/.test(blocked), String(blocked));
    }
    finally {
        for (const id of ids.reverse()) {
            try {
                await prisma.$executeRawUnsafe('DELETE FROM user_roles WHERE user_id = ?', id);
                await prisma.$executeRawUnsafe('DELETE FROM referral_codes WHERE owner_user_id = ?', id);
                await prisma.$executeRawUnsafe('DELETE FROM agencies WHERE user_id = ?', id);
                await prisma.$executeRawUnsafe('DELETE FROM users WHERE id = ?', id);
            }
            catch (e) {
                console.log('  (cleanup skipped for', String(id), e.message.slice(0, 80), ')');
            }
        }
        await app.close();
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
//# sourceMappingURL=agency-create-merchant-e2e.js.map