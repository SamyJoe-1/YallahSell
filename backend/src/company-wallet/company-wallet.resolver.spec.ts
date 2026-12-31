import { PERMISSIONS_KEY } from '../authz/permissions.decorator';
import { COMPANY_FEE_OPTIONS } from './company-wallet.fees';
import { CompanyWalletResolver } from './company-wallet.resolver';
import { FEE_OPTIONS } from '../finance/fee-options';

describe('Yallahsell Wallet', () => {
  it.each([
    'companyWalletTransactions',
    'companyWalletSummary',
    'companyWalletFeeOptions',
    'companyWalletStartStatement',
    'companyWalletDispatchedCount',
    'companyWalletDispatched',
    'companyWalletCurrencies',
  ] as const)('%s needs its own grant and wallet.viewAll', (op) => {
    expect(
      Reflect.getMetadata(PERMISSIONS_KEY, CompanyWalletResolver.prototype[op]),
    ).toEqual(['wallet.company.view', 'wallet.viewAll']);
  });

  it('export also needs the export grant', () => {
    expect(
      Reflect.getMetadata(
        PERMISSIONS_KEY,
        CompanyWalletResolver.prototype[
          'companyWalletStartExport' as keyof CompanyWalletResolver
        ],
      ),
    ).toEqual(['wallet.company.view', 'wallet.viewAll', 'exports.create']);
  });

  it('offers every profile fee and the product cost, each once', () => {
    const keys = COMPANY_FEE_OPTIONS.map((o) => o.key);
    for (const f of FEE_OPTIONS) expect(keys).toContain(f.key);
    expect(keys).toContain('product.cost');
    expect(new Set(keys).size).toBe(keys.length);
  });
});
