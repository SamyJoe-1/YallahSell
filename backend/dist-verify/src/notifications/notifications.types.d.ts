export type NotificationSection = 'order' | 'product' | 'sku' | 'user' | 'banner' | 'collection' | 'security' | 'invoice' | 'system';
export type NotificationType = 'product.created' | 'sku.stock_low' | 'sku.stock_critical' | 'sku.stock_out' | 'user.registered' | 'user.created' | 'user.disabled' | 'user.enabled' | 'banner.created' | 'collection.created' | 'order.created' | 'order.imported' | 'order.confirmed' | 'order.delivered' | 'security.new_device' | 'security.access_link' | 'invoice.request_submitted' | 'invoice.request_approved' | 'invoice.request_rejected' | 'invoice.payment_recorded' | 'invoice.withdrawal_submitted' | 'invoice.withdrawal_approved' | 'invoice.withdrawal_rejected' | 'invoice.wallet_reset' | 'invoice.subscription_submitted' | 'invoice.subscription_approved' | 'invoice.subscription_rejected' | 'invoice.subscription_due' | 'invoice.subscription_expired' | 'system.announcement';
export interface AudienceSpec {
    readonly permission: string | null;
    readonly ownerScoped?: boolean;
    readonly addressed?: boolean;
}
export declare const AUDIENCE: Record<NotificationType, AudienceSpec>;
export declare function sectionOf(type: NotificationType): NotificationSection;
export declare const ALL_TYPES: NotificationType[];
export interface NotificationInput {
    type: NotificationType;
    entityType: string;
    entityId?: string | number | bigint | null;
    title: string;
    body?: string | null;
    data?: Record<string, unknown> | null;
    targets?: (bigint | null | undefined)[];
    audienceOwnerId?: bigint | null;
    batchId?: string | null;
    itemCount?: number;
    actorId?: bigint | null;
    actorLabel?: string | null;
}
export interface StagedNotification {
    id: string;
    eventId: string;
    type: NotificationType;
    audienceKey: string | null;
    audienceOwnerId: string | null;
    targets: string[];
    title: string;
    body: string | null;
    data: Record<string, unknown> | null;
    entityType: string;
    entityId: string | null;
    itemCount: number;
    actorId: string | null;
    actorLabel: string | null;
    createdAt: string;
}
export declare const NOTIFICATIONS_TOPIC = "notifications.v1";
export declare const RETENTION_DAYS = 14;
