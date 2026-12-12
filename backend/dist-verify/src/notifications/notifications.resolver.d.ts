import type { AuthContextUser } from '../auth/auth.types';
import { NotificationsService } from './notifications.service';
import { NotificationFeedArgs, NotificationPageArgs, NotificationPageModel, NotificationPrefsInput, NotificationSettingsModel, NotificationTablePageModel, NotificationUnreadCountsModel } from './notifications.models';
export declare class NotificationsResolver {
    private readonly notifications;
    constructor(notifications: NotificationsService);
    feed(args: NotificationFeedArgs, me: AuthContextUser): Promise<NotificationPageModel>;
    page(args: NotificationPageArgs, me: AuthContextUser): Promise<NotificationTablePageModel>;
    notificationUnreadCount(me: AuthContextUser): Promise<number>;
    notificationUnreadCounts(me: AuthContextUser): Promise<NotificationUnreadCountsModel>;
    notificationSettings(me: AuthContextUser): Promise<NotificationSettingsModel>;
    markNotificationRead(id: string, me: AuthContextUser): Promise<boolean>;
    markNotificationsRead(ids: string[], me: AuthContextUser): Promise<boolean>;
    dismissNotifications(ids: string[], me: AuthContextUser): Promise<boolean>;
    dismissAllNotifications(me: AuthContextUser): Promise<boolean>;
    markAllNotificationsRead(me: AuthContextUser): Promise<boolean>;
    dismissNotification(id: string, me: AuthContextUser): Promise<boolean>;
    saveNotificationPrefs(input: NotificationPrefsInput, me: AuthContextUser): Promise<NotificationSettingsModel>;
}
