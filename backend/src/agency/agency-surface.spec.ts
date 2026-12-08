import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { AGENCY_SCOPE_ALLOWED_PERMISSIONS } from '../authz/agency-scope-permissions';

/**
 * THE GATE that makes a future resolver impossible to forget (agency spec T3).
 *
 * Every GraphQL operation whose @Permissions are ALL held by the agency role is
 * reachable by an agency. Each one must be reviewed for scope (does it apply
 * MerchantScope, or is it own-only by construction?) and listed here. A NEW
 * operation guarded only by keys the agency holds fails this spec until someone
 * classifies it — which is the whole point.
 *
 * Operations with NO @Permissions (authenticated-only or public) are listed in
 * AUTH_ONLY: they run for any signed-in user, so each must derive its scope
 * from `me.id` and never trust an id argument.
 */
const SCOPED_OR_OWN = new Set([
  // orders (viewer scope: agency set) + shipment tracking
  'orders', 'order', 'orderActivity', 'orderStatusFlow', 'orderStatusCounts', 'orderMoneySummary',
  'orderNeighbors', 'orderCountries', 'orderMarketers', 'orderFilterProducts', 'orderFilterSkus',
  'quickSearch', 'startOrdersExport', 'shipmentTracking', 'shipmentTrackingByOrder', 'refreshShipmentTracking',
  // reports / insights / operation performance / stock (scopeReportFilter)
  'report', 'reportsStartExport', 'insights', 'insightsStartExport', 'operationPerformanceCards',
  'operationPerformanceOrders', 'stockReport', 'stockMovements', 'stockSkuSearch', 'stockProductSearch',
  'stockStartExport', 'stockSkus', 'stockOverview',
  // products / integrations / stores
  'adminProducts', 'adminProductForm', 'adminProductHeader', 'adminProductStock', 'adminSkuStock',
  'adminProductStockMovements', 'adminProductMerchants', 'adminSaveProduct',
  'integrations', 'integration', 'createIntegration', 'updateIntegration', 'integrationSkuPicker',
  'integrationFeeProfiles', 'landingPages', 'landingPage', 'saveLandingPage', 'stores', 'myStore',
  // wallet (own or member via WalletViewer.agencyIds), invoices, bank accounts
  'walletOverview', 'walletTransactions', 'walletTotals', 'walletCountries', 'walletDispatched', 'walletDispatchedCount', 'walletTransaction',
  'walletStartStatement', 'agencyWalletTransactions', 'agencyMerchantInvoices', 'myInvoice',
  'myWithdrawable', 'invoicePayments', 'merchantBankAccounts', 'saveMerchantBankAccount',
  'deleteMerchantBankAccount', 'setPrimaryBankAccount', 'requestInvoicePayment',
  // profiles (own agency rows only)
  'agencyProfileFees', 'agencyMarginProfiles',
  // the /merchants module (service scopes to me.id) and subscriptions (me.id)
  'agencyMerchants', 'agencyMerchant', 'agencyCreateMerchant', 'agencyUpdateMerchant', 'agencySetMerchantActive',
  'mySubscription', 'mySubscriptionHistory', 'submitSubscriptionPayment',
]);

/**
 * INHERITED MERCHANT SURFACE. These carry only keys the merchant role already
 * holds, so an agency reaches them exactly as a merchant does: scoped to the
 * CALLER (me.id) by the existing service, or to a member via the extended
 * owner check (integrations / landing / stores). They are listed so a NEW
 * operation cannot slip in unreviewed. NOT individually re-audited by the agency
 * work — the pre-existing merchant gaps noted in the spec (Part 8) apply here
 * unchanged (e.g. products.view-only product mutations).
 */
const INHERITED_MERCHANT = new Set([
  'merchantPickerFilters', 'merchantMarketplaceProducts', 'merchantSaveProducts', 'merchantDeleteMyProduct', 'adminBulkMoveProducts', 'adminProductPrivateLink', 'adminLanesInto', 'adminProductStatus', 'adminTransitionProduct', 'googleAccounts', 'googleAuthorizeUrl', 'disconnectGoogleAccount', 'saveIntegration', 'connectLightfunnels', 'connectShopifyApp', 'startIntegrationListen', 'integrationListenState', 'stopIntegrationListen', 'disableIntegration', 'enableIntegration', 'toggleIntegration', 'rotateIntegrationSecret', 'rotateIntegrationSigningSecret', 'testIntegration', 'integrationSheetHeaders', 'integrationIntakeLog', 'bankAccountOptions', 'requestWithdrawal', 'duplicateLandingPage', 'landingLeads', 'convertLandingLead', 'dismissLandingLead', 'storeSettings', 'storePreview', 'saveStore', 'deleteStore', 'storeDomain', 'connectStoreDomain', 'checkStoreDomain', 'removeStoreDomain', 'setStorePages', 'setStoreCategories', 'blockedPhones', 'blockPhone', 'unblockPhone', 'abuseBlocks', 'liftAbuseBlock', 'setStoreProtection', 'landingPageDetail', 'landingPickerFilters', 'landingProductPicker', 'landingPageSeed', 'orderCancelReasons', 'orderFinalPriceRequest', 'ordersStartExport', 'ordersExportJob', 'productPricing', 'crossSellBoard', 'storeBilling',
]);

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.resolver\.ts$/.test(f)) out.push(p);
  }
  return out;
}

interface Op { name: string; perms: string[]; file: string }

function operations(): Op[] {
  const ops: Op[] = [];
  for (const file of walk(join(__dirname, '..'))) {
    const src = readFileSync(file, 'utf8');
    // A decorated method: optional @Permissions(...) between @Query/@Mutation and the name.
    const re = /@(Query|Mutation)\s*\(([\s\S]*?)\)\s*((?:@[A-Za-z]+\([\s\S]*?\)\s*)*)(?:async\s+)?([A-Za-z0-9_]+)\s*\(/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src))) {
      const deco = m[3] ?? '';
      const pm = /@Permissions\(([^)]*)\)/.exec(deco);
      const named = /name:\s*'([A-Za-z0-9_]+)'/.exec(m[2]);
      const perms = pm ? [...pm[1].matchAll(/'([^']+)'/g)].map((x) => x[1]) : [];
      ops.push({ name: named?.[1] ?? m[4], perms, file });
    }
  }
  return ops;
}

describe('agency GraphQL surface', () => {
  const ops = operations();

  it('finds the resolvers (guards the parser itself)', () => {
    expect(ops.length).toBeGreaterThan(200);
  });

  it('every operation reachable by an agency permission is reviewed', () => {
    const reachable = ops.filter(
      (o) => o.perms.length > 0 && o.perms.every((p) => AGENCY_SCOPE_ALLOWED_PERMISSIONS.has(p)),
    );
    const unreviewed = reachable.filter((o) => !SCOPED_OR_OWN.has(o.name) && !INHERITED_MERCHANT.has(o.name)).map((o) => `${o.name} [${o.perms.join(',')}]`);
    expect(unreviewed).toEqual([]);
  });

  it('no mutation is reachable through a permission the agency was never meant to hold alone', () => {
    // An op guarded by ANY of these must never be satisfied by an agency key set.
    const reachableMutations = ops
      .filter((o) => o.perms.length > 0 && o.perms.every((p) => AGENCY_SCOPE_ALLOWED_PERMISSIONS.has(p)))
      .map((o) => o.name);
    for (const banned of ['setOrderStatus', 'orderBulkTransition', 'createOrder', 'bulkMarkPaid', 'bulkRefund', 'resetOrder', 'adminSetAgentPassword', 'adminSetUserPassword', 'saveProfileFee', 'saveMarginProfile']) {
      expect(reachableMutations).not.toContain(banned);
    }
  });
});
