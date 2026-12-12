"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const core_1 = require("@nestjs/core");
const app_module_1 = require("../app.module");
const prisma_service_1 = require("../prisma/prisma.service");
const catalog_prisma_service_1 = require("../prisma/catalog-prisma.service");
const merchant_scope_service_1 = require("../scope/merchant-scope.service");
const order_create_service_1 = require("../orders/order-create.service");
const finance_service_1 = require("../finance/finance.service");
const margin_profile_service_1 = require("../pricing/margin-profile.service");
const sell_rules_service_1 = require("../pricing/sell-rules.service");
let pass = 0;
let fail = 0;
const check = (label, ok, extra = '') => {
    if (ok) {
        pass++;
        console.log(`  ✓ ${label}`);
    }
    else {
        fail++;
        console.log(`  ✗ ${label} ${extra}`);
    }
};
async function main() {
    const app = await core_1.NestFactory.createApplicationContext(app_module_1.AppModule, { logger: ['error'] });
    const auth = app.get(prisma_service_1.PrismaService);
    const cat = app.get(catalog_prisma_service_1.CatalogPrismaService);
    const scope = app.get(merchant_scope_service_1.MerchantScopeService);
    const creates = app.get(order_create_service_1.OrderCreateService);
    const finance = app.get(finance_service_1.FinanceService);
    const margins = app.get(margin_profile_service_1.MarginProfileService);
    const rules = app.get(sell_rules_service_1.SellRulesService);
    const pub = await cat.profileFee.findFirst({
        where: { public: true, operation: 'logistic', agencyId: null },
        select: { id: true, countryId: true },
    });
    if (!pub) {
        console.log('No public logistic profile locally — skipping.');
        await app.close();
        return;
    }
    const countryId = pub.countryId;
    const agencyRole = await auth.role.findFirstOrThrow({ where: { key: 'agency' } });
    const merchantRole = await auth.role.findFirstOrThrow({ where: { key: 'merchant' } });
    const tag = `zzprof${Date.now()}`;
    const mk = async (roleId, suffix) => (await auth.user.create({
        data: {
            firstName: 'Zz', lastName: suffix, username: `${tag}${suffix}`,
            email: `${tag}${suffix}@example.invalid`, password: 'x', status: 'active',
            roleId, roles: { create: { roleId } },
        },
        select: { id: true },
    })).id;
    const created = { fee: [], margin: [] };
    try {
        created.agency = await mk(agencyRole.id, 'ag');
        created.member = await mk(merchantRole.id, 'mem');
        created.outsider = await mk(merchantRole.id, 'out');
        await auth.agency.create({ data: { userId: created.agency, active: true, createdBy: created.agency } });
        await auth.user.update({ where: { id: created.member }, data: { agencyId: created.agency } });
        await scope.bump();
        const agencyProfileId = Number(await finance.save({
            name: `${tag} agency logistic`, countryId, operation: 'logistic',
            payment: true, inventory: true, deductCost: true, public: false,
            agencyId: String(created.agency), lines: [],
        }, null));
        created.fee.push(agencyProfileId);
        const asMember = await creates.resolveContext('logistic', created.member, countryId, pub.id);
        check('member of the agency is billed on the AGENCY profile', asMember.feeProfileId === agencyProfileId, `got ${asMember.feeProfileId}`);
        const asOutsider = await creates.resolveContext('logistic', created.outsider, countryId, pub.id);
        check('a merchant with no agency keeps the PUBLIC profile', asOutsider.feeProfileId === pub.id);
        const asAgencyItself = await creates.resolveContext('logistic', created.agency, countryId, pub.id);
        check('the agency itself keeps the PUBLIC profile', asAgencyItself.feeProfileId === pub.id);
        let refused = false;
        try {
            await creates.resolveContext('logistic', created.member, countryId, agencyProfileId);
        }
        catch (e) {
            refused = /does not exist/i.test(e.message);
        }
        check('an explicit agency profile id from a client is refused', refused);
        const picker = await creates.feeProfiles('logistic', countryId);
        check('agency profile is NOT in the order-form picker', !picker.some((p) => p.id === agencyProfileId));
        const list = await finance.list({ countryId });
        check('agency profile is NOT in the default fee-profile list', !list.some((p) => p.id === String(agencyProfileId)));
        const listAll = await finance.list({ countryId, includeAgency: true });
        check('…but the staff list (includeAgency) shows it', listAll.some((p) => p.id === String(agencyProfileId)));
        let dup = false;
        try {
            await finance.save({ name: `${tag} dup`, countryId, operation: 'logistic', payment: true, inventory: true, public: false, agencyId: String(created.agency), lines: [] }, null);
        }
        catch (e) {
            dup = /already has/i.test(e.message);
        }
        check('a second agency profile for the same country+operation is refused', dup);
        await auth.agency.update({ where: { userId: created.agency }, data: { active: false } });
        await scope.bump();
        const inactive = await creates.resolveContext('logistic', created.member, countryId, pub.id);
        check('inactive agency → no substitution', inactive.feeProfileId === pub.id);
        await auth.agency.update({ where: { userId: created.agency }, data: { active: true } });
        await scope.bump();
        const country2 = await cat.country.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true } });
        const publicBefore = JSON.stringify((await rules.all())[country2.id] ?? null);
        const mId = Number(await margins.save({ countryId: country2.id, agencyId: String(created.agency), merchantProfit: '7.00', systemFee: '1.00' }, null));
        created.margin.push(mId);
        const memberRules = await rules.forMerchant(created.member);
        check('member inherits the AGENCY margin row', memberRules[country2.id]?.merchantProfit === '7.00');
        const outsiderRules = await rules.forMerchant(created.outsider);
        check('outsider does NOT inherit it', outsiderRules[country2.id] === undefined);
        check('PUBLIC rules are unchanged by an agency row', JSON.stringify((await rules.all())[country2.id] ?? null) === publicBefore);
        const pId = Number(await margins.save({ countryId: country2.id, merchantId: String(created.member), merchantProfit: '3.00', systemFee: '1.00' }, null));
        created.margin.push(pId);
        const own = await rules.forMerchant(created.member);
        check("merchant's own private row beats the agency row", own[country2.id]?.merchantProfit === '3.00');
        const mine = await margins.listForAgency(created.agency);
        check('agencyMarginProfiles lists only its own rows', mine.length === 1 && mine[0].agencyId === String(created.agency));
    }
    finally {
        for (const id of created.margin)
            await cat.marginProfile.deleteMany({ where: { id } });
        for (const id of created.fee)
            await cat.profileFee.deleteMany({ where: { id } });
        const ids = [created.agency, created.member, created.outsider].filter((x) => x !== undefined);
        if (created.agency)
            await auth.agency.deleteMany({ where: { userId: created.agency } });
        await auth.userRole.deleteMany({ where: { userId: { in: ids } } });
        await auth.user.deleteMany({ where: { id: { in: ids } } });
        await scope.bump();
        await app.close();
    }
    console.log(`\n${pass} passed, ${fail} failed`);
    process.exit(fail ? 1 : 0);
}
main().catch((e) => {
    console.error(e);
    process.exit(1);
});
//# sourceMappingURL=agency-profile-verify.js.map