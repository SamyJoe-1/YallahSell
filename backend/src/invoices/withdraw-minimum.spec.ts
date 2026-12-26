import { Prisma } from '../prisma/catalog/generated';
import { withdrawMinimum } from './withdraw-minimum';

const min = (currency: string, rate: string) => {
  const m = withdrawMinimum({ currency, blendedRate: new Prisma.Decimal(rate) });
  return [m.src.toFixed(2), m.base.toFixed(2)];
};

describe('the 200 SAR withdrawal minimum', () => {
  it('is 200 riyal exactly on a riyal wallet, whatever its blended rate', () => {
    expect(min('SAR', '3.75')).toEqual(['200.00', '53.33']);
    expect(min('SAR', '3.8')).toEqual(['200.00', '52.63']);
  });

  it('is its dollar worth on a USD wallet', () => {
    expect(min('USD', '1')).toEqual(['53.33', '53.33']);
  });

  it('is that dollar worth converted for any other currency, rounded up', () => {
    expect(min('EGP', '48.5')).toEqual(['2586.51', '53.33']);
    expect(min('KWD', '0.307')).toEqual(['16.38', '53.33']);
  });
});
