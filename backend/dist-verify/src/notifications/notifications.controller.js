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
exports.NotificationsController = void 0;
const common_1 = require("@nestjs/common");
const node_crypto_1 = require("node:crypto");
const http_auth_guard_1 = require("../auth/guards/http-auth.guard");
const authz_service_1 = require("../authz/authz.service");
const notifications_bus_1 = require("./notifications.bus");
const notifications_service_1 = require("./notifications.service");
let NotificationsController = class NotificationsController {
    bus;
    notifications;
    authz;
    constructor(bus, notifications, authz) {
        this.bus = bus;
        this.notifications = notifications;
        this.authz = authz;
    }
    async stream(req, res) {
        const userId = req.user.id;
        const [perms, prefs] = await Promise.all([
            this.authz.getEffectivePermissions(userId),
            this.notifications.prefs(userId),
        ]);
        const audienceKeys = new Set(notifications_bus_1.NotificationsBus.audienceKeyVocabulary().filter((k) => perms.has(k)));
        res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            Connection: 'keep-alive',
            'X-Accel-Buffering': 'no',
        });
        res.write(': connected\n\n');
        const unsubscribe = this.bus.subscribe({
            id: (0, node_crypto_1.randomUUID)(),
            userId,
            audienceKeys,
            muted: new Set(prefs.muted),
            openedAt: Date.now(),
            send: (event, payload) => {
                res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
            },
            close: () => res.end(),
        });
        req.on('close', unsubscribe);
        req.on('error', unsubscribe);
    }
};
exports.NotificationsController = NotificationsController;
__decorate([
    (0, common_1.Get)('stream'),
    __param(0, (0, common_1.Req)()),
    __param(1, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", Promise)
], NotificationsController.prototype, "stream", null);
exports.NotificationsController = NotificationsController = __decorate([
    (0, common_1.Controller)('notifications'),
    (0, common_1.UseGuards)(http_auth_guard_1.HttpAuthGuard),
    __metadata("design:paramtypes", [notifications_bus_1.NotificationsBus,
        notifications_service_1.NotificationsService,
        authz_service_1.AuthzService])
], NotificationsController);
//# sourceMappingURL=notifications.controller.js.map