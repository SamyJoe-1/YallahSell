/**
 * Cache namespace for the Finance → Wallets ("Invoices", 046/052) admin list.
 *
 * Pulled out of `InvoicesService` (which owns the versioned key/TTL/loader)
 * so a write path in a DIFFERENT module can bump it without importing
 * `InvoicesService` itself — that import would close a module cycle
 * (`InvoicesModule` already depends on `WalletModule` for the payout hook;
 * see the currency-resolver duplication note in `InvoicesService` for the
 * same reasoning). A bare string constant carries no DI edge.
 *
 * `WalletWriteService.setTxnStatus` bumps this: an accountant's
 * approve/hold/reject moves `wallet_rollup.withdrawn_base`/`pending_base`,
 * which is exactly what the `/wallets` table is a live SELECT over — without
 * this, a transaction reviewed on `/transactions` can leave `/wallets`
 * showing a stale balance for the rest of its 30s TTL.
 */
export const INVOICES_LIST_NS = 'inv';
