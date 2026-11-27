/* eslint-disable no-console */
/**
 * Agency fee / margin profile substitution (spec P4), against the real services.
 *
 *   npm run agency:profile-verify
 *
 * Throw-away agency + member + outsider; asserts that an ACTIVE agency's profile
 * replaces the public one for its merchant only, an explicit agency profile id is
 * refused, agency profiles are hidden from the picker/list defaults, margin rules
 * fall back merchant-private > agency > none, and the PUBLIC rules never pick up
 * an agency row. Self-cleaning.
 */
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { PrismaService } from '../prisma/prisma.service';
import { CatalogPrismaService } from '../prisma/catalog-prisma.service';
import { MerchantScopeService } from '../scope/merchant-scope.service';
import { OrderCreateService } from '../orders/order-create.service';
import { FinanceService } from '../finance/finance.service';
import { MarginProfileService } from '../pricing/margin-profile.service';
import { SellRulesService } from '../pricing/sell-rules.service';

let pass = 0;
let fail = 0;
const check = (label: string, ok: boolean, extra = ''): void => {
  if (ok) {
    pass++;
    console.log(`  ✓ ${label}`);
  } else {
    fail++;
    console.log(`  ✗ ${label} ${extra}`);
  }
};

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const auth = app.get(PrismaService);
  const cat = app.get(CatalogPrismaService);
  const scope = app.get(MerchantScopeService);
  const creates = app.get(OrderCreateService);
  const finance = app.get(FinanceService);
  const margins = app.get(MarginProfileService);
  const rules = app.get(SellRulesService);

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

  const mk = async (roleId: bigint, suffix: string) =>
    (
      await auth.user.create({
        data: {
          firstName: 'Zz', lastName: suffix, username: `${tag}${suffix}`,
          email: `${tag}${suffix}@example.invalid`, password: 'x', status: 'active',
          roleId, roles: { create: { roleId } },
        },
        select: { id: true },
      })
    ).id;

  const created: { agency?: bigint; member?: bigint; outsider?: bigint; fee: number[]; margin: number[] } = { fee: [], margin: [] };
  try {
    created.agency = await mk(agencyRole.id, 'ag');
    created.member = await mk(merchantRole.id, 'mem');
    created.outsider = await mk(merchantRole.id, 'out');
    await auth.agency.create({ data: { userId: created.agency, active: true, createdBy: created.agency } });
    await auth.user.update({ where: { id: created.member }, data: { agencyId: created.agency } });
    await scope.bump();

    // Agency fee profile (staff path = FinanceService.save).
    const agencyProfileId = Number(
      await finance.save(
        {
          name: `${tag} agency logistic`, countryId, operation: 'logistic' as never,
          payment: true, inventory: true, deductCost: true, public: false,
          agencyId: String(created.agency), lines: [],
        } as never,
        null,
      ),
    );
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
    } catch (e) {
      refused = /does not exist/i.test((e as Error).message);
    }
    check('an explicit agency profile id from a client is refused', refused);

    const picker = await creates.feeProfiles('logistic', countryId);
    check('agency profile is NOT in the order-form picker', !picker.some((p) => p.id === agencyProfileId));
    const list = await finance.list({ countryId });
    check('agency profile is NOT in the default fee-profile list', !list.some((p) => p.id === String(agencyProfileId)));
    const listAll = await finance.list({ countryId, includeAgency: true });
    check('…but the staff list (includeAgency) shows it', listAll.some((p) => p.id === String(agencyProfileId)));

    // Duplicate (country, operation, agency) → conflict.
    let dup = false;
    try {
      await finance.save(
        { name: `${tag} dup`, countryId, operation: 'logistic' as never, payment: true, inventory: true, public: false, agencyId: String(created.agency), lines: [] } as never,
        null,
      );
    } catch (e) {
      dup = /already has/i.test((e as Error).message);
    }
    check('a second agency profile for the same country+operation is refused', dup);

    // Deactivate the agency → substitution stops.
    await auth.agency.update({ where: { userId: created.agency }, data: { active: false } });
    await scope.bump();
    const inactive = await creates.resolveContext('logistic', created.member, countryId, pub.id);
    check('inactive agency → no substitution', inactive.feeProfileId === pub.id);
    await auth.agency.update({ where: { userId: created.agency }, data: { active: true } });
    await scope.bump();

    // ── margin rules ────────────────────────────────────────────────────────
    const country2 = await cat.country.findFirstOrThrow({ where: { deletedAt: null }, select: { id: true } });
    const publicBefore = JSON.stringify((await rules.all())[country2.id] ?? null);
    const mId = Number(
      await margins.save({ countryId: country2.id, agencyId: String(created.agency), merchantProfit: '7.00', systemFee: '1.00' } as never, null),
    );
    created.margin.push(mId);
    const memberRules = await rules.forMerchant(created.member);
    check('member inherits the AGENCY margin row', memberRules[country2.id]?.merchantProfit === '7.00');
    const outsiderRules = await rules.forMerchant(created.outsider);
    check('outsider does NOT inherit it', outsiderRules[country2.id] === undefined);
    check('PUBLIC rules are unchanged by an agency row', JSON.stringify((await rules.all())[country2.id] ?? null) === publicBefore);
    const pId = Number(
      await margins.save({ countryId: country2.id, merchantId: String(created.member), merchantProfit: '3.00', systemFee: '1.00' } as never, null),
    );
    created.margin.push(pId);
    const own = await rules.forMerchant(created.member);
    check("merchant's own private row beats the agency row", own[country2.id]?.merchantProfit === '3.00');
    const mine = await margins.listForAgency(created.agency);
    check('agencyMarginProfiles lists only its own rows', mine.length === 1 && mine[0].agencyId === String(created.agency));
  } finally {
    for (const id of created.margin) await cat.marginProfile.deleteMany({ where: { id } });
    for (const id of created.fee) await cat.profileFee.deleteMany({ where: { id } });
    const ids = [created.agency, created.member, created.outsider].filter((x): x is bigint => x !== undefined);
    if (created.agency) await auth.agency.deleteMany({ where: { userId: created.agency } });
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
