import { AdminListArgs } from '../admin/admin.args';
import { PageInfoModel } from '../admin/admin.models';
export declare class NotificationModel {
    id: string;
    type: string;
    title: string;
    body: string | null;
    data: string | null;
    entityType: string;
    entityId: string | null;
    itemCount: number;
    actorLabel: string | null;
    createdAt: Date;
    read: boolean;
}
export declare class NotificationPageModel {
    items: NotificationModel[];
    nextCursor: string | null;
}
export declare class NotificationSettingsModel {
    available: string[];
    muted: string[];
}
export declare class NotificationFeedArgs {
    limit?: number;
    cursor?: string;
    sections?: string[];
}
export declare class NotificationPageArgs extends AdminListArgs {
    section?: string;
    read: 'all' | 'unread' | 'read';
}
export declare class NotificationUnreadCountsModel {
    all: number;
    order: number;
    product: number;
    system: number;
}
export declare class NotificationTablePageModel {
    rows: NotificationModel[];
    pageInfo: PageInfoModel;
    scanCapped: boolean;
}
export declare class NotificationPrefsInput {
    muted: string[];
}
