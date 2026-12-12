export type ActivityAction = `${string}.created` | `${string}.updated` | `${string}.archived` | `${string}.restored` | `${string}.purged` | 'product.status_changed' | 'product.availability_changed' | 'product.pricing_changed' | 'product.cross_sell_changed' | 'sku.stock_changed' | 'sku.code_changed' | 'sku_list.stock_changed' | 'integration.verified' | 'integration.enabled' | 'integration.disabled' | 'integration.secret_rotated' | 'integration.signing_secret_rotated' | 'order.created' | 'order.imported' | 'order.status_changed' | 'order.reset' | 'order.paid' | 'order.resettled' | 'order.refunded' | 'order.contacted' | 'order.items_changed' | 'order.assigned' | 'order.dispatch_changed' | 'order.awb_changed' | 'order.client_updated' | 'order.final_total_changed' | 'order.final_total_requested' | 'order.final_total_rejected' | 'wallet.txn_status_changed' | 'wallet.txn_deleted' | 'wallet.txn_corrected' | 'invoice_payment.requested' | 'invoice_payment.recorded' | 'invoice_payment.approved' | 'invoice_payment.rejected' | 'invoice_payment.edited' | 'wallet.reset_all' | 'wallet.reset_one' | 'landing_page.created' | 'landing_page.updated' | 'landing_page.approved' | 'landing_page.rejected' | 'landing_page.reopened' | 'landing_page.draft_submitted' | 'landing_page.draft_approved' | 'landing_page.draft_rejected' | 'landing_lead.converted' | 'store.updated' | 'store.enabled' | 'store.disabled' | 'store.deleted' | 'store.trusted' | 'store.untrusted' | 'store.domain.connected' | 'store.domain.removed' | 'store.phone.blocked' | 'store.phone.unblocked' | 'store.report.closed' | 'user.roles_changed' | 'user.disabled' | 'user.enabled' | 'user.access_link_minted' | 'user.access_link_used' | 'user.password_changed' | 'user.account_manager_assigned' | 'user.account_manager_cleared' | 'affiliate.code_set' | 'affiliate.rates_set' | 'agency.enabled' | 'agency.disabled' | 'agency.settings_saved' | 'agency.attached' | 'agency.detached' | 'agency.subscription_created' | 'agency.subscription_updated' | 'agency.subscription_closed' | 'agency.subscription_approved' | 'agency.subscription_rejected' | 'role.permissions_changed' | 'country.rate_changed' | 'cache.flushed' | 'auth.login' | 'auth.login_failed';
export interface ActivityInput {
    action: ActivityAction;
    entityType: string;
    entityId?: string | number | bigint | null;
    entityLabel?: string | null;
    summary?: string | null;
    diff?: Record<string, [unknown, unknown]> | null;
    actorId?: bigint | null;
    actorLabel?: string | null;
}
export interface ActivityEvent {
    eventId: string;
    occurredAt: Date;
    actorId: bigint | null;
    actorLabel: string | null;
    action: string;
    entityType: string;
    entityId: string | null;
    entityLabel: string | null;
    summary: string | null;
    diffJson: string | null;
    ip: string | null;
    requestId: string | null;
}
export interface ActivitySink {
    readonly name: string;
    deliver(batch: ActivityEvent[]): Promise<void>;
    healthy(): boolean;
    close?(): Promise<void>;
}
export declare const MAX_DIFF_BYTES = 4000;
export declare function truncateDiff(diff: Record<string, [unknown, unknown]> | null | undefined): string | null;
export declare const CACHED_FEED_ENTITY_TYPES: ReadonlySet<string>;
export declare const entityFeedKey: (entityType: string, entityId: string | bigint) => string;
