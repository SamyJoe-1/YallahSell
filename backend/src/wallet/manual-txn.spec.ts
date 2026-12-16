import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { Prisma } from '../prisma/catalog/generated';
import {
  assertSameManualTxn,
  CreateManualWalletTxnInput,
  detailsText,
  ManualTxnTypeGql,
  manualMoney,
} from './manual-txn';

const D = (v: string): Prisma.Decimal => new Prisma.Decimal(v);
const input = (over: Record<string, unknown> = {}) =>
  plainToInstance(CreateManualWalletTxnInput, {
    userId: '7',
    type: 'compensate',
    amount: '10.50',
    currencyCode: 'SAR',
    idemKey: 'abcdefgh-1',
    ...over,
  });
const errors = async (over: Record<string, unknown>): Promise<string[]> =>
  (await validate(input(over))).map((e) => e.property);

describe('manual transaction input', () => {
  it('accepts a plain one, and one with details and a file', async () => {
    expect(await errors({})).toEqual([]);
    expect(
      await errors({
        details: [{ key: ' Reason ', value: 'Lost parcel' }],
        proofPath: '/uploads/invoice-proofs/a-1.pdf',
      }),
    ).toEqual([]);
  });
  it.each(['0', '0.00', '-5', '1.234', '', 'abc', '12345678901'])(
    'refuses the amount "%s"',
    async (amount) => expect(await errors({ amount })).toEqual(['amount']),
  );
  it('refuses half-filled details, too many, and files from elsewhere', async () => {
    expect(await errors({ details: [{ key: 'a', value: '  ' }] })).toEqual([
      'details',
    ]);
    const many = Array.from({ length: 31 }, () => ({ key: 'a', value: 'b' }));
    expect(await errors({ details: many })).toEqual(['details']);
    expect(await errors({ proofPath: 'https://x.test/a.pdf' })).toEqual([
      'proofPath',
    ]);
    expect(
      await errors({ proofPath: '/uploads/invoice-proofs/../../x' }),
    ).toEqual(['proofPath']);
  });
  it('trims the details', () => {
    expect(
      detailsText(input({ details: [{ key: ' a ', value: ' b ' }] }).details),
    ).toBe('a: b');
  });
});

describe('manualMoney', () => {
  const of = (type: ManualTxnTypeGql, amount: string, rate?: string) =>
    manualMoney(
      { type, amount, currencyCode: 'SAR' },
      rate ? D(rate) : undefined,
    );
  it('signs by type and converts at the rate', () => {
    const up = of(ManualTxnTypeGql.compensate, '37.50', '3.75');
    expect([up.grossSrc.toFixed(2), up.grossBase.toFixed(2)]).toEqual([
      '37.50',
      '10.00',
    ]);
    const down = of(ManualTxnTypeGql.deduct, '37.50', '3.75');
    expect([down.grossSrc.toFixed(2), down.grossBase.toFixed(2)]).toEqual([
      '-37.50',
      '-10.00',
    ]);
  });
  it('refuses a missing rate and an amount worth nothing', () => {
    expect(() => of(ManualTxnTypeGql.compensate, '1')).toThrow('exchange rate');
    expect(() => of(ManualTxnTypeGql.compensate, '0.10', '48.5')).toThrow(
      'US cent',
    );
  });
});

describe('assertSameManualTxn', () => {
  const first = { kind: 'compensate', currencyCode: 'SAR', grossSrc: D('10') };
  const req = { type: ManualTxnTypeGql.compensate, currencyCode: 'SAR' };
  it('accepts a true repeat and refuses a reused key', () => {
    expect(() => assertSameManualTxn(first, true, req, D('10'))).not.toThrow();
    expect(() => assertSameManualTxn(first, false, req, D('10'))).toThrow();
    expect(() => assertSameManualTxn(first, true, req, D('11'))).toThrow();
    expect(() =>
      assertSameManualTxn(
        first,
        true,
        { ...req, currencyCode: 'USD' },
        D('10'),
      ),
    ).toThrow();
  });
});
