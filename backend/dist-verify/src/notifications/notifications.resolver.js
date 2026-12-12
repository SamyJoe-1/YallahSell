"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NotificationsResolver = void 0;
const graphql_1 = require("@nestjs/graphql");
const common_1 = require("@nestjs/common");
const gql_auth_guard_1 = require("../auth/guards/gql-auth.guard");
const current_user_decorator_1 = require("../auth/decorators/current-user.decorator");
const admin_util_1 = require("../admin/admin.util");
const notifications_service_1 = require("./notifications.service");
const notifications_models_1 = require("./notifications.models");
function toEventIds(ids) {
    const out = new Set();
    for (const raw of ids.slice(0, 200)) {
        if (/^\d+$/.test(raw))
            out.add(BigInt(raw));
    }
    return [...out];
}
let NotificationsResolver = class NotificationsResolver {
    notifications;
    constructor(notifications) {
        this.notifications = notifications;
    }
    async feed(args, me) {
        const page = await this.notifications.feed(me.id, {
            limit: args.limit,
            cursor: args.cursor ?? null,
            sections: args.sections ?? null,
        });
        return {
            items: page.items.map((n) => ({
                ...n,
                data: n.data ? JSON.stringify(n.data) : null,
            })),
            nextCursor: page.nextCursor,
        };
    }
    async page(args, me) {
        const w = (0, admin_util_1.resolveDateWindow)(args.datePreset, args.dateFrom, args.dateTo);
        const res = await this.notifications.page(me.id, {
            page: args.page,
            perPage: args.perPage,
            sort: args.sort ?? null,
            dir: String(args.dir) === 'asc' ? 'asc' : 'desc',
            section: args.section ?? null,
            search: args.search ?? null,
            read: args.read,
            gte: w.gte ?? null,
            lt: w.lt ?? null,
        });
        const perPage = args.perPage;
        const totalPages = Math.max(1, Math.ceil(res.total / perPage));
        const clamped = args.page > totalPages;
        const page = clamped ? 1 : args.page;
        return {
            rows: res.rows.map((n) => ({
                ...n,
                data: n.data ? JSON.stringify(n.data) : null,
            })),
            pageInfo: {
                page,
                perPage,
                total: res.total,
                totalPages,
                from: res.total === 0 ? 0 : (page - 1) * perPage + 1,
                to: Math.min(page * perPage, res.total),
                clamped,
            },
            scanCapped: res.scanCapped,
        };
    }
    async notificationUnreadCount(me) {
        return this.notifications.unreadCount(me.id);
    }
    async notificationUnreadCounts(me) {
        return this.notifications.unreadCounts(me.id);
    }
    async notificationSettings(me) {
        const [available, prefs] = await Promise.all([
            this.notifications.eligibleTypes(me.id),
            this.notifications.prefs(me.id),
        ]);
        return { available, muted: prefs.muted };
    }
    async markNotificationRead(id, me) {
        await this.notifications.markRead(me.id, BigInt(id));
        return true;
    }
    async markNotificationsRead(ids, me) {
        await this.notifications.markManyRead(me.id, toEventIds(ids));
        return true;
    }
    async dismissNotifications(ids, me) {
        await this.notifications.dismissMany(me.id, toEventIds(ids));
        return true;
    }
    async dismissAllNotifications(me) {
        await this.notifications.dismissAll(me.id);
        return true;
    }
    async markAllNotificationsRead(me) {
        await this.notifications.markAllRead(me.id);
        return true;
    }
    async dismissNotification(id, me) {
        await this.notifications.dismiss(me.id, BigInt(id));
        return true;
    }
    async saveNotificationPrefs(input, me) {
        await this.notifications.savePrefs(me.id, input.muted);
        const [available, prefs] = await Promise.all([
            this.notifications.eligibleTypes(me.id),
            this.notifications.prefs(me.id),
        ]);
        return { available, muted: prefs.muted };
    }
};
exports.NotificationsResolver = NotificationsResolver;
__decorate([
    (0, graphql_1.Query)(() => notifications_models_1.NotificationPageModel, {
        name: 'notifications',
        description: 'Your notification feed, newest first. Cursor-paginated; never returns an unbounded list.',
    }),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [notifications_models_1.NotificationFeedArgs, Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "feed", null);
__decorate([
    (0, graphql_1.Query)(() => notifications_models_1.NotificationTablePageModel, {
        name: 'notificationsPage',
        description: 'The full-page feed (`/notifications`). The same list contract as every admin table — page / search / date window / sort — scoped to you exactly like the bell. Not permission-gated for the same reason the feed is not.',
    }),
    __param(0, (0, graphql_1.Args)()),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [notifications_models_1.NotificationPageArgs, Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "page", null);
__decorate([
    (0, graphql_1.Query)(() => graphql_1.Int, {
        description: 'Unread count for the bell, capped at 100 (the client renders 99+ past that). Counting further is work nobody reads.',
    }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "notificationUnreadCount", null);
__decorate([
    (0, graphql_1.Query)(() => notifications_models_1.NotificationUnreadCountsModel, {
        description: 'Unread totals per offcanvas tab (all / order / product / system), each capped at 100. Whole-viewer counts — independent of how many feed rows are loaded.',
    }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "notificationUnreadCounts", null);
__decorate([
    (0, graphql_1.Query)(() => notifications_models_1.NotificationSettingsModel, {
        description: 'The gear. `available` is what THIS viewer can receive, derived from their permissions — not the whole vocabulary.',
    }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "notificationSettings", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "markNotificationRead", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Bulk mark-read — the full-page table’s row-selection action. At most 200 ids; non-numeric ids are ignored.',
    }),
    __param(0, (0, graphql_1.Args)('ids', { type: () => [graphql_1.ID] })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Array, Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "markNotificationsRead", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Bulk clear — the full-page table’s row-selection action. Never deletes the events; at most 200 ids.',
    }),
    __param(0, (0, graphql_1.Args)('ids', { type: () => [graphql_1.ID] })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Array, Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "dismissNotifications", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Clear the ENTIRE feed for the caller. Writes ONE watermark row; events created afterwards are unaffected. Never deletes an event — other people still see it.',
    }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "dismissAllNotifications", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Mark everything read. Writes ONE watermark row, not one row per notification.',
    }),
    __param(0, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "markAllNotificationsRead", null);
__decorate([
    (0, graphql_1.Mutation)(() => Boolean, {
        description: 'Clear one row from YOUR feed. Never deletes the event — other people can still see it.',
    }),
    __param(0, (0, graphql_1.Args)('id', { type: () => graphql_1.ID })),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "dismissNotification", null);
__decorate([
    (0, graphql_1.Mutation)(() => notifications_models_1.NotificationSettingsModel),
    __param(0, (0, graphql_1.Args)('input')),
    __param(1, (0, current_user_decorator_1.CurrentUser)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [notifications_models_1.NotificationPrefsInput, Object]),
    __metadata("design:returntype", Promise)
], NotificationsResolver.prototype, "saveNotificationPrefs", null);
exports.NotificationsResolver = NotificationsResolver = __decorate([
    (0, graphql_1.Resolver)(),
    (0, common_1.UseGuards)(gql_auth_guard_1.GqlAuthGuard),
    __metadata("design:paramtypes", [notifications_service_1.NotificationsService])
], NotificationsResolver);
//# sourceMappingURL=notifications.resolver.js.map